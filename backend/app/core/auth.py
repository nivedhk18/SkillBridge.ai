from dataclasses import dataclass
import logging

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from postgrest.exceptions import APIError
from supabase import AuthApiError

from app.db.supabase_client import create_user_supabase_client, supabase

logger = logging.getLogger("uvicorn.error")
bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthenticatedUser:
    """Authenticated Supabase user paired with their active public.users profile."""

    id: str
    email: str | None
    profile: dict


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
):
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=401,
            detail="Authentication credentials missing",
        )

    token = credentials.credentials

    try:
        response = supabase.auth.get_user(token)
        if response is None or response.user is None:
            raise HTTPException(status_code=401, detail="Invalid or expired token")
    except AuthApiError:
        raise HTTPException(status_code=401, detail="Invalid or expired token")

    user_id = str(response.user.id)
    user_client = create_user_supabase_client(token)

    try:
        profile_result = (
            user_client.table("users")
            .select("user_id, name, email, role, account_status")
            .eq("user_id", user_id)
            .maybe_single()
            .execute()
        )
    except APIError as exc:
        logger.error(
            "Supabase PostgREST error querying public.users for user_id=%s: code=%s message=%s details=%s hint=%s",
            user_id,
            getattr(exc, "code", None),
            getattr(exc, "message", None),
            getattr(exc, "details", None),
            getattr(exc, "hint", None),
        )
        raise HTTPException(
            status_code=403,
            detail="Unable to verify user profile",
        ) from exc

    if not profile_result or not profile_result.data:
        raise HTTPException(
            status_code=403,
            detail="User profile not found",
        )

    account_status = str(profile_result.data.get("account_status") or "").strip().lower()
    if account_status != "active":
        raise HTTPException(
            status_code=403,
            detail="User account is inactive",
        )

    return AuthenticatedUser(
        id=user_id,
        email=response.user.email,
        profile=profile_result.data,
    )
def require_manager(
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> AuthenticatedUser:
    role = str(current_user.profile.get("role") or "").strip().lower()

    if role != "manager":
        raise HTTPException(
            status_code=403,
            detail="Manager access required",
        )

    return current_user