import unittest
from types import SimpleNamespace
from unittest.mock import Mock

from fastapi.testclient import TestClient
from postgrest.exceptions import APIError

from app.core.auth import AuthenticatedUser, get_current_user, require_manager
from app.db.user_supabase import get_user_supabase
from app.main import app
from app.schemas.manager_employees import (
    ManagerAvailableSkillsResponse,
    ManagerEmployeeDetailResponse,
    ManagerEmployeesListResponse,
    ManagerEmployeeSkillResponse,
)

MANAGER_ID = "cbf40843-6b88-4221-991b-22954744b812"
OTHER_MANAGER_ID = "99999999-9999-9999-9999-999999999999"
EMPLOYEE_ID = "22222222-2222-2222-2222-222222222222"
OTHER_EMPLOYEE_ID = "88888888-8888-8888-8888-888888888888"
USER_ID = "33333333-3333-3333-3333-333333333333"
SKILL_ID = "55555555-5555-5555-5555-555555555555"
EMP_SKILL_ID = "66666666-6666-6666-6666-666666666666"


class FakeQuery:
    def __init__(self, handler, table_name):
        self.handler = handler
        self.table_name = table_name
        self.action = "select"
        self.select_cols = None
        self.payload = None
        self.filters = []
        self.is_single = False
        self.is_maybe_single = False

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

    def delete(self):
        self.action = "delete"
        return self

    def eq(self, col, val):
        self.filters.append(("eq", col, val))
        return self

    def in_(self, col, vals):
        self.filters.append(("in", col, list(vals)))
        return self

    def order(self, col, desc=False):
        return self

    def single(self):
        self.is_single = True
        return self

    def maybe_single(self):
        self.is_maybe_single = True
        return self

    def execute(self):
        return self.handler(self)


class FakeSupabaseClient:
    def __init__(self, handler):
        self.handler = handler

    def table(self, table_name):
        return FakeQuery(self.handler, table_name)


class ManagerEmployeesEndpointTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        app.dependency_overrides.clear()
        self.manager = AuthenticatedUser(
            id=MANAGER_ID,
            email="mgr@example.com",
            profile={"user_id": MANAGER_ID, "role": "manager", "account_status": "active"},
        )
        self.employee = AuthenticatedUser(
            id=USER_ID,
            email="emp@example.com",
            profile={"user_id": USER_ID, "role": "employee", "account_status": "active"},
        )

    def tearDown(self):
        app.dependency_overrides.clear()

    def test_catalog_creation_returns_database_identity_and_spelling(self):
        database = Mock()
        row = {"skill_id": SKILL_ID, "skill_name": "Python"}
        database.rpc.return_value.execute.return_value = SimpleNamespace(data=row)
        app.dependency_overrides[require_manager] = lambda: self.manager
        app.dependency_overrides[get_user_supabase] = lambda: database
        for name in ("Python", "python", " Python "):
            response = self.client.post("/api/manager/skills", json={"skill_name": name})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json(), row)
            database.rpc.assert_called_with("get_or_create_manager_skill", {"p_skill_name": name.strip()})

    def test_catalog_creation_validates_name_before_database_write(self):
        database = Mock()
        app.dependency_overrides[require_manager] = lambda: self.manager
        app.dependency_overrides[get_user_supabase] = lambda: database
        for body in ({}, {"skill_name": "   "}, {"skill_name": "x" * 101},
                     {"skill_name": "Python", "description": "extra"}):
            self.assertEqual(self.client.post("/api/manager/skills", json=body).status_code, 422)
        database.rpc.assert_not_called()

    def test_catalog_creation_preserves_database_denial(self):
        database = Mock()
        database.rpc.return_value.execute.side_effect = APIError(
            {"code": "42501", "message": "permission denied", "details": None, "hint": None}
        )
        app.dependency_overrides[require_manager] = lambda: self.manager
        app.dependency_overrides[get_user_supabase] = lambda: database
        self.assertEqual(self.client.post("/api/manager/skills", json={"skill_name": "SQL"}).status_code, 403)

    def test_manager_can_list_team_employees_with_skill_counts(self):
        app.dependency_overrides[require_manager] = lambda: self.manager

        def handler(q):
            if q.table_name == "employees":
                self.assertIn(("eq", "manager_id", MANAGER_ID), q.filters)
                return SimpleNamespace(
                    data=[
                        {
                            "employee_id": EMPLOYEE_ID,
                            "user_id": USER_ID,
                            "manager_id": MANAGER_ID,
                            "department": "Engineering",
                            "job_role": "Backend Engineer",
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
                            "user_id": USER_ID,
                            "name": "Irfan",
                            "email": "irfan@example.com",
                            "role": "employee",
                            "account_status": "active",
                        }
                    ]
                )
            if q.table_name == "employee_skills":
                return SimpleNamespace(
                    data=[
                        {
                            "employee_skill_id": EMP_SKILL_ID,
                            "employee_id": EMPLOYEE_ID,
                            "skill_id": SKILL_ID,
                            "proficiency_level": "advanced",
                            "years_of_experience": 3.0,
                            "is_verified": True,
                            "verified_by": MANAGER_ID,
                            "verified_at": "2026-12-10T12:00:00Z",
                            "created_at": "2026-12-10T10:00:00Z",
                            "skills": {
                                "skill_id": SKILL_ID,
                                "skill_name": "Python",
                                "category": "Backend",
                                "description": "Python language",
                            },
                        },
                        {
                            "employee_skill_id": "77777777-7777-7777-7777-777777777777",
                            "employee_id": EMPLOYEE_ID,
                            "skill_id": "sk-2",
                            "proficiency_level": "beginner",
                            "years_of_experience": 1.0,
                            "is_verified": False,
                            "verified_by": None,
                            "verified_at": None,
                            "created_at": "2026-12-10T10:05:00Z",
                            "skills": {
                                "skill_id": "sk-2",
                                "skill_name": "Docker",
                                "category": "DevOps",
                                "description": "Containers",
                            },
                        },
                    ]
                )
            raise AssertionError(f"Unexpected table: {q.table_name}")

        app.dependency_overrides[get_user_supabase] = lambda: FakeSupabaseClient(handler)

        res = self.client.get("/api/manager/employees")
        self.assertEqual(res.status_code, 200)
        parsed = ManagerEmployeesListResponse.model_validate(res.json())
        self.assertEqual(len(parsed.employees), 1)
        self.assertEqual(parsed.employees[0].name, "Irfan")
        self.assertEqual(parsed.employees[0].skill_count, 2)
        self.assertEqual(parsed.employees[0].verified_skill_count, 1)

    def test_manager_can_view_team_employee_detail_and_cannot_view_other_manager_employee(self):
        app.dependency_overrides[require_manager] = lambda: self.manager

        def team_handler(q):
            if q.table_name == "employees":
                self.assertIn(("eq", "employee_id", EMPLOYEE_ID), q.filters)
                self.assertIn(("eq", "manager_id", MANAGER_ID), q.filters)
                return SimpleNamespace(
                    data={
                        "employee_id": EMPLOYEE_ID,
                        "user_id": USER_ID,
                        "manager_id": MANAGER_ID,
                        "department": "Engineering",
                        "job_role": "Backend Engineer",
                        "experience_years": 3,
                        "availability_status": "available",
                        "weekly_capacity_hours": 40,
                    }
                )
            if q.table_name == "users":
                return SimpleNamespace(
                    data=[{"user_id": USER_ID, "name": "Irfan", "email": "irfan@example.com", "account_status": "active"}]
                )
            if q.table_name == "employee_skills":
                return SimpleNamespace(
                    data=[
                        {
                            "employee_skill_id": EMP_SKILL_ID,
                            "employee_id": EMPLOYEE_ID,
                            "skill_id": SKILL_ID,
                            "proficiency_level": "intermediate",
                            "years_of_experience": 2.0,
                            "is_verified": False,
                            "verified_by": None,
                            "verified_at": None,
                            "created_at": "2026-12-10T10:00:00Z",
                            "skills": {"skill_id": SKILL_ID, "skill_name": "Python", "category": "Backend", "description": "Python"},
                        }
                    ]
                )
            raise AssertionError(f"Unexpected table: {q.table_name}")

        app.dependency_overrides[get_user_supabase] = lambda: FakeSupabaseClient(team_handler)
        res = self.client.get(f"/api/manager/employees/{EMPLOYEE_ID}")
        self.assertEqual(res.status_code, 200)
        parsed = ManagerEmployeeDetailResponse.model_validate(res.json())
        self.assertEqual(parsed.employee.employee_id, EMPLOYEE_ID)
        self.assertEqual(len(parsed.skills), 1)
        self.assertFalse(parsed.skills[0].is_verified)

        # Outside team (RLS returns None or manager_id != MANAGER_ID) -> 404
        app.dependency_overrides[get_user_supabase] = lambda: FakeSupabaseClient(lambda q: None)
        res_outside = self.client.get(f"/api/manager/employees/{OTHER_EMPLOYEE_ID}")
        self.assertEqual(res_outside.status_code, 404)
        self.assertEqual(res_outside.json()["detail"], "Employee not found")

    def test_manager_can_list_available_skills_catalog(self):
        app.dependency_overrides[require_manager] = lambda: self.manager
        app.dependency_overrides[get_user_supabase] = lambda: FakeSupabaseClient(
            lambda q: SimpleNamespace(
                data=[
                    {
                        "skill_id": SKILL_ID,
                        "skill_name": "Python",
                        "category": "Backend",
                        "description": "Python programming",
                    }
                ]
            )
        )
        res = self.client.get("/api/manager/available-skills")
        self.assertEqual(res.status_code, 200)
        parsed = ManagerAvailableSkillsResponse.model_validate(res.json())
        self.assertEqual(len(parsed.skills), 1)
        self.assertEqual(parsed.skills[0].skill_name, "Python")

    def test_add_skill_starts_unverified_rejects_spoofed_fields_and_duplicates(self):
        app.dependency_overrides[require_manager] = lambda: self.manager
        app.dependency_overrides[get_user_supabase] = lambda: FakeSupabaseClient(lambda q: None)

        # Spoofed verification fields in POST body rejected by extra="forbid" (422)
        res_spoof = self.client.post(
            f"/api/manager/employees/{EMPLOYEE_ID}/skills",
            json={
                "skill_id": SKILL_ID,
                "proficiency_level": "intermediate",
                "years_of_experience": 2,
                "is_verified": True,
            },
        )
        self.assertEqual(res_spoof.status_code, 422)

        recorded_inserts = []

        def add_handler(q):
            if q.table_name == "employees":
                return SimpleNamespace(
                    data={"employee_id": EMPLOYEE_ID, "user_id": USER_ID, "manager_id": MANAGER_ID}
                )
            if q.table_name == "skills":
                return SimpleNamespace(data={"skill_id": SKILL_ID})
            if q.table_name == "employee_skills" and q.action == "insert":
                recorded_inserts.append(q.payload)
                return SimpleNamespace(
                    data={
                        "employee_skill_id": EMP_SKILL_ID,
                        "employee_id": EMPLOYEE_ID,
                        "skill_id": SKILL_ID,
                        "proficiency_level": q.payload["proficiency_level"],
                        "years_of_experience": q.payload["years_of_experience"],
                        "is_verified": False,
                        "verified_by": None,
                        "verified_at": None,
                        "created_at": "2026-12-10T10:00:00Z",
                        "skills": {"skill_id": SKILL_ID, "skill_name": "Python", "category": "Backend", "description": "Python"},
                    }
                )
            raise AssertionError(f"Unexpected query: {q.table_name} {q.action}")

        app.dependency_overrides[get_user_supabase] = lambda: FakeSupabaseClient(add_handler)
        res_add = self.client.post(
            f"/api/manager/employees/{EMPLOYEE_ID}/skills",
            json={
                "skill_id": SKILL_ID,
                "proficiency_level": "intermediate",
                "years_of_experience": 2.5,
            },
        )
        self.assertEqual(res_add.status_code, 201)
        parsed = ManagerEmployeeSkillResponse.model_validate(res_add.json())
        self.assertFalse(parsed.skill.is_verified)
        self.assertIsNone(parsed.skill.verified_by)
        self.assertIsNone(parsed.skill.verified_at)
        self.assertEqual(recorded_inserts[0]["is_verified"], False)

        # Duplicate employee-skill (23505) -> 409
        def dup_handler(q):
            if q.table_name == "employees":
                return SimpleNamespace(data={"employee_id": EMPLOYEE_ID, "manager_id": MANAGER_ID})
            if q.table_name == "skills":
                return SimpleNamespace(data={"skill_id": SKILL_ID})
            if q.table_name == "employee_skills":
                raise APIError({"message": "duplicate key", "code": "23505", "hint": None, "details": None})
            raise AssertionError(f"Unexpected: {q.table_name}")

        app.dependency_overrides[get_user_supabase] = lambda: FakeSupabaseClient(dup_handler)
        res_dup = self.client.post(
            f"/api/manager/employees/{EMPLOYEE_ID}/skills",
            json={"skill_id": SKILL_ID, "proficiency_level": "intermediate"},
        )
        self.assertEqual(res_dup.status_code, 409)

    def test_verify_unverify_edit_and_patch_validation_rules(self):
        app.dependency_overrides[require_manager] = lambda: self.manager
        app.dependency_overrides[get_user_supabase] = lambda: FakeSupabaseClient(lambda q: None)

        # Reject spoofed verified_by/verified_at, empty body, explicit nulls, invalid proficiency
        res_spoof = self.client.patch(
            f"/api/manager/employees/{EMPLOYEE_ID}/skills/{EMP_SKILL_ID}",
            json={"is_verified": True, "verified_by": OTHER_MANAGER_ID},
        )
        self.assertEqual(res_spoof.status_code, 422)

        res_empty = self.client.patch(
            f"/api/manager/employees/{EMPLOYEE_ID}/skills/{EMP_SKILL_ID}",
            json={},
        )
        self.assertEqual(res_empty.status_code, 400)

        res_null_prof = self.client.patch(
            f"/api/manager/employees/{EMPLOYEE_ID}/skills/{EMP_SKILL_ID}",
            json={"proficiency_level": None},
        )
        self.assertEqual(res_null_prof.status_code, 422)

        res_null_verify = self.client.patch(
            f"/api/manager/employees/{EMPLOYEE_ID}/skills/{EMP_SKILL_ID}",
            json={"is_verified": None},
        )
        self.assertEqual(res_null_verify.status_code, 422)

        res_bad_prof = self.client.patch(
            f"/api/manager/employees/{EMPLOYEE_ID}/skills/{EMP_SKILL_ID}",
            json={"proficiency_level": "master"},
        )
        self.assertEqual(res_bad_prof.status_code, 422)

        recorded_updates = []

        def update_handler(q):
            if q.table_name == "employees":
                return SimpleNamespace(data={"employee_id": EMPLOYEE_ID, "manager_id": MANAGER_ID})
            if q.table_name == "employee_skills" and q.action == "update":
                recorded_updates.append(dict(q.payload))
                # Simulate DB trigger output based on whether is_verified was sent
                if q.payload.get("is_verified") is True:
                    v_flag, v_by, v_at = True, MANAGER_ID, "2026-12-10T12:30:00Z"
                elif q.payload.get("is_verified") is False:
                    v_flag, v_by, v_at = False, None, None
                else:
                    # Editing unrelated fields preserves existing verification metadata
                    v_flag, v_by, v_at = True, MANAGER_ID, "2026-12-10T12:30:00Z"
                return SimpleNamespace(
                    data={
                        "employee_skill_id": EMP_SKILL_ID,
                        "employee_id": EMPLOYEE_ID,
                        "skill_id": SKILL_ID,
                        "proficiency_level": q.payload.get("proficiency_level", "expert"),
                        "years_of_experience": q.payload.get("years_of_experience", 4.0),
                        "is_verified": v_flag,
                        "verified_by": v_by,
                        "verified_at": v_at,
                        "created_at": "2026-12-10T10:00:00Z",
                        "skills": {"skill_id": SKILL_ID, "skill_name": "Python", "category": "Backend", "description": "Python"},
                    }
                )
            raise AssertionError(f"Unexpected: {q.table_name} {q.action}")

        app.dependency_overrides[get_user_supabase] = lambda: FakeSupabaseClient(update_handler)

        # 1. Verify skill
        res_verify = self.client.patch(
            f"/api/manager/employees/{EMPLOYEE_ID}/skills/{EMP_SKILL_ID}",
            json={"is_verified": True},
        )
        self.assertEqual(res_verify.status_code, 200)
        self.assertEqual(recorded_updates[-1], {"is_verified": True})
        parsed_v = ManagerEmployeeSkillResponse.model_validate(res_verify.json())
        self.assertTrue(parsed_v.skill.is_verified)
        self.assertEqual(parsed_v.skill.verified_by, MANAGER_ID)

        # 2. Edit proficiency without touching is_verified
        res_edit = self.client.patch(
            f"/api/manager/employees/{EMPLOYEE_ID}/skills/{EMP_SKILL_ID}",
            json={"proficiency_level": "expert", "years_of_experience": 5.0},
        )
        self.assertEqual(res_edit.status_code, 200)
        self.assertEqual(
            recorded_updates[-1],
            {"proficiency_level": "expert", "years_of_experience": 5.0},
        )
        parsed_e = ManagerEmployeeSkillResponse.model_validate(res_edit.json())
        self.assertTrue(parsed_e.skill.is_verified)
        self.assertEqual(parsed_e.skill.verified_at, "2026-12-10T12:30:00Z")

        # 3. Unverify skill
        res_unverify = self.client.patch(
            f"/api/manager/employees/{EMPLOYEE_ID}/skills/{EMP_SKILL_ID}",
            json={"is_verified": False},
        )
        self.assertEqual(res_unverify.status_code, 200)
        parsed_u = ManagerEmployeeSkillResponse.model_validate(res_unverify.json())
        self.assertFalse(parsed_u.skill.is_verified)
        self.assertIsNone(parsed_u.skill.verified_by)
        self.assertIsNone(parsed_u.skill.verified_at)

    def test_manager_can_delete_team_employee_skill(self):
        app.dependency_overrides[require_manager] = lambda: self.manager

        def del_handler(q):
            if q.table_name == "employees":
                return SimpleNamespace(data={"employee_id": EMPLOYEE_ID, "manager_id": MANAGER_ID})
            if q.table_name == "employee_skills" and q.action == "delete":
                self.assertIn(("eq", "employee_skill_id", EMP_SKILL_ID), q.filters)
                self.assertIn(("eq", "employee_id", EMPLOYEE_ID), q.filters)
                return SimpleNamespace(data=[{"employee_skill_id": EMP_SKILL_ID}])
            raise AssertionError(f"Unexpected: {q.table_name} {q.action}")

        app.dependency_overrides[get_user_supabase] = lambda: FakeSupabaseClient(del_handler)
        res_del = self.client.delete(
            f"/api/manager/employees/{EMPLOYEE_ID}/skills/{EMP_SKILL_ID}"
        )
        self.assertEqual(res_del.status_code, 204)

    def test_employee_cannot_access_manager_endpoints_or_write_own_skills_but_can_read(self):
        app.dependency_overrides[get_current_user] = lambda: self.employee

        for method, path, body in [
            ("GET", "/api/manager/employees", None),
            ("GET", f"/api/manager/employees/{EMPLOYEE_ID}", None),
            ("GET", "/api/manager/available-skills", None),
            ("POST", "/api/manager/skills", {"skill_name": "Python"}),
            ("POST", f"/api/manager/employees/{EMPLOYEE_ID}/skills", {"skill_id": SKILL_ID, "proficiency_level": "beginner"}),
            ("PATCH", f"/api/manager/employees/{EMPLOYEE_ID}/skills/{EMP_SKILL_ID}", {"is_verified": True}),
            ("DELETE", f"/api/manager/employees/{EMPLOYEE_ID}/skills/{EMP_SKILL_ID}", None),
        ]:
            res = self.client.request(
                method,
                path,
                json=body,
                headers={"Authorization": "Bearer fake-token"},
            )
            self.assertEqual(res.status_code, 403, msg=f"{method} {path}")
            self.assertEqual(res.json()["detail"], "Manager access required")

        # Employee self-service write routes are disabled (403)
        res_post = self.client.post(
            "/api/profile/skills",
            json={"skill_id": SKILL_ID, "proficiency_level": "intermediate"},
            headers={"Authorization": "Bearer fake-token"},
        )
        self.assertEqual(res_post.status_code, 403)

        res_patch = self.client.patch(
            f"/api/profile/skills/{EMP_SKILL_ID}",
            json={"proficiency_level": "expert"},
            headers={"Authorization": "Bearer fake-token"},
        )
        self.assertEqual(res_patch.status_code, 403)

        res_delete = self.client.delete(
            f"/api/profile/skills/{EMP_SKILL_ID}",
            headers={"Authorization": "Bearer fake-token"},
        )
        self.assertEqual(res_delete.status_code, 403)

        # Employee GET /api/profile/skills still works and returns verification metadata
        def read_handler(q):
            if q.table_name == "employees":
                return SimpleNamespace(data={"employee_id": EMPLOYEE_ID})
            if q.table_name == "employee_skills":
                self.assertIn("is_verified", q.select_cols)
                self.assertIn("verified_by", q.select_cols)
                self.assertIn("verified_at", q.select_cols)
                return SimpleNamespace(
                    data=[
                        {
                            "employee_skill_id": EMP_SKILL_ID,
                            "proficiency_level": "advanced",
                            "years_of_experience": 3.0,
                            "is_verified": True,
                            "verified_by": MANAGER_ID,
                            "verified_at": "2026-12-10T12:00:00Z",
                            "created_at": "2026-12-10T10:00:00Z",
                            "skills": {"skill_id": SKILL_ID, "skill_name": "Python", "category": "Backend", "description": "Python"},
                        }
                    ]
                )
            raise AssertionError(f"Unexpected: {q.table_name}")

        app.dependency_overrides[get_user_supabase] = lambda: FakeSupabaseClient(read_handler)
        res_get = self.client.get(
            "/api/profile/skills",
            headers={"Authorization": "Bearer fake-token"},
        )
        self.assertEqual(res_get.status_code, 200)
        skills_payload = res_get.json()["skills"]
        self.assertEqual(len(skills_payload), 1)
        self.assertTrue(skills_payload[0]["is_verified"])
        self.assertEqual(skills_payload[0]["verified_by"], MANAGER_ID)


if __name__ == "__main__":
    unittest.main()
