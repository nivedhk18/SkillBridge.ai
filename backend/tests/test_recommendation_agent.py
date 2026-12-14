import json
import os
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from fastapi.testclient import TestClient
from postgrest.exceptions import APIError

from app.agents.task_recommendation_agent import run_task_recommendation_agent
from app.core.auth import AuthenticatedUser, get_current_user, require_manager
from app.db.user_supabase import get_user_supabase
from app.main import app
from app.schemas.recommendations import (
    AgentCandidateNarrative,
    AgentNarrativeOutput,
    AgentTaskRecommendationsResponse,
)

TASK_ID = "11111111-1111-1111-1111-111111111111"
MANAGER_ID = "cbf40843-6b88-4221-991b-22954744b812"


class ReadOnlyFakeQuery:
    def __init__(self, handler, table_name):
        self.handler = handler
        self.table_name = table_name
        self.select_cols = None
        self.filters = []

    def select(self, cols):
        self.select_cols = cols
        return self

    def eq(self, col, val):
        self.filters.append(("eq", col, val))
        return self

    def in_(self, col, vals):
        self.filters.append(("in", col, list(vals)))
        return self

    def order(self, col, desc=False):
        return self

    def maybe_single(self):
        return self

    def insert(self, *args, **kwargs):
        raise AssertionError("Agent flow must never call insert()")

    def update(self, *args, **kwargs):
        raise AssertionError("Agent flow must never call update()")

    def delete(self, *args, **kwargs):
        raise AssertionError("Agent flow must never call delete()")

    def upsert(self, *args, **kwargs):
        raise AssertionError("Agent flow must never call upsert()")

    def execute(self):
        return self.handler(self)


class ReadOnlyFakeClient:
    def __init__(self, handler):
        self.handler = handler

    def table(self, table_name):
        return ReadOnlyFakeQuery(self.handler, table_name)


class MockQuotaError(Exception):
    code = 429


class FakeStructuredLLM:
    def __init__(self, response=None, exc=None):
        self.response = response
        self.exc = exc
        self.client = SimpleNamespace(close=lambda: None)
        self.recorded_messages = []

    def with_structured_output(self, schema):
        parent = self

        class Runner:
            def invoke(self, messages):
                parent.recorded_messages.append(messages)
                if parent.exc is not None:
                    raise parent.exc
                if callable(parent.response):
                    return parent.response(messages)
                return parent.response

        return Runner()


def _sample_task_row():
    return {
        "task_id": TASK_ID,
        "task_title": "Build Recommendation Pipeline",
        "description": "Implement ranking workflow",
        "priority": "high",
        "difficulty": "medium",
        "estimated_hours": 16,
        "deadline": "2026-12-25T00:00:00Z",
        "task_status": "pending",
        "created_by": MANAGER_ID,
        "task_required_skills": [
            {
                "id": "trs-1",
                "skill_id": "sk-python",
                "minimum_proficiency": "intermediate",
                "importance": "essential",
                "skills": {
                    "skill_id": "sk-python",
                    "skill_name": "Python",
                    "category": "Backend",
                    "description": "Python programming",
                },
            }
        ],
    }


def _sample_team_handler(q, *, empty_team=False):
    if q.table_name == "tasks":
        return SimpleNamespace(data=_sample_task_row())
    if q.table_name == "employees":
        if empty_team:
            return SimpleNamespace(data=[])
        return SimpleNamespace(
            data=[
                {
                    "employee_id": "emp-1",
                    "user_id": "usr-1",
                    "manager_id": MANAGER_ID,
                    "department": "Engineering",
                    "job_role": "Backend Engineer",
                    "experience_years": 4,
                    "availability_status": "available",
                    "weekly_capacity_hours": 40,
                },
                {
                    "employee_id": "emp-2",
                    "user_id": "usr-2",
                    "manager_id": MANAGER_ID,
                    "department": "Engineering",
                    "job_role": "Platform Engineer",
                    "experience_years": 2,
                    "availability_status": "available",
                    "weekly_capacity_hours": 40,
                },
            ]
        )
    if q.table_name == "users":
        return SimpleNamespace(
            data=[
                {
                    "user_id": "usr-1",
                    "name": "Alice",
                    "email": "alice.private@example.com",
                    "role": "employee",
                    "account_status": "active",
                },
                {
                    "user_id": "usr-2",
                    "name": "string",
                    "email": "anjali.private@example.com",
                    "role": "employee",
                    "account_status": "active",
                },
            ]
        )
    if q.table_name == "employee_skills":
        return SimpleNamespace(
            data=[
                {
                    "employee_skill_id": "es-1",
                    "employee_id": "emp-1",
                    "skill_id": "sk-python",
                    "proficiency_level": "expert",
                    "is_verified": True,
                    "years_of_experience": 4.0,
                    "skills": {"skill_id": "sk-python", "skill_name": "Python", "category": "Backend", "description": "Python programming"},
                },
                {
                    "employee_skill_id": "es-2",
                    "employee_id": "emp-2",
                    "skill_id": "sk-python",
                    "proficiency_level": "beginner",
                    "is_verified": False,
                    "years_of_experience": 1.0,
                    "skills": {"skill_id": "sk-python", "skill_name": "Python", "category": "Backend", "description": "Python programming"},
                },
            ]
        )
    if q.table_name == "allocations":
        return SimpleNamespace(data=[])
    raise AssertionError(f"Unexpected table: {q.table_name}")


class RecommendationAgentTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        app.dependency_overrides.clear()
        self.manager = AuthenticatedUser(
            id=MANAGER_ID,
            email="mgr@example.com",
            profile={"user_id": MANAGER_ID, "role": "manager", "account_status": "active"},
        )

    def tearDown(self):
        app.dependency_overrides.clear()

    def test_agent_endpoint_enriches_narratives_and_preserves_deterministic_scores(self):
        app.dependency_overrides[require_manager] = lambda: self.manager
        app.dependency_overrides[get_user_supabase] = lambda: ReadOnlyFakeClient(_sample_team_handler)

        fake_llm = FakeStructuredLLM(
            response=AgentNarrativeOutput(
                executive_summary=(
                    "Alice is the strongest fit at rank #1 with expert Python skills and open capacity. "
                    "Candidate #2 has an unverified Python rating and a placeholder profile name. "
                    "Manager approval is required before any assignment."
                ),
                candidate_narratives=[
                    AgentCandidateNarrative(
                        employee_id="emp-1",
                        explanation="Alice ranks #1 (strong_fit) because she exceeds the intermediate Python requirement and has full availability.",
                    ),
                    AgentCandidateNarrative(
                        employee_id="emp-2",
                        explanation="Candidate #2 ranks #2 (ineligible) and the recorded Python skill is unverified.",
                    ),
                ],
            )
        )

        det_res = self.client.get(f"/api/manager/tasks/{TASK_ID}/recommendations")
        self.assertEqual(det_res.status_code, 200)
        det_json = det_res.json()

        with patch.dict(os.environ, {"GEMINI_API_KEY_1": "test-first", "GEMINI_API_KEY_2": "test-second"}, clear=True), patch(
            "langchain_google_genai.ChatGoogleGenerativeAI",
            side_effect=[FakeStructuredLLM(exc=MockQuotaError()), fake_llm],
        ):
            agent_res = self.client.post(f"/api/manager/tasks/{TASK_ID}/agent-recommendations")

        self.assertEqual(agent_res.status_code, 200)
        parsed = AgentTaskRecommendationsResponse.model_validate(agent_res.json())
        self.assertTrue(parsed.llm_used)
        self.assertEqual(parsed.llm_model, "gemini-3.5-flash-lite")
        self.assertIsNone(parsed.fallback_reason)
        self.assertTrue(parsed.requires_manager_approval)

        # Deterministic fields remain identical to deterministic endpoint
        self.assertEqual(agent_res.json()["task"], det_json["task"])
        self.assertEqual(agent_res.json()["scoring_weights"], det_json["scoring_weights"])
        for det_cand, agent_cand in zip(det_json["recommendations"], agent_res.json()["recommendations"]):
            for immutable_key in [
                "rank",
                "employee_id",
                "user_id",
                "name",
                "email",
                "department",
                "job_role",
                "availability_status",
                "total_score",
                "fit_status",
                "score_breakdown",
                "matched_skills",
                "unverified_skills",
                "below_minimum_skills",
                "missing_skills",
                "workload_summary",
            ]:
                self.assertEqual(agent_cand[immutable_key], det_cand[immutable_key])

        # Verify PII minimization in prompt and responses
        self.assertEqual(len(fake_llm.recorded_messages), 1)
        human_message = fake_llm.recorded_messages[0][-1].content
        payload = json.loads(human_message.split("\n", 1)[1])
        self.assertEqual(payload["task"]["required_skills"], [
            {"skill_name": "Python", "minimum_proficiency": "intermediate", "importance": "essential"},
        ])
        pending, = payload["candidates"][1]["unverified_skills"]
        self.assertEqual(pending["skill_name"], "Python")
        self.assertEqual(parsed.recommendations[1].unverified_skills[0].status, "unverified")
        prompt_text = "\n".join(msg.content for msg in fake_llm.recorded_messages[0])
        self.assertNotIn("alice.private@example.com", prompt_text)
        self.assertNotIn("anjali.private@example.com", prompt_text)
        self.assertNotIn("usr-1", prompt_text)
        self.assertNotIn("usr-2", prompt_text)
        self.assertIn("Candidate #2", prompt_text)

        # Verify placeholder warning does not guess a replacement name
        self.assertEqual(len(parsed.data_quality_warnings), 1)
        self.assertIn("Candidate #2", parsed.data_quality_warnings[0])
        self.assertIn("'string'", parsed.data_quality_warnings[0])
        self.assertNotIn("anjali", parsed.executive_summary.lower())

    def test_missing_api_key_falls_back_to_deterministic_narratives(self):
        fake_client = ReadOnlyFakeClient(_sample_team_handler)
        with patch.dict(os.environ, {}, clear=True):
            result = run_task_recommendation_agent(
                user_supabase=fake_client,
                task_id=TASK_ID,
                manager_id=MANAGER_ID,
            )

        parsed = AgentTaskRecommendationsResponse.model_validate(result)
        self.assertFalse(parsed.llm_used)
        self.assertIsNone(parsed.llm_model)
        self.assertIn("not configured", parsed.fallback_reason)
        self.assertTrue(parsed.requires_manager_approval)
        self.assertEqual(len(parsed.recommendations), 2)
        self.assertIn("Awaiting verification: Python", parsed.recommendations[1].explanation)
        self.assertTrue(
            any("Candidate #2" in item for item in parsed.recommendations[1].limitations)
        )
        self.assertEqual(len(parsed.data_quality_warnings), 1)
        self.assertIn("Candidate #2", parsed.data_quality_warnings[0])
        self.assertNotIn("anjali.private@example.com", parsed.executive_summary)
        self.assertNotIn("anjali", parsed.executive_summary.lower())

    def test_gemini_exception_falls_back_with_sanitized_reason(self):
        fake_client = ReadOnlyFakeClient(_sample_team_handler)
        failing_llm = FakeStructuredLLM(exc=TimeoutError("secret-api-key-should-not-leak"))
        result = run_task_recommendation_agent(
            user_supabase=fake_client,
            task_id=TASK_ID,
            manager_id=MANAGER_ID,
            llm=failing_llm,
        )

        parsed = AgentTaskRecommendationsResponse.model_validate(result)
        self.assertFalse(parsed.llm_used)
        self.assertEqual(
            parsed.fallback_reason,
            "LLM request failed (TimeoutError); using deterministic explanations.",
        )
        self.assertNotIn("secret-api-key-should-not-leak", parsed.fallback_reason)

    def test_gemini_status_code_included_in_fallback_and_default_timeout_is_30(self):
        from app.agents.task_recommendation_agent import _get_gemini_timeout_seconds

        with patch.dict(os.environ, {"GEMINI_TIMEOUT_SECONDS": ""}, clear=False):
            self.assertEqual(_get_gemini_timeout_seconds(), 30.0)

        class FakeGoogleAPIError(Exception):
            def __init__(self, message, code):
                super().__init__(message)
                self.code = code

        fake_client = ReadOnlyFakeClient(_sample_team_handler)
        failing_llm = FakeStructuredLLM(
            exc=FakeGoogleAPIError("504 DEADLINE_EXCEEDED", 504)
        )
        result = run_task_recommendation_agent(
            user_supabase=fake_client,
            task_id=TASK_ID,
            manager_id=MANAGER_ID,
            llm=failing_llm,
        )

        parsed = AgentTaskRecommendationsResponse.model_validate(result)
        self.assertFalse(parsed.llm_used)
        self.assertEqual(
            parsed.fallback_reason,
            "LLM request failed (FakeGoogleAPIError 504); using deterministic explanations.",
        )

    def test_malformed_or_email_leaking_llm_output_rejected_and_falls_back(self):
        fake_client = ReadOnlyFakeClient(_sample_team_handler)
        bad_id_llm = FakeStructuredLLM(
            response=AgentNarrativeOutput(
                executive_summary="Summary mentions alice.private@example.com directly.",
                candidate_narratives=[
                    AgentCandidateNarrative(employee_id="emp-1", explanation="Good match."),
                    AgentCandidateNarrative(employee_id="emp-2", explanation="Below minimum."),
                ],
            )
        )
        result = run_task_recommendation_agent(
            user_supabase=fake_client,
            task_id=TASK_ID,
            manager_id=MANAGER_ID,
            llm=bad_id_llm,
        )
        self.assertFalse(result["llm_used"])
        self.assertIn("sensitive_email_in_summary", result["fallback_reason"])
        self.assertNotIn("alice.private@example.com", result["executive_summary"])

        wrong_candidate_llm = FakeStructuredLLM(
            response=AgentNarrativeOutput(
                executive_summary="Clean summary.",
                candidate_narratives=[
                    AgentCandidateNarrative(employee_id="emp-1", explanation="Valid."),
                    AgentCandidateNarrative(employee_id="emp-invented", explanation="Fake."),
                ],
            )
        )
        result_wrong_id = run_task_recommendation_agent(
            user_supabase=fake_client,
            task_id=TASK_ID,
            manager_id=MANAGER_ID,
            llm=wrong_candidate_llm,
        )
        self.assertFalse(result_wrong_id["llm_used"])
        self.assertIn("unexpected_employee_id", result_wrong_id["fallback_reason"])

    def test_empty_team_skips_llm_cleanly(self):
        fake_client = ReadOnlyFakeClient(lambda q: _sample_team_handler(q, empty_team=True))
        fake_llm = FakeStructuredLLM(
            response=AgentNarrativeOutput(executive_summary="Should not run", candidate_narratives=[])
        )
        result = run_task_recommendation_agent(
            user_supabase=fake_client,
            task_id=TASK_ID,
            manager_id=MANAGER_ID,
            llm=fake_llm,
        )
        self.assertFalse(result["llm_used"])
        self.assertEqual(result["recommendations"], [])
        self.assertEqual(len(fake_llm.recorded_messages), 0)
        self.assertIn("No employees under your management", result["executive_summary"])

    def test_auth_ownership_and_rls_errors_are_not_swallowed_by_fallback(self):
        # 401 when unauthenticated
        res_unauth = self.client.post(f"/api/manager/tasks/{TASK_ID}/agent-recommendations")
        self.assertEqual(res_unauth.status_code, 401)

        # 403 when non-manager tries to call agent endpoint
        employee_user = AuthenticatedUser(
            id="emp-user-1",
            email="emp@example.com",
            profile={"user_id": "emp-user-1", "role": "employee", "account_status": "active"},
        )
        app.dependency_overrides[get_current_user] = lambda: employee_user
        res_emp = self.client.post(
            f"/api/manager/tasks/{TASK_ID}/agent-recommendations",
            headers={"Authorization": "Bearer fake-token"},
        )
        self.assertEqual(res_emp.status_code, 403)

        # 404 when task not found / not owned
        app.dependency_overrides.clear()
        app.dependency_overrides[require_manager] = lambda: self.manager
        app.dependency_overrides[get_user_supabase] = lambda: ReadOnlyFakeClient(lambda q: None)
        res_404 = self.client.post(f"/api/manager/tasks/{TASK_ID}/agent-recommendations")
        self.assertEqual(res_404.status_code, 404)

        # 403 when Supabase raises 42501 RLS error
        def denied_handler(q):
            raise APIError({"message": "permission denied", "code": "42501", "hint": None, "details": None})

        app.dependency_overrides[get_user_supabase] = lambda: ReadOnlyFakeClient(denied_handler)
        res_rls = self.client.post(f"/api/manager/tasks/{TASK_ID}/agent-recommendations")
        self.assertEqual(res_rls.status_code, 403)


if __name__ == "__main__":
    unittest.main()
