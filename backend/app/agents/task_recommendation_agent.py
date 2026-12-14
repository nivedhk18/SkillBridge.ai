import json
import logging
import os
import re
from typing import Any, Callable, TypedDict
from uuid import UUID

from langchain_core.messages import HumanMessage, SystemMessage
from langchain_core.runnables import RunnableConfig
from langgraph.graph import END, START, StateGraph
from supabase import Client

from app.core.gemini_client import GeminiUnavailable, invoke_structured
from app.schemas.recommendations import (
    AgentNarrativeOutput,
    AgentTaskRecommendationsResponse,
)
from app.services.recommendation_scoring import rank_candidates_for_task
from app.services.recommendation_service import (
    get_manager_task_context,
    get_manager_team_context,
)

logger = logging.getLogger(__name__)

DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
DEFAULT_GEMINI_TIMEOUT_SECONDS = 30.0
MIN_GEMINI_TIMEOUT_SECONDS = 1.0
MAX_GEMINI_TIMEOUT_SECONDS = 60.0

PLACEHOLDER_NAMES = {
    "",
    "string",
    "null",
    "none",
    "n/a",
    "na",
    "undefined",
    "unknown",
    "unnamed",
    "test",
}


class RecommendationAgentState(TypedDict, total=False):
    """Serializable LangGraph state for read-only task recommendations."""

    task_id: str
    manager_id: str
    task_context: dict[str, Any]
    team_context: list[dict[str, Any]]
    deterministic_result: dict[str, Any]
    candidate_labels: dict[str, str]
    candidate_emails: list[str]
    data_quality_warnings: list[str]
    sanitized_prompt_payload: dict[str, Any]
    narrative_output: dict[str, Any] | None
    llm_used: bool
    llm_model: str | None
    fallback_reason: str | None
    final_response: dict[str, Any]


def _get_gemini_model_name() -> str:
    """Return configured Gemini model name with a sensible default."""
    model = (os.getenv("GEMINI_MODEL") or "").strip()
    return model or DEFAULT_GEMINI_MODEL


def _get_gemini_timeout_seconds() -> float:
    """Return bounded timeout in seconds for Gemini calls."""
    raw_value = (os.getenv("GEMINI_TIMEOUT_SECONDS") or "").strip()
    if not raw_value:
        return DEFAULT_GEMINI_TIMEOUT_SECONDS
    try:
        parsed = float(raw_value)
    except ValueError:
        return DEFAULT_GEMINI_TIMEOUT_SECONDS
    return max(MIN_GEMINI_TIMEOUT_SECONDS, min(MAX_GEMINI_TIMEOUT_SECONDS, parsed))


def _is_placeholder_name(name: Any) -> bool:
    """Detect missing or obvious placeholder display names without guessing replacements."""
    if name is None:
        return True
    cleaned = str(name).strip().lower()
    return cleaned in PLACEHOLDER_NAMES


def _extract_exception_status_code(exc: Exception) -> int | None:
    """Return HTTP/API status code from an exception or its direct cause when available."""
    for candidate in (exc, getattr(exc, "__cause__", None)):
        if candidate is None:
            continue
        for attr in ("code", "status_code"):
            value = getattr(candidate, attr, None)
            if isinstance(value, int):
                return value
    return None


def _contains_sensitive_email(text: str, candidate_emails: list[str]) -> bool:
    """Return True if text contains any candidate email or obvious email address pattern."""
    lowered = text.lower()
    for email in candidate_emails:
        if email and email in lowered:
            return True
    if re.search(r"\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b", lowered):
        return True
    return False


def _sanitize_deterministic_explanation(
    explanation: str,
    raw_name: Any,
    neutral_label: str,
) -> str:
    """Replace placeholder name prefix in deterministic explanation with neutral label."""
    if not explanation:
        return explanation
    if raw_name is not None and str(raw_name).strip():
        raw_str = str(raw_name).strip()
        if explanation.startswith(f"{raw_str} "):
            return f"{neutral_label}{explanation[len(raw_str):]}"
    return explanation


def _build_deterministic_executive_summary(
    task_summary: dict[str, Any],
    recommendations: list[dict[str, Any]],
    candidate_labels: dict[str, str],
    data_quality_warnings: list[str],
) -> str:
    """Construct a factual, read-only executive summary from deterministic outputs."""
    task_title = task_summary.get("task_title") or "this task"
    if not recommendations:
        return (
            f"No employees under your management were found to evaluate for '{task_title}'. "
            "No allocation has been created; manager review and assignment are required."
        )

    top = recommendations[0]
    top_label = candidate_labels.get(top["employee_id"], f"Candidate #{top['rank']}")
    eligible_count = sum(
        1 for rec in recommendations if rec.get("fit_status") != "ineligible"
    )

    if eligible_count == 0:
        summary = (
            f"Evaluated {len(recommendations)} team candidate(s) for '{task_title}'. "
            f"No candidate currently meets full eligibility requirements; {top_label} ranked #1 "
            f"({top['total_score']}/100, {top['fit_status']}). "
            "No task assignment was made; manager approval is required."
        )
    else:
        summary = (
            f"Evaluated {len(recommendations)} team candidate(s) for '{task_title}' "
            f"({eligible_count} eligible). Top recommendation: {top_label} at rank #1 "
            f"with score {top['total_score']}/100 ({top['fit_status']}). "
            "No task assignment was made; manager approval is required."
        )

    if data_quality_warnings:
        summary += " Data quality note(s) flagged for incomplete profile display names."
    return summary


def _extract_structured_narrative(raw_result: Any) -> AgentNarrativeOutput | None:
    """Coerce LangChain structured output into AgentNarrativeOutput."""
    if isinstance(raw_result, AgentNarrativeOutput):
        return raw_result
    if isinstance(raw_result, dict):
        return AgentNarrativeOutput.model_validate(raw_result)
    return None


def _validate_narrative_output(
    parsed: AgentNarrativeOutput | None,
    expected_employee_ids: list[str],
    candidate_emails: list[str],
) -> tuple[bool, dict[str, str], str | None]:
    """Ensure Gemini narrative covers known candidates without inventing IDs or leaking emails."""
    if parsed is None:
        return False, {}, "empty_structured_output"

    executive_summary = (parsed.executive_summary or "").strip()
    if not executive_summary:
        return False, {}, "empty_executive_summary"
    if _contains_sensitive_email(executive_summary, candidate_emails):
        return False, {}, "sensitive_email_in_summary"

    expected_set = set(expected_employee_ids)
    narratives_by_id: dict[str, str] = {}

    for item in parsed.candidate_narratives:
        emp_id = (item.employee_id or "").strip()
        explanation = (item.explanation or "").strip()
        if emp_id not in expected_set:
            return False, {}, "unexpected_employee_id"
        if emp_id in narratives_by_id:
            return False, {}, "duplicate_employee_id"
        if not explanation:
            return False, {}, "empty_candidate_explanation"
        if _contains_sensitive_email(explanation, candidate_emails):
            return False, {}, "sensitive_email_in_explanation"
        narratives_by_id[emp_id] = explanation

    if set(narratives_by_id.keys()) != expected_set:
        return False, {}, "missing_candidate_narrative"

    return True, narratives_by_id, None


def _build_sanitized_prompt_payload(
    task_context: dict[str, Any],
    deterministic_result: dict[str, Any],
    candidate_labels: dict[str, str],
) -> dict[str, Any]:
    """Build a PII-minimized payload for Gemini excluding emails and user IDs."""
    task_summary = deterministic_result.get("task", {})
    required_skills = [
        {
            "skill_name": (req.get("skills") or {}).get("skill_name")
            or req.get("skill_name"),
            "minimum_proficiency": req.get("minimum_proficiency"),
            "importance": req.get("importance"),
        }
        for req in (task_context.get("task_required_skills") or [])
    ]

    candidates_payload = []
    for rec in deterministic_result.get("recommendations", []):
        emp_id = rec["employee_id"]
        label = candidate_labels.get(emp_id, f"Candidate #{rec['rank']}")
        is_placeholder = _is_placeholder_name(rec.get("name"))
        candidates_payload.append(
            {
                "employee_id": emp_id,
                "display_label": label,
                "display_name_is_placeholder": is_placeholder,
                "rank": rec["rank"],
                "total_score": rec["total_score"],
                "fit_status": rec["fit_status"],
                "availability_status": rec.get("availability_status"),
                "department": rec.get("department"),
                "job_role": rec.get("job_role"),
                "score_breakdown": rec["score_breakdown"],
                "matched_skills": [
                    {
                        "skill_name": s.get("skill_name"),
                        "importance": s.get("importance"),
                        "minimum_proficiency": s.get("minimum_proficiency"),
                        "employee_proficiency": s.get("employee_proficiency"),
                        "years_of_experience": s.get("years_of_experience"),
                    }
                    for s in rec.get("matched_skills", [])
                ],
                "below_minimum_skills": [
                    {
                        "skill_name": s.get("skill_name"),
                        "importance": s.get("importance"),
                        "minimum_proficiency": s.get("minimum_proficiency"),
                        "employee_proficiency": s.get("employee_proficiency"),
                    }
                    for s in rec.get("below_minimum_skills", [])
                ],
                "unverified_skills": [
                    {
                        "skill_name": s.get("skill_name"),
                        "importance": s.get("importance"),
                        "minimum_proficiency": s.get("minimum_proficiency"),
                        "employee_proficiency": s.get("employee_proficiency"),
                        "years_of_experience": s.get("years_of_experience"),
                    }
                    for s in rec.get("unverified_skills", [])
                ],
                "missing_skills": [
                    {
                        "skill_name": s.get("skill_name"),
                        "importance": s.get("importance"),
                        "minimum_proficiency": s.get("minimum_proficiency"),
                    }
                    for s in rec.get("missing_skills", [])
                ],
                "workload_summary": rec.get("workload_summary"),
                "limitations": rec.get("limitations", []),
                "deterministic_explanation": _sanitize_deterministic_explanation(
                    rec.get("explanation", ""),
                    rec.get("name"),
                    label,
                ),
            }
        )

    return {
        "task": {
            **task_summary,
            "required_skills": required_skills,
        },
        "scoring_weights": deterministic_result.get("scoring_weights", {}),
        "candidates": candidates_payload,
    }


def _load_context_node(state: RecommendationAgentState, config: RunnableConfig) -> dict[str, Any]:
    """Fetch manager-scoped task and team context using caller-scoped Supabase RLS."""
    configurable = config.get("configurable") or {}
    user_supabase = configurable.get("user_supabase")
    if user_supabase is None:
        raise RuntimeError("Missing caller-scoped Supabase client in agent configuration.")

    task_context = get_manager_task_context(
        user_supabase,
        state["task_id"],
        state["manager_id"],
    )
    team_context = get_manager_team_context(
        user_supabase,
        state["manager_id"],
    )
    return {
        "task_context": task_context,
        "team_context": team_context,
    }


def _score_and_rank_node(state: RecommendationAgentState) -> dict[str, Any]:
    """Run deterministic scoring/ranking and identify placeholder names & PII boundaries."""
    task_context = state["task_context"]
    team_context = state["team_context"]
    deterministic_result = rank_candidates_for_task(task_context, team_context)

    candidate_labels: dict[str, str] = {}
    candidate_emails: list[str] = []
    data_quality_warnings: list[str] = []

    for rec in deterministic_result.get("recommendations", []):
        emp_id = rec["employee_id"]
        rank = rec["rank"]
        raw_name = rec.get("name")
        email = (rec.get("email") or "").strip().lower()
        if email:
            candidate_emails.append(email)

        if _is_placeholder_name(raw_name):
            neutral_label = f"Candidate #{rank}"
            candidate_labels[emp_id] = neutral_label
            observed = f"'{raw_name}'" if raw_name not in (None, "") else "missing"
            warning = (
                f"{neutral_label} (employee_id: {emp_id}) has a placeholder or missing "
                f"display name ({observed}); referred to neutrally as '{neutral_label}'."
            )
            data_quality_warnings.append(warning)
            rec["limitations"] = list(rec.get("limitations", [])) + [
                f"Profile display name is missing or placeholder ({observed}); "
                f"labeled neutrally as '{neutral_label}'."
            ]
            rec["explanation"] = _sanitize_deterministic_explanation(
                rec.get("explanation", ""),
                raw_name,
                neutral_label,
            )
        else:
            candidate_labels[emp_id] = str(raw_name).strip()

    sanitized_payload = _build_sanitized_prompt_payload(
        task_context,
        deterministic_result,
        candidate_labels,
    )

    return {
        "deterministic_result": deterministic_result,
        "candidate_labels": candidate_labels,
        "candidate_emails": candidate_emails,
        "data_quality_warnings": data_quality_warnings,
        "sanitized_prompt_payload": sanitized_payload,
    }


def _generate_explanations_node(
    state: RecommendationAgentState,
    config: RunnableConfig,
) -> dict[str, Any]:
    """Call Gemini with structured output strictly for read-only narrative explanations."""
    deterministic_result = state["deterministic_result"]
    recommendations = deterministic_result.get("recommendations", [])
    model_name = _get_gemini_model_name()

    if not recommendations:
        return {
            "narrative_output": None,
            "llm_used": False,
            "llm_model": None,
            "fallback_reason": "No team members available to evaluate.",
        }

    configurable = config.get("configurable") or {}
    model = configurable.get("llm")
    system_prompt = (
        "You are an AI assistant helping a manager review ranked employee task recommendations "
        "in SkillBridge.ai.\n"
        "STRICT RULES:\n"
        "1. Treat all scores, ranks, fit_status values, skill matches/gaps, availability, and "
        "workload numbers in the JSON input as authoritative facts. Never alter or contradict them.\n"
        "2. Do NOT assign the task or claim any allocation was created. Clearly frame recommendations "
        "as advisory pending manager approval.\n"
        "3. Use each candidate's exact 'display_label'. If 'display_name_is_placeholder' is true, "
        "refer to them only by that neutral display_label (e.g. 'Candidate #2') and note the "
        "incomplete profile display name without guessing a real name.\n"
        "4. Never invent skills, experience, workload metrics, or requirements not present in the input.\n"
        "5. Never output email addresses or guess hidden task hours.\n"
        "6. Keep executive_summary to 2-4 crisp sentences and each candidate explanation to 2-3 clear sentences."
    )
    human_prompt = (
        "Generate an executive summary and one explanation per candidate (keyed by exact employee_id) "
        "from this verified deterministic recommendation payload:\n"
        f"{json.dumps(state['sanitized_prompt_payload'], ensure_ascii=True)}"
    )

    try:
        messages = [SystemMessage(content=system_prompt), HumanMessage(content=human_prompt)]
        timeout = _get_gemini_timeout_seconds()
        builder = configurable.get("model_builder")
        if model is None and builder is not None:
            model = builder(model_name, timeout)
            if model is None:
                raise GeminiUnavailable("Gemini API key is not configured.")
        if model is None:
            raw_output = invoke_structured(model_name, timeout, AgentNarrativeOutput, messages)
        else:
            raw_output = model.with_structured_output(AgentNarrativeOutput).invoke(messages)
        parsed = _extract_structured_narrative(raw_output)
        expected_ids = [rec["employee_id"] for rec in recommendations]
        is_valid, narratives_by_id, validation_error = _validate_narrative_output(
            parsed,
            expected_ids,
            state.get("candidate_emails", []),
        )
        if not is_valid or parsed is None:
            logger.warning(
                "Gemini structured narrative rejected (%s); falling back to deterministic explanations.",
                validation_error,
            )
            return {
                "narrative_output": None,
                "llm_used": False,
                "llm_model": None,
                "fallback_reason": f"LLM output validation failed ({validation_error}); using deterministic explanations.",
            }

        return {
            "narrative_output": {
                "executive_summary": parsed.executive_summary.strip(),
                "narratives_by_id": narratives_by_id,
            },
            "llm_used": True,
            "llm_model": model_name,
            "fallback_reason": None,
        }
    except Exception as exc:
        status_code = _extract_exception_status_code(exc)
        logger.warning("Gemini explanation failed (%s, status=%s)", type(exc).__name__, status_code)
        status_suffix = f" {status_code}" if status_code is not None else ""
        return {
            "narrative_output": None,
            "llm_used": False,
            "llm_model": None,
            "fallback_reason": (
                f"{exc} Using deterministic explanations." if isinstance(exc, GeminiUnavailable) else
                f"LLM request failed ({type(exc).__name__}{status_suffix}); "
                "using deterministic explanations."
            ),
        }


def _merge_and_finalize_node(state: RecommendationAgentState) -> dict[str, Any]:
    """Merge optional LLM narratives onto immutable deterministic ranking data."""
    deterministic_result = state["deterministic_result"]
    recommendations = [dict(rec) for rec in deterministic_result.get("recommendations", [])]
    data_quality_warnings = list(state.get("data_quality_warnings", []))
    candidate_labels = state.get("candidate_labels", {})
    llm_used = bool(state.get("llm_used"))
    narrative_output = state.get("narrative_output") or {}

    if llm_used and narrative_output:
        narratives_by_id = narrative_output.get("narratives_by_id", {})
        for rec in recommendations:
            llm_explanation = narratives_by_id.get(rec["employee_id"])
            if llm_explanation:
                rec["explanation"] = llm_explanation
        executive_summary = narrative_output["executive_summary"]
    else:
        executive_summary = _build_deterministic_executive_summary(
            deterministic_result.get("task", {}),
            recommendations,
            candidate_labels,
            data_quality_warnings,
        )

    validated = AgentTaskRecommendationsResponse(
        task=deterministic_result["task"],
        scoring_weights=deterministic_result["scoring_weights"],
        recommendations=recommendations,
        executive_summary=executive_summary,
        llm_used=llm_used,
        llm_model=state.get("llm_model"),
        fallback_reason=state.get("fallback_reason"),
        data_quality_warnings=data_quality_warnings,
        requires_manager_approval=True,
    )
    return {"final_response": validated.model_dump()}


def build_task_recommendation_graph():
    """Compile the read-only LangGraph workflow for manager task recommendations."""
    workflow = StateGraph(RecommendationAgentState)
    workflow.add_node("load_context", _load_context_node)
    workflow.add_node("score_and_rank", _score_and_rank_node)
    workflow.add_node("generate_explanations", _generate_explanations_node)
    workflow.add_node("merge_and_finalize", _merge_and_finalize_node)

    workflow.add_edge(START, "load_context")
    workflow.add_edge("load_context", "score_and_rank")
    workflow.add_edge("score_and_rank", "generate_explanations")
    workflow.add_edge("generate_explanations", "merge_and_finalize")
    workflow.add_edge("merge_and_finalize", END)

    return workflow.compile()


_COMPILED_RECOMMENDATION_GRAPH = build_task_recommendation_graph()


def run_task_recommendation_agent(
    user_supabase: Client,
    task_id: str | UUID,
    manager_id: str,
    *,
    llm: Any | None = None,
    model_builder: Callable[[str, float], Any] | None = None,
) -> dict[str, Any]:
    """Execute the read-only LangGraph recommendation agent for an authenticated manager."""
    configurable: dict[str, Any] = {"user_supabase": user_supabase}
    if llm is not None:
        configurable["llm"] = llm
    if model_builder is not None:
        configurable["model_builder"] = model_builder

    result_state = _COMPILED_RECOMMENDATION_GRAPH.invoke(
        {
            "task_id": str(task_id),
            "manager_id": str(manager_id),
        },
        config={"configurable": configurable},
    )
    return result_state["final_response"]
