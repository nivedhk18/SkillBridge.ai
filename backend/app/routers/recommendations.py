from uuid import UUID

from fastapi import APIRouter, Depends
from supabase import Client

from app.agents.task_recommendation_agent import run_task_recommendation_agent
from app.core.auth import AuthenticatedUser, require_manager
from app.db.user_supabase import get_user_supabase
from app.schemas.recommendations import (
    AgentTaskRecommendationsResponse,
    ManagerTasksResponse,
    TaskRecommendationsResponse,
)
from app.services.recommendation_scoring import rank_candidates_for_task
from app.services.recommendation_service import (
    get_manager_task_context,
    get_manager_tasks,
    get_manager_team_context,
)

router = APIRouter(
    prefix="/api/manager/tasks",
    tags=["Task Recommendations"],
)


@router.get("", response_model=ManagerTasksResponse)
def list_manager_tasks(
    current_user: AuthenticatedUser = Depends(require_manager),
    user_supabase: Client = Depends(get_user_supabase),
):
    """Return read-only tasks owned by the authenticated manager."""
    tasks = get_manager_tasks(user_supabase, current_user.id)
    return {"tasks": tasks}


@router.get("/{task_id}/recommendation-context")
def get_recommendation_context(
    task_id: UUID,
    current_user: AuthenticatedUser = Depends(require_manager),
    user_supabase: Client = Depends(get_user_supabase),
):
    task = get_manager_task_context(user_supabase, task_id, current_user.id)
    return {"task": task}


@router.get("/{task_id}/recommendations", response_model=TaskRecommendationsResponse)
def get_task_recommendations(
    task_id: UUID,
    current_user: AuthenticatedUser = Depends(require_manager),
    user_supabase: Client = Depends(get_user_supabase),
):
    """Return read-only, ranked employee recommendations for a manager-owned task."""
    task = get_manager_task_context(user_supabase, task_id, current_user.id)
    team_context = get_manager_team_context(user_supabase, current_user.id)
    return rank_candidates_for_task(task, team_context)


@router.post("/{task_id}/agent-recommendations", response_model=AgentTaskRecommendationsResponse)
def generate_agent_task_recommendations(
    task_id: UUID,
    current_user: AuthenticatedUser = Depends(require_manager),
    user_supabase: Client = Depends(get_user_supabase),
):
    """Return read-only, agent-explained employee recommendations requiring manager approval."""
    return run_task_recommendation_agent(
        user_supabase=user_supabase,
        task_id=task_id,
        manager_id=current_user.id,
    )
