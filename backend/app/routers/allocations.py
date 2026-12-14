from uuid import UUID

from fastapi import APIRouter, Depends, status
from supabase import Client

from app.core.auth import AuthenticatedUser, require_manager
from app.db.user_supabase import get_user_supabase
from app.schemas.allocations import TaskAllocationCreate, TaskAllocationResponse
from app.services.allocation_service import allocate_task_to_employee

router = APIRouter(
    prefix="/api/manager/tasks",
    tags=["Task Allocations"],
)


@router.post(
    "/{task_id}/allocations",
    response_model=TaskAllocationResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_task_allocation(
    task_id: UUID,
    payload: TaskAllocationCreate,
    current_user: AuthenticatedUser = Depends(require_manager),
    user_supabase: Client = Depends(get_user_supabase),
):
    """Allocate a manager-owned task to an eligible team employee."""
    return allocate_task_to_employee(
        user_supabase=user_supabase,
        task_id=task_id,
        employee_id=payload.employee_id,
        manager_id=current_user.id,
    )
