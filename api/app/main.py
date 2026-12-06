from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings
from .db import Base, SessionLocal, engine
from .routers import assignments, auth, authoring, classes, quality, student, teacher

@asynccontextmanager
async def lifespan(_app):
    Base.metadata.create_all(engine)
    if get_settings().seed_demo:
        from .seed import seed
        with SessionLocal() as db:
            seed(db)
    yield


app = FastAPI(lifespan=lifespan, title="Bookwyrm API", version="1.0.0", description="AI-guided Socratic reading review for high school English and social studies.")
app.add_middleware(CORSMiddleware, allow_origins=[o.strip() for o in get_settings().cors_origins.split(",")], allow_credentials=True,
                   allow_methods=["*"], allow_headers=["*"])
for m in (auth, classes, assignments, authoring, student, teacher, quality):
    app.include_router(m.r, prefix="/api")


@app.get("/api/health")
def health():
    s = get_settings()
    return {"ok": True, "ai_provider": s.ai_provider, "chat_model": s.gemini_chat_model if s.ai_provider == "gemini" else "mock"}
