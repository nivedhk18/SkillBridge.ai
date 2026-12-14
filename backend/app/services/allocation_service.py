import logging
from typing import Any
from uuid import UUID

from fastapi import HTTPException
from postgrest.exceptions import APIError
from supabase import Client

logger = logging.getLogger("uvicorn.error")

ALLOCATABLE_TASK_EXCLUDED_STATUSES = {"completed", "cancelled"}
UNAVAILABLE_AVAILABILITY_STATUS = "unavailable"

RPC_SQLSTATE_MAP: dict[str, tuple[int, str]] = {
    "SB401": (401, "Authentication required"),
    "SB403": (403, "You are not authorized to allocate this task"),
    "SB404": (404, "Task not found"),
    "SB410": (400, "Task cannot be allocated in its current status"),
    "SB413": (403, "Employee does not belong to your managed team"),
    "SB414": (404, "Employee not found"),
    "SB415": (400, "Inactive employee cannot be allocated to a task"),
    "SB416": (400, "Unavailable employee cannot be allocated to a task"),
    "SB500": (500, "Task status transition failed; allocation rolled back"),
}


def _handle_postgrest_error(
    exc: APIError,
    context: str,
    *,
    not_found_detail: str | None = None,
    conflict_detail: str | None = None,
) -> HTTPException:
    """Translate PostgREST APIError into sanitized HTTPException without leaking internals."""
    code = getattr(exc, "code", None)
    logger.error(
        "Supabase PostgREST error during %s: code=%s message=%s details=%s hint=%s",
        context,
        code,
        getattr(exc, "message", None),
        getattr(exc, "details", None),
        getattr(exc, "hint", None),
    )

    if isinstance(code, str) and code in RPC_SQLSTATE_MAP:
        status_code, detail = RPC_SQLSTATE_MAP[code]
        return HTTPException(status_code=status_code, detail=detail)
    if code == "23505" and conflict_detail:
        return HTTPException(status_code=409, detail=conflict_detail)
    if code in {"22P02", "P0002"} and not_found_detail:
        return HTTPException(status_code=404, detail=not_found_detail)
    if code == "42501":
        return HTTPException(
            status_code=403,
            detail=f"Permission denied during {context}",
        )
    if code == "PGRST202":
        return HTTPException(
            status_code=503,
            detail=(
                "Atomic task allocation RPC function is not configured in Supabase yet. "
                "Apply the create_task_allocation SQL function and retry."
            ),
        )
    if code == "P0001":
        return HTTPException(
            status_code=400,
            detail="Task cannot be allocated in its current state",
        )
    return HTTPException(
        status_code=500,
        detail=f"Unable to complete {context}",
    )


def _validate_allocatable_task(
    user_supabase: Client,
    task_id: str,
    manager_id: str,
) -> dict[str, Any]:
    """Ensure task exists, is owned by the manager, and is not completed/cancelled."""
    try:
        task_result = (
            user_supabase.table("tasks")
            .select("task_id, task_status, created_by")
            .eq("task_id", task_id)
            .maybe_single()
            .execute()
        )
    except APIError as exc:
        raise _handle_postgrest_error(
            exc,
            "task verification",
            not_found_detail="Task not found",
        ) from exc

    if not task_result or not task_result.data:
        raise HTTPException(status_code=404, detail="Task not found")

    task = task_result.data
    if str(task.get("created_by") or "") != manager_id:
        raise HTTPException(
            status_code=403,
            detail="You are not authorized to allocate this task",
        )

    task_status = str(task.get("task_status") or "").strip().lower()
    if task_status in ALLOCATABLE_TASK_EXCLUDED_STATUSES:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot allocate a task with status '{task_status}'",
        )

    return task


def _validate_team_employee(
    user_supabase: Client,
    employee_id: str,
    manager_id: str,
) -> dict[str, Any]:
    """Ensure employee belongs to manager's team, has active account, and is not unavailable."""
    try:
        emp_result = (
            user_supabase.table("employees")
            .select("employee_id, user_id, manager_id, availability_status")
            .eq("employee_id", employee_id)
            .maybe_single()
            .execute()
        )
    except APIError as exc:
        raise _handle_postgrest_error(
            exc,
            "employee verification",
            not_found_detail="Employee not found",
        ) from exc

    if not emp_result or not emp_result.data:
        raise HTTPException(status_code=404, detail="Employee not found")

    employee = emp_result.data
    if str(employee.get("manager_id") or "") != manager_id:
        raise HTTPException(
            status_code=403,
            detail="Employee does not belong to your managed team",
        )

    user_id = str(employee.get("user_id") or "")
    if not user_id:
        raise HTTPException(
            status_code=400,
            detail="Employee account is not active",
        )

    try:
        user_result = (
            user_supabase.table("users")
            .select("user_id, account_status")
            .eq("user_id", user_id)
            .maybe_single()
            .execute()
        )
    except APIError as exc:
        raise _handle_postgrest_error(exc, "employee account verification") from exc

    if not user_result or not user_result.data:
        raise HTTPException(
            status_code=400,
            detail="Employee account is not active",
        )

    account_status = str(user_result.data.get("account_status") or "").strip().lower()
    if account_status != "active":
        raise HTTPException(
            status_code=400,
            detail="Inactive employee cannot be allocated to a task",
        )

    availability = str(employee.get("availability_status") or "").strip().lower()
    if availability == UNAVAILABLE_AVAILABILITY_STATUS:
        raise HTTPException(
            status_code=400,
            detail="Unavailable employee cannot be allocated to a task",
        )

    return employee


def _ensure_no_active_allocation(
    user_supabase: Client,
    task_id: str,
    employee_id: str,
) -> None:
    """Reject duplicate active (task_id, employee_id) allocations before invoking RPC."""
    try:
        existing_result = (
            user_supabase.table("allocations")
            .select("allocation_id")
            .eq("task_id", task_id)
            .eq("employee_id", employee_id)
            .eq("allocation_status", "active")
            .maybe_single()
            .execute()
        )
    except APIError as exc:
        raise _handle_postgrest_error(exc, "duplicate allocation check") from exc

    if existing_result and existing_result.data:
        raise HTTPException(
            status_code=409,
            detail="Employee already has an active allocation for this task",
        )


def _execute_allocation_rpc(
    user_supabase: Client,
    task_id: str,
    employee_id: str,
) -> dict[str, Any]:
    """Execute the SECURITY INVOKER Postgres RPC for atomic allocation and status transition."""
    try:
        rpc_result = user_supabase.rpc(
            "create_task_allocation",
            {
                "p_task_id": task_id,
                "p_employee_id": employee_id,
            },
        ).execute()
    except APIError as exc:
        raise _handle_postgrest_error(
            exc,
            "task allocation creation",
            not_found_detail="Task not found",
            conflict_detail="Employee already has an active allocation for this task",
        ) from exc

    raw_data = getattr(rpc_result, "data", None)
    if isinstance(raw_data, list):
        raw_data = raw_data[0] if raw_data else None

    if not isinstance(raw_data, dict) or not isinstance(raw_data.get("allocation"), dict):
        raise HTTPException(
            status_code=500,
            detail="Unexpected response while creating task allocation",
        )

    return raw_data


def allocate_task_to_employee(
    user_supabase: Client,
    task_id: str | UUID,
    employee_id: str | UUID,
    manager_id: str,
) -> dict[str, Any]:
    """Validate ownership/eligibility and atomically allocate a task via caller-scoped RPC."""
    task_id_str = str(task_id)
    employee_id_str = str(employee_id)
    manager_id_str = str(manager_id)

    _validate_allocatable_task(user_supabase, task_id_str, manager_id_str)
    _validate_team_employee(user_supabase, employee_id_str, manager_id_str)
    _ensure_no_active_allocation(user_supabase, task_id_str, employee_id_str)

    return _execute_allocation_rpc(user_supabase, task_id_str, employee_id_str)
