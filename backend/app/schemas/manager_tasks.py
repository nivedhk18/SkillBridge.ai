from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

ProficiencyLevel = Literal["beginner", "intermediate", "advanced", "expert"]
RequirementImportance = Literal["optional", "important", "essential"]
TaskPriority = Literal["low", "medium", "high", "critical"]
TaskStatus = Literal["pending", "assigned", "in_progress", "completed", "cancelled"]


class TaskRequiredSkillInput(BaseModel):
    """Skill requirement attached when creating a manager task."""

    model_config = ConfigDict(extra="forbid")

    skill_id: UUID
    minimum_proficiency: ProficiencyLevel = "intermediate"
    importance: RequirementImportance = "important"


class ManagerTaskCreate(BaseModel):
    """Request payload for creating a manager-owned task."""

    model_config = ConfigDict(extra="forbid")

    task_title: str = Field(..., min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=4000)
    priority: TaskPriority = "medium"
    difficulty: str | None = Field(default="medium", max_length=50)
    estimated_hours: float | None = Field(default=None, gt=0)
    deadline: str | None = None
    required_skills: list[TaskRequiredSkillInput] = Field(default_factory=list)

    @field_validator("task_title")
    @classmethod
    def validate_task_title(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Task title cannot be empty")
        return stripped

    @field_validator("description", "difficulty", "deadline")
    @classmethod
    def normalize_optional_str(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class ManagerTaskUpdate(BaseModel):
    """Request payload for updating a manager-owned task."""

    model_config = ConfigDict(extra="forbid")

    task_title: str | None = Field(default=None, min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=4000)
    priority: TaskPriority | None = None
    difficulty: str | None = Field(default=None, max_length=50)
    estimated_hours: float | None = Field(default=None, gt=0)
    deadline: str | None = None
    task_status: TaskStatus | None = None
    required_skills: list[TaskRequiredSkillInput] = Field(default_factory=list)

    @field_validator("task_title")
    @classmethod
    def validate_task_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        if not stripped:
            raise ValueError("Task title cannot be empty")
        return stripped

    @field_validator("description", "difficulty", "deadline")
    @classmethod
    def normalize_optional_str(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class ManagerTaskRequiredSkillItem(BaseModel):
    """Required skill metadata returned with a manager task."""

    model_config = ConfigDict(extra="forbid")

    id: str
    skill_id: str
    skill_name: str | None = None
    category: str | None = None
    minimum_proficiency: str | None = None
    importance: str | None = None


class ManagerTaskProgressSummary(BaseModel):
    """Employee progress record attached to an allocation."""

    model_config = ConfigDict(extra="forbid")

    progress_id: str
    allocation_id: str
    progress_percentage: int
    status: str
    updated_at: str | None = None


class ManagerTaskAllocationSummary(BaseModel):
    """Allocation and assignee progress visible to the owning manager."""

    model_config = ConfigDict(extra="forbid")

    allocation_id: str
    task_id: str
    employee_id: str
    employee_name: str | None = None
    employee_email: str | None = None
    employee_job_role: str | None = None
    employee_department: str | None = None
    assigned_at: str | None = None
    allocation_status: str
    progress: ManagerTaskProgressSummary | None = None


class ManagerTaskOverviewItem(BaseModel):
    """Detailed manager task with required skills and allocation progress."""

    model_config = ConfigDict(extra="forbid")

    task_id: str
    task_title: str
    description: str | None = None
    priority: str | None = None
    difficulty: str | None = None
    estimated_hours: float | None = None
    deadline: str | None = None
    task_status: str | None = None
    created_at: str | None = None
    updated_at: str | None = None
    required_skills: list[ManagerTaskRequiredSkillItem]
    allocations: list[ManagerTaskAllocationSummary]


class ManagerTasksOverviewResponse(BaseModel):
    """List of manager-owned tasks with allocation and progress monitoring data."""

    model_config = ConfigDict(extra="forbid")

    tasks: list[ManagerTaskOverviewItem]


class ManagerTaskResponse(BaseModel):
    """Response payload for single task creation or update."""

    model_config = ConfigDict(extra="forbid")

    task: ManagerTaskOverviewItem


class ManagerAllocationMonitorItem(BaseModel):
    """Allocation monitoring row combining task, employee, and progress data."""

    model_config = ConfigDict(extra="forbid")

    allocation_id: str
    task_id: str
    task_title: str | None = None
    task_status: str | None = None
    priority: str | None = None
    estimated_hours: float | None = None
    deadline: str | None = None
    employee_id: str
    employee_name: str | None = None
    employee_email: str | None = None
    employee_job_role: str | None = None
    employee_department: str | None = None
    assigned_at: str | None = None
    allocation_status: str
    progress: ManagerTaskProgressSummary | None = None


class ManagerAllocationsMonitorResponse(BaseModel):
    """List of allocations visible to the authenticated manager."""

    model_config = ConfigDict(extra="forbid")

    allocations: list[ManagerAllocationMonitorItem]
