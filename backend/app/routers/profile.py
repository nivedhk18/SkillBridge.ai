from fastapi import APIRouter, Depends, HTTPException
from postgrest.exceptions import APIError

from app.core.auth import get_current_user
from app.db.user_supabase import get_user_supabase
from app.schemas.profile import (
    EmployeeSkillCreate,
    EmployeeSkillRequestCreate,
    EmployeeSkillRequestsResponse,
    EmployeeSkillUpdate,
    ProfileUpdate,
    SkillGapAnalysisResponse,
)
from app.services.skill_gap_service import get_employee_skill_gap_analysis


router = APIRouter(prefix="/api/profile", tags=["My Profile"])


@router.get("")
def get_my_profile(
    current_user=Depends(get_current_user),
    user_supabase=Depends(get_user_supabase),
):
    user_id = str(current_user.id)

    user_result = (
        user_supabase.table("users")
        .select("user_id, name, email, role, account_status")
        .eq("user_id", user_id)
        .maybe_single()
        .execute()
    )

    if not user_result.data:
        raise HTTPException(status_code=404, detail="User profile not found")

    employee_result = (
        user_supabase.table("employees")
        .select(
            "employee_id, department, job_role, experience_years, "
            "availability_status, weekly_capacity_hours"
        )
        .eq("user_id", user_id)
        .maybe_single()
        .execute()
    )

    return {
        "user": user_result.data,
        "employee": employee_result.data,
    }


@router.patch("")
def update_my_profile(
    profile_update: ProfileUpdate,
    current_user=Depends(get_current_user),
    user_supabase=Depends(get_user_supabase),
):
    user_id = str(current_user.id)

    updates = profile_update.model_dump(exclude_unset=True)

    if not updates:
        raise HTTPException(
            status_code=400,
            detail="No profile fields provided",
        )

    if "name" in updates:
        if updates["name"] is None or not updates["name"].strip():
            raise HTTPException(
                status_code=422,
                detail="Name cannot be empty",
            )
        updates["name"] = updates["name"].strip()

    result = (
        user_supabase.table("users")
        .update(updates)
        .eq("user_id", user_id)
        .select("user_id, name, email, role, account_status")
        .maybe_single()
        .execute()
    )

    if not result.data:
        raise HTTPException(
            status_code=404,
            detail="User profile not found",
        )

    return {"user": result.data}


@router.get("/skills")
def get_my_skills(
    current_user=Depends(get_current_user),
    user_supabase=Depends(get_user_supabase),
):
    user_id = str(current_user.id)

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

    employee_id = employee_result.data["employee_id"]

    skills_result = (
        user_supabase.table("employee_skills")
        .select(
            "employee_skill_id, proficiency_level, years_of_experience, "
            "is_verified, verified_by, verified_at, created_at, "
            "skills(skill_id, skill_name, category, description)"
        )
        .eq("employee_id", employee_id)
        .execute()
    )

    return {"skills": skills_result.data}


@router.post("/skills", status_code=201)
def add_my_skill(
    skill: EmployeeSkillCreate,
    current_user=Depends(get_current_user),
    user_supabase=Depends(get_user_supabase),
):
    raise HTTPException(
        status_code=403,
        detail="Employee skills are managed by your manager; direct edits are disabled.",
    )


@router.patch("/skills/{employee_skill_id}")
def update_my_skill(
    employee_skill_id: str,
    skill_update: EmployeeSkillUpdate,
    current_user=Depends(get_current_user),
    user_supabase=Depends(get_user_supabase),
):
    raise HTTPException(
        status_code=403,
        detail="Employee skills are managed by your manager; direct edits are disabled.",
    )


@router.delete("/skills/{employee_skill_id}", status_code=204)
def delete_my_skill(
    employee_skill_id: str,
    current_user=Depends(get_current_user),
    user_supabase=Depends(get_user_supabase),
):
    raise HTTPException(
        status_code=403,
        detail="Employee skills are managed by your manager; direct edits are disabled.",
    )


@router.get("/available-skills")
def get_available_skills(
    current_user=Depends(get_current_user),
    user_supabase=Depends(get_user_supabase),
):
    result = (
        user_supabase.table("skills")
        .select("skill_id, skill_name, category, description")
        .order("skill_name")
        .execute()
    )

    return {"skills": result.data}


SKILL_REQUEST_COLUMNS = (
    "request_id, employee_id, skill_id, requested_skill_name, "
    "proficiency_level, years_of_experience, status, "
    "reviewed_by, reviewed_at, created_at, updated_at"
)


def _format_employee_skill_request(row: dict) -> dict:
    return {
        "request_id": str(row.get("request_id") or ""),
        "employee_id": str(row.get("employee_id") or ""),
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


def _get_current_employee_id(user_supabase, user_id: str) -> str:
    employee_result = (
        user_supabase.table("employees")
        .select("employee_id")
        .eq("user_id", user_id)
        .maybe_single()
        .execute()
    )
    if not employee_result or not employee_result.data:
        raise HTTPException(status_code=404, detail="Employee record not found")
    return str(employee_result.data["employee_id"])


@router.get("/skill-requests", response_model=EmployeeSkillRequestsResponse)
def list_my_skill_requests(
    current_user=Depends(get_current_user),
    user_supabase=Depends(get_user_supabase),
):
    employee_id = _get_current_employee_id(user_supabase, str(current_user.id))
    try:
        result = (
            user_supabase.table("skill_requests")
            .select(SKILL_REQUEST_COLUMNS)
            .eq("employee_id", employee_id)
            .order("created_at", desc=True)
            .execute()
        )
    except APIError as exc:
        code = getattr(exc, "code", None)
        if code == "42501":
            raise HTTPException(status_code=403, detail="Permission denied") from exc
        raise HTTPException(status_code=500, detail="Unable to load skill requests") from exc

    return {
        "requests": [_format_employee_skill_request(row) for row in (result.data or [])]
    }


@router.post("/skill-requests", status_code=201)
def create_my_skill_request(
    payload: EmployeeSkillRequestCreate,
    current_user=Depends(get_current_user),
    user_supabase=Depends(get_user_supabase),
):
    employee_id = _get_current_employee_id(user_supabase, str(current_user.id))

    resolved_skill_id: str | None = None
    resolved_skill_name: str

    if payload.skill_id is not None:
        skill_id_str = str(payload.skill_id)
        skill_res = (
            user_supabase.table("skills")
            .select("skill_id, skill_name")
            .eq("skill_id", skill_id_str)
            .maybe_single()
            .execute()
        )
        if not skill_res or not skill_res.data:
            raise HTTPException(status_code=404, detail="Selected skill not found")
        resolved_skill_id = str(skill_res.data["skill_id"])
        resolved_skill_name = skill_res.data["skill_name"]
    else:
        resolved_skill_name = payload.requested_skill_name or ""

    insert_data = {
        "employee_id": employee_id,
        "skill_id": resolved_skill_id,
        "requested_skill_name": resolved_skill_name,
        "proficiency_level": payload.proficiency_level,
        "years_of_experience": payload.years_of_experience,
        "status": "pending",
    }

    try:
        result = (
            user_supabase.table("skill_requests")
            .insert(insert_data)
            .select(SKILL_REQUEST_COLUMNS)
            .single()
            .execute()
        )
    except APIError as exc:
        code = getattr(exc, "code", None)
        if code == "23505":
            raise HTTPException(
                status_code=409,
                detail="A pending skill request already exists for this skill",
            ) from exc
        if code == "42501":
            raise HTTPException(status_code=403, detail="Permission denied") from exc
        if code in {"23514", "23502", "23503"}:
            raise HTTPException(status_code=400, detail="Invalid skill request data") from exc
        raise HTTPException(status_code=500, detail="Unable to submit skill request") from exc

    if not result or not result.data:
        raise HTTPException(status_code=500, detail="Unable to submit skill request")

    return {"request": _format_employee_skill_request(result.data)}


@router.get("/skill-gap-analysis", response_model=SkillGapAnalysisResponse)
def get_my_skill_gap_analysis(
    current_user=Depends(get_current_user),
    user_supabase=Depends(get_user_supabase),
):
    """Return task-based deterministic skill gap analysis for the authenticated employee."""
    return get_employee_skill_gap_analysis(user_supabase, str(current_user.id))
