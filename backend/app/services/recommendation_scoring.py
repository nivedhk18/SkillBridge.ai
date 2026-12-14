from typing import Any

# Centralized deterministic scoring configuration (total max score = 100.0)
PROFICIENCY_LEVELS: dict[str, int] = {
    "beginner": 1,
    "intermediate": 2,
    "advanced": 3,
    "expert": 4,
}

IMPORTANCE_WEIGHTS: dict[str, float] = {
    "essential": 3.0,
    "important": 2.0,
    "optional": 1.0,
}

SCORING_WEIGHTS: dict[str, float] = {
    "skill_match": 65.0,
    "availability": 20.0,
    "workload": 15.0,
}

AVAILABILITY_MULTIPLIERS: dict[str, float] = {
    "available": 1.0,
    "busy": 0.4,
    "unavailable": 0.0,
}

FIT_TIER_ORDER: dict[str, int] = {
    "strong_fit": 0,
    "good_fit": 1,
    "partial_fit": 2,
    "ineligible": 3,
}

BELOW_MINIMUM_CAP_RATIO = 0.6
INCOMPLETE_WORKLOAD_BASE_SCORE = 10.0
INCOMPLETE_WORKLOAD_COUNT_PENALTY = 2.5
STRONG_FIT_THRESHOLD = 80.0


def _normalize_str(value: Any) -> str:
    return str(value or "").strip().lower()


def _index_candidate_skills(skills: list[dict]) -> dict[str, dict]:
    """Prefer verified records, then the highest proficiency for each skill."""
    indexed: dict[str, dict] = {}
    for entry in skills or []:
        sid = str(entry.get("skill_id") or "")
        if not sid:
            continue
        existing = indexed.get(sid)
        if existing is None:
            indexed[sid] = entry
            continue
        current_lvl = PROFICIENCY_LEVELS.get(_normalize_str(entry.get("proficiency_level")), 0)
        prev_lvl = PROFICIENCY_LEVELS.get(_normalize_str(existing.get("proficiency_level")), 0)
        if (entry.get("is_verified") is True, current_lvl) > (
            existing.get("is_verified") is True, prev_lvl
        ):
            indexed[sid] = entry
    return indexed


def _evaluate_skills(
    required_skills: list[dict],
    candidate_skills: list[dict],
) -> dict[str, Any]:
    """Compare task required skills against candidate skills and proficiency levels."""
    if not required_skills:
        return {
            "skill_score": 0.0,
            "matched_skills": [],
            "unverified_skills": [],
            "below_minimum_skills": [],
            "missing_skills": [],
            "missing_essential": False,
            "below_essential": False,
            "has_requirements": False,
            "limitations": [
                "No required skills are defined for this task; skill suitability cannot be evaluated."
            ],
        }

    candidate_by_id = _index_candidate_skills(candidate_skills)
    matched: list[dict] = []
    unverified: list[dict] = []
    below_minimum: list[dict] = []
    missing: list[dict] = []
    limitations: list[str] = []
    missing_essential = False
    below_essential = False

    weighted_score_sum = 0.0
    total_weight = 0.0

    for req in required_skills:
        skill_id = str(req.get("skill_id") or "")
        raw_skill = req.get("skills")
        skill_info = raw_skill if isinstance(raw_skill, dict) else {}
        skill_name = skill_info.get("skill_name") or req.get("skill_name")

        importance_norm = _normalize_str(req.get("importance")) or "important"
        weight = IMPORTANCE_WEIGHTS.get(importance_norm, 2.0)
        total_weight += weight

        min_prof_norm = _normalize_str(req.get("minimum_proficiency"))
        min_level = PROFICIENCY_LEVELS.get(min_prof_norm)

        emp_skill = candidate_by_id.get(skill_id)
        if emp_skill is None:
            if importance_norm == "essential":
                missing_essential = True
            missing.append(
                {
                    "skill_id": skill_id,
                    "skill_name": skill_name,
                    "importance": importance_norm,
                    "minimum_proficiency": min_prof_norm or None,
                    "employee_proficiency": None,
                    "years_of_experience": None,
                    "status": "missing",
                }
            )
            continue

        emp_prof_norm = _normalize_str(emp_skill.get("proficiency_level"))
        emp_level = PROFICIENCY_LEVELS.get(emp_prof_norm)
        years_exp = emp_skill.get("years_of_experience")

        if emp_skill.get("is_verified") is not True:
            if importance_norm == "essential":
                missing_essential = True
            unverified.append(
                {
                    "skill_id": skill_id,
                    "skill_name": skill_name,
                    "importance": importance_norm,
                    "minimum_proficiency": min_prof_norm or None,
                    "employee_proficiency": emp_prof_norm or None,
                    "years_of_experience": years_exp,
                    "status": "unverified",
                }
            )
            continue

        if min_level is None:
            ratio = 1.0
            status = "matched"
            matched.append(
                {
                    "skill_id": skill_id,
                    "skill_name": skill_name,
                    "importance": importance_norm,
                    "minimum_proficiency": min_prof_norm or None,
                    "employee_proficiency": emp_prof_norm or None,
                    "years_of_experience": years_exp,
                    "status": status,
                }
            )
        elif emp_level is None:
            ratio = 0.3
            status = "below_minimum"
            if importance_norm == "essential":
                below_essential = True
            limitations.append(
                f"Employee proficiency for '{skill_name or skill_id}' is missing or unrecognized."
            )
            below_minimum.append(
                {
                    "skill_id": skill_id,
                    "skill_name": skill_name,
                    "importance": importance_norm,
                    "minimum_proficiency": min_prof_norm,
                    "employee_proficiency": emp_prof_norm or None,
                    "years_of_experience": years_exp,
                    "status": status,
                }
            )
        elif emp_level >= min_level:
            ratio = 1.0
            status = "matched"
            matched.append(
                {
                    "skill_id": skill_id,
                    "skill_name": skill_name,
                    "importance": importance_norm,
                    "minimum_proficiency": min_prof_norm,
                    "employee_proficiency": emp_prof_norm,
                    "years_of_experience": years_exp,
                    "status": status,
                }
            )
        else:
            ratio = (emp_level / min_level) * BELOW_MINIMUM_CAP_RATIO
            status = "below_minimum"
            if importance_norm == "essential":
                below_essential = True
            below_minimum.append(
                {
                    "skill_id": skill_id,
                    "skill_name": skill_name,
                    "importance": importance_norm,
                    "minimum_proficiency": min_prof_norm,
                    "employee_proficiency": emp_prof_norm,
                    "years_of_experience": years_exp,
                    "status": status,
                }
            )

        weighted_score_sum += ratio * weight

    skill_score = (
        round((weighted_score_sum / total_weight) * SCORING_WEIGHTS["skill_match"], 2)
        if total_weight > 0
        else SCORING_WEIGHTS["skill_match"]
    )

    return {
        "skill_score": skill_score,
        "matched_skills": matched,
        "unverified_skills": unverified,
        "below_minimum_skills": below_minimum,
        "missing_skills": missing,
        "missing_essential": missing_essential,
        "below_essential": below_essential,
        "has_requirements": True,
        "limitations": limitations,
    }


def _evaluate_availability(availability_status: Any) -> tuple[float, str, list[str]]:
    """Score employee availability_status."""
    avail_norm = _normalize_str(availability_status)
    if avail_norm in AVAILABILITY_MULTIPLIERS:
        score = round(
            AVAILABILITY_MULTIPLIERS[avail_norm] * SCORING_WEIGHTS["availability"],
            2,
        )
        return score, avail_norm, []

    score = round(0.5 * SCORING_WEIGHTS["availability"], 2)
    return (
        score,
        avail_norm,
        ["Employee availability_status is missing or unrecognized."],
    )


def _evaluate_workload(candidate: dict) -> dict[str, Any]:
    """Score active allocation workload and flag any incomplete/hidden data."""
    raw_workload = candidate.get("workload")
    raw_capacity = candidate.get("weekly_capacity_hours")
    weekly_capacity = float(raw_capacity) if raw_capacity is not None else None
    limitations: list[str] = []

    if not isinstance(raw_workload, dict):
        limitations.append("Workload data is unavailable.")
        return {
            "workload_score": round(INCOMPLETE_WORKLOAD_BASE_SCORE, 2),
            "summary": {
                "active_allocation_count": 0,
                "visible_estimated_hours_total": 0.0,
                "hidden_task_count": 0,
                "weekly_capacity_hours": weekly_capacity,
                "workload_data_complete": False,
            },
            "active_allocations": [],
            "limitations": limitations,
        }

    active_allocations = raw_workload.get("active_allocations") or []
    active_count = int(raw_workload.get("active_allocation_count") or 0)
    visible_hours = float(raw_workload.get("visible_estimated_hours_total") or 0.0)
    hidden_count = int(raw_workload.get("hidden_task_count") or 0)

    missing_hours_count = sum(
        1
        for alloc in active_allocations
        if alloc.get("task_visible", True) and alloc.get("estimated_hours") is None
    )

    if hidden_count > 0:
        limitations.append(
            f"{hidden_count} active allocation(s) have task details hidden under RLS; total task estimated hours may be higher."
        )
    if missing_hours_count > 0:
        limitations.append(
            f"{missing_hours_count} active allocation(s) have no estimated_hours recorded."
        )
    if weekly_capacity is None or weekly_capacity <= 0:
        limitations.append("Employee weekly_capacity_hours is missing or zero.")

    workload_complete = (
        hidden_count == 0
        and missing_hours_count == 0
        and weekly_capacity is not None
        and weekly_capacity > 0
    )

    if workload_complete:
        hours_ratio = min(1.0, visible_hours / weekly_capacity)
        count_ratio = min(1.0, active_count / 5.0)
        deduction = (hours_ratio * 11.0) + (count_ratio * 4.0)
        workload_score = round(max(0.0, SCORING_WEIGHTS["workload"] - deduction), 2)
    else:
        workload_score = round(
            max(
                0.0,
                INCOMPLETE_WORKLOAD_BASE_SCORE
                - (active_count * INCOMPLETE_WORKLOAD_COUNT_PENALTY),
            ),
            2,
        )

    return {
        "workload_score": workload_score,
        "summary": {
            "active_allocation_count": active_count,
            "visible_estimated_hours_total": round(visible_hours, 2),
            "hidden_task_count": hidden_count,
            "weekly_capacity_hours": weekly_capacity,
            "workload_data_complete": workload_complete,
        },
        "active_allocations": active_allocations,
        "limitations": limitations,
    }


def _determine_fit_status(
    *,
    avail_norm: str,
    account_status_norm: str,
    already_assigned: bool,
    has_requirements: bool,
    missing_essential: bool,
    below_essential: bool,
    total_score: float,
) -> str:
    if (
        (account_status_norm and account_status_norm != "active")
        or avail_norm == "unavailable"
        or already_assigned
    ):
        return "ineligible"
    if not has_requirements:
        return "good_fit"
    if missing_essential or below_essential:
        return "partial_fit"
    if total_score >= STRONG_FIT_THRESHOLD:
        return "strong_fit"
    return "good_fit"


def _build_explanation(
    *,
    fit_status: str,
    avail_norm: str,
    account_status_norm: str,
    already_assigned: bool,
    skill_eval: dict[str, Any],
    workload_summary: dict[str, Any],
    limitations: list[str],
) -> str:
    parts: list[str] = []

    if already_assigned:
        parts.append("Ineligible: already actively allocated to this task.")
    elif account_status_norm and account_status_norm != "active":
        parts.append(f"Ineligible: account status is '{account_status_norm}'.")
    elif avail_norm == "unavailable":
        parts.append("Ineligible: employee availability status is 'unavailable'.")

    if not skill_eval["has_requirements"]:
        parts.append("No required skills are specified for this task.")
    else:
        matched_names = [
            item["skill_name"] or item["skill_id"]
            for item in skill_eval["matched_skills"]
        ]
        if matched_names:
            parts.append(f"Meets requirements for: {', '.join(matched_names)}.")

        below_labels = [
            f"{item['skill_name'] or item['skill_id']} ({item['employee_proficiency'] or 'unknown'} < {item['minimum_proficiency']})"
            for item in skill_eval["below_minimum_skills"]
        ]
        if below_labels:
            parts.append(f"Below minimum proficiency in: {', '.join(below_labels)}.")

        missing_labels = [
            f"{item['skill_name'] or item['skill_id']} [{item['importance']}]"
            for item in skill_eval["missing_skills"]
        ]
        if missing_labels:
            parts.append(f"Missing skills: {', '.join(missing_labels)}.")

        unverified_names = [
            item["skill_name"] or item["skill_id"]
            for item in skill_eval["unverified_skills"]
        ]
        if unverified_names:
            parts.append(f"Awaiting verification: {', '.join(unverified_names)}.")

    capacity_text = (
        f"; capacity {workload_summary['weekly_capacity_hours']} hrs/week"
        if workload_summary["weekly_capacity_hours"] is not None
        else ""
    )
    parts.append(
        f"Availability is {avail_norm or 'unknown'}; "
        f"{workload_summary['active_allocation_count']} active allocation(s) "
        f"with {workload_summary['visible_estimated_hours_total']} visible task estimated hours"
        f"{capacity_text}."
    )

    if limitations:
        parts.append(f"Limitations: {' '.join(limitations)}")

    return " ".join(parts)


def score_candidate_for_task(task: dict, candidate: dict) -> dict:
    """Compute a transparent, deterministic score and explanation for one candidate."""
    required_skills = task.get("task_required_skills") or []
    candidate_skills = candidate.get("skills") or []

    skill_eval = _evaluate_skills(required_skills, candidate_skills)
    avail_score, avail_norm, avail_limitations = _evaluate_availability(
        candidate.get("availability_status")
    )
    workload_eval = _evaluate_workload(candidate)

    total_score = round(
        skill_eval["skill_score"] + avail_score + workload_eval["workload_score"],
        2,
    )

    task_id = str(task.get("task_id") or "")
    already_assigned = bool(task_id) and any(
        str(alloc.get("task_id") or "") == task_id
        for alloc in workload_eval["active_allocations"]
    )
    account_status_norm = _normalize_str(candidate.get("account_status"))

    fit_status = _determine_fit_status(
        avail_norm=avail_norm,
        account_status_norm=account_status_norm,
        already_assigned=already_assigned,
        has_requirements=skill_eval["has_requirements"],
        missing_essential=skill_eval["missing_essential"],
        below_essential=skill_eval["below_essential"],
        total_score=total_score,
    )

    limitations = [*skill_eval["limitations"], *avail_limitations, *workload_eval["limitations"]]
    if already_assigned:
        limitations.append("Employee already has an active allocation for this task.")
    if account_status_norm and account_status_norm != "active":
        limitations.append(f"Account status is '{account_status_norm}'.")

    explanation = _build_explanation(
        fit_status=fit_status,
        avail_norm=avail_norm,
        account_status_norm=account_status_norm,
        already_assigned=already_assigned,
        skill_eval=skill_eval,
        workload_summary=workload_eval["summary"],
        limitations=limitations,
    )

    return {
        "rank": 0,
        "employee_id": str(candidate.get("employee_id") or ""),
        "user_id": str(candidate["user_id"]) if candidate.get("user_id") else None,
        "name": candidate.get("name"),
        "email": candidate.get("email"),
        "department": candidate.get("department"),
        "job_role": candidate.get("job_role"),
        "availability_status": candidate.get("availability_status"),
        "total_score": total_score,
        "fit_status": fit_status,
        "score_breakdown": {
            "skill_score": skill_eval["skill_score"],
            "availability_score": avail_score,
            "workload_score": workload_eval["workload_score"],
            "max_skill_score": SCORING_WEIGHTS["skill_match"],
            "max_availability_score": SCORING_WEIGHTS["availability"],
            "max_workload_score": SCORING_WEIGHTS["workload"],
        },
        "matched_skills": skill_eval["matched_skills"],
        "unverified_skills": skill_eval["unverified_skills"],
        "below_minimum_skills": skill_eval["below_minimum_skills"],
        "missing_skills": skill_eval["missing_skills"],
        "workload_summary": workload_eval["summary"],
        "limitations": limitations,
        "explanation": explanation,
    }


def rank_candidates_for_task(task: dict, candidates: list[dict]) -> dict:
    """Score and deterministically rank all team candidates for the given task."""
    scored = [score_candidate_for_task(task, candidate) for candidate in candidates]

    scored.sort(
        key=lambda item: (
            FIT_TIER_ORDER.get(item["fit_status"], 99),
            -item["total_score"],
            -item["score_breakdown"]["skill_score"],
            item["workload_summary"]["active_allocation_count"],
            item["workload_summary"]["visible_estimated_hours_total"],
            item["employee_id"],
        )
    )

    for idx, item in enumerate(scored, start=1):
        item["rank"] = idx

    required_skills = task.get("task_required_skills") or []
    return {
        "task": {
            "task_id": str(task.get("task_id") or ""),
            "task_title": task.get("task_title") or "",
            "priority": task.get("priority"),
            "difficulty": task.get("difficulty"),
            "estimated_hours": task.get("estimated_hours"),
            "deadline": task.get("deadline"),
            "task_status": task.get("task_status"),
            "required_skills_count": len(required_skills),
        },
        "scoring_weights": dict(SCORING_WEIGHTS),
        "recommendations": scored,
    }
