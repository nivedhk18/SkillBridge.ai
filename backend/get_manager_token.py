import os
from dotenv import load_dotenv
from supabase import create_client

load_dotenv()

supabase_url = os.getenv("SUPABASE_URL")
supabase_key = os.getenv("SUPABASE_KEY")

if not supabase_url or not supabase_key:
    raise RuntimeError("SUPABASE_URL or SUPABASE_KEY is missing from .env")

supabase = create_client(supabase_url, supabase_key)

email = input("Manager email: ").strip()
password = input("Manager password: ")

response = supabase.auth.sign_in_with_password({
    "email": email,
    "password": password,
})

session = response.session

if not session:
    raise RuntimeError("Login succeeded but no session was returned")

print("\nManager access token:\n")
print(session.access_token)