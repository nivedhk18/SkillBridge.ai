import unittest
from types import SimpleNamespace

from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, get_current_user
from app.db.user_supabase import get_user_supabase
from app.main import app
from app.services.skill_gap_service import compute_skill_gap_analysis

EMP_USER_ID = "33333333-3333-3333-3333-333333333333"
EMPLOYEE_ID = "22222222-2222-2222-2222-222222222222"
SKILL_PY = "11111111-1111-1111-1111-111111111111"
SKILL_REACT = "22222222-2222-2222-2222-222222222223"
SKILL_SQL = "33333333-3333-3333-3333-333333333334"


class FakeQuery:
    def __init__(self, handler, table_name):
        self.handler = handler
        self.table_name = table_name
        self.filters = []

    def select(self, _cols):
        return self

    def eq(self, col, val):
        self.filters.append(("eq", col, val))
        return self

    def order(self, _col, desc=False):
        return self

    def maybe_single(self):
        return self

    def execute(self):
        return self.handler(self)


class FakeSupabase:
    def __init__(self, handler):
        self.handler = handler

    def table(self, name):
        return FakeQuery(self.handler, name)


def _skill_row(skill_id: str, skill_name: str, prof: str, *, verified: bool):
    return {
        "employee_skill_id": f"es-{skill_id}",
        "skill_id": skill_id,
        "proficiency_level": prof,
        "years_of_experience": 2.0,
        "is_verified": verified,
        "skills": {"skill_id": skill_id, "skill_name": skill_name, "category": "Tech"},
    }


def _alloc_row(task_id: str, title: str, reqs: list[dict], status: str = "active"):
    return {
        "allocation_id": f"alloc-{task_id}",
        "task_id": task_id,
        "assigned_at": "2026-12-10T10:00:00Z",
        "allocation_status": status,
        "tasks": {
            "task_id": task_id,
            "task_title": title,
            "priority": "high",
            "deadline": "2026-12-20",
            "estimated_hours": 8,
            "task_status": "assigned",
            "task_required_skills": reqs,
        },
    }


def _req(skill_id: str, skill_name: str, min_prof: str, importance: str = "important"):
    return {
        "id": f"req-{skill_id}",
        "skill_id": skill_id,
        "minimum_proficiency": min_prof,
        "importance": importance,
        "skills": {"skill_id": skill_id, "skill_name": skill_name, "category": "Tech"},
    }


class TestSkillGapAnalysis(unittest.TestCase):
    def setUp(self):
        app.dependency_overrides.clear()
        self.client = TestClient(app)

    def tearDown(self):
        app.dependency_overrides.clear()

    def test_all_required_verified_skills_matched(self):
        emp_skills = [_skill_row(SKILL_PY, "Python", "expert", verified=True)]
        allocs = [_alloc_row("t1", "API Task", [_req(SKILL_PY, "Python", "advanced", "essential")])]
        res = compute_skill_gap_analysis(emp_skills, allocs)
        self.assertEqual(res["summary"]["total_required_skills"], 1)
        self.assertEqual(res["summary"]["matched_skills"], 1)
        self.assertEqual(res["summary"]["missing_skills"], 0)
        self.assertEqual(res["summary"]["proficiency_gaps"], 0)
        self.assertEqual(res["summary"]["match_percentage"], 100.0)

    def test_missing_skills_detected(self):
        res = compute_skill_gap_analysis(
            [],
            [_alloc_row("t1", "SQL Task", [_req(SKILL_SQL, "SQL", "intermediate", "essential")])],
        )
        self.assertEqual(res["summary"]["missing_skills"], 1)
        self.assertEqual(res["summary"]["match_percentage"], 0.0)
        self.assertEqual(res["skill_gaps"][0]["status"], "missing")
        self.assertFalse(res["skill_gaps"][0]["awaiting_verification"])

    def test_proficiency_gap_detected(self):
        emp_skills = [_skill_row(SKILL_PY, "Python", "beginner", verified=True)]
        allocs = [_alloc_row("t1", "ML Task", [_req(SKILL_PY, "Python", "advanced", "essential")])]
        res = compute_skill_gap_analysis(emp_skills, allocs)
        self.assertEqual(res["summary"]["proficiency_gaps"], 1)
        self.assertEqual(res["summary"]["matched_skills"], 0)
        self.assertEqual(res["skill_gaps"][0]["status"], "proficiency_gap")
        self.assertEqual(res["skill_gaps"][0]["employee_proficiency"], "beginner")
        self.assertEqual(res["skill_gaps"][0]["required_proficiency"], "advanced")

    def test_unverified_skills_excluded_and_flagged(self):
        emp_skills = [_skill_row(SKILL_REACT, "React", "expert", verified=False)]
        allocs = [_alloc_row("t1", "UI Task", [_req(SKILL_REACT, "React", "intermediate")])]
        res = compute_skill_gap_analysis(emp_skills, allocs)
        self.assertEqual(res["summary"]["matched_skills"], 0)
        self.assertEqual(res["summary"]["missing_skills"], 1)
        self.assertTrue(res["skill_gaps"][0]["awaiting_verification"])
        self.assertEqual(res["skill_gaps"][0]["unverified_proficiency"], "expert")
        self.assertEqual(len(res["unverified_skills"]), 1)

    def test_multiple_active_tasks_and_duplicate_skill_deduplication(self):
        emp_skills = [_skill_row(SKILL_PY, "Python", "intermediate", verified=True)]
        allocs = [
            _alloc_row("t1", "Task 1", [_req(SKILL_PY, "Python", "beginner", "optional")]),
            _alloc_row(
                "t2",
                "Task 2",
                [
                    _req(SKILL_PY, "Python", "advanced", "essential"),
                    _req(SKILL_SQL, "SQL", "intermediate", "important"),
                ],
            ),
            # Completed allocation should not be included in active skill gap analysis
            _alloc_row("t3", "Old Task", [_req(SKILL_REACT, "React", "expert")], status="completed"),
        ]
        res = compute_skill_gap_analysis(emp_skills, allocs)
        self.assertEqual(res["summary"]["active_task_count"], 2)
        self.assertEqual(res["summary"]["total_required_skills"], 2)
        # Task 1 sees Python matched (beginner <= intermediate), Task 2 sees Python proficiency_gap (advanced > intermediate)
        self.assertEqual(res["tasks"][0]["requirements"][0]["status"], "matched")
        self.assertEqual(res["tasks"][1]["requirements"][0]["status"], "proficiency_gap")
        # Summary uses strictest requirement for Python (advanced), so 0 matched, 1 prof gap, 1 missing
        self.assertEqual(res["summary"]["proficiency_gaps"], 1)
        self.assertEqual(res["summary"]["missing_skills"], 1)

    def test_no_active_assignments_and_zero_required_skills(self):
        res_empty = compute_skill_gap_analysis([], [])
        self.assertEqual(res_empty["summary"]["active_task_count"], 0)
        self.assertEqual(res_empty["summary"]["match_percentage"], 0.0)

        res_zero_reqs = compute_skill_gap_analysis([], [_alloc_row("t1", "Docs Task", [])])
        self.assertEqual(res_zero_reqs["summary"]["active_task_count"], 1)
        self.assertEqual(res_zero_reqs["summary"]["total_required_skills"], 0)
        self.assertEqual(res_zero_reqs["summary"]["match_percentage"], 0.0)

    def test_endpoint_isolates_authenticated_employee(self):
        observed_filters = []

        def handler(q):
            observed_filters.append((q.table_name, q.filters))
            if q.table_name == "employees":
                return SimpleNamespace(data={"employee_id": EMPLOYEE_ID})
            if q.table_name == "employee_skills":
                return SimpleNamespace(data=[_skill_row(SKILL_PY, "Python", "advanced", verified=True)])
            if q.table_name == "allocations":
                return SimpleNamespace(
                    data=[_alloc_row("t1", "Backend Task", [_req(SKILL_PY, "Python", "intermediate")])]
                )
            raise AssertionError(f"Unexpected table {q.table_name}")

        app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(
            id=EMP_USER_ID,
            email="emp@skillbridge.ai",
            profile={"user_id": EMP_USER_ID, "name": "Althaf", "role": "employee", "account_status": "active"},
        )
        app.dependency_overrides[get_user_supabase] = lambda: FakeSupabase(handler)

        res = self.client.get("/api/profile/skill-gap-analysis?employee_id=99999999-9999-9999-9999-999999999999")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["summary"]["match_percentage"], 100.0)
        # Verify employee lookup used authenticated user_id, never query param
        emp_filter = [f for tbl, f in observed_filters if tbl == "employees"][0]
        self.assertIn(("eq", "user_id", EMP_USER_ID), emp_filter)
