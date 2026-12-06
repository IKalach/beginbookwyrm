from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """All settings come from environment variables or the .env file (see .env.example)."""
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    database_url: str = "sqlite:///./bookwyrm.db"
    jwt_secret: str = "change-me-in-.env"
    jwt_minutes: int = 60 * 12
    cors_origins: str = "http://localhost:3000"

    # AI provider: "gemini" for the real model, "mock" for tests and offline demos
    ai_provider: str = "mock"
    gemini_api_key: str = ""
    gemini_chat_model: str = "gemini-3.5-flash"
    gemini_scoring_model: str = "gemini-3.5-flash"
    ai_timeout_seconds: float = 12.0
    log_prompts: bool = True  # keeps a redacted prompt log for ST-30 (data protection) checks
    allow_test_clock: bool = False  # staging only: lets tests move time (ST-02, ST-08, ST-30)
    seed_demo: bool = True  # loads Ms. Smith's demo class on first start

    # Assessment rules from the design documents
    min_outcomes: int = 1
    max_outcomes: int = 6
    max_upload_mb: float = 20.0
    fast_answer_chars: int = 400
    fast_answer_seconds: float = 20.0

    # Think-aloud voice input: a clip is sent to the AI provider only to be transcribed, then discarded
    voice_input_enabled: bool = True
    max_voice_seconds: int = 180
    max_voice_mb: float = 8.0


@lru_cache
def get_settings() -> Settings:
    return Settings()
