from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ProfileUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=100)


class EmployeeSkillCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    skill_id: str
    proficiency_level: str
    years_of_experience: float | None = Field(default=None, ge=0)


class EmployeeSkillRequestCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    skill_id: UUID | None = None
    requested_skill_name: str | None = Field(default=None, max_length=100)
    proficiency_level: Literal["beginner", "intermediate", "advanced", "expert"]
    years_of_experience: float = Field(default=0, ge=0)

    @model_validator(mode="after")
    def validate_skill_reference(self):
        cleaned_name = (self.requested_skill_name or "").strip()
        self.requested_skill_name = cleaned_name or None
        if self.skill_id is None and not self.requested_skill_name:
            raise ValueError("Either skill_id or requested_skill_name must be provided")
        return self


class EmployeeSkillRequestItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    request_id: str
    employee_id: str
    skill_id: str | None = None
    requested_skill_name: str
    is_catalog_skill: bool
    proficiency_level: Literal["beginner", "intermediate", "advanced", "expert"]
    years_of_experience: float
    status: Literal["pending", "approved", "rejected"]
    reviewed_by: str | None = None
    reviewed_at: str | None = None
    created_at: str | None = None
    updated_at: str | None = None


class EmployeeSkillRequestsResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    requests: list[EmployeeSkillRequestItem]


class EmployeeSkillUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    proficiency_level: Literal[
        "beginner",
        "intermediate",
        "advanced",
        "expert",
    ] | None = None

    years_of_experience: float | None = Field(default=None, ge=0)


class EmployeeSkillRequestCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    skill_id: UUID | None = None
    requested_skill_name: str | None = Field(default=None, max_length=100)
    proficiency_level: Literal["beginner", "intermediate", "advanced", "expert"]
    years_of_experience: float = Field(default=0, ge=0)

    @model_validator(mode="after")
    def validate_skill_reference(self):
        cleaned_name = (self.requested_skill_name or "").strip()
        self.requested_skill_name = cleaned_name or None
        if self.skill_id is None and not self.requested_skill_name:
            raise ValueError("Either skill_id or requested_skill_name must be provided")
        return self


class EmployeeSkillRequestItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    request_id: str
    employee_id: str
    skill_id: str | None = None
    requested_skill_name: str
    is_catalog_skill: bool
    proficiency_level: Literal["beginner", "intermediate", "advanced", "expert"]
    years_of_experience: float
    status: Literal["pending", "approved", "rejected"]
    reviewed_by: str | None = None
    reviewed_at: str | None = None
    created_at: str | None = None
    updated_at: str | None = None


class EmployeeSkillRequestsResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    requests: list[EmployeeSkillRequestItem]


SkillMatchStatus = Literal["matched", "proficiency_gap", "missing"]


class SkillGapSummary(BaseModel):
    model_config = ConfigDict(extra="forbid")

    active_task_count: int
    total_required_skills: int
    matched_skills: int
    missing_skills: int
    proficiency_gaps: int
    match_percentage: float


class SkillGapRequirementItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    skill_id: str
    skill_name: str
    category: str | None = None
    required_proficiency: str
    employee_proficiency: str | None = None
    importance: str
    status: SkillMatchStatus
    awaiting_verification: bool = False
    unverified_proficiency: str | None = None


class SkillGapItem(SkillGapRequirementItem):
    model_config = ConfigDict(extra="forbid")

    suggestion: str


class SkillGapTaskAnalysis(BaseModel):
    model_config = ConfigDict(extra="forbid")

    task_id: str
    allocation_id: str
    task_title: str
    priority: str | None = None
    deadline: str | None = None
    estimated_hours: float | None = None
    task_status: str | None = None
    requirements: list[SkillGapRequirementItem]


class UnverifiedEmployeeSkillItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    employee_skill_id: str
    skill_id: str
    skill_name: str
    category: str | None = None
    proficiency_level: str
    years_of_experience: float | None = None


class SkillGapAnalysisResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    summary: SkillGapSummary
    tasks: list[SkillGapTaskAnalysis]
    skill_gaps: list[SkillGapItem]
    matched_skills: list[SkillGapRequirementItem]
    unverified_skills: list[UnverifiedEmployeeSkillItem]
