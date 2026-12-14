import logging
from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from fastapi import HTTPException
from postgrest.exceptions import APIError
from supabase import Client

from app.schemas.manager_employees import (
    ManagerEmployeeSkillCreate,
    ManagerEmployeeSkillUpdate,
)
from app.services.recommendation_service import (
    _execute_query,
    get_employees_skills,
    get_manager_employees,
)

logger = logging.getLogger("uvicorn.error")

EMPLOYEE_SKILL_RETURN_SELECT = (
    "employee_skill_id, employee_id, skill_id, proficiency_level, years_of_experience, "
    "is_verified, verified_by, verified_at, created_at, "
    "skills(skill_id, skill_name, category, description)"
)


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

    if code == "23505" and conflict_detail:
        return HTTPException(status_code=409, detail=conflict_detail)
    if code in {"22P02", "P0002"} and not_found_detail:
        return HTTPException(status_code=404, detail=not_found_detail)
    if code == "42501":
        return HTTPException(
            status_code=403,
            detail=f"Permission denied during {context}",
        )
    if code in {"23514", "23502", "23503"}:
        return HTTPException(
            status_code=400,
            detail=f"Invalid skill data while {context}",
        )
    return HTTPException(
        status_code=500,
        detail=f"Unable to complete {context}",
    )


def _format_skill_row(row: dict[str, Any]) -> dict[str, Any]:
    """Flatten PostgREST employee_skills + embedded skills join into schema shape."""
    raw_skill = row.get("skills")
    skill_info = raw_skill if isinstance(raw_skill, dict) else {}
    return {
        "employee_skill_id": str(row.get("employee_skill_id") or ""),
        "employee_id": str(row.get("employee_id") or ""),
        "skill_id": str(row.get("skill_id") or skill_info.get("skill_id") or ""),
        "skill_name": skill_info.get("skill_name"),
        "category": skill_info.get("category"),
        "description": skill_info.get("description"),
        "proficiency_level": row.get("proficiency_level"),
        "years_of_experience": row.get("years_of_experience"),
        "is_verified": bool(row.get("is_verified", False)),
        "verified_by": str(row["verified_by"]) if row.get("verified_by") else None,
        "verified_at": row.get("verified_at"),
        "created_at": row.get("created_at"),
    }


def _build_employee_summary(
    emp: dict[str, Any],
    skills: list[dict[str, Any]],
) -> dict[str, Any]:
    """Combine employee profile fields with total and verified skill counts."""
    verified_count = sum(1 for item in skills if item.get("is_verified") is True)
    return {
        "employee_id": str(emp.get("employee_id") or ""),
        "user_id": str(emp["user_id"]) if emp.get("user_id") else None,
        "name": emp.get("name"),
        "email": emp.get("email"),
        "account_status": emp.get("account_status"),
        "department": emp.get("department"),
        "job_role": emp.get("job_role"),
        "experience_years": emp.get("experience_years"),
        "availability_status": emp.get("availability_status"),
        "weekly_capacity_hours": emp.get("weekly_capacity_hours"),
        "skill_count": len(skills),
        "verified_skill_count": verified_count,
    }


def _require_team_employee(
    user_supabase: Client,
    employee_id: str,
    manager_id: str,
) -> dict[str, Any]:
    """Verify employee exists and belongs to the authenticated manager's team (404 otherwise)."""
    try:
        emp_result = (
            user_supabase.table("employees")
            .select(
                "employee_id, user_id, manager_id, department, job_role, "
                "experience_years, availability_status, weekly_capacity_hours"
            )
            .eq("employee_id", employee_id)
            .eq("manager_id", manager_id)
            .maybe_single()
            .execute()
        )
    except APIError as exc:
        raise _handle_postgrest_error(
            exc,
            "team employee lookup",
            not_found_detail="Employee not found",
        ) from exc

    if not emp_result or not emp_result.data:
        raise HTTPException(status_code=404, detail="Employee not found")

    emp = emp_result.data
    if str(emp.get("manager_id") or "") != manager_id:
        raise HTTPException(status_code=404, detail="Employee not found")

    return emp


def list_manager_employees(
    user_supabase: Client,
    manager_id: str,
) -> dict[str, Any]:
    """List employees belonging to the authenticated manager with skill counts."""
    employees = get_manager_employees(user_supabase, manager_id)
    if not employees:
        return {"employees": []}

    employee_ids = [
        str(emp["employee_id"]) for emp in employees if emp.get("employee_id")
    ]
    skills_by_employee = get_employees_skills(user_supabase, employee_ids)

    summaries = [
        _build_employee_summary(
            emp,
            skills_by_employee.get(str(emp.get("employee_id") or ""), []),
        )
        for emp in employees
    ]
    return {"employees": summaries}


def get_manager_employee_detail(
    user_supabase: Client,
    employee_id: str | UUID,
    manager_id: str,
) -> dict[str, Any]:
    """Return one team employee's profile details and skills with verification status."""
    employee_id_str = str(employee_id)
    manager_id_str = str(manager_id)

    emp = _require_team_employee(user_supabase, employee_id_str, manager_id_str)

    user_info: dict[str, Any] = {}
    user_id = str(emp["user_id"]) if emp.get("user_id") else None
    if user_id:
        user_rows = _execute_query(
            user_supabase.table("users")
            .select("user_id, name, email, role, account_status")
            .eq("user_id", user_id),
            "team user profile",
        )
        if user_rows:
            user_info = user_rows[0]

    skills_by_emp = get_employees_skills(user_supabase, [employee_id_str])
    raw_skills = skills_by_emp.get(employee_id_str, [])
    formatted_skills = [
        {
            "employee_skill_id": str(item.get("employee_skill_id") or ""),
            "employee_id": employee_id_str,
            "skill_id": str(item.get("skill_id") or ""),
            "skill_name": item.get("skill_name"),
            "category": item.get("category"),
            "description": item.get("description"),
            "proficiency_level": item.get("proficiency_level"),
            "years_of_experience": item.get("years_of_experience"),
            "is_verified": bool(item.get("is_verified", False)),
            "verified_by": str(item["verified_by"]) if item.get("verified_by") else None,
            "verified_at": item.get("verified_at"),
            "created_at": item.get("created_at"),
        }
        for item in raw_skills
    ]

    summary = _build_employee_summary(
        {
            **emp,
            "name": user_info.get("name"),
            "email": user_info.get("email"),
            "account_status": user_info.get("account_status"),
        },
        formatted_skills,
    )
    return {"employee": summary, "skills": formatted_skills}


def list_available_skills(user_supabase: Client) -> dict[str, Any]:
    """Return the read-only global skills catalog."""
    rows = _execute_query(
        user_supabase.table("skills")
        .select("skill_id, skill_name, category, description")
        .order("skill_name"),
        "available skills catalog",
    )
    return {
        "skills": [
            {
                "skill_id": str(row.get("skill_id") or ""),
                "skill_name": row.get("skill_name") or "",
                "category": row.get("category"),
                "description": row.get("description"),
            }
            for row in rows
        ]
    }


def get_or_create_catalog_skill(user_supabase: Client, skill_name: str) -> dict[str, Any]:
    """Let Postgres resolve the normalized name under the caller's RLS policies."""
    try:
        result = user_supabase.rpc(
            "get_or_create_manager_skill", {"p_skill_name": skill_name}
        ).execute()
    except APIError as exc:
        if exc.code == "PGRST202":
            raise HTTPException(status_code=503, detail="Catalog skill creation is unavailable.") from exc
        raise _handle_postgrest_error(exc, "catalog skill creation") from exc

    if not isinstance(result.data, dict) or not result.data.get("skill_id"):
        raise HTTPException(status_code=500, detail="Unable to retrieve the catalog skill.")
    return result.data


def add_team_employee_skill(
    user_supabase: Client,
    employee_id: str | UUID,
    manager_id: str,
    payload: ManagerEmployeeSkillCreate,
) -> dict[str, Any]:
    """Add an initially unverified skill to an employee in the manager's team."""
    employee_id_str = str(employee_id)
    manager_id_str = str(manager_id)
    skill_id_str = str(payload.skill_id)

    _require_team_employee(user_supabase, employee_id_str, manager_id_str)

    try:
        skill_result = (
            user_supabase.table("skills")
            .select("skill_id")
            .eq("skill_id", skill_id_str)
            .maybe_single()
            .execute()
        )
    except APIError as exc:
        raise _handle_postgrest_error(
            exc,
            "skill catalog lookup",
            not_found_detail="Skill not found",
        ) from exc

    if not skill_result or not skill_result.data:
        raise HTTPException(status_code=404, detail="Skill not found")

    insert_data = {
        "employee_id": employee_id_str,
        "skill_id": skill_id_str,
        "proficiency_level": payload.proficiency_level,
        "years_of_experience": payload.years_of_experience,
        "is_verified": False,
    }

    try:
        result = (
            user_supabase.table("employee_skills")
            .insert(insert_data)
            .select(EMPLOYEE_SKILL_RETURN_SELECT)
            .single()
            .execute()
        )
    except APIError as exc:
        raise _handle_postgrest_error(
            exc,
            "adding employee skill",
            conflict_detail="Employee already has this skill",
        ) from exc

    if not result or not result.data:
        raise HTTPException(status_code=500, detail="Unable to add employee skill")

    return {"skill": _format_skill_row(result.data)}


def update_team_employee_skill(
    user_supabase: Client,
    employee_id: str | UUID,
    employee_skill_id: str | UUID,
    manager_id: str,
    payload: ManagerEmployeeSkillUpdate,
) -> dict[str, Any]:
    """Update proficiency, years of experience, or verification status for a team employee skill."""
    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        raise HTTPException(status_code=400, detail="No skill fields provided")

    if "proficiency_level" in updates and updates["proficiency_level"] is None:
        raise HTTPException(status_code=422, detail="Proficiency level cannot be null")

    if "is_verified" in updates and updates["is_verified"] is None:
        raise HTTPException(status_code=422, detail="is_verified cannot be null")

    employee_id_str = str(employee_id)
    employee_skill_id_str = str(employee_skill_id)
    manager_id_str = str(manager_id)

    _require_team_employee(user_supabase, employee_id_str, manager_id_str)

    try:
        result = (
            user_supabase.table("employee_skills")
            .update(updates)
            .eq("employee_skill_id", employee_skill_id_str)
            .eq("employee_id", employee_id_str)
            .select(EMPLOYEE_SKILL_RETURN_SELECT)
            .maybe_single()
            .execute()
        )
    except APIError as exc:
        raise _handle_postgrest_error(
            exc,
            "updating employee skill",
            not_found_detail="Skill record not found",
        ) from exc

    if not result or not result.data:
        raise HTTPException(status_code=404, detail="Skill record not found")

    return {"skill": _format_skill_row(result.data)}


def delete_team_employee_skill(
    user_supabase: Client,
    employee_id: str | UUID,
    employee_skill_id: str | UUID,
    manager_id: str,
) -> None:
    """Delete a skill belonging to an employee in the authenticated manager's team."""
    employee_id_str = str(employee_id)
    employee_skill_id_str = str(employee_skill_id)
    manager_id_str = str(manager_id)

    _require_team_employee(user_supabase, employee_id_str, manager_id_str)

    try:
        result = (
            user_supabase.table("employee_skills")
            .delete()
            .eq("employee_skill_id", employee_skill_id_str)
            .eq("employee_id", employee_id_str)
            .select("employee_skill_id")
            .execute()
        )
    except APIError as exc:
        raise _handle_postgrest_error(
            exc,
            "deleting employee skill",
            not_found_detail="Skill record not found",
        ) from exc

    if not result or not result.data:
        raise HTTPException(status_code=404, detail="Skill record not found")


SKILL_REQUEST_COLUMNS = (
    "request_id, employee_id, skill_id, requested_skill_name, "
    "proficiency_level, years_of_experience, status, "
    "reviewed_by, reviewed_at, created_at, updated_at"
)

SKILL_REQUEST_RPC_MAP: dict[str, tuple[int, str]] = {
    "SB401": (401, "Authentication required"),
    "SB403": (403, "Manager authorization required"),
    "SB404": (404, "Employee not found"),
    "SB410": (409, "Skill request has already been reviewed"),
    "SB414": (404, "Skill request not found"),
}


def _get_employee_display_name(user_supabase: Client, user_id: str | None) -> str | None:
    if not user_id:
        return None
    rows = _execute_query(
        user_supabase.table("users").select("user_id, name").eq("user_id", user_id),
        "team user name",
    )
    return rows[0].get("name") if rows else None


def _format_manager_skill_request(
    row: dict[str, Any],
    employee_name: str | None = None,
) -> dict[str, Any]:
    return {
        "request_id": str(row.get("request_id") or ""),
        "employee_id": str(row.get("employee_id") or ""),
        "employee_name": employee_name,
        "skill_id": str(row["skill_id"]) if row.get("skill_id") else None,
        "requested_skill_name": row.get("requested_skill_name") or "",
        "is_catalog_skill": bool(row.get("skill_id")),
        "proficiency_level": row.get("proficiency_level"),
        "years_of_experience": float(row.get("years_of_experience") or 0),
        "status": row.get("status") or "pending",
        "reviewed_by": str(row["reviewed_by"]) if row.get("reviewed_by") else None,
        "reviewed_at": row.get("reviewed_at"),
        "created_at": row.get("created_at"),
        "updated_at": row.get("updated_at"),
    }


def list_team_employee_skill_requests(
    user_supabase: Client,
    employee_id: str | UUID,
    manager_id: str,
) -> dict[str, Any]:
    """List skill requests submitted by an employee in the manager's team."""
    employee_id_str = str(employee_id)
    manager_id_str = str(manager_id)
    emp = _require_team_employee(user_supabase, employee_id_str, manager_id_str)
    employee_name = _get_employee_display_name(
        user_supabase,
        str(emp["user_id"]) if emp.get("user_id") else None,
    )

    try:
        result = (
            user_supabase.table("skill_requests")
            .select(SKILL_REQUEST_COLUMNS)
            .eq("employee_id", employee_id_str)
            .order("created_at", desc=True)
            .execute()
        )
    except APIError as exc:
        raise _handle_postgrest_error(exc, "reading team employee skill requests") from exc

    return {
        "requests": [
            _format_manager_skill_request(row, employee_name)
            for row in (result.data or [])
        ]
    }


def approve_team_employee_skill_request(
    user_supabase: Client,
    employee_id: str | UUID,
    request_id: str | UUID,
    manager_id: str,
) -> dict[str, Any]:
    """Atomically approve an employee skill request via SECURITY INVOKER Postgres RPC."""
    employee_id_str = str(employee_id)
    request_id_str = str(request_id)
    manager_id_str = str(manager_id)

    emp = _require_team_employee(user_supabase, employee_id_str, manager_id_str)
    employee_name = _get_employee_display_name(
        user_supabase,
        str(emp["user_id"]) if emp.get("user_id") else None,
    )

    try:
        rpc_result = user_supabase.rpc(
            "approve_employee_skill_request",
            {
                "p_request_id": request_id_str,
                "p_employee_id": employee_id_str,
            },
        ).execute()
    except APIError as exc:
        code = getattr(exc, "code", None)
        if isinstance(code, str) and code in SKILL_REQUEST_RPC_MAP:
            status_code, detail = SKILL_REQUEST_RPC_MAP[code]
            raise HTTPException(status_code=status_code, detail=detail) from exc
        if code == "PGRST202":
            raise HTTPException(
                status_code=503,
                detail=(
                    "Skill request approval RPC is not configured in Supabase yet. "
                    "Apply employee_skill_requests.sql and retry."
                ),
            ) from exc
        raise _handle_postgrest_error(
            exc,
            "approving skill request",
            not_found_detail="Skill request not found",
            conflict_detail="Skill request cannot be approved in its current state",
        ) from exc

    raw_data = getattr(rpc_result, "data", None)
    if isinstance(raw_data, list):
        raw_data = raw_data[0] if raw_data else None

    if (
        not isinstance(raw_data, dict)
        or not isinstance(raw_data.get("request"), dict)
        or not isinstance(raw_data.get("skill"), dict)
    ):
        raise HTTPException(
            status_code=500,
            detail="Unexpected response while approving skill request",
        )

    return {
        "request": _format_manager_skill_request(raw_data["request"], employee_name),
        "skill": {
            "employee_skill_id": str(raw_data["skill"].get("employee_skill_id") or ""),
            "employee_id": str(raw_data["skill"].get("employee_id") or employee_id_str),
            "skill_id": str(raw_data["skill"].get("skill_id") or ""),
            "skill_name": raw_data["skill"].get("skill_name"),
            "category": raw_data["skill"].get("category"),
            "description": raw_data["skill"].get("description"),
            "proficiency_level": raw_data["skill"].get("proficiency_level"),
            "years_of_experience": raw_data["skill"].get("years_of_experience"),
            "is_verified": bool(raw_data["skill"].get("is_verified", False)),
            "verified_by": (
                str(raw_data["skill"]["verified_by"])
                if raw_data["skill"].get("verified_by")
                else None
            ),
            "verified_at": raw_data["skill"].get("verified_at"),
            "created_at": raw_data["skill"].get("created_at"),
        },
    }


def reject_team_employee_skill_request(
    user_supabase: Client,
    employee_id: str | UUID,
    request_id: str | UUID,
    manager_id: str,
) -> dict[str, Any]:
    """Reject a pending skill request belonging to an employee in the manager's team."""
    employee_id_str = str(employee_id)
    request_id_str = str(request_id)
    manager_id_str = str(manager_id)

    emp = _require_team_employee(user_supabase, employee_id_str, manager_id_str)
    employee_name = _get_employee_display_name(
        user_supabase,
        str(emp["user_id"]) if emp.get("user_id") else None,
    )

    try:
        existing_res = (
            user_supabase.table("skill_requests")
            .select(SKILL_REQUEST_COLUMNS)
            .eq("request_id", request_id_str)
            .eq("employee_id", employee_id_str)
            .maybe_single()
            .execute()
        )
    except APIError as exc:
        raise _handle_postgrest_error(
            exc,
            "fetching skill request",
            not_found_detail="Skill request not found",
        ) from exc

    if not existing_res or not existing_res.data:
        raise HTTPException(status_code=404, detail="Skill request not found")

    if str(existing_res.data.get("status") or "").lower() != "pending":
        raise HTTPException(
            status_code=409,
            detail="Skill request has already been reviewed",
        )

    now_iso = datetime.now(timezone.utc).isoformat()
    try:
        update_res = (
            user_supabase.table("skill_requests")
            .update(
                {
                    "status": "rejected",
                    "reviewed_by": manager_id_str,
                    "reviewed_at": now_iso,
                    "updated_at": now_iso,
                }
            )
            .eq("request_id", request_id_str)
            .eq("employee_id", employee_id_str)
            .eq("status", "pending")
            .select(SKILL_REQUEST_COLUMNS)
            .maybe_single()
            .execute()
        )
    except APIError as exc:
        raise _handle_postgrest_error(
            exc,
            "rejecting skill request",
            not_found_detail="Skill request not found",
        ) from exc

    if not update_res or not update_res.data:
        raise HTTPException(
            status_code=409,
            detail="Skill request has already been reviewed",
        )

    return {"request": _format_manager_skill_request(update_res.data, employee_name)}
