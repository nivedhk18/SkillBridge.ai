import logging
from typing import Any
from uuid import UUID

from fastapi import HTTPException
from postgrest.exceptions import APIError
from supabase import Client

from app.schemas.manager_tasks import ManagerTaskCreate, ManagerTaskUpdate

logger = logging.getLogger("uvicorn.error")

TASK_DETAIL_SELECT = (
    "task_id, task_title, description, priority, difficulty, "
    "estimated_hours, deadline, task_status, created_at, updated_at, "
    "task_required_skills("
    "id, skill_id, minimum_proficiency, importance, "
    "skills(skill_id, skill_name, category)"
    ")"
)

MANAGER_ALLOCATION_SELECT = (
    "allocation_id, task_id, employee_id, assigned_at, allocation_status, "
    "tasks(task_id, task_title, task_status, priority, estimated_hours, deadline, created_by), "
    "task_progress(progress_id, allocation_id, progress_percentage, status, updated_at)"
)


def _raise_postgrest_error(exc: APIError, context: str) -> HTTPException:
    """Translate PostgREST APIError into a sanitized HTTPException."""
    code = getattr(exc, "code", None)
    logger.error(
        "Supabase PostgREST error during %s: code=%s message=%s details=%s hint=%s",
        context,
        code,
        getattr(exc, "message", None),
        getattr(exc, "details", None),
        getattr(exc, "hint", None),
    )
    if code == "42501":
        return HTTPException(status_code=403, detail=f"Permission denied during {context}")
    if code in {"22P02", "P0002"}:
        return HTTPException(status_code=404, detail="Requested record not found")
    if code == "23503":
        return HTTPException(status_code=400, detail=f"Invalid reference during {context}")
    if code == "23514":
        return HTTPException(status_code=422, detail=f"Constraint violation during {context}")
    if code == "22023":
        if getattr(exc, "message", None) == "Required skills contain duplicate skill IDs":
            return HTTPException(
                status_code=422,
                detail="Required skills cannot contain duplicate skill IDs",
            )
        return HTTPException(status_code=422, detail=f"Invalid input during {context}")
    if code == "23505":
        return HTTPException(status_code=409, detail=f"Duplicate record during {context}")
    return HTTPException(status_code=500, detail=f"Unable to complete {context}")


def _fetch_team_employee_lookup(
    user_supabase: Client,
    manager_id: str,
) -> dict[str, dict[str, Any]]:
    """Return a lookup map of employee_id -> employee & user display fields for the manager's team."""
    try:
        emp_result = (
            user_supabase.table("employees")
            .select("employee_id, user_id, department, job_role")
            .eq("manager_id", manager_id)
            .execute()
        )
    except APIError as exc:
        raise _raise_postgrest_error(exc, "team employee lookup") from exc

    employees = emp_result.data or []
    user_ids = list({row["user_id"] for row in employees if row.get("user_id")})

    users_by_id: dict[str, dict[str, Any]] = {}
    if user_ids:
        try:
            user_result = (
                user_supabase.table("users")
                .select("user_id, name, email")
                .in_("user_id", user_ids)
                .execute()
            )
            for user_row in user_result.data or []:
                users_by_id[str(user_row["user_id"])] = user_row
        except APIError as exc:
            raise _raise_postgrest_error(exc, "team user lookup") from exc

    lookup: dict[str, dict[str, Any]] = {}
    for emp in employees:
        user_info = users_by_id.get(str(emp.get("user_id") or ""), {})
        raw_name = (user_info.get("name") or "").strip()
        display_name = (
            raw_name
            if raw_name and raw_name.lower() != "string"
            else (user_info.get("email") or "Team Member")
        )
        lookup[str(emp["employee_id"])] = {
            "employee_id": str(emp["employee_id"]),
            "employee_name": display_name,
            "employee_email": user_info.get("email"),
            "employee_job_role": emp.get("job_role"),
            "employee_department": emp.get("department"),
        }
    return lookup


def _format_required_skills(raw_skills: Any) -> list[dict[str, Any]]:
    if not isinstance(raw_skills, list):
        return []
    formatted: list[dict[str, Any]] = []
    for item in raw_skills:
        skill_meta = item.get("skills") if isinstance(item.get("skills"), dict) else {}
        formatted.append(
            {
                "id": str(item.get("id")),
                "skill_id": str(item.get("skill_id")),
                "skill_name": skill_meta.get("skill_name"),
                "category": skill_meta.get("category"),
                "minimum_proficiency": item.get("minimum_proficiency"),
                "importance": item.get("importance"),
            }
        )
    return formatted


def _format_progress(raw_progress: Any) -> dict[str, Any] | None:
    progress_row = raw_progress[0] if isinstance(raw_progress, list) and raw_progress else raw_progress
    if not isinstance(progress_row, dict) or not progress_row.get("progress_id"):
        return None
    return {
        "progress_id": str(progress_row["progress_id"]),
        "allocation_id": str(progress_row["allocation_id"]),
        "progress_percentage": int(progress_row.get("progress_percentage") or 0),
        "status": str(progress_row.get("status") or "pending"),
        "updated_at": progress_row.get("updated_at"),
    }


def _format_task_item(
    task_row: dict[str, Any],
    allocations_by_task: dict[str, list[dict[str, Any]]],
) -> dict[str, Any]:
    task_id_str = str(task_row["task_id"])
    return {
        "task_id": task_id_str,
        "task_title": task_row.get("task_title") or "",
        "description": task_row.get("description"),
        "priority": task_row.get("priority"),
        "difficulty": task_row.get("difficulty"),
        "estimated_hours": task_row.get("estimated_hours"),
        "deadline": task_row.get("deadline"),
        "task_status": task_row.get("task_status"),
        "created_at": task_row.get("created_at"),
        "updated_at": task_row.get("updated_at"),
        "required_skills": _format_required_skills(task_row.get("task_required_skills")),
        "allocations": allocations_by_task.get(task_id_str, []),
    }


def _fetch_allocations_for_tasks(
    user_supabase: Client,
    task_ids: list[str],
    employee_lookup: dict[str, dict[str, Any]],
) -> dict[str, list[dict[str, Any]]]:
    if not task_ids:
        return {}

    try:
        alloc_result = (
            user_supabase.table("allocations")
            .select(
                "allocation_id, task_id, employee_id, assigned_at, allocation_status, "
                "task_progress(progress_id, allocation_id, progress_percentage, status, updated_at)"
            )
            .in_("task_id", task_ids)
            .order("assigned_at", desc=True)
            .execute()
        )
    except APIError as exc:
        raise _raise_postgrest_error(exc, "task allocation monitoring") from exc

    grouped: dict[str, list[dict[str, Any]]] = {}
    for row in alloc_result.data or []:
        t_id = str(row["task_id"])
        emp_id = str(row["employee_id"])
        emp_info = employee_lookup.get(emp_id, {})
        grouped.setdefault(t_id, []).append(
            {
                "allocation_id": str(row["allocation_id"]),
                "task_id": t_id,
                "employee_id": emp_id,
                "employee_name": emp_info.get("employee_name"),
                "employee_email": emp_info.get("employee_email"),
                "employee_job_role": emp_info.get("employee_job_role"),
                "employee_department": emp_info.get("employee_department"),
                "assigned_at": row.get("assigned_at"),
                "allocation_status": str(row.get("allocation_status") or "active"),
                "progress": _format_progress(row.get("task_progress")),
            }
        )
    return grouped


def get_manager_tasks_overview(
    user_supabase: Client,
    manager_id: str,
) -> dict[str, list[dict[str, Any]]]:
    """Return manager-owned tasks enriched with required skills, allocations, and progress."""
    try:
        tasks_result = (
            user_supabase.table("tasks")
            .select(TASK_DETAIL_SELECT)
            .eq("created_by", str(manager_id))
            .order("created_at", desc=True)
            .execute()
        )
    except APIError as exc:
        raise _raise_postgrest_error(exc, "manager tasks overview") from exc

    task_rows = tasks_result.data or []
    task_ids = [str(row["task_id"]) for row in task_rows]
    employee_lookup = _fetch_team_employee_lookup(user_supabase, str(manager_id))
    allocations_by_task = _fetch_allocations_for_tasks(user_supabase, task_ids, employee_lookup)

    return {
        "tasks": [_format_task_item(row, allocations_by_task) for row in task_rows],
    }


def create_manager_task(
    user_supabase: Client,
    manager_id: str,
    payload: ManagerTaskCreate,
) -> dict[str, Any]:
    """Create a task owned by the authenticated manager and attach optional required skills."""
    task_insert = {
        "task_title": payload.task_title,
        "description": payload.description,
        "priority": payload.priority,
        "difficulty": payload.difficulty,
        "estimated_hours": payload.estimated_hours,
        "deadline": payload.deadline,
        "task_status": "pending",
        "created_by": str(manager_id),
    }

    try:
        insert_result = (
            user_supabase.table("tasks")
            .insert(task_insert)
            .select("task_id")
            .single()
            .execute()
        )
    except APIError as exc:
        raise _raise_postgrest_error(exc, "task creation") from exc

    created_task_id = str(insert_result.data["task_id"])

    if payload.required_skills:
        seen_skills: set[str] = set()
        skill_rows: list[dict[str, Any]] = []
        for req in payload.required_skills:
            skill_id_str = str(req.skill_id)
            if skill_id_str in seen_skills:
                continue
            seen_skills.add(skill_id_str)
            skill_rows.append(
                {
                    "task_id": created_task_id,
                    "skill_id": skill_id_str,
                    "minimum_proficiency": req.minimum_proficiency,
                    "importance": req.importance,
                }
            )

        if skill_rows:
            try:
                user_supabase.table("task_required_skills").insert(skill_rows).execute()
            except APIError as exc:
                raise _raise_postgrest_error(exc, "task required skills creation") from exc

    try:
        task_result = (
            user_supabase.table("tasks")
            .select(TASK_DETAIL_SELECT)
            .eq("task_id", created_task_id)
            .eq("created_by", str(manager_id))
            .single()
            .execute()
        )
    except APIError as exc:
        raise _raise_postgrest_error(exc, "created task retrieval") from exc

    return {"task": _format_task_item(task_result.data, {})}


def update_manager_task(
    user_supabase: Client,
    task_id: str | UUID,
    manager_id: str,
    payload: ManagerTaskUpdate,
) -> dict[str, Any]:
    """Update fields on a task owned by the authenticated manager."""
    updates = payload.model_dump(exclude_unset=True)
    required_skills = (
        payload.required_skills
        if "required_skills" in payload.model_fields_set
        else None
    )
    updates.pop("required_skills", None)
    if not updates and required_skills is None:
        raise HTTPException(status_code=400, detail="No task fields provided for update")

    if "task_title" in updates and updates["task_title"] is None:
        raise HTTPException(status_code=422, detail="Task title cannot be null")
    if "priority" in updates and updates["priority"] is None:
        raise HTTPException(status_code=422, detail="Priority cannot be null")
    if "task_status" in updates and updates["task_status"] is None:
        raise HTTPException(status_code=422, detail="Task status cannot be null")

    task_id_str = str(task_id)
    skill_rows = (
        [
            {
                "skill_id": str(req.skill_id),
                "minimum_proficiency": req.minimum_proficiency,
                "importance": req.importance,
            }
            for req in required_skills
        ]
        if required_skills is not None
        else None
    )

    try:
        user_supabase.rpc(
            "update_manager_task_with_skills",
            {
                "p_task_id": task_id_str,
                "p_updates": updates,
                "p_required_skills": skill_rows,
            },
        ).execute()
    except APIError as exc:
        raise _raise_postgrest_error(exc, "task update") from exc

    try:
        update_result = (
            user_supabase.table("tasks")
            .select(TASK_DETAIL_SELECT)
            .eq("task_id", task_id_str)
            .eq("created_by", str(manager_id))
            .maybe_single()
            .execute()
        )
    except APIError as exc:
        raise _raise_postgrest_error(exc, "updated task retrieval") from exc

    if not update_result or not update_result.data:
        raise HTTPException(status_code=404, detail="Task not found")

    employee_lookup = _fetch_team_employee_lookup(user_supabase, str(manager_id))
    allocations_by_task = _fetch_allocations_for_tasks(
        user_supabase,
        [task_id_str],
        employee_lookup,
    )
    return {"task": _format_task_item(update_result.data, allocations_by_task)}


def get_manager_allocations_monitor(
    user_supabase: Client,
    manager_id: str,
) -> dict[str, list[dict[str, Any]]]:
    """Return allocations and progress for tasks/employees managed by the authenticated manager."""
    employee_lookup = _fetch_team_employee_lookup(user_supabase, str(manager_id))
    employee_ids = list(employee_lookup.keys())
    if not employee_ids:
        return {"allocations": []}

    try:
        alloc_result = (
            user_supabase.table("allocations")
            .select(MANAGER_ALLOCATION_SELECT)
            .in_("employee_id", employee_ids)
            .order("assigned_at", desc=True)
            .execute()
        )
    except APIError as exc:
        raise _handle_postgrest_error(exc, "manager allocations monitoring") from exc

    items: list[dict[str, Any]] = []
    for row in alloc_result.data or []:
        task_info = row.get("tasks") if isinstance(row.get("tasks"), dict) else {}
        emp_id = str(row["employee_id"])
        # Filter defensively to tasks created by this manager or employees in their team
        if str(task_info.get("created_by") or "") != str(manager_id) and emp_id not in employee_lookup:
            continue

        emp_info = employee_lookup.get(emp_id, {})
        items.append(
            {
                "allocation_id": str(row["allocation_id"]),
                "task_id": str(row["task_id"]),
                "task_title": task_info.get("task_title"),
                "task_status": task_info.get("task_status"),
                "priority": task_info.get("priority"),
                "estimated_hours": task_info.get("estimated_hours"),
                "deadline": task_info.get("deadline"),
                "employee_id": emp_id,
                "employee_name": emp_info.get("employee_name"),
                "employee_email": emp_info.get("employee_email"),
                "employee_job_role": emp_info.get("employee_job_role"),
                "employee_department": emp_info.get("employee_department"),
                "assigned_at": row.get("assigned_at"),
                "allocation_status": str(row.get("allocation_status") or "active"),
                "progress": _format_progress(row.get("task_progress")),
            }
        )

    return {"allocations": items}
