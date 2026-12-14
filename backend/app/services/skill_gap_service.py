import logging
from typing import Any

from fastapi import HTTPException
from postgrest.exceptions import APIError
from supabase import Client

from app.services.recommendation_scoring import IMPORTANCE_WEIGHTS, PROFICIENCY_LEVELS

logger = logging.getLogger("uvicorn.error")

EMPLOYEE_SKILLS_SELECT = (
    "employee_skill_id, skill_id, proficiency_level, years_of_experience, is_verified, "
    "skills(skill_id, skill_name, category)"
)

ACTIVE_ALLOCATIONS_SELECT = (
    "allocation_id, task_id, assigned_at, allocation_status, "
    "tasks("
    "task_id, task_title, priority, deadline, estimated_hours, task_status, "
    "task_required_skills("
    "id, skill_id, minimum_proficiency, importance, "
    "skills(skill_id, skill_name, category)"
    ")"
    ")"
)


def _norm(value: Any) -> str:
    return str(value or "").strip().lower()


def _compare_requirement(
    *,
    skill_id: str,
    skill_name: str,
    category: str | None,
    required_proficiency: str | None,
    importance: str | None,
    verified_entry: dict[str, Any] | None,
    unverified_entry: dict[str, Any] | None,
) -> dict[str, Any]:
    req_prof_norm = _norm(required_proficiency) or "beginner"
    req_level = PROFICIENCY_LEVELS.get(req_prof_norm, 1)
    imp_norm = _norm(importance) or "important"

    if verified_entry is not None:
        emp_prof_norm = _norm(verified_entry.get("proficiency_level"))
        emp_level = PROFICIENCY_LEVELS.get(emp_prof_norm, 0)
        if emp_level >= req_level:
            status = "matched"
        else:
            status = "proficiency_gap"
        return {
            "skill_id": skill_id,
            "skill_name": skill_name,
            "category": category,
            "required_proficiency": req_prof_norm,
            "employee_proficiency": emp_prof_norm or None,
            "importance": imp_norm,
            "status": status,
            "awaiting_verification": False,
            "unverified_proficiency": None,
        }

    return {
        "skill_id": skill_id,
        "skill_name": skill_name,
        "category": category,
        "required_proficiency": req_prof_norm,
        "employee_proficiency": None,
        "importance": imp_norm,
        "status": "missing",
        "awaiting_verification": unverified_entry is not None,
        "unverified_proficiency": (
            _norm(unverified_entry.get("proficiency_level")) or None
            if unverified_entry is not None
            else None
        ),
    }


def _build_suggestion(item: dict[str, Any]) -> str:
    name = item["skill_name"]
    req_prof = item["required_proficiency"]
    if item["status"] == "missing":
        if item.get("awaiting_verification"):
            return (
                f"{name} is currently unverified on your profile; request manager "
                f"verification at {req_prof} level or higher."
            )
        return (
            f"Develop {name} to at least {req_prof} proficiency and request manager "
            f"verification on your profile."
        )
    emp_prof = item.get("employee_proficiency") or "current"
    return (
        f"Upgrade {name} from {emp_prof} to {req_prof} proficiency to satisfy "
        f"active task requirements."
    )


def compute_skill_gap_analysis(
    employee_skills_rows: list[dict[str, Any]],
    active_allocation_rows: list[dict[str, Any]],
) -> dict[str, Any]:
    """Compute deterministic task-based skill gap analysis from verified skills and active allocations."""
    verified_by_skill: dict[str, dict[str, Any]] = {}
    unverified_by_skill: dict[str, dict[str, Any]] = {}
    unverified_skills_list: list[dict[str, Any]] = []

    for row in employee_skills_rows or []:
        skill_meta = row.get("skills") if isinstance(row.get("skills"), dict) else {}
        skill_id = str(row.get("skill_id") or skill_meta.get("skill_id") or "").strip()
        if not skill_id:
            continue
        skill_name = skill_meta.get("skill_name") or "Skill"
        category = skill_meta.get("category")
        prof = _norm(row.get("proficiency_level")) or "beginner"
        entry = {
            "employee_skill_id": str(row.get("employee_skill_id") or ""),
            "skill_id": skill_id,
            "skill_name": skill_name,
            "category": category,
            "proficiency_level": prof,
            "years_of_experience": row.get("years_of_experience"),
        }
        if row.get("is_verified") is True:
            existing = verified_by_skill.get(skill_id)
            if existing is None or PROFICIENCY_LEVELS.get(prof, 0) > PROFICIENCY_LEVELS.get(
                existing["proficiency_level"], 0
            ):
                verified_by_skill[skill_id] = entry
        else:
            unverified_by_skill[skill_id] = entry
            unverified_skills_list.append(entry)

    # Unique required skills across all active tasks (strictest proficiency & importance wins)
    unique_requirements: dict[str, dict[str, Any]] = {}
    tasks_analysis: list[dict[str, Any]] = []

    for alloc in active_allocation_rows or []:
        if _norm(alloc.get("allocation_status")) != "active":
            continue
        task = alloc.get("tasks") if isinstance(alloc.get("tasks"), dict) else None
        if not task:
            continue

        task_id = str(task.get("task_id") or alloc.get("task_id") or "")
        raw_reqs = task.get("task_required_skills") or []
        task_requirements: list[dict[str, Any]] = []

        for req in raw_reqs:
            skill_meta = req.get("skills") if isinstance(req.get("skills"), dict) else {}
            skill_id = str(req.get("skill_id") or skill_meta.get("skill_id") or "").strip()
            if not skill_id:
                continue
            skill_name = skill_meta.get("skill_name") or "Skill"
            category = skill_meta.get("category")
            req_prof = _norm(req.get("minimum_proficiency")) or "beginner"
            importance = _norm(req.get("importance")) or "important"

            compared = _compare_requirement(
                skill_id=skill_id,
                skill_name=skill_name,
                category=category,
                required_proficiency=req_prof,
                importance=importance,
                verified_entry=verified_by_skill.get(skill_id),
                unverified_entry=unverified_by_skill.get(skill_id),
            )
            task_requirements.append(compared)

            existing_unique = unique_requirements.get(skill_id)
            if existing_unique is None:
                unique_requirements[skill_id] = {
                    "skill_id": skill_id,
                    "skill_name": skill_name,
                    "category": category,
                    "required_proficiency": req_prof,
                    "importance": importance,
                }
            else:
                if PROFICIENCY_LEVELS.get(req_prof, 0) > PROFICIENCY_LEVELS.get(
                    existing_unique["required_proficiency"], 0
                ):
                    existing_unique["required_proficiency"] = req_prof
                if IMPORTANCE_WEIGHTS.get(importance, 0) > IMPORTANCE_WEIGHTS.get(
                    existing_unique["importance"], 0
                ):
                    existing_unique["importance"] = importance

        tasks_analysis.append(
            {
                "task_id": task_id,
                "allocation_id": str(alloc.get("allocation_id") or ""),
                "task_title": task.get("task_title") or "Untitled Task",
                "priority": task.get("priority"),
                "deadline": task.get("deadline"),
                "estimated_hours": task.get("estimated_hours"),
                "task_status": task.get("task_status"),
                "requirements": task_requirements,
            }
        )

    matched_skills: list[dict[str, Any]] = []
    skill_gaps: list[dict[str, Any]] = []
    missing_count = 0
    proficiency_gap_count = 0

    for req_meta in unique_requirements.values():
        sid = req_meta["skill_id"]
        compared = _compare_requirement(
            skill_id=sid,
            skill_name=req_meta["skill_name"],
            category=req_meta["category"],
            required_proficiency=req_meta["required_proficiency"],
            importance=req_meta["importance"],
            verified_entry=verified_by_skill.get(sid),
            unverified_entry=unverified_by_skill.get(sid),
        )
        if compared["status"] == "matched":
            matched_skills.append(compared)
        else:
            if compared["status"] == "missing":
                missing_count += 1
            else:
                proficiency_gap_count += 1
            skill_gaps.append(
                {
                    **compared,
                    "suggestion": _build_suggestion(compared),
                }
            )

    # Sort gaps by importance (essential -> important -> optional) then skill name
    skill_gaps.sort(
        key=lambda g: (-IMPORTANCE_WEIGHTS.get(g["importance"], 0), g["skill_name"].lower())
    )
    matched_skills.sort(key=lambda m: m["skill_name"].lower())

    total_required = len(unique_requirements)
    matched_count = len(matched_skills)
    match_percentage = (
        round((matched_count / total_required) * 100, 1) if total_required > 0 else 0.0
    )

    return {
        "summary": {
            "active_task_count": len(tasks_analysis),
            "total_required_skills": total_required,
            "matched_skills": matched_count,
            "missing_skills": missing_count,
            "proficiency_gaps": proficiency_gap_count,
            "match_percentage": match_percentage,
        },
        "tasks": tasks_analysis,
        "skill_gaps": skill_gaps,
        "matched_skills": matched_skills,
        "unverified_skills": unverified_skills_list,
    }


def get_employee_skill_gap_analysis(
    user_supabase: Client,
    user_id: str,
) -> dict[str, Any]:
    """Fetch verified skills and active task allocations for the current employee and analyze gaps."""
    try:
        emp_result = (
            user_supabase.table("employees")
            .select("employee_id")
            .eq("user_id", str(user_id))
            .maybe_single()
            .execute()
        )
    except APIError as exc:
        code = getattr(exc, "code", None)
        logger.error("PostgREST error resolving employee for skill gap analysis: code=%s", code)
        if code == "42501":
            raise HTTPException(status_code=403, detail="Permission denied") from exc
        raise HTTPException(status_code=500, detail="Unable to load employee profile") from exc

    if not emp_result or not emp_result.data:
        raise HTTPException(status_code=404, detail="Employee record not found")

    employee_id = str(emp_result.data["employee_id"])

    try:
        skills_result = (
            user_supabase.table("employee_skills")
            .select(EMPLOYEE_SKILLS_SELECT)
            .eq("employee_id", employee_id)
            .execute()
        )
        allocations_result = (
            user_supabase.table("allocations")
            .select(ACTIVE_ALLOCATIONS_SELECT)
            .eq("employee_id", employee_id)
            .eq("allocation_status", "active")
            .order("assigned_at", desc=True)
            .execute()
        )
    except APIError as exc:
        code = getattr(exc, "code", None)
        logger.error("PostgREST error loading skill gap inputs: code=%s", code)
        if code == "42501":
            raise HTTPException(status_code=403, detail="Permission denied") from exc
        raise HTTPException(status_code=500, detail="Unable to load skill gap analysis") from exc

    return compute_skill_gap_analysis(
        employee_skills_rows=skills_result.data or [],
        active_allocation_rows=allocations_result.data or [],
    )
