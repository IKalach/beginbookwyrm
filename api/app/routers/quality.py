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
from ..models import (Approval, Assignment, AuditLog, AuthSession, CalibrationItem, CheckpointProgress, DeletionRequest, Enrollment, IntegrityEvent, Klass, Rating, ReviewSession,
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
CONSENT_METHODS = ("phone call", "email", "in person", "signed form")


class DeletionIn(BaseModel):
    guardian_name: str
    guardian_contact: str
    reason: str = ""
    student_id: str | None = None      # a teacher asking on a student's behalf
    guardian_confirmed: bool = False   # a teacher who has already spoken to the guardian
    consent_method: str = ""


class DecisionIn(BaseModel):
    guardian_confirmed: bool = False
    consent_method: str = ""
    note: str = ""


def _request_view(d: DeletionRequest) -> dict:
    return {"id": d.id, "student_id": d.student_id, "student": d.student.name if d.student else "", "guardian_name": d.guardian_name,
            "guardian_contact": d.guardian_contact, "reason": d.reason, "status": d.status, "requested_at": d.requested_at,
            "decided_at": d.decided_at, "consent_method": d.consent_method, "note": d.note,
            "by_teacher": d.requested_by != d.student_id}


def _teaches(db: Session, teacher_id: str, student_id: str) -> bool:
    return db.query(Enrollment).join(Klass, Enrollment.class_id == Klass.id).filter(
        Enrollment.student_id == student_id, Klass.teacher_id == teacher_id).first() is not None


def _approve(db: Session, d: DeletionRequest, user: User, body: DecisionIn | DeletionIn):
    """Both conditions are needed: the guardian agreed (confirmed by the teacher, with how) and the teacher approves."""
    if not body.guardian_confirmed or body.consent_method not in CONSENT_METHODS:
        raise HTTPException(422, "Confirm that you spoke with the parent or guardian, and how, before approving.")
    d.status, d.decided_by, d.decided_at, d.consent_method = "approved", user.id, clock.now(), body.consent_method
    d.note = getattr(body, "note", "") or d.note
    d.student.deletion_requested_at = clock.now()   # signs the student out; the purge runs 30 days from now
    db.add(AuditLog(actor_id=user.id, action="deletion_approved", entity=f"user:{d.student_id}", before={"status": "pending"},
                    after={"status": "approved", "guardian": d.guardian_name, "consent_method": d.consent_method}))


@r.post("/privacy/deletion-request")
def deletion_request(body: DeletionIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """A student asks for their account to be deleted. Nothing happens to the account until a parent or guardian
    agrees and a teacher approves. A teacher can file it for a student, and approve at once if the guardian already agreed."""
    if not body.guardian_name.strip() or not body.guardian_contact.strip():
        raise HTTPException(422, "Add the name and phone number or email of a parent or guardian.")
    if user.role == "student":
        student = user
    elif user.role in ("teacher", "admin") and body.student_id:
        student = db.get(User, body.student_id)
        if not student or student.role != "student" or (user.role == "teacher" and not _teaches(db, user.id, student.id)):
            raise NOT_FOUND
    else:
        raise NOT_FOUND
    if db.query(DeletionRequest).filter_by(student_id=student.id, status="pending").first():
        raise HTTPException(409, "A deletion request is already waiting for approval.")
    d = DeletionRequest(student_id=student.id, requested_by=user.id, guardian_name=body.guardian_name.strip()[:120],
                        guardian_contact=body.guardian_contact.strip()[:160], reason=body.reason.strip()[:1000])
    d.student = student
    db.add(d)
    db.add(AuditLog(actor_id=user.id, action="deletion_requested", entity=f"user:{student.id}", before={}, after={"guardian": d.guardian_name}))
    if user.role != "student" and body.guardian_confirmed:
        _approve(db, d, user, body)
    db.commit()
    if d.status == "approved":
        return {"ok": True, "request": _request_view(d), "message": "Deletion approved. The student's transcripts and grades are removed within 30 days."}
    return {"ok": True, "request": _request_view(d),
            "message": "Request sent. Your teacher will check with your parent or guardian. Nothing is deleted until they both agree."}


@r.get("/privacy/deletion-request")
def my_deletion_request(user: User = Depends(current_user), db: Session = Depends(get_db)):
    d = db.query(DeletionRequest).filter_by(student_id=user.id).order_by(DeletionRequest.requested_at.desc()).first()
    return {"request": _request_view(d) if d else None}


@r.delete("/privacy/deletion-request")
def cancel_deletion_request(user: User = Depends(current_user), db: Session = Depends(get_db)):
    d = db.query(DeletionRequest).filter_by(student_id=user.id, status="pending").first()
    if not d:
        raise NOT_FOUND
    d.status, d.decided_by, d.decided_at = "cancelled", user.id, clock.now()
    db.add(AuditLog(actor_id=user.id, action="deletion_cancelled", entity=f"user:{user.id}", before={"status": "pending"}, after={"status": "cancelled"}))
    db.commit()
    return {"ok": True}


def _visible_request(db: Session, rid: str, user: User) -> DeletionRequest:
    d = db.get(DeletionRequest, rid)
    if not d or (user.role == "teacher" and not _teaches(db, user.id, d.student_id)):
        raise NOT_FOUND
    return d


@r.get("/teacher/deletion-requests")
def deletion_requests(user: User = Depends(role("teacher", "admin")), db: Session = Depends(get_db)):
    rows = db.query(DeletionRequest).filter_by(status="pending").order_by(DeletionRequest.requested_at).all()
    return [_request_view(d) for d in rows if user.role == "admin" or _teaches(db, user.id, d.student_id)]


@r.post("/teacher/deletion-requests/{rid}/approve")
def approve_deletion(rid: str, body: DecisionIn, user: User = Depends(role("teacher", "admin")), db: Session = Depends(get_db)):
    d = _visible_request(db, rid, user)
    if d.status != "pending":
        raise HTTPException(409, "This request has already been decided.")
    _approve(db, d, user, body)
    db.commit()
    return {"ok": True, "request": _request_view(d)}


@r.post("/teacher/deletion-requests/{rid}/decline")
def decline_deletion(rid: str, body: DecisionIn, user: User = Depends(role("teacher", "admin")), db: Session = Depends(get_db)):
    d = _visible_request(db, rid, user)
    if d.status != "pending":
        raise HTTPException(409, "This request has already been decided.")
    d.status, d.decided_by, d.decided_at, d.note = "declined", user.id, clock.now(), body.note.strip()[:1000]
    db.add(AuditLog(actor_id=user.id, action="deletion_declined", entity=f"user:{d.student_id}", before={"status": "pending"},
                    after={"status": "declined", "note": d.note}))
    db.commit()
    return {"ok": True, "request": _request_view(d)}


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
        db.query(DeletionRequest).filter_by(student_id=u.id).delete()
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

Deleting data: a student, parent, or teacher can request deletion. A student's request needs a parent or guardian to agree and a teacher to approve it; the account stays open until then. Once approved, transcripts and grades are removed within 30 days.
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
