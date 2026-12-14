from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

ProficiencyLevel = Literal["beginner", "intermediate", "advanced", "expert"]
RequirementImportance = Literal["optional", "important", "essential"]
FitStatus = Literal["strong_fit", "good_fit", "partial_fit", "ineligible"]


class SkillMatchItem(BaseModel):
    """Details of how an employee's skill compares to a task requirement."""

    model_config = ConfigDict(extra="forbid")

    skill_id: str
    skill_name: str | None = None
    importance: str | None = None
    minimum_proficiency: str | None = None
    employee_proficiency: str | None = None
    years_of_experience: float | None = None
    status: Literal["matched", "below_minimum", "missing", "unverified"]


class ScoreBreakdown(BaseModel):
    """Component-level deterministic score breakdown."""

    model_config = ConfigDict(extra="forbid")

    skill_score: float
    availability_score: float
    workload_score: float
    max_skill_score: float
    max_availability_score: float
    max_workload_score: float


class CandidateWorkloadSummary(BaseModel):
    """Observed active allocation and capacity metrics without inventing hidden data."""

    model_config = ConfigDict(extra="forbid")

    active_allocation_count: int
    visible_estimated_hours_total: float
    hidden_task_count: int
    weekly_capacity_hours: float | None = None
    workload_data_complete: bool


class CandidateRecommendation(BaseModel):
    """Ranked candidate recommendation with fit classification and explanation."""

    model_config = ConfigDict(extra="forbid")

    rank: int
    employee_id: str
    user_id: str | None = None
    name: str | None = None
    email: str | None = None
    department: str | None = None
    job_role: str | None = None
    availability_status: str | None = None
    total_score: float
    fit_status: FitStatus
    score_breakdown: ScoreBreakdown
    matched_skills: list[SkillMatchItem]
    unverified_skills: list[SkillMatchItem] = Field(default_factory=list)
    below_minimum_skills: list[SkillMatchItem]
    missing_skills: list[SkillMatchItem]
    workload_summary: CandidateWorkloadSummary
    limitations: list[str]
    explanation: str


class TaskSummary(BaseModel):
    """Summary of the task being evaluated for employee recommendations."""

    model_config = ConfigDict(extra="forbid")

    task_id: str
    task_title: str
    priority: str | None = None
    difficulty: str | None = None
    estimated_hours: float | None = None
    deadline: str | None = None
    task_status: str | None = None
    required_skills_count: int


class TaskRecommendationsResponse(BaseModel):
    """Read-only ranked recommendation payload for a manager's task."""

    model_config = ConfigDict(extra="forbid")

    task: TaskSummary
    scoring_weights: dict[str, float]
    recommendations: list[CandidateRecommendation]


class AgentCandidateNarrative(BaseModel):
    """Structured narrative returned by Gemini for one candidate."""

    model_config = ConfigDict(extra="forbid")

    employee_id: str
    explanation: str


class AgentNarrativeOutput(BaseModel):
    """Structured narrative payload produced by Gemini."""

    model_config = ConfigDict(extra="forbid")

    executive_summary: str
    candidate_narratives: list[AgentCandidateNarrative]


class ManagerTaskListItem(BaseModel):
    """Read-only summary of a manager-owned task for selection."""

    model_config = ConfigDict(extra="forbid")

    task_id: str
    task_title: str
    priority: str | None = None
    difficulty: str | None = None
    estimated_hours: float | None = None
    deadline: str | None = None
    task_status: str | None = None


class ManagerTasksResponse(BaseModel):
    """Read-only list of tasks created by the authenticated manager."""

    model_config = ConfigDict(extra="forbid")

    tasks: list[ManagerTaskListItem]


class AgentTaskRecommendationsResponse(TaskRecommendationsResponse):
    """Authoritative deterministic rankings enriched with read-only agent narratives."""

    model_config = ConfigDict(extra="forbid")

    executive_summary: str
    llm_used: bool
    llm_model: str | None = None
    fallback_reason: str | None = None
    data_quality_warnings: list[str]
    requires_manager_approval: bool = True
