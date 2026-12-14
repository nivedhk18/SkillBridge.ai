import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routers.auth import router as auth_router
from app.routers.profile import router as profile_router
from app.routers.tasks import router as tasks_router
from app.routers.allocations import router as allocations_router
from app.routers.manager_analytics import router as manager_analytics_router
from app.routers.manager_employees import router as manager_employees_router
from app.routers.manager_tasks import router as manager_tasks_router
from app.routers.recommendations import router as recommendations_router


DEFAULT_CORS_ORIGINS = "http://localhost:5173,http://127.0.0.1:5173"
cors_origins = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", DEFAULT_CORS_ORIGINS).split(",")
    if origin.strip()
]

app = FastAPI(
    title="SkillBridge AI",
    description="Backend API for SkillBridge AI",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(profile_router)
app.include_router(tasks_router)
app.include_router(recommendations_router)
app.include_router(allocations_router)
app.include_router(manager_employees_router)
app.include_router(manager_tasks_router)
app.include_router(manager_analytics_router)

@app.get("/")
def root():
    return {
        "message": "SkillBridge AI backend is running"
    }