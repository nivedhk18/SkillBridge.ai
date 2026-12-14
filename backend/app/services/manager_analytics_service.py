import logging
from datetime import date, datetime, time, timedelta, timezone
from typing import Any

from fastapi import HTTPException
from postgrest.exceptions import APIError
from supabase import Client

logger = logging.getLogger("uvicorn.error")

MAX_RANGE_DAYS = 730


def _norm(value: Any) -> str:
    return str(value or "").strip().lower()


def _parse_date_range(
    start_date_str: str | None,
    end_date_str: str | None,
) -> tuple[date, date]:
    today_utc = datetime.now(timezone.utc).date()
    try:
        end_d = date.fromisoformat(end_date_str) if end_date_str else today_utc
        start_d = (
            date.fromisoformat(start_date_str)
            if start_date_str
            else (end_d - timedelta(days=29))
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail="Invalid date format. Expected YYYY-MM-DD.",
        ) from exc

    if start_d > end_d:
        raise HTTPException(
            status_code=422,
            detail="start_date cannot be after end_date.",
        )

    if (end_d - start_d).days > MAX_RANGE_DAYS:
        raise HTTPException(
            status_code=422,
            detail=f"Date range cannot exceed {MAX_RANGE_DAYS} days.",
        )

    return start_d, end_d


def _parse_iso_datetime(value: Any) -> datetime | None:
    if not value:
        return None
    raw = str(value).strip()
    if raw.endswith("Z"):
        raw = f"{raw[:-1]}+00:00"
    try:
        dt = datetime.fromisoformat(raw)
    except ValueError:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _bucket_key_and_label(dt: datetime, granularity: str) -> tuple[str, str]:
    if granularity == "month":
        return dt.strftime("%Y-%m"), dt.strftime("%b %Y")
    # ISO week start (Monday)
    monday = (dt - timedelta(days=dt.weekday())).date()
    return monday.isoformat(), monday.strftime("%b %d")


def _classify_effective_status(
    allocation_status: str,
    task_status: str,
    progress_row: dict[str, Any] | None,
) -> str:
    prog_status = _norm(progress_row.get("status")) if progress_row else ""
    if allocation_status == "completed" or prog_status == "completed" or task_status == "completed":
        return "completed"
    if prog_status == "overdue":
        return "overdue"
    if prog_status == "in_progress":
        return "in_progress"
    return "pending"


def compute_manager_analytics(
    *,
    employees_rows: list[dict[str, Any]],
    users_by_id: dict[str, dict[str, Any]],
    allocation_rows: list[dict[str, Any]],
    start_date: date,
    end_date: date,
) -> dict[str, Any]:
    """Compute manager analytics deterministically from team employees and allocations."""
    start_dt = datetime.combine(start_date, time.min, tzinfo=timezone.utc)
    end_dt = datetime.combine(end_date, time.max, tzinfo=timezone.utc)
    range_days = (end_date - start_date).days + 1
    granularity = "month" if range_days > 90 else "week"

    # Build team roster map
    team_map: dict[str, dict[str, Any]] = {}
    active_employees_count = 0

    for emp in employees_rows:
        eid = str(emp.get("employee_id") or "")
        if not eid or eid in team_map:
            continue
        uid = str(emp.get("user_id") or "")
        u_info = users_by_id.get(uid, {})
        account_status = _norm(u_info.get("account_status")) or None
        if account_status == "active":
            active_employees_count += 1

        raw_name = (u_info.get("name") or "").strip()
        display_name = (
            raw_name
            if raw_name and raw_name.lower() != "string"
            else (u_info.get("email") or "Team Member")
        )

        team_map[eid] = {
            "employee_id": eid,
            "employee_name": display_name,
            "department": emp.get("department"),
            "job_role": emp.get("job_role"),
            "account_status": account_status,
            "availability_status": emp.get("availability_status"),
            "assigned_tasks": 0,
            "active_allocations": 0,
            "completed_tasks": 0,
            "in_progress_tasks": 0,
            "pending_tasks": 0,
            "overdue_tasks": 0,
            "completion_rate": 0.0,
            "average_progress": 0.0,
            "_progress_sum": 0.0,
        }

    # Deduplicate allocations by allocation_id
    seen_allocations: set[str] = set()
    assigned_total = 0
    completed_total = 0
    in_progress_total = 0
    pending_total = 0
    overdue_total = 0
    cancelled_total = 0
    progress_sum_total = 0.0

    trend_buckets: dict[str, dict[str, Any]] = {}

    def ensure_bucket(dt: datetime) -> dict[str, Any]:
        key, label = _bucket_key_and_label(dt, granularity)
        if key not in trend_buckets:
            trend_buckets[key] = {
                "bucket": key,
                "label": label,
                "assigned_count": 0,
                "completed_count": 0,
            }
        return trend_buckets[key]

    for row in allocation_rows:
        alloc_id = str(row.get("allocation_id") or "")
        if not alloc_id or alloc_id in seen_allocations:
            continue
        seen_allocations.add(alloc_id)

        eid = str(row.get("employee_id") or "")
        if eid not in team_map:
            continue

        alloc_status = _norm(row.get("allocation_status")) or "active"
        assigned_dt = _parse_iso_datetime(row.get("assigned_at"))

        # Track current active allocations regardless of date filter for snapshot workload
        if alloc_status == "active":
            team_map[eid]["active_allocations"] += 1

        # Date range filter applies to assigned_at
        if assigned_dt is None or assigned_dt < start_dt or assigned_dt > end_dt:
            continue

        if alloc_status == "cancelled":
            cancelled_total += 1
            continue

        task_info = row.get("tasks") if isinstance(row.get("tasks"), dict) else {}
        task_status = _norm(task_info.get("task_status"))

        raw_progress = row.get("task_progress")
        progress_row = (
            raw_progress[0]
            if isinstance(raw_progress, list) and raw_progress
            else (raw_progress if isinstance(raw_progress, dict) else None)
        )

        effective_status = _classify_effective_status(alloc_status, task_status, progress_row)

        assigned_total += 1
        team_map[eid]["assigned_tasks"] += 1
        ensure_bucket(assigned_dt)["assigned_count"] += 1

        raw_pct = progress_row.get("progress_percentage") if progress_row else None
        if raw_pct is not None:
            task_pct = max(0.0, min(100.0, float(raw_pct)))
        elif effective_status == "completed":
            task_pct = 100.0
        else:
            task_pct = 0.0
        progress_sum_total += task_pct
        team_map[eid]["_progress_sum"] += task_pct

        if effective_status == "completed":
            completed_total += 1
            team_map[eid]["completed_tasks"] += 1
            completed_dt = _parse_iso_datetime(
                progress_row.get("updated_at") if progress_row else None
            )
            if completed_dt and start_dt <= completed_dt <= end_dt:
                ensure_bucket(completed_dt)["completed_count"] += 1
        elif effective_status == "overdue":
            overdue_total += 1
            team_map[eid]["overdue_tasks"] += 1
        elif effective_status == "in_progress":
            in_progress_total += 1
            team_map[eid]["in_progress_tasks"] += 1
        else:
            pending_total += 1
            team_map[eid]["pending_tasks"] += 1

    # Compute per-employee completion rates and average progress, then sort
    employee_workload = list(team_map.values())
    for item in employee_workload:
        total_emp = item["assigned_tasks"]
        prog_sum = item.pop("_progress_sum", 0.0)
        item["completion_rate"] = (
            round((item["completed_tasks"] / total_emp) * 100, 1) if total_emp > 0 else 0.0
        )
        item["average_progress"] = (
            round(prog_sum / total_emp, 1) if total_emp > 0 else 0.0
        )

    employee_workload.sort(
        key=lambda e: (-e["assigned_tasks"], -e["overdue_tasks"], e["employee_name"].lower())
    )

    highest_emp = None
    lowest_emp = None
    if employee_workload:
        highest_emp = f"{employee_workload[0]['employee_name']} ({employee_workload[0]['assigned_tasks']} assigned)"
        lowest_item = min(employee_workload, key=lambda e: (e["assigned_tasks"], e["employee_name"].lower()))
        lowest_emp = f"{lowest_item['employee_name']} ({lowest_item['assigned_tasks']} assigned)"

    overall_completion_rate = (
        round((completed_total / assigned_total) * 100, 1) if assigned_total > 0 else 0.0
    )
    overall_avg_progress = (
        round(progress_sum_total / assigned_total, 1) if assigned_total > 0 else 0.0
    )

    sorted_trends = [trend_buckets[k] for k in sorted(trend_buckets.keys())]

    return {
        "summary": {
            "total_employees": len(team_map),
            "active_employees": active_employees_count,
            "assigned_tasks": assigned_total,
            "completed_tasks": completed_total,
            "in_progress_tasks": in_progress_total,
            "pending_tasks": pending_total,
            "overdue_tasks": overdue_total,
            "cancelled_tasks": cancelled_total,
            "completion_rate": overall_completion_rate,
            "average_progress": overall_avg_progress,
        },
        "status_distribution": [
            {"status": "completed", "label": "Completed", "count": completed_total},
            {"status": "in_progress", "label": "In Progress", "count": in_progress_total},
            {"status": "pending", "label": "Pending", "count": pending_total},
            {"status": "overdue", "label": "Overdue", "count": overdue_total},
        ],
        "employee_workload": employee_workload,
        "trends": sorted_trends,
        "metadata": {
            "start_date": start_date.isoformat(),
            "end_date": end_date.isoformat(),
            "trend_granularity": granularity,
            "assigned_timestamp_source": "allocations.assigned_at",
            "completion_timestamp_source": (
                "task_progress.updated_at for completed tasks (tasks without a progress timestamp "
                "are included in totals but omitted from completion time buckets)"
            ),
            "completion_rate_definition": "completed_tasks / non_cancelled_assigned_tasks * 100",
            "workload_metric_note": (
                "Workload comparison uses assigned task counts and active allocation counts "
                "from allocations rather than an arbitrary percentage."
            ),
            "overdue_snapshot_note": (
                "Overdue status reflects the current task_progress.status snapshot for tasks "
                "assigned within the selected date range."
            ),
            "highest_workload_employee": highest_emp,
            "lowest_workload_employee": lowest_emp,
        },
    }


def get_manager_analytics_overview(
    user_supabase: Client,
    manager_id: str,
    start_date_str: str | None = None,
    end_date_str: str | None = None,
) -> dict[str, Any]:
    """Fetch manager-scoped team, allocations, and progress data and compute analytics."""
    start_d, end_d = _parse_date_range(start_date_str, end_date_str)
    manager_id_str = str(manager_id)

    try:
        emp_res = (
            user_supabase.table("employees")
            .select("employee_id, user_id, department, job_role, availability_status")
            .eq("manager_id", manager_id_str)
            .execute()
        )
    except APIError as exc:
        code = getattr(exc, "code", None)
        logger.error("PostgREST error loading manager team for analytics: code=%s", code)
        if code == "42501":
            raise HTTPException(status_code=403, detail="Permission denied") from exc
        raise HTTPException(status_code=500, detail="Unable to load team analytics") from exc

    employees_rows = emp_res.data or []
    if not employees_rows:
        return compute_manager_analytics(
            employees_rows=[],
            users_by_id={},
            allocation_rows=[],
            start_date=start_d,
            end_date=end_d,
        )

    user_ids = list({str(row["user_id"]) for row in employees_rows if row.get("user_id")})
    employee_ids = list({str(row["employee_id"]) for row in employees_rows if row.get("employee_id")})

    users_by_id: dict[str, dict[str, Any]] = {}
    if user_ids:
        try:
            user_res = (
                user_supabase.table("users")
                .select("user_id, name, email, account_status")
                .in_("user_id", user_ids)
                .execute()
            )
            for u in user_res.data or []:
                users_by_id[str(u["user_id"])] = u
        except APIError as exc:
            code = getattr(exc, "code", None)
            logger.error("PostgREST error loading users for analytics: code=%s", code)
            if code == "42501":
                raise HTTPException(status_code=403, detail="Permission denied") from exc
            raise HTTPException(status_code=500, detail="Unable to load team users") from exc

    allocation_rows: list[dict[str, Any]] = []
    if employee_ids:
        try:
            alloc_res = (
                user_supabase.table("allocations")
                .select(
                    "allocation_id, task_id, employee_id, assigned_at, allocation_status, "
                    "tasks(task_id, task_status), "
                    "task_progress(progress_id, progress_percentage, status, updated_at)"
                )
                .in_("employee_id", employee_ids)
                .execute()
            )
            allocation_rows = alloc_res.data or []
        except APIError as exc:
            code = getattr(exc, "code", None)
            logger.error("PostgREST error loading allocations for analytics: code=%s", code)
            if code == "42501":
                raise HTTPException(status_code=403, detail="Permission denied") from exc
            raise HTTPException(status_code=500, detail="Unable to load team allocations") from exc

    return compute_manager_analytics(
        employees_rows=employees_rows,
        users_by_id=users_by_id,
        allocation_rows=allocation_rows,
        start_date=start_d,
        end_date=end_d,
    )
