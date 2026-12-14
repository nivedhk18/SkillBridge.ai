from fastapi import APIRouter, Depends, Query
from supabase import Client

from app.core.auth import AuthenticatedUser, require_manager
from app.db.user_supabase import get_user_supabase
from app.schemas.manager_analytics import ManagerAnalyticsOverviewResponse
from app.services.manager_analytics_service import get_manager_analytics_overview

router = APIRouter(
    prefix="/api/manager/analytics",
    tags=["Manager Analytics"],
)


@router.get("/overview", response_model=ManagerAnalyticsOverviewResponse)
def get_analytics_overview(
    start_date: str | None = Query(default=None, description="Start date (YYYY-MM-DD)"),
    end_date: str | None = Query(default=None, description="End date (YYYY-MM-DD)"),
    current_user: AuthenticatedUser = Depends(require_manager),
    user_supabase: Client = Depends(get_user_supabase),
):
    """Return manager-scoped team performance, workload, and trend analytics."""
    return get_manager_analytics_overview(
        user_supabase=user_supabase,
        manager_id=current_user.id,
        start_date_str=start_date,
        end_date_str=end_date,
    )
