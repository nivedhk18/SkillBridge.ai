import unittest
from types import SimpleNamespace
from unittest.mock import patch

from fastapi.testclient import TestClient
from postgrest.exceptions import APIError

from app.core.auth import AuthenticatedUser, get_current_user, require_manager
from app.db.user_supabase import get_user_supabase
from app.main import app
from app.schemas.allocations import TaskAllocationResponse

TASK_ID = "11111111-1111-1111-1111-111111111111"
EMPLOYEE_ID = "22222222-2222-2222-2222-222222222222"
USER_ID = "33333333-3333-3333-3333-333333333333"
MANAGER_ID = "cbf40843-6b88-4221-991b-22954744b812"
OTHER_MANAGER_ID = "99999999-9999-9999-9999-999999999999"
ALLOCATION_ID = "44444444-4444-4444-4444-444444444444"


class FakeQuery:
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

    def maybe_single(self):
        self.is_maybe_single = True
        return self

    def execute(self):
        return self.handler(self)


class FakeRPCQuery:
    def __init__(self, rpc_handler, fn_name, params):
        self.rpc_handler = rpc_handler
        self.fn_name = fn_name
        self.params = params

    def execute(self):
        return self.rpc_handler(self.fn_name, self.params)


class FakeAllocationClient:
    def __init__(self, table_handler, rpc_handler=None):
        self.table_handler = table_handler
        self.rpc_handler = rpc_handler

    def table(self, table_name):
        return FakeQuery(self.table_handler, table_name)

    def rpc(self, fn_name, params=None):
        if self.rpc_handler is None:
            raise AssertionError(f"Unexpected RPC call: {fn_name}")
        return FakeRPCQuery(self.rpc_handler, fn_name, params or {})


def _default_table_handler(
    *,
    task_status="pending",
    task_owner=MANAGER_ID,
    task_missing=False,
    employee_manager=MANAGER_ID,
    employee_missing=False,
    availability_status="available",
    account_status="active",
    existing_active_allocation=False,
):
    def handler(q):
        if q.table_name == "tasks":
            if task_missing:
                return None
            return SimpleNamespace(
                data={
                    "task_id": TASK_ID,
                    "task_status": task_status,
                    "created_by": task_owner,
                }
            )
        if q.table_name == "employees":
            if employee_missing:
                return None
            return SimpleNamespace(
                data={
                    "employee_id": EMPLOYEE_ID,
                    "user_id": USER_ID,
                    "manager_id": employee_manager,
                    "availability_status": availability_status,
                }
            )
        if q.table_name == "users":
            return SimpleNamespace(
                data={
                    "user_id": USER_ID,
                    "account_status": account_status,
                }
            )
        if q.table_name == "allocations":
            if existing_active_allocation:
                return SimpleNamespace(data={"allocation_id": ALLOCATION_ID})
            return None
        raise AssertionError(f"Unexpected table query: {q.table_name}")

    return handler


class AllocationsEndpointTests(unittest.TestCase):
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

    def test_successful_allocation_transitions_pending_task_to_assigned(self):
        app.dependency_overrides[require_manager] = lambda: self.manager
        recorded_rpc = []

        def rpc_handler(fn_name, params):
            recorded_rpc.append((fn_name, params))
            return SimpleNamespace(
                data={
                    "allocation": {
                        "allocation_id": ALLOCATION_ID,
                        "task_id": params["p_task_id"],
                        "employee_id": params["p_employee_id"],
                        "assigned_by": MANAGER_ID,
                        "assigned_at": "2026-12-10T11:00:00Z",
                        "allocation_status": "active",
                    },
                    "task_status": "assigned",
                    "task_status_updated": True,
                }
            )

        app.dependency_overrides[get_user_supabase] = lambda: FakeAllocationClient(
            _default_table_handler(task_status="pending", availability_status="available"),
            rpc_handler=rpc_handler,
        )

        res = self.client.post(
            f"/api/manager/tasks/{TASK_ID}/allocations",
            json={"employee_id": EMPLOYEE_ID},
        )
        self.assertEqual(res.status_code, 201)
        parsed = TaskAllocationResponse.model_validate(res.json())
        self.assertEqual(parsed.allocation.allocation_status, "active")
        self.assertEqual(parsed.allocation.assigned_by, MANAGER_ID)
        self.assertEqual(parsed.task_status, "assigned")
        self.assertTrue(parsed.task_status_updated)
        self.assertEqual(
            recorded_rpc,
            [("create_task_allocation", {"p_task_id": TASK_ID, "p_employee_id": EMPLOYEE_ID})],
        )

    def test_busy_employee_allowed_and_in_progress_task_status_not_overwritten(self):
        app.dependency_overrides[require_manager] = lambda: self.manager

        def rpc_handler(fn_name, params):
            return SimpleNamespace(
                data={
                    "allocation": {
                        "allocation_id": ALLOCATION_ID,
                        "task_id": TASK_ID,
                        "employee_id": EMPLOYEE_ID,
                        "assigned_by": MANAGER_ID,
                        "assigned_at": "2026-12-10T11:00:00Z",
                        "allocation_status": "active",
                    },
                    "task_status": "in_progress",
                    "task_status_updated": False,
                }
            )

        app.dependency_overrides[get_user_supabase] = lambda: FakeAllocationClient(
            _default_table_handler(task_status="in_progress", availability_status="busy"),
            rpc_handler=rpc_handler,
        )

        res = self.client.post(
            f"/api/manager/tasks/{TASK_ID}/allocations",
            json={"employee_id": EMPLOYEE_ID},
        )
        self.assertEqual(res.status_code, 201)
        parsed = TaskAllocationResponse.model_validate(res.json())
        self.assertEqual(parsed.task_status, "in_progress")
        self.assertFalse(parsed.task_status_updated)

    def test_non_manager_and_missing_auth_denied(self):
        res_unauth = self.client.post(
            f"/api/manager/tasks/{TASK_ID}/allocations",
            json={"employee_id": EMPLOYEE_ID},
        )
        self.assertEqual(res_unauth.status_code, 401)

        employee_user = AuthenticatedUser(
            id=USER_ID,
            email="emp@example.com",
            profile={"user_id": USER_ID, "role": "employee", "account_status": "active"},
        )
        app.dependency_overrides[get_current_user] = lambda: employee_user

        res_emp = self.client.post(
            f"/api/manager/tasks/{TASK_ID}/allocations",
            json={"employee_id": EMPLOYEE_ID},
            headers={"Authorization": "Bearer fake-token"},
        )
        self.assertEqual(res_emp.status_code, 403)
        self.assertEqual(res_emp.json()["detail"], "Manager access required")

        app.dependency_overrides.clear()
        fake_auth = SimpleNamespace(
            user=SimpleNamespace(id=MANAGER_ID, email="mgr@example.com")
        )

        def inactive_profile_handler(q):
            return SimpleNamespace(
                data={
                    "user_id": MANAGER_ID,
                    "name": "Manager",
                    "email": "mgr@example.com",
                    "role": "manager",
                    "account_status": "inactive",
                }
            )

        with patch("app.core.auth.supabase.auth.get_user", return_value=fake_auth), patch(
            "app.core.auth.create_user_supabase_client",
            return_value=FakeAllocationClient(inactive_profile_handler),
        ):
            res_inactive = self.client.post(
                f"/api/manager/tasks/{TASK_ID}/allocations",
                json={"employee_id": EMPLOYEE_ID},
                headers={"Authorization": "Bearer fake-token"},
            )
        self.assertEqual(res_inactive.status_code, 403)

    def test_other_managers_task_rejected(self):
        app.dependency_overrides[require_manager] = lambda: self.manager

        # Case A: RLS hides another manager's task -> 404
        app.dependency_overrides[get_user_supabase] = lambda: FakeAllocationClient(
            _default_table_handler(task_missing=True)
        )
        res_hidden = self.client.post(
            f"/api/manager/tasks/{TASK_ID}/allocations",
            json={"employee_id": EMPLOYEE_ID},
        )
        self.assertEqual(res_hidden.status_code, 404)

        # Case B: Task visible but owned by different manager -> 403
        app.dependency_overrides[get_user_supabase] = lambda: FakeAllocationClient(
            _default_table_handler(task_owner=OTHER_MANAGER_ID)
        )
        res_other = self.client.post(
            f"/api/manager/tasks/{TASK_ID}/allocations",
            json={"employee_id": EMPLOYEE_ID},
        )
        self.assertEqual(res_other.status_code, 403)

    def test_employee_outside_managers_team_rejected(self):
        app.dependency_overrides[require_manager] = lambda: self.manager

        app.dependency_overrides[get_user_supabase] = lambda: FakeAllocationClient(
            _default_table_handler(employee_missing=True)
        )
        res_missing = self.client.post(
            f"/api/manager/tasks/{TASK_ID}/allocations",
            json={"employee_id": EMPLOYEE_ID},
        )
        self.assertEqual(res_missing.status_code, 404)

        app.dependency_overrides[get_user_supabase] = lambda: FakeAllocationClient(
            _default_table_handler(employee_manager=OTHER_MANAGER_ID)
        )
        res_outside = self.client.post(
            f"/api/manager/tasks/{TASK_ID}/allocations",
            json={"employee_id": EMPLOYEE_ID},
        )
        self.assertEqual(res_outside.status_code, 403)

    def test_inactive_employee_rejected(self):
        app.dependency_overrides[require_manager] = lambda: self.manager
        app.dependency_overrides[get_user_supabase] = lambda: FakeAllocationClient(
            _default_table_handler(account_status="inactive")
        )

        res = self.client.post(
            f"/api/manager/tasks/{TASK_ID}/allocations",
            json={"employee_id": EMPLOYEE_ID},
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("Inactive employee", res.json()["detail"])

    def test_unavailable_employee_rejected(self):
        app.dependency_overrides[require_manager] = lambda: self.manager
        app.dependency_overrides[get_user_supabase] = lambda: FakeAllocationClient(
            _default_table_handler(availability_status="unavailable")
        )

        res = self.client.post(
            f"/api/manager/tasks/{TASK_ID}/allocations",
            json={"employee_id": EMPLOYEE_ID},
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("Unavailable employee", res.json()["detail"])

    def test_duplicate_active_allocation_rejected_precheck_and_db_unique_index(self):
        app.dependency_overrides[require_manager] = lambda: self.manager

        # Case A: Pre-check detects active allocation -> 409
        app.dependency_overrides[get_user_supabase] = lambda: FakeAllocationClient(
            _default_table_handler(existing_active_allocation=True)
        )
        res_precheck = self.client.post(
            f"/api/manager/tasks/{TASK_ID}/allocations",
            json={"employee_id": EMPLOYEE_ID},
        )
        self.assertEqual(res_precheck.status_code, 409)

        # Case B: Race condition hits Postgres uq_active_task_employee (23505) -> 409
        def duplicate_rpc(fn_name, params):
            raise APIError(
                {
                    "message": "duplicate key value violates unique constraint uq_active_task_employee",
                    "code": "23505",
                    "hint": None,
                    "details": None,
                }
            )

        app.dependency_overrides[get_user_supabase] = lambda: FakeAllocationClient(
            _default_table_handler(existing_active_allocation=False),
            rpc_handler=duplicate_rpc,
        )
        res_race = self.client.post(
            f"/api/manager/tasks/{TASK_ID}/allocations",
            json={"employee_id": EMPLOYEE_ID},
        )
        self.assertEqual(res_race.status_code, 409)
        self.assertNotIn("uq_active_task_employee", res_race.json()["detail"])

    def test_completed_or_cancelled_task_rejected(self):
        app.dependency_overrides[require_manager] = lambda: self.manager

        for blocked_status in ("completed", "cancelled"):
            app.dependency_overrides[get_user_supabase] = lambda status=blocked_status: FakeAllocationClient(
                _default_table_handler(task_status=status)
            )
            res = self.client.post(
                f"/api/manager/tasks/{TASK_ID}/allocations",
                json={"employee_id": EMPLOYEE_ID},
            )
            self.assertEqual(res.status_code, 400)
            self.assertIn(blocked_status, res.json()["detail"])

    def test_database_and_rls_errors_handled_without_leaking_internals(self):
        app.dependency_overrides[require_manager] = lambda: self.manager

        # RLS denial (42501) -> 403
        def rls_rpc(fn_name, params):
            raise APIError(
                {
                    "message": "new row violates row-level security policy for table allocations",
                    "code": "42501",
                    "hint": "secret internal hint",
                    "details": "secret internal details",
                }
            )

        app.dependency_overrides[get_user_supabase] = lambda: FakeAllocationClient(
            _default_table_handler(),
            rpc_handler=rls_rpc,
        )
        res_rls = self.client.post(
            f"/api/manager/tasks/{TASK_ID}/allocations",
            json={"employee_id": EMPLOYEE_ID},
        )
        self.assertEqual(res_rls.status_code, 403)
        self.assertNotIn("secret internal", res_rls.json()["detail"])

        # Missing RPC (PGRST202) -> 503
        def missing_rpc(fn_name, params):
            raise APIError(
                {
                    "message": "Could not find the function public.create_task_allocation in the schema cache",
                    "code": "PGRST202",
                    "hint": None,
                    "details": None,
                }
            )

        app.dependency_overrides[get_user_supabase] = lambda: FakeAllocationClient(
            _default_table_handler(),
            rpc_handler=missing_rpc,
        )
        res_missing_rpc = self.client.post(
            f"/api/manager/tasks/{TASK_ID}/allocations",
            json={"employee_id": EMPLOYEE_ID},
        )
        self.assertEqual(res_missing_rpc.status_code, 503)

        # Generic unexpected APIError -> 500 with sanitized message
        def unexpected_rpc(fn_name, params):
            raise APIError(
                {
                    "message": "internal postgres failure with table/constraint leak",
                    "code": "XX000",
                    "hint": None,
                    "details": None,
                }
            )

        app.dependency_overrides[get_user_supabase] = lambda: FakeAllocationClient(
            _default_table_handler(),
            rpc_handler=unexpected_rpc,
        )
        res_err = self.client.post(
            f"/api/manager/tasks/{TASK_ID}/allocations",
            json={"employee_id": EMPLOYEE_ID},
        )
        self.assertEqual(res_err.status_code, 500)
        self.assertNotIn("internal postgres failure", res_err.json()["detail"])

    def test_in_rpc_sqlstate_validations_and_rollback_mapped_cleanly(self):
        app.dependency_overrides[require_manager] = lambda: self.manager

        expected_mappings = [
            ("SB401", 401, "Authentication required"),
            ("SB403", 403, "You are not authorized to allocate this task"),
            ("SB404", 404, "Task not found"),
            ("SB410", 400, "Task cannot be allocated in its current status"),
            ("SB413", 403, "Employee does not belong to your managed team"),
            ("SB414", 404, "Employee not found"),
            ("SB415", 400, "Inactive employee cannot be allocated to a task"),
            ("SB416", 400, "Unavailable employee cannot be allocated to a task"),
            ("SB500", 500, "Task status transition failed; allocation rolled back"),
        ]

        for sqlstate, expected_http, expected_detail in expected_mappings:
            def raise_sqlstate(fn_name, params, code=sqlstate):
                raise APIError(
                    {
                        "message": f"internal RPC detail for {code} should not leak",
                        "code": code,
                        "hint": "internal hint",
                        "details": "internal details",
                    }
                )

            app.dependency_overrides[get_user_supabase] = lambda rpc_fn=raise_sqlstate: FakeAllocationClient(
                _default_table_handler(),
                rpc_handler=rpc_fn,
            )
            res = self.client.post(
                f"/api/manager/tasks/{TASK_ID}/allocations",
                json={"employee_id": EMPLOYEE_ID},
            )
            self.assertEqual(res.status_code, expected_http, msg=f"SQLSTATE {sqlstate}")
            self.assertEqual(res.json()["detail"], expected_detail)
            self.assertNotIn("internal RPC detail", res.json()["detail"])


if __name__ == "__main__":
    unittest.main()
