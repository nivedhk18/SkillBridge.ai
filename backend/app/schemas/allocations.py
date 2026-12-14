from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict


class TaskAllocationCreate(BaseModel):
    """Request body for allocating a team employee to a manager-owned task."""

    model_config = ConfigDict(extra="forbid")

    employee_id: UUID


class TaskAllocationItem(BaseModel):
    """Created allocation record returned by the allocation endpoint."""

    model_config = ConfigDict(extra="forbid")

    allocation_id: str
    task_id: str
    employee_id: str
    assigned_by: str
    assigned_at: str | None = None
    allocation_status: Literal["active", "completed", "cancelled"]


class TaskAllocationResponse(BaseModel):
    """Response payload for a manager-approved task allocation."""

    model_config = ConfigDict(extra="forbid")

    allocation: TaskAllocationItem
    task_status: str
    task_status_updated: bool
