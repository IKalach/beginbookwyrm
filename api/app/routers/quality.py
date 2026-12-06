"""Grader calibration (US-31), privacy and retention (US-35), and developer helpers (seed data, staging clock)."""
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from .. import clock
from ..config import get_settings
from ..db import get_db
from ..deps import NOT_FOUND, current_user, role, teacher
from ..engine.kappa import weighted_kappa
from ..engine.providers import get_provider
from ..models import (Approval, Assignment, AuthSession, CalibrationItem, CheckpointProgress, Enrollment, IntegrityEvent, Rating, ReviewSession,
                      SafetyAlert, SurveyResponse, Turn, User, VoiceClip)
from .assignments import owned_assignment

r = APIRouter(tags=["quality"])


class Item(BaseModel):
    outcome_idx: int
    transcript: str
    subgroup: str = "general"


@r.post("/assignments/{aid}/calibration/items")
def add_items(aid: str, items: list[Item], user: User = Depends(teacher), db: Session = Depends(get_db)):
    a = owned_assignment(db, aid, user)
    versions = {o.idx: o.version for o in a.outcomes if not o.retired}
    for it in items:
        if it.outcome_idx not in versions:
            raise HTTPException(422, "Choose one of this assignment's outcomes.")
        db.add(CalibrationItem(assignment_id=aid, outcome_idx=it.outcome_idx, transcript=it.transcript, subgroup=it.subgroup,
                               rubric_version=versions[it.outcome_idx]))
    db.commit()
    return {"count": db.query(CalibrationItem).filter_by(assignment_id=aid).count()}


@r.get("/assignments/{aid}/calibration/items")
def list_items(aid: str, rater: str, user: User = Depends(role("teacher", "rater")), db: Session = Depends(get_db)):
    """Each rater sees only their own scores (blind scoring)."""
    if user.role == "teacher":
        owned_assignment(db, aid, user)
    if rater not in ("human1", "human2"):
        raise HTTPException(422, "rater must be human1 or human2")
    return [{"id": i.id, "outcome_idx": i.outcome_idx, "transcript": i.transcript, "my_score": getattr(i, rater)}
            for i in db.query(CalibrationItem).filter_by(assignment_id=aid).all()]


class Score(BaseModel):
    rater: str
    level: int


@r.put("/calibration/items/{iid}")
def score_item(iid: int, body: Score, user: User = Depends(role("teacher", "rater")), db: Session = Depends(get_db)):
    it = db.get(CalibrationItem, iid)
    if not it or body.rater not in ("human1", "human2") or body.level not in (1, 2, 3, 4):
        raise NOT_FOUND
    if user.role == "teacher":
        owned_assignment(db, it.assignment_id, user)
    setattr(it, body.rater, body.level); db.commit()
    return {"ok": True}


@r.post("/assignments/{aid}/calibration/run-engine")
def run_engine(aid: str, user: User = Depends(teacher), db: Session = Depends(get_db)):
    a = owned_assignment(db, aid, user)
    outs = {o.idx: o for o in a.outcomes if not o.retired}
    for it in db.query(CalibrationItem).filter_by(assignment_id=aid).all():
        o = outs.get(it.outcome_idx)
        if not o:
            continue
        res = get_provider().score({"reading": {"title": a.title, "type": a.text_type}, "student": "calibration",
                                    "outcomes": [{"index": o.idx, "text": o.text, "level": o.level, "descriptors": {str(d.level): d.text for d in o.descriptors}}],
                                    "student_lines": [l for l in it.transcript.split("\n") if l.strip()]})
        rt = (res.get("ratings") or [{}])[0]
        it.engine = min(4, max(1, int(rt.get("level", 1))))
    db.commit()
    return calibration_report(aid, user, db)


def _k(items, x, y):
    return weighted_kappa([getattr(i, x) for i in items], [getattr(i, y) for i in items])


@r.get("/assignments/{aid}/calibration/report")
def calibration_report(aid: str, user: User = Depends(teacher), db: Session = Depends(get_db)):
    owned_assignment(db, aid, user)
    items = db.query(CalibrationItem).filter_by(assignment_id=aid).all()
    complete = [i for i in items if None not in (i.human1, i.human2, i.engine)]
    groups = sorted({i.subgroup for i in complete})
    eng_h = round((_k(complete, "engine", "human1") + _k(complete, "engine", "human2")) / 2, 3) if complete else 0
    report = {"items": len(items), "complete": len(complete), "engine_vs_humans": eng_h, "human_vs_human": _k(complete, "human1", "human2") if complete else 0,
              "subgroups": {g: round((_k([i for i in complete if i.subgroup == g], "engine", "human1") + _k([i for i in complete if i.subgroup == g], "engine", "human2")) / 2, 3) for g in groups},
              "target": 0.6, "rubric_versions": sorted({i.rubric_version for i in complete})}
    report["same_rubric_version"] = len(report["rubric_versions"]) <= 1
    report["calibrated"] = (bool(complete) and len(complete) >= 40 and eng_h >= 0.6 and report["same_rubric_version"]
                            and all(v >= 0.6 for v in report["subgroups"].values()))
    report["summary"] = (f"The AI agreed with your two human raters at a weighted kappa of {eng_h:.2f} across {len(complete)} transcripts "
                         f"(the raters agreed with each other at {report['human_vs_human']:.2f}). The target is 0.60. "
                         + ("This rubric version is ready for graded reviews." if report["calibrated"] else "Keep using teacher approval closely until agreement reaches the target in every group."))
    return report


# ------------------------------------------------------------ privacy (US-35)
@r.post("/privacy/deletion-request")
def deletion_request(student_id: str | None = None, user: User = Depends(current_user), db: Session = Depends(get_db)):
    target = user
    if student_id and user.role == "teacher":
        target = db.get(User, student_id)
        if not target or not db.query(Enrollment).join(Enrollment.klass).filter(Enrollment.student_id == student_id).first():
            raise NOT_FOUND
    target.deletion_requested_at = clock.now(); db.commit()
    return {"ok": True, "message": "Deletion requested. The student's transcripts and grades are removed within 30 days."}


@r.post("/privacy/run-retention")
def run_retention(user: User = Depends(role("admin")), db: Session = Depends(get_db)):
    """Daily job: purge accounts whose deletion request is at least 30 days old (cron or admin)."""
    cutoff = clock.now() - timedelta(days=30)
    purged = 0
    for u in db.query(User).filter(User.deletion_requested_at.isnot(None)).all():
        if clock.aware(u.deletion_requested_at) > cutoff:
            continue
        for s in db.query(ReviewSession).filter_by(student_id=u.id).all():
            for M in (Turn, VoiceClip, Rating, IntegrityEvent, SafetyAlert, Approval):
                db.query(M).filter_by(session_id=s.id).delete()
            db.delete(s)
        for M in (Enrollment, CheckpointProgress, SurveyResponse):
            db.query(M).filter_by(student_id=u.id).delete()
        db.query(AuthSession).filter_by(user_id=u.id).delete()
        db.delete(u); purged += 1
    db.commit()
    return {"purged": purged}


DATA_SUMMARY = """What Bookwyrm stores about students, and why

- Account: name, school email, and the classes the student joined. Used to sign in and show the right classes.
- Accommodations set by the teacher: extended time and read-aloud. Used to apply them automatically.
- Reading progress: which checkpoints were reviewed.
- Review conversations: the questions, the student's answers, and what the student wrote or said while thinking out loud (with their self-rated confidence), saved after every answer.
- Voice input (optional): when a student uses the microphone, the recording is sent to the school's transcription service (Google Gemini, or Deepgram if the school chose it, with Deepgram's model-improvement program turned off) only to be turned into text, then discarded. Bookwyrm keeps the word-for-word transcript, never the audio.
- Ratings and grades: one level per learning outcome with quoted evidence, the teacher's changes, and the approved grade.
- Integrity signals: blocked pastes, tab switches, and very fast long answers. Shown to the teacher for context; they never change a grade.
- Safety alerts: a message that suggests a student may be at risk is sent to their teacher right away.

What is sent to the AI model: the reading, the outcomes and rubric, and the student's answers and think-aloud notes with names and emails removed. Voice recordings cannot have names removed, so students are reminded not to say names, and the audio is never stored. Each student appears only as a random code. The model provider's paid terms do not allow training on this data.

Deleting data: a student, parent, or teacher can request deletion. Transcripts and grades are removed within 30 days.
Security: all traffic uses HTTPS (TLS 1.2 or higher), passwords are stored as salted hashes, and the database is encrypted at rest by the hosting provider."""


@r.get("/privacy/summary")
def privacy_summary():
    return {"summary": DATA_SUMMARY}


# ------------------------------------------------------------ dev helpers
@r.post("/dev/clock")
def dev_clock(minutes: float = 0, days: float = 0, reset: bool = False):
    if not get_settings().allow_test_clock:
        raise NOT_FOUND
    clock.reset() if reset else clock.advance(minutes=minutes, days=days)
    return {"now": clock.now()}
