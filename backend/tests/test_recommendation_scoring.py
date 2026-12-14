import unittest

from app.schemas.recommendations import TaskRecommendationsResponse
from app.services.recommendation_scoring import (
    SCORING_WEIGHTS,
    rank_candidates_for_task,
    score_candidate_for_task,
)


def _make_task(required_skills=None, task_id="task-1", task_title="Build API"):
    return {
        "task_id": task_id,
        "task_title": task_title,
        "priority": "high",
        "difficulty": "medium",
        "estimated_hours": 12,
        "deadline": "2026-12-20T00:00:00Z",
        "task_status": "pending",
        "task_required_skills": required_skills if required_skills is not None else [],
    }


def _make_req(skill_id, skill_name, minimum_proficiency="intermediate", importance="essential"):
    return {
        "id": f"req-{skill_id}",
        "skill_id": skill_id,
        "minimum_proficiency": minimum_proficiency,
        "importance": importance,
        "skills": {
            "skill_id": skill_id,
            "skill_name": skill_name,
            "category": "Engineering",
            "description": f"{skill_name} skill",
        },
    }


def _make_candidate(
    employee_id="emp-1",
    name="Alice",
    availability_status="available",
    weekly_capacity_hours=40,
    skills=None,
    active_allocations=None,
    visible_estimated_hours_total=0.0,
    hidden_task_count=0,
    workload_present=True,
    department="Engineering",
    job_role="Software Engineer",
    account_status="active",
):
    allocs = active_allocations if active_allocations is not None else []
    workload = (
        {
            "active_allocations": allocs,
            "active_allocation_count": len(allocs),
            "visible_estimated_hours_total": visible_estimated_hours_total,
            "hidden_task_count": hidden_task_count,
        }
        if workload_present
        else None
    )
    return {
        "employee_id": employee_id,
        "user_id": f"user-{employee_id}",
        "manager_id": "mgr-1",
        "name": name,
        "email": f"{name.lower()}@example.com",
        "role": "employee",
        "account_status": account_status,
        "department": department,
        "job_role": job_role,
        "experience_years": 3,
        "availability_status": availability_status,
        "weekly_capacity_hours": weekly_capacity_hours,
        "skills": skills if skills is not None else [],
        "workload": workload,
    }


def _make_skill(skill_id, skill_name, proficiency_level="intermediate", years_of_experience=2.0):
    return {
        "employee_skill_id": f"es-{skill_id}",
        "skill_id": skill_id,
        "skill_name": skill_name,
        "category": "Engineering",
        "description": f"{skill_name} skill",
        "proficiency_level": proficiency_level,
        "is_verified": True,
        "years_of_experience": years_of_experience,
    }


class RecommendationScoringTests(unittest.TestCase):
    def test_unverified_essential_skill_is_reported_without_credit(self):
        task = _make_task([
            _make_req("ml", "Machine Learning", "advanced"),
            _make_req("py", "Python", "intermediate", "important"),
            _make_req("sql", "SQL", "beginner", "optional"),
        ])
        ml = _make_skill("ml", "Machine Learning", "advanced")
        python = _make_skill("py", "Python", "advanced")
        verified = _make_candidate("verified", skills=[ml, python])
        for flag in ({"is_verified": False}, {}):
            with self.subTest(flag=flag):
                pending = {**ml, **flag}
                if not flag:
                    del pending["is_verified"]
                candidate = _make_candidate("pending", skills=[pending, python])
                for team in ([candidate, verified], [verified, candidate]):
                    first, second = rank_candidates_for_task(task, team)["recommendations"]
                    self.assertEqual(first["employee_id"], "verified")
                    self.assertEqual([s["skill_id"] for s in first["matched_skills"]], ["ml", "py"])
                    self.assertEqual(second["fit_status"], "partial_fit")
                    self.assertEqual(second["score_breakdown"]["skill_score"], round(65 * 2 / 6, 2))
                    self.assertEqual([s["skill_id"] for s in second["matched_skills"]], ["py"])
                    self.assertEqual([s["skill_id"] for s in second["missing_skills"]], ["sql"])
                    self.assertEqual(second["below_minimum_skills"], [])
                    item, = second["unverified_skills"]
                    self.assertEqual((item["skill_id"], item["status"]), ("ml", "unverified"))
                    self.assertEqual(item["years_of_experience"], 2.0)
                    self.assertIn("Awaiting verification: Machine Learning", second["explanation"])

    def test_verified_duplicate_controls_proficiency_regardless_of_input_order(self):
        task = _make_task([_make_req("ml", "Machine Learning", "advanced")])
        verified = _make_skill("ml", "Machine Learning", "intermediate")
        pending = {**verified, "is_verified": False, "proficiency_level": "expert"}
        for skills in ([pending, verified], [verified, pending]):
            rec = score_candidate_for_task(task, _make_candidate(skills=skills))
            item, = rec["below_minimum_skills"]
            self.assertEqual(item["employee_proficiency"], "intermediate")
            self.assertEqual(rec["matched_skills"], [])
            self.assertEqual(rec["unverified_skills"], [])

    def test_exact_skill_and_proficiency_match(self):
        task = _make_task([
            _make_req("sk-1", "Python", "advanced", "essential"),
            _make_req("sk-2", "FastAPI", "intermediate", "important"),
        ])
        candidate = _make_candidate(
            employee_id="emp-1",
            skills=[
                _make_skill("sk-1", "Python", "advanced"),
                _make_skill("sk-2", "FastAPI", "expert"),
            ],
        )

        result = rank_candidates_for_task(task, [candidate])
        validated = TaskRecommendationsResponse.model_validate(result)

        self.assertEqual(len(validated.recommendations), 1)
        rec = validated.recommendations[0]
        self.assertEqual(rec.rank, 1)
        self.assertEqual(rec.fit_status, "strong_fit")
        self.assertEqual(rec.total_score, 100.0)
        self.assertEqual(rec.score_breakdown.skill_score, SCORING_WEIGHTS["skill_match"])
        self.assertEqual(len(rec.matched_skills), 2)
        self.assertEqual(rec.missing_skills, [])
        self.assertEqual(rec.below_minimum_skills, [])
        self.assertNotIn("weekly scheduled", rec.explanation.lower())

    def test_missing_essential_skill(self):
        task = _make_task([
            _make_req("sk-1", "Python", "intermediate", "essential"),
            _make_req("sk-2", "SQL", "intermediate", "important"),
        ])
        qualified = _make_candidate(
            employee_id="emp-1",
            name="Alice",
            skills=[
                _make_skill("sk-1", "Python", "intermediate"),
                _make_skill("sk-2", "SQL", "intermediate"),
            ],
        )
        missing_essential = _make_candidate(
            employee_id="emp-2",
            name="Bob",
            skills=[_make_skill("sk-2", "SQL", "expert")],
        )

        result = rank_candidates_for_task(task, [missing_essential, qualified])
        recs = result["recommendations"]

        self.assertEqual(recs[0]["employee_id"], "emp-1")
        self.assertEqual(recs[0]["fit_status"], "strong_fit")
        self.assertEqual(recs[1]["employee_id"], "emp-2")
        self.assertEqual(recs[1]["fit_status"], "partial_fit")
        self.assertEqual(recs[1]["missing_skills"][0]["skill_id"], "sk-1")

    def test_below_minimum_proficiency(self):
        task = _make_task([
            _make_req("sk-1", "Python", "expert", "essential"),
        ])
        exact = _make_candidate(
            employee_id="emp-1",
            skills=[_make_skill("sk-1", "Python", "expert")],
        )
        below = _make_candidate(
            employee_id="emp-2",
            skills=[_make_skill("sk-1", "Python", "intermediate")],
        )

        result = rank_candidates_for_task(task, [below, exact])
        recs = result["recommendations"]

        self.assertEqual(recs[0]["employee_id"], "emp-1")
        self.assertEqual(recs[0]["score_breakdown"]["skill_score"], 65.0)
        self.assertEqual(recs[1]["employee_id"], "emp-2")
        self.assertEqual(recs[1]["fit_status"], "partial_fit")
        self.assertEqual(len(recs[1]["below_minimum_skills"]), 1)
        self.assertLess(
            recs[1]["score_breakdown"]["skill_score"],
            recs[0]["score_breakdown"]["skill_score"],
        )
        self.assertGreater(recs[1]["score_breakdown"]["skill_score"], 0.0)

    def test_optional_versus_essential_requirements(self):
        task = _make_task([
            _make_req("sk-1", "Python", "intermediate", "essential"),
            _make_req("sk-2", "Docker", "beginner", "optional"),
        ])
        has_essential_only = _make_candidate(
            employee_id="emp-essential",
            skills=[_make_skill("sk-1", "Python", "intermediate")],
        )
        has_optional_only = _make_candidate(
            employee_id="emp-optional",
            skills=[_make_skill("sk-2", "Docker", "expert")],
        )

        result = rank_candidates_for_task(task, [has_optional_only, has_essential_only])
        recs = result["recommendations"]

        self.assertEqual(recs[0]["employee_id"], "emp-essential")
        self.assertEqual(recs[0]["fit_status"], "strong_fit")
        self.assertEqual(recs[1]["employee_id"], "emp-optional")
        self.assertEqual(recs[1]["fit_status"], "partial_fit")
        self.assertGreater(recs[0]["total_score"], recs[1]["total_score"])

    def test_unavailable_employee(self):
        task = _make_task([_make_req("sk-1", "Python", "intermediate", "essential")])
        unavailable_expert = _make_candidate(
            employee_id="emp-1",
            availability_status="unavailable",
            skills=[_make_skill("sk-1", "Python", "expert")],
        )
        available_match = _make_candidate(
            employee_id="emp-2",
            availability_status="available",
            skills=[_make_skill("sk-1", "Python", "intermediate")],
        )

        result = rank_candidates_for_task(task, [unavailable_expert, available_match])
        recs = result["recommendations"]

        self.assertEqual(recs[0]["employee_id"], "emp-2")
        self.assertEqual(recs[1]["employee_id"], "emp-1")
        self.assertEqual(recs[1]["fit_status"], "ineligible")
        self.assertEqual(recs[1]["score_breakdown"]["availability_score"], 0.0)

    def test_different_active_workload_levels(self):
        task = _make_task([_make_req("sk-1", "Python", "intermediate", "essential")])
        light_load = _make_candidate(
            employee_id="emp-light",
            skills=[_make_skill("sk-1", "Python", "intermediate")],
            active_allocations=[],
            visible_estimated_hours_total=0.0,
        )
        heavy_load = _make_candidate(
            employee_id="emp-heavy",
            skills=[_make_skill("sk-1", "Python", "intermediate")],
            active_allocations=[
                {"allocation_id": "a1", "task_id": "t-9", "task_visible": True, "estimated_hours": 20},
                {"allocation_id": "a2", "task_id": "t-10", "task_visible": True, "estimated_hours": 16},
            ],
            visible_estimated_hours_total=36.0,
        )

        result = rank_candidates_for_task(task, [heavy_load, light_load])
        recs = result["recommendations"]

        self.assertEqual(recs[0]["employee_id"], "emp-light")
        self.assertEqual(recs[1]["employee_id"], "emp-heavy")
        self.assertGreater(
            recs[0]["score_breakdown"]["workload_score"],
            recs[1]["score_breakdown"]["workload_score"],
        )

    def test_missing_or_hidden_workload_data(self):
        task = _make_task([_make_req("sk-1", "Python", "intermediate", "essential")])
        hidden_alloc_candidate = _make_candidate(
            employee_id="emp-hidden",
            skills=[_make_skill("sk-1", "Python", "intermediate")],
            active_allocations=[
                {"allocation_id": "a1", "task_id": "t-other", "task_visible": False, "estimated_hours": None}
            ],
            visible_estimated_hours_total=0.0,
            hidden_task_count=1,
        )
        no_workload_candidate = _make_candidate(
            employee_id="emp-none",
            skills=[_make_skill("sk-1", "Python", "intermediate")],
            workload_present=False,
        )

        hidden_scored = score_candidate_for_task(task, hidden_alloc_candidate)
        none_scored = score_candidate_for_task(task, no_workload_candidate)

        self.assertFalse(hidden_scored["workload_summary"]["workload_data_complete"])
        self.assertLess(
            hidden_scored["score_breakdown"]["workload_score"],
            SCORING_WEIGHTS["workload"],
        )
        self.assertTrue(
            any("hidden under RLS" in msg for msg in hidden_scored["limitations"])
        )

        self.assertFalse(none_scored["workload_summary"]["workload_data_complete"])
        self.assertLess(
            none_scored["score_breakdown"]["workload_score"],
            SCORING_WEIGHTS["workload"],
        )
        self.assertTrue(
            any("unavailable" in msg.lower() for msg in none_scored["limitations"])
        )

    def test_empty_team_and_task_with_no_requirements(self):
        task_no_reqs = _make_task([])

        empty_result = rank_candidates_for_task(task_no_reqs, [])
        TaskRecommendationsResponse.model_validate(empty_result)
        self.assertEqual(empty_result["recommendations"], [])
        self.assertEqual(empty_result["task"]["required_skills_count"], 0)

        available_cand = _make_candidate(employee_id="emp-1", availability_status="available")
        busy_cand = _make_candidate(employee_id="emp-2", availability_status="busy")
        unavailable_cand = _make_candidate(
            employee_id="emp-3", availability_status="unavailable"
        )
        no_req_result = rank_candidates_for_task(
            task_no_reqs, [busy_cand, unavailable_cand, available_cand]
        )
        TaskRecommendationsResponse.model_validate(no_req_result)

        top = no_req_result["recommendations"][0]
        self.assertEqual(top["employee_id"], "emp-1")
        self.assertEqual(top["score_breakdown"]["skill_score"], 0.0)
        self.assertEqual(top["score_breakdown"]["availability_score"], 20.0)
        self.assertEqual(top["score_breakdown"]["workload_score"], 15.0)
        self.assertEqual(top["total_score"], 35.0)
        self.assertEqual(top["matched_skills"], [])
        self.assertEqual(top["below_minimum_skills"], [])
        self.assertEqual(top["missing_skills"], [])
        self.assertNotEqual(top["fit_status"], "strong_fit")
        self.assertEqual(top["fit_status"], "good_fit")
        self.assertIn(
            "No required skills are defined for this task; skill suitability cannot be evaluated.",
            top["limitations"],
        )

        self.assertEqual(no_req_result["recommendations"][1]["employee_id"], "emp-2")
        self.assertEqual(no_req_result["recommendations"][1]["score_breakdown"]["skill_score"], 0.0)
        self.assertEqual(no_req_result["recommendations"][1]["total_score"], 23.0)
        self.assertEqual(no_req_result["recommendations"][2]["employee_id"], "emp-3")
        self.assertEqual(no_req_result["recommendations"][2]["fit_status"], "ineligible")

    def test_stable_deterministic_ranking_on_ties(self):
        task = _make_task([_make_req("sk-1", "Python", "intermediate", "essential")])
        cand_a = _make_candidate(
            employee_id="emp-a",
            name="Zara",
            department="Marketing",
            job_role="Analyst",
            skills=[_make_skill("sk-1", "Python", "intermediate")],
        )
        cand_b = _make_candidate(
            employee_id="emp-b",
            name="Aaron",
            department="Engineering",
            job_role="Senior Engineer",
            skills=[_make_skill("sk-1", "Python", "intermediate")],
        )

        run1 = rank_candidates_for_task(task, [cand_b, cand_a])
        run2 = rank_candidates_for_task(task, [cand_a, cand_b])

        ids_1 = [item["employee_id"] for item in run1["recommendations"]]
        ids_2 = [item["employee_id"] for item in run2["recommendations"]]
        self.assertEqual(ids_1, ["emp-a", "emp-b"])
        self.assertEqual(ids_2, ["emp-a", "emp-b"])
        self.assertEqual(
            run1["recommendations"][0]["total_score"],
            run1["recommendations"][1]["total_score"],
        )


if __name__ == "__main__":
    unittest.main()
