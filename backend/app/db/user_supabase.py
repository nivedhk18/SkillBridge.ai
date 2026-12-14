from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials

from app.core.auth import bearer_scheme, get_current_user
from app.db.supabase_client import create_user_supabase_client


def get_user_supabase(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    current_user=Depends(get_current_user),
):
    return create_user_supabase_client(credentials.credentials)
