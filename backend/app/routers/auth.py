from fastapi import APIRouter, Depends

from app.core.auth import get_current_user

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.get("/me")
def get_authenticated_user_profile(current_user=Depends(get_current_user)):
    """Return the active public.users profile for the authenticated Supabase user."""
    return {"user": current_user.profile}
