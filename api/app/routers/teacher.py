"""Teacher side after reviews: transcript review, override and approval, alerts, gradebook, heat map, audit."""
import csv
import io

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from .. import clock
from ..db import get_db
from ..deps import NOT_FOUND, own_class, teacher
from ..engine import orchestrator as orch
from ..models import (Approval, Assignment, AuditLog, Enrollment, IntegrityEvent, Klass, Outcome, Rating, ReviewSession, SafetyAlert,
                      SurveyResponse, User, VoiceClip)
from .assignments import owned_assignment
from .student import LEVEL_NAMES

r = APIRouter(tags=["teacher"])


def teacher_session(db: Session, sid: str, user: User) -> ReviewSession:
    s = db.get(ReviewSession, sid)
    if not s:
        raise NOT_FOUND
    owned_assignment(db, s.assignment_id, user)
    return s


def grade_of(db: Session, s: ReviewSession):
    ap = db.query(Approval).filter_by(session_id=s.id).first()
    if ap:
        return ap.letter, ap.overall
    rts = db.query(Rating).filter_by(session_id=s.id).all()
    if not rts:
        return None, None
    avg, letter = orch.overall([(r.level, db.get(Outcome, r.outcome_id).weight) for r in rts])
    return letter, avg


@r.get("/assignments/{aid}/sessions")
def sessions(aid: str, user: User = Depends(teacher), db: Session = Depends(get_db)):
    a = owned_assignment(db, aid, user)
    out = []
    for s in db.query(ReviewSession).filter_by(assignment_id=a.id).order_by(ReviewSession.created_at.desc()).all():
        st = db.get(User, s.student_id); letter, avg = grade_of(db, s)
        out.append({"id": s.id, "student": st.name, "student_id": st.id, "status": s.status, "attempt": s.attempt_no, "needs_review": s.needs_review,
                    "grade": letter, "submitted_at": s.submitted_at, "safety": s.exclude_auto_grading, "non_ai_alternative": s.non_ai_alternative})
    return out


@r.get("/reviews/session/{sid}/teacher")
def review(sid: str, user: User = Depends(teacher), db: Session = Depends(get_db)):
    s = teacher_session(db, sid, user)
    a = db.get(Assignment, s.assignment_id); st = db.get(User, s.student_id)
    letter, avg = grade_of(db, s)
    ratings = []
    for rt in db.query(Rating).filter_by(session_id=s.id).all():
        o = db.get(Outcome, rt.outcome_id)
        ratings.append({"id": rt.id, "outcome_id": o.id, "outcome": o.text, "outcome_version": o.version, "weight": o.weight, "level": rt.level,
                        "level_name": LEVEL_NAMES[rt.level], "ai_level": rt.ai_level, "evidence": rt.evidence, "rationale": rt.rationale,
                        "confidence": rt.confidence, "comment": rt.teacher_comment,
                        "descriptors": {str(d.level): d.text for d in o.descriptors}})
    clips: dict[int, list] = {}
    for c in db.query(VoiceClip).filter_by(session_id=s.id).order_by(VoiceClip.at).all():
        clips.setdefault(c.turn_idx if c.turn_idx is not None else -1, []).append(
            {"field": c.field, "transcript": c.transcript, "seconds": round(c.seconds, 1), "pauses": c.pauses, "at": c.at})
    events = [{"kind": e.kind, "detail": e.detail, "at": e.at} for e in db.query(IntegrityEvent).filter_by(session_id=s.id).order_by(IntegrityEvent.at).all()]
    return {"id": s.id, "assignment": {"id": a.id, "title": a.title, "mode": a.mode}, "student": {"id": st.id, "name": st.name},
            "status": s.status, "needs_review": s.needs_review, "safety": s.exclude_auto_grading, "submitted_at": s.submitted_at,
            "started_at": s.started_at, "turns": [_turn(t, clips) for t in s.turns],
            "learner_model": _learner_model(a, s),
            "ratings": ratings, "grade": letter, "average": avg, "integrity": events,
            "note": "Integrity signals are shown for context only. They never change the grade."}


def _turn(t, clips: dict) -> dict:
    v = {"role": t.role, "text": t.text, "flags": t.flags, "at": t.created_at}
    if t.role == "student":
        v.update(thinking=t.thinking, confidence=t.confidence, dont_know=t.dont_know, input_mode=t.input_mode, voice=clips.get(t.idx, []))
    return v


def _learner_model(a: Assignment, s: ReviewSession) -> list[dict]:
    """The running picture of the student's reasoning, labelled by outcome. Context only: never a grade."""
    by_idx = {o.idx: o for o in orch.active_outcomes(a)}
    out = []
    for k, v in sorted((s.learner_model or {}).items(), key=lambda kv: int(kv[0])):
        o = by_idx.get(int(k))
        out.append({"outcome_idx": int(k), "outcome": o.text if o else f"Outcome {int(k) + 1}", "reasons_from": v.get("reasons_from", []),
                    "ran_out": v.get("ran_out", []), "misconceptions": v.get("misconceptions", []), "gaps": v.get("gaps", []),
                    "confidence": v.get("confidence", []), "turns": v.get("turns", 0)})
    return out


class Override(BaseModel):
    level: int | None = None
    comment: str | None = None


@r.patch("/ratings/{rid}")
def override(rid: int, body: Override, user: User = Depends(teacher), db: Session = Depends(get_db)):
    rt = db.get(Rating, rid)
    if not rt:
        raise NOT_FOUND
    teacher_session(db, rt.session_id, user)
    before = {"level": rt.level, "ai_level": rt.ai_level, "comment": rt.teacher_comment}
    if body.level is not None:
        if body.level not in (1, 2, 3, 4):
            raise HTTPException(422, "Level must be 1 to 4.")
        rt.level = body.level
    if body.comment is not None:
        rt.teacher_comment = body.comment
    db.add(AuditLog(actor_id=user.id, action="rating_override", entity=f"rating:{rt.id}", before=before,
                    after={"level": rt.level, "ai_level": rt.ai_level, "comment": rt.teacher_comment}))
    db.commit()
    return {"id": rt.id, "level": rt.level, "ai_level": rt.ai_level, "comment": rt.teacher_comment}


@r.post("/reviews/session/{sid}/approve")
def approve(sid: str, user: User = Depends(teacher), db: Session = Depends(get_db)):
    s = teacher_session(db, sid, user)
    rts = db.query(Rating).filter_by(session_id=s.id).all()
    if not rts:
        raise HTTPException(409, "Rate every outcome before approving. This review was not scored automatically.")
    avg, letter = orch.overall([(r.level, db.get(Outcome, r.outcome_id).weight) for r in rts])
    db.query(Approval).filter_by(session_id=s.id).delete()
    db.add(Approval(session_id=s.id, teacher_id=user.id, overall=avg, letter=letter))
    s.status = "approved"
    db.add(AuditLog(actor_id=user.id, action="grade_approved", entity=f"session:{s.id}", before={}, after={"overall": avg, "letter": letter}))
    db.commit()
    return {"status": s.status, "grade": letter, "average": avg}


@r.post("/reviews/session/{sid}/reset")
def reset(sid: str, user: User = Depends(teacher), db: Session = Depends(get_db)):
    s = teacher_session(db, sid, user)
    s.reset_granted = True
    db.add(AuditLog(actor_id=user.id, action="attempt_reset", entity=f"session:{s.id}")); db.commit()
    return {"ok": True}


class ManualRating(BaseModel):
    outcome_id: int
    level: int
    comment: str = ""


@r.post("/reviews/session/{sid}/manual-ratings")
def manual(sid: str, body: list[ManualRating], user: User = Depends(teacher), db: Session = Depends(get_db)):
    """For sessions excluded from auto-grading (safety) the teacher rates by hand."""
    s = teacher_session(db, sid, user)
    db.query(Rating).filter_by(session_id=s.id).delete()
    for m in body:
        db.add(Rating(session_id=s.id, outcome_id=m.outcome_id, level=m.level, ai_level=None, teacher_comment=m.comment, confidence="high"))
    s.status = "scored"; db.commit()
    return {"ok": True}


@r.get("/alerts")
def alerts(user: User = Depends(teacher), db: Session = Depends(get_db)):
    out = []
    for al in db.query(SafetyAlert).filter_by(teacher_id=user.id, acknowledged=False).order_by(SafetyAlert.at.desc()).all():
        s = db.get(ReviewSession, al.session_id); st = db.get(User, s.student_id)
        out.append({"id": al.id, "session_id": s.id, "student": st.name, "excerpt": al.excerpt, "at": al.at})
    return out


@r.post("/alerts/{alert_id}/ack")
def ack(alert_id: int, user: User = Depends(teacher), db: Session = Depends(get_db)):
    al = db.get(SafetyAlert, alert_id)
    if not al or al.teacher_id != user.id:
        raise NOT_FOUND
    al.acknowledged = True; db.commit()
    return {"ok": True}


def gradebook_rows(db: Session, k: Klass):
    rows = []
    assignments = db.query(Assignment).filter_by(class_id=k.id, published=True).all()
    for e in k.enrollments:
        st = e.student
        for a in assignments:
            s = (db.query(ReviewSession).filter(ReviewSession.assignment_id == a.id, ReviewSession.student_id == st.id)
                 .order_by(ReviewSession.created_at.desc()).first())
            letter, avg = grade_of(db, s) if s and s.status in ("scored", "approved") else (None, None)
            rows.append({"student": st.name, "student_id": st.id, "assignment": a.title, "assignment_id": a.id, "mode": a.mode,
                         "completed": bool(s and s.status in ("submitted", "scored", "approved")), "status": s.status if s else "not_started",
                         "grade": letter if (s and s.status == "approved") or a.mode == "formative" else None, "average": avg,
                         "counts_toward_grade": a.mode == "summative", "date": s.submitted_at if s else None, "session_id": s.id if s else None,
                         "needs_review": bool(s and s.needs_review and s.status != "approved")})
    return rows


SORTS = {"name": lambda r: r["student"].lower(), "assignment": lambda r: r["assignment"].lower(), "grade": lambda r: -(r["average"] or -1),
         "oldest": lambda r: (r["date"] is None, r["date"] or 0), "newest": lambda r: (r["date"] is None, -(r["date"].timestamp() if r["date"] else 0)),
         "completion": lambda r: (not r["completed"], r["student"].lower())}


@r.get("/classes/{class_id}/gradebook")
def gradebook(class_id: str, sort: str = "name", user: User = Depends(teacher), db: Session = Depends(get_db)):
    k = own_class(db, class_id, user)
    return sorted(gradebook_rows(db, k), key=SORTS.get(sort, SORTS["name"]))


def csv_response(rows: list[dict], with_class: bool = False) -> StreamingResponse:
    buf = io.StringIO(); w = csv.writer(buf)
    w.writerow(["Student", "Completed", "Assignment", "Mode", "Grade", "Date"] + (["Class"] if with_class else []))
    for r_ in rows:
        w.writerow([r_["student"], "Yes" if r_["completed"] else "No", r_["assignment"], r_["mode"], r_["grade"] or "", r_["date"] or ""]
                   + ([r_["class"]] if with_class else []))
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv", headers={"Content-Disposition": "attachment; filename=gradebook.csv"})


@r.get("/classes/{class_id}/gradebook.csv")
def gradebook_csv(class_id: str, sort: str = "name", user: User = Depends(teacher), db: Session = Depends(get_db)):
    return csv_response(gradebook(class_id, sort, user, db))


# ---------------------------------------------------------------- one gradebook across all of a teacher's classes
STATUS_GROUPS = {
    "not_started": lambda r: r["status"] in ("not_started", "ready"),
    "in_progress": lambda r: r["status"] == "active",
    "needs_review": lambda r: r["needs_review"] or (r["status"] in ("submitted", "scored") and r["mode"] == "summative"),
    "approved": lambda r: r["status"] == "approved",
    "practice_done": lambda r: r["mode"] == "formative" and r["completed"],
}


def all_rows(db: Session, user: User, q: str, class_id: list[str], assignment_id: list[str], status: list[str], mode: list[str], sort: str) -> list[dict]:
    """Rows from every class the teacher owns, narrowed by a search and by any number of values per filter.
    Values inside one filter are OR-ed (two classes = either class); different filters are AND-ed."""
    rows = []
    for k in db.query(Klass).filter_by(teacher_id=user.id).all():
        if class_id and k.id not in class_id:
            continue
        rows += [dict(r_, class_id=k.id, **{"class": k.name}) for r_ in gradebook_rows(db, k)]
    words = q.lower().split()
    if words:
        rows = [r_ for r_ in rows if all(w in f"{r_['student']} {r_['assignment']} {r_['class']}".lower() for w in words)]
    if assignment_id:
        rows = [r_ for r_ in rows if r_["assignment_id"] in assignment_id]
    if status:
        rows = [r_ for r_ in rows if any(STATUS_GROUPS[x](r_) for x in status if x in STATUS_GROUPS)]
    if mode:
        rows = [r_ for r_ in rows if r_["mode"] in mode]
    return sorted(rows, key=SORTS.get(sort, SORTS["name"]))


@r.get("/gradebook")
def gradebook_all(q: str = "", class_id: list[str] = Query([]), assignment_id: list[str] = Query([]), status: list[str] = Query([]),
                  mode: list[str] = Query([]), sort: str = "name", user: User = Depends(teacher), db: Session = Depends(get_db)):
    """US-32: the standalone gradebook. Search by student, assignment or class name; filter by several classes, assignments,
    statuses and review types at once. `options` lists every class and assignment with its row count, so filter menus stay current."""
    every = all_rows(db, user, "", [], [], [], [], sort)
    rows = all_rows(db, user, q, class_id, assignment_id, status, mode, sort)
    classes = {}
    for r_ in every:
        c = classes.setdefault(r_["class_id"], {"id": r_["class_id"], "name": r_["class"], "rows": 0}); c["rows"] += 1
    for k in db.query(Klass).filter_by(teacher_id=user.id).all():  # a class with no published work still shows up as a filter
        classes.setdefault(k.id, {"id": k.id, "name": k.name, "rows": 0})
        classes[k.id]["archived"] = bool(k.archived)
    assignments = {}
    for r_ in every:
        a = assignments.setdefault(r_["assignment_id"], {"id": r_["assignment_id"], "name": r_["assignment"], "class": r_["class"], "rows": 0}); a["rows"] += 1
    statuses = [{"id": x, "rows": sum(1 for r_ in every if f(r_))} for x, f in STATUS_GROUPS.items()]
    return {"rows": rows, "total": len(every),
            "options": {"classes": sorted(classes.values(), key=lambda c: c["name"].lower()),
                        "assignments": sorted(assignments.values(), key=lambda a: (a["class"].lower(), a["name"].lower())),
                        "statuses": statuses}}


@r.get("/gradebook.csv")
def gradebook_all_csv(q: str = "", class_id: list[str] = Query([]), assignment_id: list[str] = Query([]), status: list[str] = Query([]),
                      mode: list[str] = Query([]), sort: str = "name", user: User = Depends(teacher), db: Session = Depends(get_db)):
    """The CSV holds exactly the rows on screen, in the same order (ST-27)."""
    return csv_response(all_rows(db, user, q, class_id, assignment_id, status, mode, sort), with_class=True)


@r.get("/assignments/{aid}/heatmap")
def heatmap(aid: str, user: User = Depends(teacher), db: Session = Depends(get_db)):
    a = owned_assignment(db, aid, user)
    outs = [o for o in a.outcomes if not o.retired]
    k = db.get(Klass, a.class_id)
    rows, prof = [], {o.group_id: [0, 0] for o in outs}
    for e in k.enrollments:
        s = (db.query(ReviewSession).filter_by(assignment_id=a.id, student_id=e.student_id, status="approved").order_by(ReviewSession.created_at.desc()).first())
        if not s:
            continue
        cells = []
        by_group = {db.get(Outcome, r_.outcome_id).group_id: r_ for r_ in db.query(Rating).filter_by(session_id=s.id).all()}
        for o in outs:
            r_ = by_group.get(o.group_id)
            if r_:
                prof[o.group_id][1] += 1; prof[o.group_id][0] += r_.level >= 3
            cells.append({"outcome_id": o.id, "level": r_.level if r_ else None, "rating_id": r_.id if r_ else None, "evidence": r_.evidence if r_ else []})
        rows.append({"student": e.student.name, "session_id": s.id, "cells": cells})
    summary = [{"outcome_id": o.id, "outcome": o.text, "level": o.level, "proficient_or_above": prof[o.group_id][0], "rated": prof[o.group_id][1],
                "percent": round(100 * prof[o.group_id][0] / prof[o.group_id][1]) if prof[o.group_id][1] else None} for o in outs]
    weakest = min((x for x in summary if x["percent"] is not None), key=lambda x: x["percent"], default=None)
    return {"outcomes": summary, "rows": rows, "reteach": weakest}


@r.get("/audit")
def audit(entity: str | None = None, user: User = Depends(teacher), db: Session = Depends(get_db)):
    q = db.query(AuditLog).filter_by(actor_id=user.id)
    if entity:
        q = q.filter(AuditLog.entity == entity)
    return [{"action": a.action, "entity": a.entity, "before": a.before, "after": a.after, "at": a.at} for a in q.order_by(AuditLog.at.desc()).limit(200)]


@r.get("/assignments/{aid}/survey-results")
def survey_results(aid: str, user: User = Depends(teacher), db: Session = Depends(get_db)):
    owned_assignment(db, aid, user)
    rows = db.query(SurveyResponse).filter_by(assignment_id=aid).all()
    answered = [r_.answers for r_ in rows if r_.answers]
    agg = {}
    for ans in answered:
        for q, v in ans.items():
            if isinstance(v, (int, float)):
                agg.setdefault(q, []).append(v)
    return {"responses": len(answered), "skipped": len(rows) - len(answered),
            "averages": {q: round(sum(v) / len(v), 2) for q, v in agg.items()}}  # aggregate only, never names (ST-33)


@r.get("/teacher/overview")
def teacher_overview(user: User = Depends(teacher), db: Session = Depends(get_db)):
    ks = db.query(Klass).filter_by(teacher_id=user.id, archived=False).all()
    aids = {a.id: a for k in ks for a in db.query(Assignment).filter_by(class_id=k.id).all()}
    pending, done = [], 0
    for s in db.query(ReviewSession).filter(ReviewSession.assignment_id.in_(list(aids) or ["-"])).order_by(ReviewSession.submitted_at.desc()).all():
        a = aids[s.assignment_id]
        if s.status == "approved":
            done += 1
        elif s.status == "scored" and a.mode == "summative" or (s.status == "submitted" and s.exclude_auto_grading):
            letter, _ = grade_of(db, s)
            pending.append({"session_id": s.id, "student": db.get(User, s.student_id).name, "assignment": a.title, "class_id": a.class_id,
                            "needs_review": s.needs_review or s.exclude_auto_grading, "submitted_at": s.submitted_at, "grade": letter})
    alerts_n = db.query(SafetyAlert).filter_by(teacher_id=user.id, acknowledged=False).count()
    acts = [{"action": a.action, "entity": a.entity, "at": a.at} for a in db.query(AuditLog).filter_by(actor_id=user.id).order_by(AuditLog.at.desc()).limit(6)]
    return {"classes": len(ks), "students": sum(len(k.enrollments) for k in ks), "assignments": len(aids), "awaiting_approval": pending,
            "approved": done, "alerts": alerts_n, "activity": acts}
