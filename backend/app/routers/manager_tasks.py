from uuid import UUID

from fastapi import APIRouter, Depends, status
from supabase import Client

from app.core.auth import AuthenticatedUser, require_manager
from app.db.user_supabase import get_user_supabase
from app.schemas.manager_tasks import (
    ManagerAllocationsMonitorResponse,
    ManagerTaskCreate,
    ManagerTaskResponse,
    ManagerTasksOverviewResponse,
    ManagerTaskUpdate,
)
from app.services.manager_task_service import (
    create_manager_task,
    get_manager_allocations_monitor,
    get_manager_tasks_overview,
    update_manager_task,
)

router = APIRouter(
    prefix="/api/manager",
    tags=["Manager Tasks & Monitoring"],
)


@router.get("/tasks-overview", response_model=ManagerTasksOverviewResponse)
def list_manager_tasks_overview(
    current_user: AuthenticatedUser = Depends(require_manager),
    user_supabase: Client = Depends(get_user_supabase),
):
    """Return manager-owned tasks with required skills, allocations, and progress."""
    return get_manager_tasks_overview(user_supabase, current_user.id)


@router.post(
    "/tasks",
    response_model=ManagerTaskResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_task(
    payload: ManagerTaskCreate,
    current_user: AuthenticatedUser = Depends(require_manager),
    user_supabase: Client = Depends(get_user_supabase),
):
    """Create a new task owned by the authenticated manager."""
    return create_manager_task(user_supabase, current_user.id, payload)


@router.patch("/tasks/{task_id}", response_model=ManagerTaskResponse)
def patch_task(
    task_id: UUID,
    payload: ManagerTaskUpdate,
    current_user: AuthenticatedUser = Depends(require_manager),
    user_supabase: Client = Depends(get_user_supabase),
):
    """Update a task owned by the authenticated manager."""
    return update_manager_task(user_supabase, task_id, current_user.id, payload)


@router.get("/allocations", response_model=ManagerAllocationsMonitorResponse)
def list_manager_allocations(
    current_user: AuthenticatedUser = Depends(require_manager),
    user_supabase: Client = Depends(get_user_supabase),
):
    """Return task allocations and employee progress visible to the manager."""
    return get_manager_allocations_monitor(user_supabase, current_user.id)
