import unittest
from datetime import date
from types import SimpleNamespace

from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, require_manager
from app.db.user_supabase import get_user_supabase
from app.main import app
from app.services.manager_analytics_service import compute_manager_analytics

MANAGER_ID = "cbf40843-6b88-4221-991b-22954744b812"
EMP_1 = "11111111-1111-1111-1111-111111111111"
EMP_2 = "22222222-2222-2222-2222-222222222222"
USER_1 = "33333333-3333-3333-3333-333333333333"
USER_2 = "44444444-4444-4444-4444-444444444444"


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

    def in_(self, col, vals):
        self.filters.append(("in", col, list(vals)))
        return self

    def execute(self):
        return self.handler(self)


class FakeSupabase:
    def __init__(self, handler):
        self.handler = handler

    def table(self, name):
        return FakeQuery(self.handler, name)


class TestManagerAnalytics(unittest.TestCase):
    def setUp(self):
        app.dependency_overrides.clear()
        self.client = TestClient(app)

    def tearDown(self):
        app.dependency_overrides.clear()

    def test_empty_team_returns_zero_metrics(self):
        res = compute_manager_analytics(
            employees_rows=[],
            users_by_id={},
            allocation_rows=[],
            start_date=date(2026, 12, 1),
            end_date=date(2026, 12, 14),
        )
        self.assertEqual(res["summary"]["total_employees"], 0)
        self.assertEqual(res["summary"]["assigned_tasks"], 0)
        self.assertEqual(res["summary"]["completion_rate"], 0.0)
        self.assertEqual(res["employee_workload"], [])

    def test_no_allocations_and_missing_progress_not_completed(self):
        employees = [
            {"employee_id": EMP_1, "user_id": USER_1, "department": "Eng", "job_role": "Dev"},
        ]
        users = {USER_1: {"user_id": USER_1, "name": "Althaf", "account_status": "active"}}
        allocations = [
            {
                "allocation_id": "a1",
                "task_id": "t1",
                "employee_id": EMP_1,
                "assigned_at": "2026-12-10T10:00:00Z",
                "allocation_status": "active",
                "tasks": {"task_id": "t1", "task_status": "assigned"},
                "task_progress": None,
            }
        ]
        res = compute_manager_analytics(
            employees_rows=employees,
            users_by_id=users,
            allocation_rows=allocations,
            start_date=date(2026, 12, 1),
            end_date=date(2026, 12, 14),
        )
        self.assertEqual(res["summary"]["assigned_tasks"], 1)
        self.assertEqual(res["summary"]["pending_tasks"], 1)
        self.assertEqual(res["summary"]["completed_tasks"], 0)
        self.assertEqual(res["summary"]["completion_rate"], 0.0)

    def test_deduplication_multiple_allocations_and_date_filtering(self):
        employees = [
            {"employee_id": EMP_1, "user_id": USER_1, "department": "Eng", "job_role": "Dev"},
            {"employee_id": EMP_2, "user_id": USER_2, "department": None, "job_role": None},
        ]
        users = {
            USER_1: {"user_id": USER_1, "name": "Althaf", "account_status": "active"},
            USER_2: {"user_id": USER_2, "name": "string", "email": "nijo@skillbridge.ai", "account_status": "inactive"},
        }
        allocations = [
            # In range, completed
            {
                "allocation_id": "a1",
                "task_id": "t1",
                "employee_id": EMP_1,
                "assigned_at": "2026-12-05T10:00:00Z",
                "allocation_status": "completed",
                "tasks": {"task_id": "t1", "task_status": "completed"},
                "task_progress": {"progress_id": "p1", "progress_percentage": 100, "status": "completed", "updated_at": "2026-12-08T12:00:00Z"},
            },
            # Duplicate allocation_id should be ignored
            {
                "allocation_id": "a1",
                "task_id": "t1",
                "employee_id": EMP_1,
                "assigned_at": "2026-12-05T10:00:00Z",
                "allocation_status": "completed",
                "tasks": {"task_id": "t1", "task_status": "completed"},
                "task_progress": None,
            },
            # In range, overdue
            {
                "allocation_id": "a2",
                "task_id": "t2",
                "employee_id": EMP_1,
                "assigned_at": "2026-12-10T09:00:00Z",
                "allocation_status": "active",
                "tasks": {"task_id": "t2", "task_status": "in_progress"},
                "task_progress": {"progress_id": "p2", "progress_percentage": 40, "status": "overdue", "updated_at": "2026-12-12T09:00:00Z"},
            },
            # Outside range (too old) - still counts toward active_allocations snapshot only
            {
                "allocation_id": "a3",
                "task_id": "t3",
                "employee_id": EMP_2,
                "assigned_at": "2026-10-01T09:00:00Z",
                "allocation_status": "active",
                "tasks": {"task_id": "t3", "task_status": "assigned"},
                "task_progress": None,
            },
            # Null assigned_at safely skipped from ranged metrics
            {
                "allocation_id": "a4",
                "task_id": "t4",
                "employee_id": EMP_2,
                "assigned_at": None,
                "allocation_status": "active",
                "tasks": None,
                "task_progress": None,
            },
        ]

        res = compute_manager_analytics(
            employees_rows=employees,
            users_by_id=users,
            allocation_rows=allocations,
            start_date=date(2026, 12, 1),
            end_date=date(2026, 12, 14),
        )
        self.assertEqual(res["summary"]["total_employees"], 2)
        self.assertEqual(res["summary"]["active_employees"], 1)
        self.assertEqual(res["summary"]["assigned_tasks"], 2)
        self.assertEqual(res["summary"]["completed_tasks"], 1)
        self.assertEqual(res["summary"]["overdue_tasks"], 1)
        self.assertEqual(res["summary"]["completion_rate"], 50.0)
        emp2_row = next(e for e in res["employee_workload"] if e["employee_id"] == EMP_2)
        self.assertEqual(emp2_row["employee_name"], "nijo@skillbridge.ai")
        self.assertEqual(emp2_row["active_allocations"], 2)
        self.assertEqual(emp2_row["assigned_tasks"], 0)

    def test_endpoint_enforces_manager_scope_and_validates_dates(self):
        observed_emp_filters = []

        def handler(q):
            if q.table_name == "employees":
                observed_emp_filters.extend(q.filters)
                return SimpleNamespace(data=[])
            raise AssertionError(f"Unexpected table {q.table_name}")

        app.dependency_overrides[require_manager] = lambda: AuthenticatedUser(
            id=MANAGER_ID,
            email="mgr@skillbridge.ai",
            profile={"user_id": MANAGER_ID, "name": "Nivedh", "role": "manager", "account_status": "active"},
        )
        app.dependency_overrides[get_user_supabase] = lambda: FakeSupabase(handler)

        ok_res = self.client.get("/api/manager/analytics/overview?start_date=2026-12-01&end_date=2026-12-14")
        self.assertEqual(ok_res.status_code, 200)
        self.assertIn(("eq", "manager_id", MANAGER_ID), observed_emp_filters)

        bad_order = self.client.get("/api/manager/analytics/overview?start_date=2026-12-14&end_date=2026-12-01")
        self.assertEqual(bad_order.status_code, 422)

        bad_fmt = self.client.get("/api/manager/analytics/overview?start_date=not-a-date")
        self.assertEqual(bad_fmt.status_code, 422)
