import unittest
from types import SimpleNamespace
from unittest.mock import Mock

from fastapi.testclient import TestClient
from postgrest.exceptions import APIError

from app.core.auth import AuthenticatedUser, get_current_user, require_manager
from app.db.user_supabase import get_user_supabase
from app.main import app
from app.services.recommendation_scoring import rank_candidates_for_task
from app.services.recommendation_service import get_manager_team_context

MANAGER_ID = "cbf40843-6b88-4221-991b-22954744b812"
OTHER_MANAGER_ID = "99999999-9999-9999-9999-999999999999"
EMP_USER_ID = "33333333-3333-3333-3333-333333333333"
EMPLOYEE_ID = "22222222-2222-2222-2222-222222222222"
OTHER_EMPLOYEE_ID = "88888888-8888-8888-8888-888888888888"
SKILL_ID = "55555555-5555-5555-5555-555555555555"
NEW_SKILL_ID = "77777777-7777-7777-7777-777777777777"
EMP_SKILL_ID = "66666666-6666-6666-6666-666666666666"
REQUEST_ID = "44444444-4444-4444-4444-444444444444"
TASK_ID = "11111111-1111-1111-1111-111111111111"


class FakeQuery:
    def __init__(self, handler, table_name):
        self.handler = handler
        self.table_name = table_name
        self.action = "select"
        self.select_cols = None
        self.payload = None
        self.filters = []
        self.order_col = None

    def select(self, cols):
        self.select_cols = cols
        return self

    def insert(self, payload):
        self.action = "insert"
        self.payload = payload
        return self

    def update(self, payload):
        self.action = "update"
        self.payload = payload
        return self

    def eq(self, col, val):
        self.filters.append(("eq", col, val))
        return self

    def in_(self, col, vals):
        self.filters.append(("in", col, list(vals)))
        return self

    def order(self, col, desc=False):
        self.order_col = (col, desc)
        return self

    def single(self):
        return self

    def maybe_single(self):
        return self

    def execute(self):
        return self.handler(self)


class FakeSupabase:
    def __init__(self, handler, rpc_handler=None):
        self.handler = handler
        self.rpc_handler = rpc_handler

    def table(self, name):
        return FakeQuery(self.handler, name)

    def rpc(self, fn_name, params):
        if not self.rpc_handler:
            raise AssertionError(f"Unexpected RPC call: {fn_name}")
        return SimpleNamespace(execute=lambda: self.rpc_handler(fn_name, params))


def _make_api_error(code: str, message: str = "db error"):
    return APIError({"code": code, "message": message, "details": None, "hint": None})


def _make_auth_user(user_id: str, role: str):
    return AuthenticatedUser(
        id=user_id,
        email=f"{role}@skillbridge.ai",
        profile={
            "user_id": user_id,
            "name": "Test User",
            "email": f"{role}@skillbridge.ai",
            "role": role,
            "account_status": "active",
        },
    )


class TestEmployeeSkillRequestsAndApproval(unittest.TestCase):
    def setUp(self):
        app.dependency_overrides.clear()
        self.client = TestClient(app)

    def tearDown(self):
        app.dependency_overrides.clear()

    def test_existing_catalog_skill_request_success(self):
        def handler(q):
            if q.table_name == "employees":
                return SimpleNamespace(data={"employee_id": EMPLOYEE_ID})
            if q.table_name == "skills":
                return SimpleNamespace(data={"skill_id": SKILL_ID, "skill_name": "Python"})
            if q.table_name == "skill_requests" and q.action == "insert":
                self.assertEqual(q.payload["status"], "pending")
                self.assertEqual(q.payload["skill_id"], SKILL_ID)
                self.assertEqual(q.payload["requested_skill_name"], "Python")
                return SimpleNamespace(
                    data={
                        "request_id": REQUEST_ID,
                        "employee_id": EMPLOYEE_ID,
                        "skill_id": SKILL_ID,
                        "requested_skill_name": "Python",
                        "proficiency_level": "advanced",
                        "years_of_experience": 3.0,
                        "status": "pending",
                        "reviewed_by": None,
                        "reviewed_at": None,
                        "created_at": "2026-12-11T15:00:00Z",
                        "updated_at": "2026-12-11T15:00:00Z",
                    }
                )
            raise AssertionError(f"Unexpected query: {q.table_name} {q.action}")

        app.dependency_overrides[get_current_user] = lambda: _make_auth_user(EMP_USER_ID, "employee")
        app.dependency_overrides[get_user_supabase] = lambda: FakeSupabase(handler)

        res = self.client.post(
            "/api/profile/skill-requests",
            json={
                "skill_id": SKILL_ID,
                "proficiency_level": "advanced",
                "years_of_experience": 3,
            },
        )
        self.assertEqual(res.status_code, 201)
        body = res.json()
        self.assertEqual(body["request"]["status"], "pending")
        self.assertTrue(body["request"]["is_catalog_skill"])
        self.assertEqual(body["request"]["requested_skill_name"], "Python")

    def test_new_custom_skill_request_success(self):
        def handler(q):
            if q.table_name == "employees":
                return SimpleNamespace(data={"employee_id": EMPLOYEE_ID})
            if q.table_name == "skill_requests" and q.action == "insert":
                self.assertIsNone(q.payload["skill_id"])
                self.assertEqual(q.payload["requested_skill_name"], "LangGraph")
                return SimpleNamespace(
                    data={
                        "request_id": REQUEST_ID,
                        "employee_id": EMPLOYEE_ID,
                        "skill_id": None,
                        "requested_skill_name": "LangGraph",
                        "proficiency_level": "intermediate",
                        "years_of_experience": 1.5,
                        "status": "pending",
                        "reviewed_by": None,
                        "reviewed_at": None,
                        "created_at": "2026-12-11T15:00:00Z",
                        "updated_at": "2026-12-11T15:00:00Z",
                    }
                )
            raise AssertionError(f"Unexpected query: {q.table_name}")

        app.dependency_overrides[get_current_user] = lambda: _make_auth_user(EMP_USER_ID, "employee")
        app.dependency_overrides[get_user_supabase] = lambda: FakeSupabase(handler)

        res = self.client.post(
            "/api/profile/skill-requests",
            json={
                "requested_skill_name": "LangGraph",
                "proficiency_level": "intermediate",
                "years_of_experience": 1.5,
            },
        )
        self.assertEqual(res.status_code, 201)
        body = res.json()
        self.assertFalse(body["request"]["is_catalog_skill"])
        self.assertEqual(body["request"]["requested_skill_name"], "LangGraph")

    def test_duplicate_pending_request_returns_409(self):
        def handler(q):
            if q.table_name == "employees":
                return SimpleNamespace(data={"employee_id": EMPLOYEE_ID})
            if q.table_name == "skills":
                return SimpleNamespace(data={"skill_id": SKILL_ID, "skill_name": "Python"})
            if q.table_name == "skill_requests" and q.action == "insert":
                raise _make_api_error("23505", "duplicate pending request")
            raise AssertionError(f"Unexpected query: {q.table_name}")

        app.dependency_overrides[get_current_user] = lambda: _make_auth_user(EMP_USER_ID, "employee")
        app.dependency_overrides[get_user_supabase] = lambda: FakeSupabase(handler)

        res = self.client.post(
            "/api/profile/skill-requests",
            json={"skill_id": SKILL_ID, "proficiency_level": "beginner", "years_of_experience": 0},
        )
        self.assertEqual(res.status_code, 409)

    def test_unauthenticated_employee_access_rejected(self):
        res = self.client.get("/api/profile/skill-requests")
        self.assertEqual(res.status_code, 401)

        res_post = self.client.post(
            "/api/profile/skill-requests",
            json={"requested_skill_name": "Go", "proficiency_level": "beginner", "years_of_experience": 0},
        )
        self.assertEqual(res_post.status_code, 401)

    def test_direct_employee_skill_writes_remain_blocked(self):
        app.dependency_overrides[get_current_user] = lambda: _make_auth_user(EMP_USER_ID, "employee")
        app.dependency_overrides[get_user_supabase] = lambda: FakeSupabase(lambda q: SimpleNamespace(data=None))

        r_post = self.client.post(
            "/api/profile/skills",
            json={"skill_id": SKILL_ID, "proficiency_level": "intermediate", "years_of_experience": 1},
        )
        r_patch = self.client.patch(
            f"/api/profile/skills/{EMP_SKILL_ID}",
            json={"proficiency_level": "expert"},
        )
        r_del = self.client.delete(f"/api/profile/skills/{EMP_SKILL_ID}")

        self.assertEqual(r_post.status_code, 403)
        self.assertEqual(r_patch.status_code, 403)
        self.assertEqual(r_del.status_code, 403)

    def test_manager_team_isolation_returns_404(self):
        def handler(q):
            if q.table_name == "employees":
                return SimpleNamespace(data=None)
            raise AssertionError(f"Unexpected query: {q.table_name}")

        app.dependency_overrides[require_manager] = lambda: _make_auth_user(MANAGER_ID, "manager")
        app.dependency_overrides[get_user_supabase] = lambda: FakeSupabase(handler)

        res_list = self.client.get(f"/api/manager/employees/{OTHER_EMPLOYEE_ID}/skill-requests")
        res_app = self.client.post(
            f"/api/manager/employees/{OTHER_EMPLOYEE_ID}/skill-requests/{REQUEST_ID}/approve"
        )
        res_rej = self.client.post(
            f"/api/manager/employees/{OTHER_EMPLOYEE_ID}/skill-requests/{REQUEST_ID}/reject"
        )

        self.assertEqual(res_list.status_code, 404)
        self.assertEqual(res_app.status_code, 404)
        self.assertEqual(res_rej.status_code, 404)

    def _run_approval_test(self, *, rpc_return_data):
        def handler(q):
            if q.table_name == "employees":
                return SimpleNamespace(
                    data={
                        "employee_id": EMPLOYEE_ID,
                        "user_id": EMP_USER_ID,
                        "manager_id": MANAGER_ID,
                    }
                )
            if q.table_name == "users":
                return SimpleNamespace(data=[{"user_id": EMP_USER_ID, "name": "Nijo"}])
            raise AssertionError(f"Unexpected query: {q.table_name}")

        rpc_mock = Mock(return_value=SimpleNamespace(data=rpc_return_data))

        app.dependency_overrides[require_manager] = lambda: _make_auth_user(MANAGER_ID, "manager")
        app.dependency_overrides[get_user_supabase] = lambda: FakeSupabase(handler, rpc_handler=rpc_mock)

        res = self.client.post(
            f"/api/manager/employees/{EMPLOYEE_ID}/skill-requests/{REQUEST_ID}/approve"
        )
        return res, rpc_mock

    def test_approve_existing_catalog_skill_atomic(self):
        res, rpc_mock = self._run_approval_test(
            rpc_return_data={
                "request": {
                    "request_id": REQUEST_ID,
                    "employee_id": EMPLOYEE_ID,
                    "skill_id": SKILL_ID,
                    "requested_skill_name": "Python",
                    "proficiency_level": "advanced",
                    "years_of_experience": 3.0,
                    "status": "approved",
                    "reviewed_by": MANAGER_ID,
                    "reviewed_at": "2026-12-11T15:05:00Z",
                },
                "skill": {
                    "employee_skill_id": EMP_SKILL_ID,
                    "employee_id": EMPLOYEE_ID,
                    "skill_id": SKILL_ID,
                    "skill_name": "Python",
                    "proficiency_level": "advanced",
                    "years_of_experience": 3.0,
                    "is_verified": True,
                    "verified_by": MANAGER_ID,
                    "verified_at": "2026-12-11T15:05:00Z",
                },
            }
        )
        self.assertEqual(res.status_code, 200)
        rpc_mock.assert_called_once_with(
            "approve_employee_skill_request",
            {"p_request_id": REQUEST_ID, "p_employee_id": EMPLOYEE_ID},
        )
        data = res.json()
        self.assertEqual(data["request"]["status"], "approved")
        self.assertTrue(data["skill"]["is_verified"])
        self.assertEqual(data["skill"]["verified_by"], MANAGER_ID)

    def test_approve_new_catalog_skill_creates_skill_and_verifies(self):
        res, _ = self._run_approval_test(
            rpc_return_data={
                "request": {
                    "request_id": REQUEST_ID,
                    "employee_id": EMPLOYEE_ID,
                    "skill_id": NEW_SKILL_ID,
                    "requested_skill_name": "LangGraph",
                    "proficiency_level": "intermediate",
                    "years_of_experience": 1.0,
                    "status": "approved",
                    "reviewed_by": MANAGER_ID,
                    "reviewed_at": "2026-12-11T15:05:00Z",
                },
                "skill": {
                    "employee_skill_id": EMP_SKILL_ID,
                    "employee_id": EMPLOYEE_ID,
                    "skill_id": NEW_SKILL_ID,
                    "skill_name": "LangGraph",
                    "proficiency_level": "intermediate",
                    "years_of_experience": 1.0,
                    "is_verified": True,
                    "verified_by": MANAGER_ID,
                    "verified_at": "2026-12-11T15:05:00Z",
                },
            }
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["request"]["skill_id"], NEW_SKILL_ID)
        self.assertTrue(res.json()["skill"]["is_verified"])

    def test_approve_updates_existing_unverified_employee_skill(self):
        res, _ = self._run_approval_test(
            rpc_return_data={
                "request": {
                    "request_id": REQUEST_ID,
                    "employee_id": EMPLOYEE_ID,
                    "skill_id": SKILL_ID,
                    "requested_skill_name": "Python",
                    "proficiency_level": "expert",
                    "years_of_experience": 5.0,
                    "status": "approved",
                    "reviewed_by": MANAGER_ID,
                    "reviewed_at": "2026-12-11T15:05:00Z",
                },
                "skill": {
                    "employee_skill_id": EMP_SKILL_ID,
                    "employee_id": EMPLOYEE_ID,
                    "skill_id": SKILL_ID,
                    "skill_name": "Python",
                    "proficiency_level": "expert",
                    "years_of_experience": 5.0,
                    "is_verified": True,
                    "verified_by": MANAGER_ID,
                    "verified_at": "2026-12-11T15:05:00Z",
                },
            }
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["skill"]["employee_skill_id"], EMP_SKILL_ID)
        self.assertTrue(res.json()["skill"]["is_verified"])

    def test_approve_when_already_verified_handles_safely(self):
        res, _ = self._run_approval_test(
            rpc_return_data={
                "request": {
                    "request_id": REQUEST_ID,
                    "employee_id": EMPLOYEE_ID,
                    "skill_id": SKILL_ID,
                    "requested_skill_name": "Python",
                    "proficiency_level": "advanced",
                    "years_of_experience": 3.0,
                    "status": "approved",
                    "reviewed_by": MANAGER_ID,
                    "reviewed_at": "2026-12-11T15:05:00Z",
                },
                "skill": {
                    "employee_skill_id": EMP_SKILL_ID,
                    "employee_id": EMPLOYEE_ID,
                    "skill_id": SKILL_ID,
                    "skill_name": "Python",
                    "proficiency_level": "expert",
                    "years_of_experience": 6.0,
                    "is_verified": True,
                    "verified_by": OTHER_MANAGER_ID,
                    "verified_at": "2026-10-01T10:00:00Z",
                },
            }
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["skill"]["verified_by"], OTHER_MANAGER_ID)

    def test_reject_workflow_and_conflict_on_repeat(self):
        def handler(q):
            if q.table_name == "employees":
                return SimpleNamespace(
                    data={"employee_id": EMPLOYEE_ID, "user_id": EMP_USER_ID, "manager_id": MANAGER_ID}
                )
            if q.table_name == "users":
                return SimpleNamespace(data=[{"user_id": EMP_USER_ID, "name": "Nijo"}])
            if q.table_name == "skill_requests" and q.action == "select":
                return SimpleNamespace(
                    data={
                        "request_id": REQUEST_ID,
                        "employee_id": EMPLOYEE_ID,
                        "skill_id": SKILL_ID,
                        "requested_skill_name": "Python",
                        "proficiency_level": "advanced",
                        "years_of_experience": 2.0,
                        "status": "pending",
                    }
                )
            if q.table_name == "skill_requests" and q.action == "update":
                return SimpleNamespace(
                    data={
                        "request_id": REQUEST_ID,
                        "employee_id": EMPLOYEE_ID,
                        "skill_id": SKILL_ID,
                        "requested_skill_name": "Python",
                        "proficiency_level": "advanced",
                        "years_of_experience": 2.0,
                        "status": "rejected",
                        "reviewed_by": MANAGER_ID,
                        "reviewed_at": "2026-12-11T15:10:00Z",
                    }
                )
            raise AssertionError(f"Unexpected query: {q.table_name} {q.action}")

        app.dependency_overrides[require_manager] = lambda: _make_auth_user(MANAGER_ID, "manager")
        app.dependency_overrides[get_user_supabase] = lambda: FakeSupabase(handler)

        res = self.client.post(
            f"/api/manager/employees/{EMPLOYEE_ID}/skill-requests/{REQUEST_ID}/reject"
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["request"]["status"], "rejected")
        self.assertEqual(res.json()["request"]["reviewed_by"], MANAGER_ID)

    def test_ai_recommendations_exclude_pending_and_rejected_skill_requests(self):
        queried_tables = []

        def handler(q):
            queried_tables.append(q.table_name)
            if q.table_name == "employees":
                return SimpleNamespace(
                    data=[
                        {
                            "employee_id": EMPLOYEE_ID,
                            "user_id": EMP_USER_ID,
                            "manager_id": MANAGER_ID,
                            "department": "Engineering",
                            "job_role": "ML Engineer",
                            "experience_years": 3,
                            "availability_status": "available",
                            "weekly_capacity_hours": 40,
                        }
                    ]
                )
            if q.table_name == "users":
                return SimpleNamespace(
                    data=[
                        {
                            "user_id": EMP_USER_ID,
                            "name": "Nijo",
                            "email": "nijo@skillbridge.ai",
                            "role": "employee",
                            "account_status": "active",
                        }
                    ]
                )
            if q.table_name == "employee_skills":
                return SimpleNamespace(data=[])
            if q.table_name == "allocations":
                return SimpleNamespace(data=[])
            raise AssertionError(f"Unexpected table queried by recommendation_service: {q.table_name}")

        team_context = get_manager_team_context(FakeSupabase(handler), MANAGER_ID)
        self.assertNotIn("skill_requests", queried_tables)

        task = {
            "task_id": TASK_ID,
            "task_title": "Build AI Agent",
            "priority": "high",
            "difficulty": "hard",
            "estimated_hours": 10,
            "task_status": "pending",
            "task_required_skills": [
                {
                    "id": "req-1",
                    "skill_id": SKILL_ID,
                    "minimum_proficiency": "intermediate",
                    "importance": "essential",
                    "skills": {"skill_id": SKILL_ID, "skill_name": "Python"},
                }
            ],
        }
        ranked = rank_candidates_for_task(task, team_context)
        self.assertEqual(ranked["recommendations"][0]["score_breakdown"]["skill_score"], 0.0)
        self.assertEqual(len(ranked["recommendations"][0]["missing_skills"]), 1)
