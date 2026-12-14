from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from postgrest.exceptions import APIError

from app.core.auth import get_current_user
from app.db.user_supabase import get_user_supabase
from app.schemas.tasks import TaskProgressCreate, TaskProgressUpdate


router = APIRouter(prefix="/api/tasks", tags=["My Tasks"])

PROGRESS_COLUMNS = "progress_id, allocation_id, progress_percentage, status, updated_at"

TASK_ALLOCATION_SELECT = (
    "allocation_id, task_id, assigned_at, allocation_status, "
    "tasks("
    "task_id, task_title, description, priority, difficulty, "
    "estimated_hours, deadline, task_status, created_at, updated_at, "
    "task_required_skills("
    "id, task_id, skill_id, minimum_proficiency, importance, "
    "skills(skill_id, skill_name, category, description)"
    ")"
    "), "
    f"task_progress({PROGRESS_COLUMNS})"
)


def _get_current_employee_id(user_supabase, user_id: str) -> str:
    """Resolve the current employee_id from the authenticated Supabase user_id."""
    employee_result = (
        user_supabase.table("employees")
        .select("employee_id")
        .eq("user_id", user_id)
        .maybe_single()
        .execute()
    )

    if not employee_result or not employee_result.data:
        raise HTTPException(
            status_code=404,
            detail="Employee record not found",
        )

    return employee_result.data["employee_id"]


def _format_assigned_task(row: dict) -> dict:
    """Format an allocation row with its task, progress, and required skills."""
    raw_task = row.get("tasks")
    required_skills = []
    task_data = None

    if isinstance(raw_task, dict):
        task_data = dict(raw_task)
        raw_skills = task_data.pop("task_required_skills", None)
        if isinstance(raw_skills, list):
            required_skills = raw_skills

    raw_progress = row.get("task_progress")
    if isinstance(raw_progress, list):
        progress_data = raw_progress[0] if raw_progress else None
    else:
        progress_data = raw_progress

    return {
        "task": task_data,
        "allocation": {
            "allocation_id": row.get("allocation_id"),
            "task_id": row.get("task_id"),
            "assigned_at": row.get("assigned_at"),
            "allocation_status": row.get("allocation_status"),
        },
        "progress": progress_data,
        "required_skills": required_skills,
    }


def _get_employee_task_allocations(
    user_supabase,
    employee_id: str,
    task_id: str,
    select_clause: str,
) -> list[dict]:
    """Fetch allocations linking the current employee to the specified task."""
    try:
        result = (
            user_supabase.table("allocations")
            .select(select_clause)
            .eq("employee_id", employee_id)
            .eq("task_id", task_id)
            .order("assigned_at", desc=True)
            .execute()
        )
    except APIError as exc:
        if getattr(exc, "code", None) == "22P02":
            raise HTTPException(
                status_code=404,
                detail="Assigned task not found",
            ) from exc
        raise

    if not result.data:
        raise HTTPException(
            status_code=404,
            detail="Assigned task not found",
        )

    return result.data


def _get_active_allocation_id(user_supabase, employee_id: str, task_id: str) -> str:
    """Return the active allocation_id for the employee and task, or raise."""
    allocations = _get_employee_task_allocations(
        user_supabase,
        employee_id,
        task_id,
        "allocation_id, allocation_status, assigned_at",
    )

    active_allocation = next(
        (
            allocation
            for allocation in allocations
            if allocation.get("allocation_status") == "active"
        ),
        None,
    )

    if not active_allocation:
        raise HTTPException(
            status_code=400,
            detail="Progress can only be updated for an active allocation",
        )

    return active_allocation["allocation_id"]


@router.get("")
def list_my_tasks(
    allocation_status: Literal["active", "completed", "cancelled"] | None = None,
    current_user=Depends(get_current_user),
    user_supabase=Depends(get_user_supabase),
):
    employee_id = _get_current_employee_id(user_supabase, str(current_user.id))

    query = (
        user_supabase.table("allocations")
        .select(TASK_ALLOCATION_SELECT)
        .eq("employee_id", employee_id)
    )

    if allocation_status is not None:
        query = query.eq("allocation_status", allocation_status)

    result = query.order("assigned_at", desc=True).execute()

    return {
        "tasks": [_format_assigned_task(row) for row in (result.data or [])]
    }


@router.get("/{task_id}")
def get_my_task(
    task_id: str,
    current_user=Depends(get_current_user),
    user_supabase=Depends(get_user_supabase),
):
    employee_id = _get_current_employee_id(user_supabase, str(current_user.id))

    allocations = _get_employee_task_allocations(
        user_supabase,
        employee_id,
        task_id,
        TASK_ALLOCATION_SELECT,
    )

    preferred = next(
        (
            allocation
            for allocation in allocations
            if allocation.get("allocation_status") == "active"
        ),
        allocations[0],
    )

    return _format_assigned_task(preferred)


@router.post("/{task_id}/progress", status_code=201)
def create_my_task_progress(
    task_id: str,
    progress: TaskProgressCreate,
    current_user=Depends(get_current_user),
    user_supabase=Depends(get_user_supabase),
):
    employee_id = _get_current_employee_id(user_supabase, str(current_user.id))
    allocation_id = _get_active_allocation_id(user_supabase, employee_id, task_id)

    existing_result = (
        user_supabase.table("task_progress")
        .select("progress_id")
        .eq("allocation_id", allocation_id)
        .maybe_single()
        .execute()
    )

    if existing_result and existing_result.data:
        raise HTTPException(
            status_code=409,
            detail="Progress record already exists for this allocation",
        )

    progress_data = {
        "allocation_id": allocation_id,
        "progress_percentage": progress.progress_percentage,
        "status": progress.status,
    }

    try:
        result = (
            user_supabase.table("task_progress")
            .insert(progress_data)
            .select(PROGRESS_COLUMNS)
            .single()
            .execute()
        )
    except APIError as exc:
        if getattr(exc, "code", None) == "23505":
            raise HTTPException(
                status_code=409,
                detail="Progress record already exists for this allocation",
            ) from exc
        raise

    return {"progress": result.data}


@router.patch("/{task_id}/progress")
def update_my_task_progress(
    task_id: str,
    progress_update: TaskProgressUpdate,
    current_user=Depends(get_current_user),
    user_supabase=Depends(get_user_supabase),
):
    updates = progress_update.model_dump(exclude_unset=True)

    if not updates:
        raise HTTPException(
            status_code=400,
            detail="No progress fields provided",
        )

    if "progress_percentage" in updates and updates["progress_percentage"] is None:
        raise HTTPException(
            status_code=422,
            detail="Progress percentage cannot be null",
        )

    if "status" in updates and updates["status"] is None:
        raise HTTPException(
            status_code=422,
            detail="Status cannot be null",
        )

    employee_id = _get_current_employee_id(user_supabase, str(current_user.id))
    allocation_id = _get_active_allocation_id(user_supabase, employee_id, task_id)

    updates["updated_at"] = datetime.now(timezone.utc).isoformat()

    result = (
        user_supabase.table("task_progress")
        .update(updates)
        .eq("allocation_id", allocation_id)
        .select(PROGRESS_COLUMNS)
        .maybe_single()
        .execute()
    )

    if not result or not result.data:
        raise HTTPException(
            status_code=404,
            detail="Progress record not found",
        )

    return {"progress": result.data}
