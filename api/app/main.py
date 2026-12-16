from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import get_settings
from .db import Base, SessionLocal, engine
from . import owner_gate
from .routers import assignments, auth, authoring, classes, quality, student, teacher

_ready = False


def ensure_ready():
    """Create the tables and the demo class once per process. Serverless hosts may skip the
    lifespan event, so the first request also calls this."""
    global _ready
    if _ready:
        return
    Base.metadata.create_all(engine)
    if get_settings().seed_demo:
        from .seed import seed
        with SessionLocal() as db:
            try:
                seed(db)
            except Exception:  # another instance seeded at the same moment
                db.rollback()
    _ready = True


@asynccontextmanager
async def lifespan(_app):
    ensure_ready()
    yield


app = FastAPI(lifespan=lifespan, title="Bookwyrm API", version="1.0.0", description="AI-guided Socratic reading review for high school English and social studies.")
app.add_middleware(CORSMiddleware, allow_origins=[o.strip() for o in get_settings().cors_origins.split(",")], allow_credentials=True,
                   allow_methods=["*"], allow_headers=["*"])


@app.middleware("http")
async def gate(request: Request, call_next):
    # The public copy is owner-only: no API call (and so no AI call) without the gate's cookie.
    if not owner_gate.allowed(request.url.path, request.method, request.cookies.get(owner_gate.COOKIE)):
        return JSONResponse({"detail": "Sign in at the owner gate first."}, status_code=401)
    ensure_ready()
    return await call_next(request)


for m in (auth, classes, assignments, authoring, student, teacher, quality):
    app.include_router(m.r, prefix="/api")


@app.get("/api/health")
def health():
    s = get_settings()
    return {"ok": True, "ai_provider": s.ai_provider, "chat_model": s.gemini_chat_model if s.ai_provider == "gemini" else "mock"}
