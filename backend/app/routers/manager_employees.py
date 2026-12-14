from uuid import UUID

from fastapi import APIRouter, Depends, status
from supabase import Client

from app.core.auth import AuthenticatedUser, require_manager
from app.db.user_supabase import get_user_supabase
from app.schemas.manager_employees import (
    ManagerAvailableSkillsResponse,
    ManagerCatalogSkillCreate,
    ManagerCatalogSkillResponse,
    ManagerEmployeeDetailResponse,
    ManagerEmployeeSkillCreate,
    ManagerEmployeeSkillResponse,
    ManagerEmployeeSkillUpdate,
    ManagerEmployeesListResponse,
    ManagerSkillRequestApproveResponse,
    ManagerSkillRequestRejectResponse,
    ManagerSkillRequestsResponse,
)
from app.services.manager_employee_service import (
    add_team_employee_skill,
    approve_team_employee_skill_request,
    delete_team_employee_skill,
    get_manager_employee_detail,
    get_or_create_catalog_skill,
    list_available_skills,
    list_manager_employees,
    list_team_employee_skill_requests,
    reject_team_employee_skill_request,
    update_team_employee_skill,
)

router = APIRouter(
    prefix="/api/manager",
    tags=["Manager Employees & Skills"],
)


@router.get("/employees", response_model=ManagerEmployeesListResponse)
def get_team_employees(
    current_user: AuthenticatedUser = Depends(require_manager),
    user_supabase: Client = Depends(get_user_supabase),
):
    """List employees belonging to the authenticated manager's team."""
    return list_manager_employees(user_supabase, current_user.id)


@router.get("/employees/{employee_id}", response_model=ManagerEmployeeDetailResponse)
def get_team_employee(
    employee_id: UUID,
    current_user: AuthenticatedUser = Depends(require_manager),
    user_supabase: Client = Depends(get_user_supabase),
):
    """Return one team employee's details and skills with verification status."""
    return get_manager_employee_detail(user_supabase, employee_id, current_user.id)


@router.get("/available-skills", response_model=ManagerAvailableSkillsResponse)
def get_manager_available_skills(
    current_user: AuthenticatedUser = Depends(require_manager),
    user_supabase: Client = Depends(get_user_supabase),
):
    """Return the read-only global skills catalog for manager assignment."""
    return list_available_skills(user_supabase)


@router.post("/skills", response_model=ManagerCatalogSkillResponse)
def create_manager_catalog_skill(
    payload: ManagerCatalogSkillCreate,
    current_user: AuthenticatedUser = Depends(require_manager),
    user_supabase: Client = Depends(get_user_supabase),
):
    return get_or_create_catalog_skill(user_supabase, payload.skill_name)


@router.post(
    "/employees/{employee_id}/skills",
    response_model=ManagerEmployeeSkillResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_employee_skill(
    employee_id: UUID,
    payload: ManagerEmployeeSkillCreate,
    current_user: AuthenticatedUser = Depends(require_manager),
    user_supabase: Client = Depends(get_user_supabase),
):
    """Add an initially unverified skill to an employee in the manager's team."""
    return add_team_employee_skill(
        user_supabase=user_supabase,
        employee_id=employee_id,
        manager_id=current_user.id,
        payload=payload,
    )


@router.patch(
    "/employees/{employee_id}/skills/{employee_skill_id}",
    response_model=ManagerEmployeeSkillResponse,
)
def update_employee_skill(
    employee_id: UUID,
    employee_skill_id: UUID,
    payload: ManagerEmployeeSkillUpdate,
    current_user: AuthenticatedUser = Depends(require_manager),
    user_supabase: Client = Depends(get_user_supabase),
):
    """Update proficiency, years of experience, or verification status for a team employee skill."""
    return update_team_employee_skill(
        user_supabase=user_supabase,
        employee_id=employee_id,
        employee_skill_id=employee_skill_id,
        manager_id=current_user.id,
        payload=payload,
    )


@router.delete(
    "/employees/{employee_id}/skills/{employee_skill_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_employee_skill(
    employee_id: UUID,
    employee_skill_id: UUID,
    current_user: AuthenticatedUser = Depends(require_manager),
    user_supabase: Client = Depends(get_user_supabase),
):
    """Delete a skill belonging to a team employee."""
    delete_team_employee_skill(
        user_supabase=user_supabase,
        employee_id=employee_id,
        employee_skill_id=employee_skill_id,
        manager_id=current_user.id,
    )


@router.get(
    "/employees/{employee_id}/skill-requests",
    response_model=ManagerSkillRequestsResponse,
)
def get_employee_skill_requests(
    employee_id: UUID,
    current_user: AuthenticatedUser = Depends(require_manager),
    user_supabase: Client = Depends(get_user_supabase),
):
    """List skill requests submitted by an employee in the manager's team."""
    return list_team_employee_skill_requests(
        user_supabase=user_supabase,
        employee_id=employee_id,
        manager_id=current_user.id,
    )


@router.post(
    "/employees/{employee_id}/skill-requests/{request_id}/approve",
    response_model=ManagerSkillRequestApproveResponse,
)
def approve_employee_skill_request_endpoint(
    employee_id: UUID,
    request_id: UUID,
    current_user: AuthenticatedUser = Depends(require_manager),
    user_supabase: Client = Depends(get_user_supabase),
):
    """Atomically approve an employee's skill request and verify the skill."""
    return approve_team_employee_skill_request(
        user_supabase=user_supabase,
        employee_id=employee_id,
        request_id=request_id,
        manager_id=current_user.id,
    )


@router.post(
    "/employees/{employee_id}/skill-requests/{request_id}/reject",
    response_model=ManagerSkillRequestRejectResponse,
)
def reject_employee_skill_request_endpoint(
    employee_id: UUID,
    request_id: UUID,
    current_user: AuthenticatedUser = Depends(require_manager),
    user_supabase: Client = Depends(get_user_supabase),
):
    """Reject a pending skill request from an employee in the manager's team."""
    return reject_team_employee_skill_request(
        user_supabase=user_supabase,
        employee_id=employee_id,
        request_id=request_id,
        manager_id=current_user.id,
    )
