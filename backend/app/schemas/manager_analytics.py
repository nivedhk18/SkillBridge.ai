from pydantic import BaseModel, ConfigDict


class AnalyticsSummaryMetrics(BaseModel):
    model_config = ConfigDict(extra="forbid")

    total_employees: int
    active_employees: int
    assigned_tasks: int
    completed_tasks: int
    in_progress_tasks: int
    pending_tasks: int
    overdue_tasks: int
    cancelled_tasks: int
    completion_rate: float
    average_progress: float = 0.0


class StatusDistributionItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: str
    label: str
    count: int


class EmployeeWorkloadComparisonItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    employee_id: str
    employee_name: str
    department: str | None = None
    job_role: str | None = None
    account_status: str | None = None
    availability_status: str | None = None
    assigned_tasks: int
    active_allocations: int
    completed_tasks: int
    in_progress_tasks: int
    pending_tasks: int
    overdue_tasks: int
    completion_rate: float
    average_progress: float = 0.0


class TrendBucketItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    bucket: str
    label: str
    assigned_count: int
    completed_count: int


class AnalyticsMetadata(BaseModel):
    model_config = ConfigDict(extra="forbid")

    start_date: str
    end_date: str
    trend_granularity: str
    assigned_timestamp_source: str
    completion_timestamp_source: str
    completion_rate_definition: str
    workload_metric_note: str
    overdue_snapshot_note: str
    highest_workload_employee: str | None = None
    lowest_workload_employee: str | None = None


class ManagerAnalyticsOverviewResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    summary: AnalyticsSummaryMetrics
    status_distribution: list[StatusDistributionItem]
    employee_workload: list[EmployeeWorkloadComparisonItem]
    trends: list[TrendBucketItem]
    metadata: AnalyticsMetadata
