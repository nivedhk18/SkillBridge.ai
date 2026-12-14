import unittest
from types import SimpleNamespace

from fastapi import HTTPException

from app.schemas.manager_tasks import ManagerTaskUpdate, TaskRequiredSkillInput
from app.services.manager_task_service import update_manager_task

TASK_ID = "60c0e95b-7a6e-49d7-86cd-3077d242060e"
MANAGER_ID = "cbf40843-6b88-4221-991b-22954744b812"
SKILL_ID = "ffffffff-ffff-4fff-8fff-ffffffffffff"


class FakeQuery:
    def __init__(self, client, table_name):
        self.client = client
        self.table_name = table_name
        self.operation = "select"
        self.values = None

    def select(self, _columns):
        return self

    def update(self, values):
        self.operation = "update"
        self.values = values
        return self

    def eq(self, _column, _value):
        return self

    def in_(self, _column, _values):
        return self

    def order(self, _column, desc=False):
        return self

    def maybe_single(self):
        return self

    def execute(self):
        self.client.table_calls.append((self.table_name, self.operation, self.values))
        if self.table_name == "tasks":
            return SimpleNamespace(data=self.client.task_data)
        return SimpleNamespace(data=[])


class FakeRPCQuery:
    def __init__(self, client, function_name, params):
        self.client = client
        self.function_name = function_name
        self.params = params

    def execute(self):
        self.client.rpc_calls.append((self.function_name, self.params))
        return SimpleNamespace(data={"task_id": self.params["p_task_id"]})


class FakeSupabase:
    def __init__(self):
        self.task_data = {
            "task_id": TASK_ID,
            "task_title": "Ai/Ml engineer",
            "task_required_skills": [],
        }
        self.table_calls = []
        self.rpc_calls = []

    def table(self, table_name):
        return FakeQuery(self, table_name)

    def rpc(self, function_name, params):
        return FakeRPCQuery(self, function_name, params)


class ManagerTaskUpdateTests(unittest.TestCase):
    def test_omitted_required_skills_passes_null_and_preserves_existing_records(self):
        client = FakeSupabase()
        client.task_data["task_required_skills"] = [
            {
                "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
                "skill_id": SKILL_ID,
                "minimum_proficiency": "advanced",
                "importance": "essential",
                "skills": {"skill_name": "Machine Learning"},
            }
        ]
        payload = ManagerTaskUpdate(task_title="Senior AI/ML Engineer")

        result = update_manager_task(client, TASK_ID, MANAGER_ID, payload)

        self.assertNotIn("required_skills", payload.model_fields_set)
        self.assertEqual(len(client.rpc_calls), 1)
        rpc_params = client.rpc_calls[0][1]
        self.assertEqual(rpc_params["p_updates"], {"task_title": "Senior AI/ML Engineer"})
        self.assertIsNone(rpc_params["p_required_skills"])
        self.assertEqual(
            result["task"]["required_skills"][0]["skill_id"],
            SKILL_ID,
        )

    def test_explicit_empty_required_skills_uses_atomic_sync(self):
        client = FakeSupabase()

        update_manager_task(
            client,
            TASK_ID,
            MANAGER_ID,
            ManagerTaskUpdate(required_skills=[]),
        )

        self.assertEqual(
            client.rpc_calls,
            [
                (
                    "update_manager_task_with_skills",
                    {
                        "p_task_id": TASK_ID,
                        "p_updates": {},
                        "p_required_skills": [],
                    },
                )
            ],
        )
        self.assertFalse(any(call[1] == "update" for call in client.table_calls))

    def test_required_skill_update_sends_uuid_and_metadata(self):
        client = FakeSupabase()
        payload = ManagerTaskUpdate(
            task_title="Senior AI/ML Engineer",
            required_skills=[
                TaskRequiredSkillInput(
                    skill_id=SKILL_ID,
                    minimum_proficiency="advanced",
                    importance="essential",
                )
            ],
        )

        update_manager_task(client, TASK_ID, MANAGER_ID, payload)

        rpc_params = client.rpc_calls[0][1]
        self.assertEqual(rpc_params["p_updates"]["task_title"], "Senior AI/ML Engineer")
        self.assertEqual(
            rpc_params["p_required_skills"],
            [
                {
                    "skill_id": SKILL_ID,
                    "minimum_proficiency": "advanced",
                    "importance": "essential",
                }
            ],
        )

    def test_duplicate_skill_ids_are_passed_to_rpc_for_validation(self):
        client = FakeSupabase()
        requirement = TaskRequiredSkillInput(
            skill_id=SKILL_ID,
            minimum_proficiency="advanced",
            importance="essential",
        )

        update_manager_task(
            client,
            TASK_ID,
            MANAGER_ID,
            ManagerTaskUpdate(required_skills=[requirement, requirement]),
        )

        sent_skills = client.rpc_calls[0][1]["p_required_skills"]
        self.assertEqual(len(sent_skills), 2)
        self.assertEqual(sent_skills[0]["skill_id"], sent_skills[1]["skill_id"])

    def test_empty_patch_without_required_skills_is_rejected(self):
        with self.assertRaises(HTTPException) as raised:
            update_manager_task(FakeSupabase(), TASK_ID, MANAGER_ID, ManagerTaskUpdate())

        self.assertEqual(raised.exception.status_code, 400)
