from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


TaskProgressStatus = Literal[
    "pending",
    "in_progress",
    "completed",
    "overdue",
]


class TaskProgressCreate(BaseModel):
    """Request body for creating an employee's initial task progress record."""

    model_config = ConfigDict(extra="forbid")

    progress_percentage: int = Field(ge=0, le=100, strict=True)
    status: TaskProgressStatus


class TaskProgressUpdate(BaseModel):
    """Request body for updating an employee's existing task progress record."""

    model_config = ConfigDict(extra="forbid")

    progress_percentage: int | None = Field(default=None, ge=0, le=100, strict=True)
    status: TaskProgressStatus | None = None
