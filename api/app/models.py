"""Database tables. PostgreSQL in production, SQLite for local tests."""
import uuid
from datetime import datetime, timezone

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def now():
    return datetime.now(timezone.utc)


def uid():
    return uuid.uuid4().hex


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120))
    role: Mapped[str] = mapped_column(String(16))  # teacher | student | admin | rater
    password_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    pseudonym: Mapped[str] = mapped_column(String(32), default=lambda: "S-" + uuid.uuid4().hex[:8])  # the only id the AI ever sees
    tutorial_done: Mapped[bool] = mapped_column(Boolean, default=False)
    extended_time: Mapped[float] = mapped_column(Float, default=1.0)  # 1.5 = 50% more time (504 / IEP plan)
    read_aloud: Mapped[bool] = mapped_column(Boolean, default=False)
    ai_opt_out: Mapped[bool] = mapped_column(Boolean, default=False)  # guardian opted out of AI tools
    subject: Mapped[str] = mapped_column(String(80), default="")
    deletion_requested_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    failed_logins: Mapped[int] = mapped_column(Integer, default=0)
    locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Klass(Base):
    __tablename__ = "classes"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    teacher_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    schedule: Mapped[str] = mapped_column(String(120), default="")
    subject: Mapped[str] = mapped_column(String(80), default="English")
    join_code: Mapped[str] = mapped_column(String(6), unique=True, index=True)
    archived: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    enrollments = relationship("Enrollment", back_populates="klass", cascade="all, delete-orphan")


class Enrollment(Base):
    __tablename__ = "enrollments"
    __table_args__ = (UniqueConstraint("class_id", "student_id"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    class_id: Mapped[str] = mapped_column(ForeignKey("classes.id"), index=True)
    student_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    klass = relationship("Klass", back_populates="enrollments")
    student = relationship("User")


class Assignment(Base):
    __tablename__ = "assignments"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    class_id: Mapped[str] = mapped_column(ForeignKey("classes.id"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    author: Mapped[str] = mapped_column(String(200), default="")
    text_type: Mapped[str] = mapped_column(String(40), default="short story")
    length_label: Mapped[str] = mapped_column(String(40), default="short-term")
    mode: Mapped[str] = mapped_column(String(16), default="formative")  # formative | summative
    time_limit_min: Mapped[int] = mapped_column(Integer, default=10)
    attempts_allowed: Mapped[int] = mapped_column(Integer, default=0)  # 0 = unlimited
    release_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    published: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    passages = relationship("Passage", order_by="Passage.idx", cascade="all, delete-orphan")
    outcomes = relationship("Outcome", order_by="Outcome.idx", cascade="all, delete-orphan")
    checkpoints = relationship("Checkpoint", order_by="Checkpoint.idx", cascade="all, delete-orphan")
    terms = relationship("StudyTerm", cascade="all, delete-orphan")


class Passage(Base):
    __tablename__ = "passages"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    assignment_id: Mapped[str] = mapped_column(ForeignKey("assignments.id"), index=True)
    idx: Mapped[int] = mapped_column(Integer)
    text: Mapped[str] = mapped_column(Text)


class StudyTerm(Base):
    __tablename__ = "study_terms"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    assignment_id: Mapped[str] = mapped_column(ForeignKey("assignments.id"), index=True)
    term: Mapped[str] = mapped_column(String(80))
    definition: Mapped[str] = mapped_column(Text, default="")


class Checkpoint(Base):
    __tablename__ = "checkpoints"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    assignment_id: Mapped[str] = mapped_column(ForeignKey("assignments.id"), index=True)
    idx: Mapped[int] = mapped_column(Integer)
    prompt: Mapped[str] = mapped_column(Text)
    required: Mapped[bool] = mapped_column(Boolean, default=False)


class CheckpointProgress(Base):
    __tablename__ = "checkpoint_progress"
    __table_args__ = (UniqueConstraint("checkpoint_id", "student_id"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    checkpoint_id: Mapped[int] = mapped_column(ForeignKey("checkpoints.id"))
    student_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    done_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Outcome(Base):
    __tablename__ = "outcomes"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    assignment_id: Mapped[str] = mapped_column(ForeignKey("assignments.id"), index=True)
    idx: Mapped[int] = mapped_column(Integer)
    text: Mapped[str] = mapped_column(Text)
    level: Mapped[str] = mapped_column(String(20))  # Bloom level: Remember..Create
    weight: Mapped[float] = mapped_column(Float, default=1.0)
    group_id: Mapped[str] = mapped_column(String(32), default=uid)  # same for every version of one outcome
    version: Mapped[int] = mapped_column(Integer, default=1)
    retired: Mapped[bool] = mapped_column(Boolean, default=False)  # older versions stay for past results
    descriptors = relationship("Descriptor", order_by="Descriptor.level", cascade="all, delete-orphan")


class Descriptor(Base):
    """One rubric cell: the descriptor for one performance level of one outcome (criterion)."""
    __tablename__ = "descriptors"
    __table_args__ = (UniqueConstraint("outcome_id", "level"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    outcome_id: Mapped[int] = mapped_column(ForeignKey("outcomes.id"), index=True)
    level: Mapped[int] = mapped_column(Integer)  # 1 Not Yet, 2 Developing, 3 Proficient, 4 Advanced
    text: Mapped[str] = mapped_column(Text, default="")


class Extension(Base):
    __tablename__ = "extensions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    assignment_id: Mapped[str] = mapped_column(ForeignKey("assignments.id"))
    student_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class ReviewSession(Base):
    __tablename__ = "review_sessions"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    assignment_id: Mapped[str] = mapped_column(ForeignKey("assignments.id"), index=True)
    student_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    attempt_no: Mapped[int] = mapped_column(Integer, default=1)
    status: Mapped[str] = mapped_column(String(16), default="ready")  # ready | active | submitted | scored | approved
    opening_question: Mapped[str] = mapped_column(Text, default="")
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    deadline_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    scored_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    coverage: Mapped[dict] = mapped_column(JSON, default=dict)  # outcome_id -> not_probed | probing | sufficient
    probes: Mapped[dict] = mapped_column(JSON, default=dict)  # outcome_id -> number of questions asked
    current_outcome: Mapped[int | None] = mapped_column(Integer, nullable=True)
    exclude_auto_grading: Mapped[bool] = mapped_column(Boolean, default=False)  # set by safety escalation
    needs_review: Mapped[bool] = mapped_column(Boolean, default=False)
    non_ai_alternative: Mapped[bool] = mapped_column(Boolean, default=False)
    reset_granted: Mapped[bool] = mapped_column(Boolean, default=False)
    # Running picture of how the student reasons, per outcome index (see engine/learner_model.py). Context for the AI and the teacher, never a grade.
    learner_model: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    turns = relationship("Turn", order_by="Turn.idx", cascade="all, delete-orphan")
    clock_state = relationship("SessionClock", uselist=False, cascade="all, delete-orphan")


class SessionClock(Base):
    """Pauses the review timer while the student is away from Bookwyrm (tab or browser closed, another website).
    Its own table so existing databases get it from create_all without a new column."""
    __tablename__ = "session_clocks"
    session_id: Mapped[str] = mapped_column(ForeignKey("review_sessions.id"), primary_key=True)
    last_seen: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)  # last sign of life from the review or reader page
    paused_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)  # set when the page says it is closing
    paused_seconds: Mapped[int] = mapped_column(Integer, default=0)  # total time handed back so far


class Turn(Base):
    __tablename__ = "turns"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = mapped_column(ForeignKey("review_sessions.id"), index=True)
    idx: Mapped[int] = mapped_column(Integer)
    role: Mapped[str] = mapped_column(String(8))  # ai | student
    text: Mapped[str] = mapped_column(Text)
    flags: Mapped[dict] = mapped_column(JSON, default=dict)
    # Think-aloud channel (student turns only): reasoning in the student's own words, typed or dictated, kept apart from the answer.
    thinking: Mapped[str] = mapped_column(Text, default="")
    confidence: Mapped[int | None] = mapped_column(Integer, nullable=True)  # self-reported, 0-100; never changes a level
    dont_know: Mapped[bool] = mapped_column(Boolean, default=False)  # an honest gap, not a wrong answer
    input_mode: Mapped[str] = mapped_column(String(8), default="typed")  # typed | voice | mixed
    latency_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class VoiceClip(Base):
    """One dictated clip, transcribed verbatim (fillers, restarts and pauses kept). The audio itself is never stored.
    Clips are attached to the student turn they were sent with, so the teacher can compare what was said with what was sent."""
    __tablename__ = "voice_clips"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = mapped_column(ForeignKey("review_sessions.id"), index=True)
    turn_idx: Mapped[int | None] = mapped_column(Integer, nullable=True)  # set when the turn is sent
    field: Mapped[str] = mapped_column(String(10), default="thinking")  # answer | thinking
    transcript: Mapped[str] = mapped_column(Text, default="")
    seconds: Mapped[float] = mapped_column(Float, default=0.0)
    pauses: Mapped[int] = mapped_column(Integer, default=0)  # long pauses the transcriber marked
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class IntegrityEvent(Base):
    __tablename__ = "integrity_events"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = mapped_column(ForeignKey("review_sessions.id"), index=True)
    kind: Mapped[str] = mapped_column(String(32))  # paste_blocked | tab_switch | fast_long_answer | answer_request | manipulation | off_topic
    detail: Mapped[dict] = mapped_column(JSON, default=dict)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class SafetyAlert(Base):
    __tablename__ = "safety_alerts"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = mapped_column(ForeignKey("review_sessions.id"), index=True)
    teacher_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    excerpt: Mapped[str] = mapped_column(Text)
    acknowledged: Mapped[bool] = mapped_column(Boolean, default=False)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Rating(Base):
    __tablename__ = "ratings"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = mapped_column(ForeignKey("review_sessions.id"), index=True)
    outcome_id: Mapped[int] = mapped_column(ForeignKey("outcomes.id"))
    level: Mapped[int] = mapped_column(Integer)
    evidence: Mapped[list] = mapped_column(JSON, default=list)  # verbatim quotes from the student's turns
    rationale: Mapped[str] = mapped_column(Text, default="")
    confidence: Mapped[str] = mapped_column(String(8), default="high")  # high | low
    ai_level: Mapped[int | None] = mapped_column(Integer, nullable=True)
    teacher_comment: Mapped[str] = mapped_column(Text, default="")
    revisit: Mapped[str] = mapped_column(Text, default="")


class Approval(Base):
    __tablename__ = "approvals"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = mapped_column(ForeignKey("review_sessions.id"), unique=True)
    teacher_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    overall: Mapped[float] = mapped_column(Float)
    letter: Mapped[str] = mapped_column(String(4))
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class AuditLog(Base):
    __tablename__ = "audit_log"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    actor_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    action: Mapped[str] = mapped_column(String(60))
    entity: Mapped[str] = mapped_column(String(80))
    before: Mapped[dict] = mapped_column(JSON, default=dict)
    after: Mapped[dict] = mapped_column(JSON, default=dict)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class DeletionRequest(Base):
    """A request to delete a student's account. Nothing is locked or removed until a teacher (or an administrator)
    confirms that a parent or guardian agrees and approves it; then the 30-day purge clock starts.
    A new table, so create_all adds it to existing databases without a migration."""
    __tablename__ = "deletion_requests"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    student_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    requested_by: Mapped[str] = mapped_column(String(32))
    guardian_name: Mapped[str] = mapped_column(String(120))
    guardian_contact: Mapped[str] = mapped_column(String(160))
    reason: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(16), default="pending")  # pending | approved | declined | cancelled
    consent_method: Mapped[str] = mapped_column(String(40), default="")
    decided_by: Mapped[str | None] = mapped_column(String(32), nullable=True)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    note: Mapped[str] = mapped_column(Text, default="")
    requested_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    student = relationship("User")


class PromptLog(Base):
    """Every prompt sent to the model provider, after redaction (used by ST-30)."""
    __tablename__ = "prompt_log"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    provider: Mapped[str] = mapped_column(String(40))
    purpose: Mapped[str] = mapped_column(String(40))
    prompt: Mapped[str] = mapped_column(Text)
    latency_ms: Mapped[int] = mapped_column(Integer, default=0)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class CalibrationItem(Base):
    __tablename__ = "calibration_items"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    assignment_id: Mapped[str] = mapped_column(ForeignKey("assignments.id"), index=True)
    outcome_idx: Mapped[int] = mapped_column(Integer)
    transcript: Mapped[str] = mapped_column(Text)
    subgroup: Mapped[str] = mapped_column(String(40), default="general")
    human1: Mapped[int | None] = mapped_column(Integer, nullable=True)
    human2: Mapped[int | None] = mapped_column(Integer, nullable=True)
    engine: Mapped[int | None] = mapped_column(Integer, nullable=True)
    rubric_version: Mapped[int] = mapped_column(Integer, default=1)  # outcome version all three score sets are judged against (ST-26)


class SurveyResponse(Base):
    __tablename__ = "survey_responses"
    __table_args__ = (UniqueConstraint("assignment_id", "student_id"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    assignment_id: Mapped[str] = mapped_column(ForeignKey("assignments.id"))
    student_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    answers: Mapped[dict] = mapped_column(JSON, default=dict)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class RubricTemplate(Base):
    __tablename__ = "rubric_templates"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    teacher_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    data: Mapped[list] = mapped_column(JSON, default=list)  # [{text, level, weight, descriptors: {1..4: text}}]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class AuthSession(Base):
    """Server-side sign-in session, so idle sessions expire after 30 minutes (ST-02)."""
    __tablename__ = "auth_sessions"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    last_seen: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    revoked: Mapped[bool] = mapped_column(Boolean, default=False)
