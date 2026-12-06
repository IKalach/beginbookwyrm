"""Student side: guided reader, Ready gate, the review conversation, feedback, survey."""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from .. import clock
from ..db import get_db
from ..deps import NOT_FOUND, current_user, student
from ..engine import orchestrator as orch
from ..engine.verbs import guide_for
from ..models import (Approval, Assignment, Checkpoint, CheckpointProgress, Extension, IntegrityEvent, Outcome, Rating, ReviewSession,
                      SurveyResponse, User)
from .assignments import owned_assignment

r = APIRouter(tags=["student"])
LEVEL_NAMES = {1: "Not Yet", 2: "Developing", 3: "Proficient", 4: "Advanced"}


def due_for(db: Session, a: Assignment, u: User):
    ext = db.query(Extension).filter_by(assignment_id=a.id, student_id=u.id).first()
    return ext.due_at if ext else a.due_at


def gate(db: Session, a: Assignment, u: User) -> tuple[bool, str]:
    now = clock.now()
    if not a.published or (a.release_at and clock.aware(a.release_at) > now):
        return False, "This assignment isn't open yet."
    due = due_for(db, a, u)
    if due and clock.aware(due) < now:
        return False, "The due date has passed. Ask your teacher about an extension."
    req = [c.id for c in a.checkpoints if c.required]
    done = {p.checkpoint_id for p in db.query(CheckpointProgress).filter(CheckpointProgress.student_id == u.id, CheckpointProgress.checkpoint_id.in_(req or [-1])).all()}
    if any(c not in done for c in req):
        return False, "Review the required checkpoints first."
    attempts = db.query(ReviewSession).filter(ReviewSession.assignment_id == a.id, ReviewSession.student_id == u.id, ReviewSession.status != "ready").count()
    if a.attempts_allowed and attempts >= a.attempts_allowed and not _reset(db, a, u):
        return False, "You've used all your attempts for this review."
    return True, ""


def _reset(db, a, u):
    return db.query(ReviewSession).filter_by(assignment_id=a.id, student_id=u.id, reset_granted=True).first() is not None


@r.get("/reader/{aid}")
def reader(aid: str, user: User = Depends(student), db: Session = Depends(get_db)):
    a = owned_assignment(db, aid, user)
    if not a.published or (a.release_at and clock.aware(a.release_at) > clock.now()):
        raise NOT_FOUND
    done = {p.checkpoint_id for p in db.query(CheckpointProgress).filter_by(student_id=user.id).all()}
    ok, why = gate(db, a, user)
    return {"id": a.id, "title": a.title, "author": a.author, "text_type": a.text_type, "mode": a.mode,
            "passages": [{"idx": p.idx, "text": p.text} for p in a.passages],
            "terms": [{"term": t.term, "definition": t.definition} for t in a.terms],
            "checkpoints": [{"id": c.id, "prompt": c.prompt, "required": c.required, "done": c.id in done} for c in a.checkpoints],
            "guide": guide_for(a.text_type), "due_at": due_for(db, a, user),
            "time_limit_min": round(a.time_limit_min * (user.extended_time or 1.0)), "base_time_min": a.time_limit_min,
            "extended": (user.extended_time or 1) > 1, "attempts_allowed": a.attempts_allowed, "read_aloud": user.read_aloud,
            "ready_enabled": ok, "ready_reason": why, "paste_allowed": a.mode == "formative"}


class Done(BaseModel):
    done: bool = True


@r.post("/reader/{aid}/checkpoints/{cid}")
def checkpoint(aid: str, cid: int, body: Done, user: User = Depends(student), db: Session = Depends(get_db)):
    a = owned_assignment(db, aid, user)
    c = db.get(Checkpoint, cid)
    if not c or c.assignment_id != a.id:
        raise NOT_FOUND
    row = db.query(CheckpointProgress).filter_by(checkpoint_id=cid, student_id=user.id).first()
    if body.done and not row:
        db.add(CheckpointProgress(checkpoint_id=cid, student_id=user.id))
    if not body.done and row:
        db.delete(row)
    db.commit()
    return reader(aid, user, db)


def own_session(db: Session, sid: str, user: User) -> ReviewSession:
    s = db.get(ReviewSession, sid)
    if not s or s.student_id != user.id:
        raise NOT_FOUND
    return s


def session_view(db: Session, s: ReviewSession) -> dict:
    a = db.get(Assignment, s.assignment_id)
    started = s.status != "ready"
    cov = s.coverage or {}
    return {"id": s.id, "assignment_id": a.id, "title": a.title, "mode": a.mode, "status": s.status, "non_ai_alternative": s.non_ai_alternative,
            "remaining_seconds": orch.remaining_seconds(s), "deadline_at": s.deadline_at,
            "total_seconds": int((clock.aware(s.deadline_at) - clock.aware(s.started_at)).total_seconds()) if s.deadline_at and s.started_at else None,
            "turns": [{"role": t.role, "text": t.text, "at": t.created_at} for t in s.turns] if started else [],
            "coverage": {"total": len(cov), "probed": sum(v != "not_probed" for v in cov.values()), "sufficient": sum(v == "sufficient" for v in cov.values())},
            "can_submit": orch.can_submit(s) if started else False, "paste_allowed": a.mode == "formative"}


@r.post("/reviews/{aid}/ready")
def ready(aid: str, user: User = Depends(student), db: Session = Depends(get_db)):
    a = owned_assignment(db, aid, user)
    ok, why = gate(db, a, user)
    if not ok:
        raise HTTPException(409, why)
    existing = db.query(ReviewSession).filter_by(assignment_id=a.id, student_id=user.id, status="ready").first()
    if existing:
        return session_view(db, existing)
    n = db.query(ReviewSession).filter(ReviewSession.assignment_id == a.id, ReviewSession.student_id == user.id).count()
    s = ReviewSession(assignment_id=a.id, student_id=user.id, attempt_no=n + 1)
    if user.ai_opt_out:
        s.non_ai_alternative = True; s.status = "alternative"
        db.add(s); db.commit()
        return session_view(db, s)
    db.add(s); db.flush()
    s.opening_question = orch.opening_question(db, a, s, user)  # generated now, revealed only on Start (ST-16)
    db.commit()
    return session_view(db, s)


@r.get("/reviews/session/{sid}")
def get_session(sid: str, user: User = Depends(student), db: Session = Depends(get_db)):
    s = own_session(db, sid, user)
    if s.status == "active" and orch.remaining_seconds(s) == 0 and clock.now() > clock.aware(s.deadline_at) + orch.timedelta(seconds=orch.GRACE_SECONDS):
        _finish(db, s, user)
    return session_view(db, s)


@r.post("/reviews/session/{sid}/start")
def start(sid: str, user: User = Depends(student), db: Session = Depends(get_db)):
    s = own_session(db, sid, user)
    if s.status != "ready":
        return session_view(db, s)
    orch.start(db, s, user); db.refresh(s)
    return session_view(db, s)


class TurnIn(BaseModel):
    text: str
    typed_seconds: float | None = None


@r.post("/reviews/session/{sid}/turn")
def turn(sid: str, body: TurnIn, user: User = Depends(student), db: Session = Depends(get_db)):
    s = own_session(db, sid, user)
    if s.status != "active":
        raise HTTPException(409, "This review is closed.")
    if not body.text.strip():
        raise HTTPException(422, "Type an answer first.")
    res = orch.student_turn(db, s, user, body.text.strip()[:4000], body.typed_seconds)
    db.refresh(s)
    if res.get("closed"):
        _finish(db, s, user)
    return dict(session_view(db, s), reply=res.get("reply"), closed=res.get("closed", False))


class EventIn(BaseModel):
    kind: str
    detail: dict = {}


@r.post("/reviews/session/{sid}/event")
def event(sid: str, body: EventIn, user: User = Depends(student), db: Session = Depends(get_db)):
    s = own_session(db, sid, user)
    if body.kind not in ("paste_blocked", "tab_switch", "disconnect", "reconnect"):
        raise HTTPException(422, "Unknown event.")
    db.add(IntegrityEvent(session_id=s.id, kind=body.kind, detail=body.detail)); db.commit()
    return {"ok": True}


def _finish(db: Session, s: ReviewSession, user: User):
    if s.status in ("scored", "approved"):
        return
    s.status = "submitted"; s.submitted_at = s.submitted_at or clock.now(); db.commit()
    orch.score(db, s, user)


@r.post("/reviews/session/{sid}/submit")
def submit(sid: str, user: User = Depends(student), db: Session = Depends(get_db)):
    s = own_session(db, sid, user)
    if s.status != "active":
        raise HTTPException(409, "This review is already closed.")
    if not orch.can_submit(s):
        raise HTTPException(409, "Keep going a little longer: there's still part of the reading we haven't talked about.")
    _finish(db, s, user); db.refresh(s)
    first = db.query(ReviewSession).filter(ReviewSession.assignment_id == s.assignment_id, ReviewSession.student_id == user.id,
                                           ReviewSession.status.in_(["scored", "approved", "submitted"])).count() == 1
    has_survey = db.query(SurveyResponse).filter_by(assignment_id=s.assignment_id, student_id=user.id).first() is not None
    return dict(session_view(db, s), show_survey=first and not has_survey)


class SurveyIn(BaseModel):
    answers: dict = {}
    skipped: bool = False


@r.post("/surveys/{aid}")
def survey(aid: str, body: SurveyIn, user: User = Depends(student), db: Session = Depends(get_db)):
    owned_assignment(db, aid, user)
    if not db.query(SurveyResponse).filter_by(assignment_id=aid, student_id=user.id).first():
        db.add(SurveyResponse(assignment_id=aid, student_id=user.id, answers={} if body.skipped else body.answers)); db.commit()
    return {"ok": True}


def released(db: Session, s: ReviewSession) -> bool:
    a = db.get(Assignment, s.assignment_id)
    return s.status == "approved" or (a.mode == "formative" and s.status == "scored")


@r.get("/feedback/{sid}")
def feedback(sid: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = db.get(ReviewSession, sid)
    if not s or (user.role == "student" and s.student_id != user.id) or user.role not in ("student", "teacher"):
        raise NOT_FOUND
    if user.role == "teacher":
        owned_assignment(db, s.assignment_id, user)
    if user.role == "student" and not released(db, s):
        return {"released": False, "status": s.status}
    a = db.get(Assignment, s.assignment_id)
    ap = db.query(Approval).filter_by(session_id=s.id).first()
    ratings = db.query(Rating).filter_by(session_id=s.id).all()
    out = []
    for rt in ratings:
        o = db.get(Outcome, rt.outcome_id)
        out.append({"outcome": o.text, "outcome_version": o.version, "level": rt.level, "level_name": LEVEL_NAMES[rt.level],
                    "explanation": rt.rationale, "evidence": rt.evidence, "teacher_comment": rt.teacher_comment,
                    "revisit": rt.revisit, "revisit_passage": _find_passage(a, rt) if rt.level < 3 else None})
    return {"released": True, "title": a.title, "mode": a.mode, "status": s.status, "overall": ap.letter if ap else None,
            "approved_at": ap.at if ap else None, "outcomes": out}


def _find_passage(a: Assignment, rt: Rating):
    from ..engine.providers import words
    o_words = set(words(rt.revisit or ""))
    if not o_words:
        return a.passages[0].idx if a.passages else None
    best = max(a.passages, key=lambda p: len(o_words & set(words(p.text))))
    return best.idx


@r.get("/student/overview")
def student_overview(user: User = Depends(student), db: Session = Depends(get_db)):
    from .assignments import list_assignments
    from .classes import card
    from ..models import Enrollment, Klass
    out = []
    for e in db.query(Enrollment).filter_by(student_id=user.id).all():
        k = e.klass
        if k.archived:
            continue
        c = card(db, k); c.pop("join_code", None)
        c["teacher"] = db.get(User, k.teacher_id).name
        c["assignments"] = list_assignments(k.id, user, db)
        out.append(c)
    return {"classes": out}
