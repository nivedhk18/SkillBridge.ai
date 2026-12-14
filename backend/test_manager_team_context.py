from getpass import getpass

from app.db.supabase_client import create_user_supabase_client
from app.services.recommendation_service import get_manager_team_context

MANAGER_ID = "cbf40843-6b88-4221-991b-22954744b812"


def main():
    token = getpass("Fresh manager access token: ").strip()
    if not token:
        print("No token provided.")
        return

    client = create_user_supabase_client(token)

    try:
        result = get_manager_team_context(client, MANAGER_ID)
        print("\nManager team context:")
        print(result)
    except Exception as exc:
        print(f"\nTest failed: {type(exc).__name__}: {exc}")


if __name__ == "__main__":
    main()