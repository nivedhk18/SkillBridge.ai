from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

ProficiencyLevel = Literal["beginner", "intermediate", "advanced", "expert"]


class ManagerCatalogSkillCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    skill_name: str = Field(min_length=1, max_length=100)


class ManagerCatalogSkillResponse(BaseModel):
    skill_id: UUID
    skill_name: str


class ManagerSkillCatalogItem(BaseModel):
    """Read-only skill entry from the global skills catalog."""

    model_config = ConfigDict(extra="forbid")

    skill_id: str
    skill_name: str
    category: str | None = None
    description: str | None = None


class ManagerAvailableSkillsResponse(BaseModel):
    """Response wrapper for the global skills catalog."""

    model_config = ConfigDict(extra="forbid")

    skills: list[ManagerSkillCatalogItem]


class ManagerEmployeeSkillItem(BaseModel):
    """Employee skill record including database-enforced verification metadata."""

    model_config = ConfigDict(extra="forbid")

    employee_skill_id: str
    employee_id: str
    skill_id: str
    skill_name: str | None = None
    category: str | None = None
    description: str | None = None
    proficiency_level: ProficiencyLevel
    years_of_experience: float | None = None
    is_verified: bool
    verified_by: str | None = None
    verified_at: str | None = None
    created_at: str | None = None


class ManagerEmployeeSummary(BaseModel):
    """Team employee profile summary with skill and verified-skill counts."""

    model_config = ConfigDict(extra="forbid")

    employee_id: str
    user_id: str | None = None
    name: str | None = None
    email: str | None = None
    account_status: str | None = None
    department: str | None = None
    job_role: str | None = None
    experience_years: float | None = None
    availability_status: str | None = None
    weekly_capacity_hours: float | None = None
    skill_count: int
    verified_skill_count: int


class ManagerEmployeesListResponse(BaseModel):
    """Response wrapper for employees managed by the authenticated manager."""

    model_config = ConfigDict(extra="forbid")

    employees: list[ManagerEmployeeSummary]


class ManagerEmployeeDetailResponse(BaseModel):
    """Detailed view of one team employee and their skills."""

    model_config = ConfigDict(extra="forbid")

    employee: ManagerEmployeeSummary
    skills: list[ManagerEmployeeSkillItem]


class ManagerEmployeeSkillCreate(BaseModel):
    """Request body for adding an initially unverified skill to a team employee."""

    model_config = ConfigDict(extra="forbid")

    skill_id: UUID
    proficiency_level: ProficiencyLevel
    years_of_experience: float | None = Field(default=None, ge=0)


class ManagerEmployeeSkillUpdate(BaseModel):
    """Request body for updating or verifying/unverifying a team employee's skill."""

    model_config = ConfigDict(extra="forbid")

    proficiency_level: ProficiencyLevel | None = None
    years_of_experience: float | None = Field(default=None, ge=0)
    is_verified: bool | None = None


class ManagerEmployeeSkillResponse(BaseModel):
    """Response wrapper for a created or updated team employee skill."""

    model_config = ConfigDict(extra="forbid")

    skill: ManagerEmployeeSkillItem


RequestStatus = Literal["pending", "approved", "rejected"]


class ManagerSkillRequestItem(BaseModel):
    """Employee skill request visible to the assigned manager."""

    model_config = ConfigDict(extra="forbid")

    request_id: str
    employee_id: str
    employee_name: str | None = None
    skill_id: str | None = None
    requested_skill_name: str
    is_catalog_skill: bool
    proficiency_level: ProficiencyLevel
    years_of_experience: float
    status: RequestStatus
    reviewed_by: str | None = None
    reviewed_at: str | None = None
    created_at: str | None = None
    updated_at: str | None = None


class ManagerSkillRequestsResponse(BaseModel):
    """List of skill requests submitted by a team employee."""

    model_config = ConfigDict(extra="forbid")

    requests: list[ManagerSkillRequestItem]


class ManagerSkillRequestApproveResponse(BaseModel):
    """Atomic approval response containing updated request and verified employee skill."""

    model_config = ConfigDict(extra="forbid")

    request: ManagerSkillRequestItem
    skill: ManagerEmployeeSkillItem


class ManagerSkillRequestRejectResponse(BaseModel):
    """Rejection response containing the updated skill request."""

    model_config = ConfigDict(extra="forbid")

    request: ManagerSkillRequestItem
