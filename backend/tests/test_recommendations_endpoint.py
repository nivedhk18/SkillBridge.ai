import unittest
from types import SimpleNamespace
from unittest.mock import patch

from fastapi.testclient import TestClient
from postgrest.exceptions import APIError

from app.core.auth import AuthenticatedUser, get_current_user, require_manager
from app.db.user_supabase import get_user_supabase
from app.main import app
from app.schemas.recommendations import (
    ManagerTasksResponse,
    TaskRecommendationsResponse,
)

TASK_ID = "11111111-1111-1111-1111-111111111111"
MANAGER_ID = "cbf40843-6b88-4221-991b-22954744b812"


class ReadOnlyFakeQuery:
    def __init__(self, handler, table_name):
        self.handler = handler
        self.table_name = table_name
        self.select_cols = None
        self.filters = []
        self.is_maybe_single = False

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
        self.is_maybe_single = True
        return self

    def insert(self, *args, **kwargs):
        raise AssertionError("Read-only endpoint must never call insert()")

    def update(self, *args, **kwargs):
        raise AssertionError("Read-only endpoint must never call update()")

    def delete(self, *args, **kwargs):
        raise AssertionError("Read-only endpoint must never call delete()")

    def upsert(self, *args, **kwargs):
        raise AssertionError("Read-only endpoint must never call upsert()")

    def execute(self):
        return self.handler(self)


class ReadOnlyFakeClient:
    def __init__(self, handler):
        self.handler = handler

    def table(self, table_name):
        return ReadOnlyFakeQuery(self.handler, table_name)


class RecommendationsEndpointTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        app.dependency_overrides.clear()

    def tearDown(self):
        app.dependency_overrides.clear()

    def test_missing_authorization_returns_401(self):
        for suffix in ["recommendation-context", "recommendations"]:
            res = self.client.get(f"/api/manager/tasks/{TASK_ID}/{suffix}")
            self.assertEqual(res.status_code, 401)

    def test_employee_role_rejected_with_403(self):
        employee_user = AuthenticatedUser(
            id="emp-user-1",
            email="emp@example.com",
            profile={
                "user_id": "emp-user-1",
                "name": "Emp",
                "email": "emp@example.com",
                "role": "employee",
                "account_status": "active",
            },
        )
        app.dependency_overrides[get_current_user] = lambda: employee_user

        res = self.client.get(
            f"/api/manager/tasks/{TASK_ID}/recommendations",
            headers={"Authorization": "Bearer fake-token"},
        )
        self.assertEqual(res.status_code, 403)
        self.assertEqual(res.json()["detail"], "Manager access required")

    def test_inactive_manager_rejected_with_403(self):
        fake_auth = SimpleNamespace(
            user=SimpleNamespace(id=MANAGER_ID, email="mgr@example.com")
        )

        def inactive_profile_handler(q):
            self.assertEqual(q.table_name, "users")
            return SimpleNamespace(
                data={
                    "user_id": MANAGER_ID,
                    "name": "Manager",
                    "email": "mgr@example.com",
                    "role": "manager",
                    "account_status": "inactive",
                }
            )

        with patch("app.core.auth.supabase.auth.get_user", return_value=fake_auth), \
             patch(
                 "app.core.auth.create_user_supabase_client",
                 return_value=ReadOnlyFakeClient(inactive_profile_handler),
             ):
            res = self.client.get(
                f"/api/manager/tasks/{TASK_ID}/recommendations",
                headers={"Authorization": "Bearer fake-token"},
            )
        self.assertEqual(res.status_code, 403)
        self.assertEqual(res.json()["detail"], "User account is inactive")

    def test_task_not_found_or_not_owned_returns_404(self):
        manager = AuthenticatedUser(
            id=MANAGER_ID,
            email="mgr@example.com",
            profile={"user_id": MANAGER_ID, "role": "manager", "account_status": "active"},
        )
        app.dependency_overrides[require_manager] = lambda: manager

        def missing_task_handler(q):
            self.assertEqual(q.table_name, "tasks")
            self.assertIn(("eq", "task_id", TASK_ID), q.filters)
            self.assertIn(("eq", "created_by", MANAGER_ID), q.filters)
            return None  # simulates postgrest 2.34.1 maybe_single() 0 rows

        app.dependency_overrides[get_user_supabase] = lambda: ReadOnlyFakeClient(missing_task_handler)

        for suffix in ["recommendation-context", "recommendations"]:
            res = self.client.get(f"/api/manager/tasks/{TASK_ID}/{suffix}")
            self.assertEqual(res.status_code, 404)
            self.assertEqual(res.json()["detail"], "Task not found")

    def test_permission_denied_surfaces_as_403(self):
        manager = AuthenticatedUser(
            id=MANAGER_ID,
            email="mgr@example.com",
            profile={"user_id": MANAGER_ID, "role": "manager", "account_status": "active"},
        )
        app.dependency_overrides[require_manager] = lambda: manager

        def denied_handler(q):
            raise APIError({"message": "permission denied", "code": "42501", "hint": None, "details": None})

        app.dependency_overrides[get_user_supabase] = lambda: ReadOnlyFakeClient(denied_handler)

        res = self.client.get(f"/api/manager/tasks/{TASK_ID}/recommendations")
        self.assertEqual(res.status_code, 403)

    def test_successful_recommendations_and_context_endpoints(self):
        manager = AuthenticatedUser(
            id=MANAGER_ID,
            email="mgr@example.com",
            profile={"user_id": MANAGER_ID, "role": "manager", "account_status": "active"},
        )
        app.dependency_overrides[require_manager] = lambda: manager

        task_row = {
            "task_id": TASK_ID,
            "task_title": "Design AI Pipeline",
            "description": "Build recommendation scoring service",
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

        def full_handler(q):
            if q.table_name == "tasks":
                self.assertIn(("eq", "created_by", MANAGER_ID), q.filters)
                return SimpleNamespace(data=task_row)
            if q.table_name == "employees":
                self.assertIn(("eq", "manager_id", MANAGER_ID), q.filters)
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
                            "job_role": "Junior Engineer",
                            "experience_years": 1,
                            "availability_status": "unavailable",
                            "weekly_capacity_hours": 40,
                        },
                    ]
                )
            if q.table_name == "users":
                return SimpleNamespace(
                    data=[
                        {"user_id": "usr-1", "name": "Alice", "email": "alice@example.com", "role": "employee", "account_status": "active"},
                        {"user_id": "usr-2", "name": "Bob", "email": "bob@example.com", "role": "employee", "account_status": "active"},
                    ]
                )
            if q.table_name == "employee_skills":
                return SimpleNamespace(
                    data=[
                        {
                            "employee_skill_id": "es-1",
                            "employee_id": "emp-1",
                            "skill_id": "sk-python",
                            "proficiency_level": "advanced",
                            "is_verified": True,
                            "years_of_experience": 3.5,
                            "skills": {"skill_id": "sk-python", "skill_name": "Python", "category": "Backend", "description": "Python programming"},
                        },
                        {
                            "employee_skill_id": "es-2",
                            "employee_id": "emp-2",
                            "skill_id": "sk-python",
                            "proficiency_level": "expert",
                            "is_verified": False,
                            "years_of_experience": 5.0,
                            "skills": {"skill_id": "sk-python", "skill_name": "Python", "category": "Backend", "description": "Python programming"},
                        },
                    ]
                )
            if q.table_name == "allocations":
                return SimpleNamespace(data=[])
            raise AssertionError(f"Unexpected table: {q.table_name}")

        app.dependency_overrides[get_user_supabase] = lambda: ReadOnlyFakeClient(full_handler)

        # Existing context endpoint preserves exact shape
        ctx_res = self.client.get(f"/api/manager/tasks/{TASK_ID}/recommendation-context")
        self.assertEqual(ctx_res.status_code, 200)
        self.assertEqual(ctx_res.json(), {"task": task_row})

        # New read-only recommendations endpoint
        rec_res = self.client.get(f"/api/manager/tasks/{TASK_ID}/recommendations")
        self.assertEqual(rec_res.status_code, 200)
        parsed = TaskRecommendationsResponse.model_validate(rec_res.json())
        self.assertEqual(parsed.task.task_id, TASK_ID)
        self.assertEqual(parsed.task.task_title, "Design AI Pipeline")
        self.assertEqual(len(parsed.recommendations), 2)
        self.assertEqual(parsed.recommendations[0].employee_id, "emp-1")
        self.assertEqual(parsed.recommendations[0].fit_status, "strong_fit")
        self.assertEqual(parsed.recommendations[0].rank, 1)
        self.assertEqual(parsed.recommendations[1].employee_id, "emp-2")
        self.assertEqual(parsed.recommendations[1].fit_status, "ineligible")
        self.assertEqual(parsed.recommendations[1].rank, 2)
        self.assertEqual(parsed.recommendations[1].unverified_skills[0].skill_id, "sk-python")
        self.assertEqual(parsed.recommendations[1].matched_skills, [])

    def test_list_manager_tasks_requires_auth(self):
        res = self.client.get("/api/manager/tasks")
        self.assertEqual(res.status_code, 401)

    def test_list_manager_tasks_rejects_employee_role(self):
        employee_user = AuthenticatedUser(
            id="emp-user-1",
            email="emp@example.com",
            profile={
                "user_id": "emp-user-1",
                "name": "Emp",
                "email": "emp@example.com",
                "role": "employee",
                "account_status": "active",
            },
        )
        app.dependency_overrides[get_current_user] = lambda: employee_user

        res = self.client.get(
            "/api/manager/tasks",
            headers={"Authorization": "Bearer fake-token"},
        )
        self.assertEqual(res.status_code, 403)
        self.assertEqual(res.json()["detail"], "Manager access required")

    def test_list_manager_tasks_returns_empty_list(self):
        manager = AuthenticatedUser(
            id=MANAGER_ID,
            email="mgr@example.com",
            profile={"user_id": MANAGER_ID, "role": "manager", "account_status": "active"},
        )
        app.dependency_overrides[require_manager] = lambda: manager

        def empty_tasks_handler(q):
            self.assertEqual(q.table_name, "tasks")
            self.assertIn(("eq", "created_by", MANAGER_ID), q.filters)
            return SimpleNamespace(data=[])

        app.dependency_overrides[get_user_supabase] = lambda: ReadOnlyFakeClient(empty_tasks_handler)

        res = self.client.get("/api/manager/tasks")
        self.assertEqual(res.status_code, 200)
        parsed = ManagerTasksResponse.model_validate(res.json())
        self.assertEqual(parsed.tasks, [])

    def test_list_manager_tasks_permission_denied_surfaces_as_403(self):
        manager = AuthenticatedUser(
            id=MANAGER_ID,
            email="mgr@example.com",
            profile={"user_id": MANAGER_ID, "role": "manager", "account_status": "active"},
        )
        app.dependency_overrides[require_manager] = lambda: manager

        def denied_handler(q):
            raise APIError({"message": "permission denied", "code": "42501", "hint": None, "details": None})

        app.dependency_overrides[get_user_supabase] = lambda: ReadOnlyFakeClient(denied_handler)

        res = self.client.get("/api/manager/tasks")
        self.assertEqual(res.status_code, 403)

    def test_list_manager_tasks_returns_manager_owned_tasks(self):
        manager = AuthenticatedUser(
            id=MANAGER_ID,
            email="mgr@example.com",
            profile={"user_id": MANAGER_ID, "role": "manager", "account_status": "active"},
        )
        app.dependency_overrides[require_manager] = lambda: manager

        expected_tasks = [
            {
                "task_id": TASK_ID,
                "task_title": "Design AI Pipeline",
                "priority": "high",
                "difficulty": "medium",
                "estimated_hours": 16,
                "deadline": "2026-12-25T00:00:00Z",
                "task_status": "pending",
            },
            {
                "task_id": "22222222-2222-2222-2222-222222222222",
                "task_title": "API Integration Audit",
                "priority": "medium",
                "difficulty": "hard",
                "estimated_hours": 12.5,
                "deadline": "2026-12-30T00:00:00Z",
                "task_status": "assigned",
            },
        ]

        def tasks_handler(q):
            self.assertEqual(q.table_name, "tasks")
            self.assertIn(("eq", "created_by", MANAGER_ID), q.filters)
            self.assertIn("task_id", q.select_cols)
            self.assertIn("task_title", q.select_cols)
            return SimpleNamespace(data=expected_tasks)

        app.dependency_overrides[get_user_supabase] = lambda: ReadOnlyFakeClient(tasks_handler)

        res = self.client.get("/api/manager/tasks")
        self.assertEqual(res.status_code, 200)
        parsed = ManagerTasksResponse.model_validate(res.json())
        self.assertEqual(len(parsed.tasks), 2)
        self.assertEqual(parsed.tasks[0].task_id, TASK_ID)
        self.assertEqual(parsed.tasks[0].task_title, "Design AI Pipeline")
        self.assertEqual(parsed.tasks[1].estimated_hours, 12.5)


if __name__ == "__main__":
    unittest.main()
