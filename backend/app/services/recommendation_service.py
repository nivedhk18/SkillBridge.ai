import logging
from typing import Any
from uuid import UUID

from fastapi import HTTPException
from postgrest.exceptions import APIError
from supabase import Client

logger = logging.getLogger("uvicorn.error")

MANAGER_TASK_LIST_COLUMNS = (
    "task_id, task_title, priority, difficulty, "
    "estimated_hours, deadline, task_status"
)

TASK_CONTEXT_SELECT = (
    "task_id, task_title, description, priority, difficulty, "
    "estimated_hours, deadline, task_status, created_by, "
    "task_required_skills("
    "id, skill_id, minimum_proficiency, importance, "
    "skills(skill_id, skill_name, category, description)"
    ")"
)

EMPLOYEE_COLUMNS = (
    "employee_id, user_id, manager_id, department, job_role, "
    "experience_years, availability_status, weekly_capacity_hours"
)

USER_DISPLAY_COLUMNS = "user_id, name, email, role, account_status"

EMPLOYEE_SKILL_SELECT = (
    "employee_skill_id, employee_id, skill_id, proficiency_level, years_of_experience, "
    "is_verified, verified_by, verified_at, created_at, "
    "skills(skill_id, skill_name, category, description)"
)

ACTIVE_ALLOCATION_SELECT = (
    "allocation_id, task_id, employee_id, assigned_at, allocation_status, "
    "tasks(task_id, task_title, task_status, estimated_hours, deadline, priority)"
)


def _execute_query(query: Any, context: str) -> list[dict]:
    """Execute a read-only PostgREST query and surface API/permission errors explicitly."""
    try:
        result = query.execute()
    except APIError as exc:
        code = getattr(exc, "code", None)
        logger.error(
            "Supabase PostgREST error reading %s: code=%s message=%s details=%s hint=%s",
            context,
            code,
            getattr(exc, "message", None),
            getattr(exc, "details", None),
            getattr(exc, "hint", None),
        )
        if code == "42501":
            raise HTTPException(
                status_code=403,
                detail=f"Permission denied while reading {context}",
            ) from exc
        raise HTTPException(
            status_code=500,
            detail=f"Unable to retrieve {context}",
        ) from exc

    return result.data or []


def get_manager_tasks(
    user_supabase: Client,
    manager_id: str,
) -> list[dict]:
    """Fetch read-only tasks created by the authenticated manager under caller RLS."""
    return _execute_query(
        user_supabase.table("tasks")
        .select(MANAGER_TASK_LIST_COLUMNS)
        .eq("created_by", str(manager_id))
        .order("created_at", desc=True),
        "manager tasks",
    )


def get_manager_task_context(
    user_supabase: Client,
    task_id: str | UUID,
    manager_id: str,
) -> dict:
    """Fetch one task and its required skills only if created by the current manager."""
    try:
        result = (
            user_supabase.table("tasks")
            .select(TASK_CONTEXT_SELECT)
            .eq("task_id", str(task_id))
            .eq("created_by", str(manager_id))
            .maybe_single()
            .execute()
        )
    except APIError as exc:
        code = getattr(exc, "code", None)
        logger.error(
            "Supabase PostgREST error reading task recommendation context for task_id=%s: code=%s message=%s details=%s hint=%s",
            task_id,
            code,
            getattr(exc, "message", None),
            getattr(exc, "details", None),
            getattr(exc, "hint", None),
        )
        if code == "22P02":
            raise HTTPException(status_code=404, detail="Task not found") from exc
        if code == "42501":
            raise HTTPException(
                status_code=403,
                detail="Permission denied while reading task recommendation context",
            ) from exc
        raise HTTPException(
            status_code=500,
            detail="Unable to retrieve task recommendation context",
        ) from exc

    if not result or not result.data:
        raise HTTPException(status_code=404, detail="Task not found")

    return result.data


def _unique_ids(ids: list[str]) -> list[str]:
    """Preserve order while removing empty or duplicate string identifiers."""
    seen: set[str] = set()
    ordered: list[str] = []
    for item in ids:
        if item and item not in seen:
            seen.add(item)
            ordered.append(item)
    return ordered


def get_manager_employees(user_supabase: Client, manager_id: str) -> list[dict]:
    """Fetch employees assigned to the current manager along with user display info."""
    employee_rows = _execute_query(
        user_supabase.table("employees")
        .select(EMPLOYEE_COLUMNS)
        .eq("manager_id", str(manager_id))
        .order("employee_id"),
        "manager employees",
    )

    if not employee_rows:
        return []

    user_ids = _unique_ids(
        [str(row["user_id"]) for row in employee_rows if row.get("user_id")]
    )

    users_by_id: dict[str, dict] = {}
    if user_ids:
        user_rows = _execute_query(
            user_supabase.table("users")
            .select(USER_DISPLAY_COLUMNS)
            .in_("user_id", user_ids),
            "team user profiles",
        )
        users_by_id = {
            str(row["user_id"]): row for row in user_rows if row.get("user_id")
        }

    employees: list[dict] = []
    for row in employee_rows:
        user_id = str(row["user_id"]) if row.get("user_id") else None
        user_info = users_by_id.get(user_id) if user_id else None
        employees.append(
            {
                "employee_id": row.get("employee_id"),
                "user_id": row.get("user_id"),
                "manager_id": row.get("manager_id"),
                "name": user_info.get("name") if user_info else None,
                "email": user_info.get("email") if user_info else None,
                "role": user_info.get("role") if user_info else None,
                "account_status": user_info.get("account_status") if user_info else None,
                "department": row.get("department"),
                "job_role": row.get("job_role"),
                "experience_years": row.get("experience_years"),
                "availability_status": row.get("availability_status"),
                "weekly_capacity_hours": row.get("weekly_capacity_hours"),
            }
        )

    return employees


def get_employees_skills(
    user_supabase: Client,
    employee_ids: list[str],
) -> dict[str, list[dict]]:
    """Fetch skill records (with skill names and proficiency) grouped by employee_id."""
    unique_employee_ids = _unique_ids([str(eid) for eid in employee_ids])
    grouped: dict[str, list[dict]] = {eid: [] for eid in unique_employee_ids}

    if not unique_employee_ids:
        return grouped

    skill_rows = _execute_query(
        user_supabase.table("employee_skills")
        .select(EMPLOYEE_SKILL_SELECT)
        .in_("employee_id", unique_employee_ids),
        "employee skills",
    )

    for row in skill_rows:
        eid = str(row.get("employee_id") or "")
        if eid not in grouped:
            grouped[eid] = []

        raw_skill = row.get("skills")
        skill_info = raw_skill if isinstance(raw_skill, dict) else {}

        grouped[eid].append(
            {
                "employee_skill_id": row.get("employee_skill_id"),
                "skill_id": row.get("skill_id") or skill_info.get("skill_id"),
                "skill_name": skill_info.get("skill_name"),
                "category": skill_info.get("category"),
                "description": skill_info.get("description"),
                "proficiency_level": row.get("proficiency_level"),
                "years_of_experience": row.get("years_of_experience"),
                "is_verified": bool(row.get("is_verified", False)),
                "verified_by": row.get("verified_by"),
                "verified_at": row.get("verified_at"),
                "created_at": row.get("created_at"),
            }
        )

    return grouped


def get_employees_active_allocations(
    user_supabase: Client,
    employee_ids: list[str],
) -> dict[str, dict]:
    """Fetch active allocations and visible task estimated hours grouped by employee_id."""
    unique_employee_ids = _unique_ids([str(eid) for eid in employee_ids])
    grouped: dict[str, dict] = {
        eid: {
            "active_allocations": [],
            "active_allocation_count": 0,
            "visible_estimated_hours_total": 0.0,
            "hidden_task_count": 0,
        }
        for eid in unique_employee_ids
    }

    if not unique_employee_ids:
        return grouped

    allocation_rows = _execute_query(
        user_supabase.table("allocations")
        .select(ACTIVE_ALLOCATION_SELECT)
        .in_("employee_id", unique_employee_ids)
        .eq("allocation_status", "active")
        .order("assigned_at", desc=True),
        "employee active allocations",
    )

    for row in allocation_rows:
        eid = str(row.get("employee_id") or "")
        if eid not in grouped:
            grouped[eid] = {
                "active_allocations": [],
                "active_allocation_count": 0,
                "visible_estimated_hours_total": 0.0,
                "hidden_task_count": 0,
            }

        raw_task = row.get("tasks")
        task_info = raw_task if isinstance(raw_task, dict) else None
        task_visible = task_info is not None
        estimated_hours = (
            task_info.get("estimated_hours") if task_visible else None
        )

        entry = grouped[eid]
        entry["active_allocations"].append(
            {
                "allocation_id": row.get("allocation_id"),
                "task_id": row.get("task_id"),
                "assigned_at": row.get("assigned_at"),
                "allocation_status": row.get("allocation_status"),
                "task_visible": task_visible,
                "task_title": task_info.get("task_title") if task_visible else None,
                "task_status": task_info.get("task_status") if task_visible else None,
                "estimated_hours": estimated_hours,
                "deadline": task_info.get("deadline") if task_visible else None,
                "priority": task_info.get("priority") if task_visible else None,
            }
        )
        entry["active_allocation_count"] += 1

        if not task_visible:
            entry["hidden_task_count"] += 1
        elif estimated_hours is not None:
            entry["visible_estimated_hours_total"] += float(estimated_hours)

    return grouped


def get_manager_team_context(
    user_supabase: Client,
    manager_id: str,
) -> list[dict]:
    """Retrieve a manager's employees with their skills and active allocation workload."""
    employees = get_manager_employees(user_supabase, manager_id)
    if not employees:
        return []

    employee_ids = [
        str(emp["employee_id"]) for emp in employees if emp.get("employee_id")
    ]
    skills_by_employee = get_employees_skills(user_supabase, employee_ids)
    allocations_by_employee = get_employees_active_allocations(
        user_supabase, employee_ids
    )

    team_context: list[dict] = []
    for emp in employees:
        eid = str(emp.get("employee_id") or "")
        team_context.append(
            {
                **emp,
                "skills": skills_by_employee.get(eid, []),
                "workload": allocations_by_employee.get(
                    eid,
                    {
                        "active_allocations": [],
                        "active_allocation_count": 0,
                        "visible_estimated_hours_total": 0.0,
                        "hidden_task_count": 0,
                    },
                ),
            }
        )

    return team_context
