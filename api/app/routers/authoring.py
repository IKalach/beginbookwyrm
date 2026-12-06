"""Teacher authoring help: the free Project Gutenberg library, AI drafting of a whole assignment, and AI autocomplete for one field.

The AI only suggests. Nothing it drafts is saved unless the teacher asks (`apply`) or saves the step, and every
suggestion can be edited. No student data is involved: the payload is the reading and what the teacher typed.
"""
import re

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import teacher
from ..engine import library
from ..engine.providers import get_provider
from ..engine.verbs import LEVELS, check_outcome
from ..models import Checkpoint, Descriptor, Outcome, ReviewSession, StudyTerm, User
from .assignments import detail, owned_assignment

r = APIRouter(tags=["authoring"])
AI_DOWN = "AI drafting isn't available right now. You can keep writing this by hand and try again later."
LIBRARY_DOWN = "Project Gutenberg didn't answer. Try again in a minute, or paste the text instead."


# ---------------------------------------------------------------- library
def _check_topics(topic: list[str]) -> None:
    if len(topic) > 8:
        raise HTTPException(422, "Pick up to eight genres at a time.")
    if any(t not in {x["id"] for x in library.topics()} for t in topic):
        raise HTTPException(422, "That genre doesn't exist. Pick one from the list.")


@r.get("/library/search")
def library_search(q: str, page: int = 1, topic: list[str] = Query([]), user: User = Depends(teacher)):
    if len(q.strip()) < 2:
        raise HTTPException(422, "Type at least two letters of a title or author.")
    _check_topics(topic)
    try:
        return library.search_shelves(q, topic, page)
    except library.LibraryError:
        raise HTTPException(502, LIBRARY_DOWN)


@r.get("/library/topics")
def library_topics(user: User = Depends(teacher)):
    return library.topics()


@r.get("/library/browse")
def library_browse(topic: list[str] = Query(["popular"]), page: int = 1, user: User = Depends(teacher)):
    _check_topics(topic)
    try:
        return library.browse(topic, page)
    except library.LibraryError:
        raise HTTPException(502, LIBRARY_DOWN)


@r.get("/library/books/{book_id}")
def library_book(book_id: int, user: User = Depends(teacher)):
    try:
        return library.fetch_book(book_id)
    except library.LibraryError as e:
        if str(e) == "copyrighted":
            raise HTTPException(422, "That book is still under copyright, so it can't be used here. Pick another edition or paste a short excerpt.")
        raise HTTPException(502, LIBRARY_DOWN)


# ---------------------------------------------------------------- AI helpers
def _excerpt(a, limit: int = 14000) -> list[dict]:
    """Passages for the model: the start of the text plus evenly spaced samples, so long books fit."""
    ps = list(a.passages)
    if sum(len(p.text) for p in ps) <= limit:
        return [{"id": p.idx + 1, "text": p.text} for p in ps]
    step = max(1, len(ps) // 12)
    pick = ps[:4] + ps[4::step]
    out, used = [], 0
    for p in pick:
        if used + len(p.text) > limit:
            break
        out.append({"id": p.idx + 1, "text": p.text}); used += len(p.text)
    return out


def _clean(s, n: int = 600) -> str:
    return re.sub(r"\s+", " ", str(s or "")).strip()[:n]


def _norm_draft(d: dict, count: int) -> dict:
    outs = []
    for o in (d.get("outcomes") or [])[:6]:
        text, level = _clean(o.get("text"), 400), o.get("level") if o.get("level") in LEVELS else "Analyze"
        if not text:
            continue
        desc = o.get("descriptors") or {}
        outs.append({"text": text, "level": level, "weight": 1.0,
                     "descriptors": {str(k): _clean(desc.get(str(k)) or desc.get(k)) for k in (1, 2, 3, 4)}})
    if not outs:
        raise HTTPException(503, AI_DOWN)
    terms = [{"term": _clean(t.get("term"), 80), "definition": _clean(t.get("definition"), 300)} for t in (d.get("terms") or [])[:8] if _clean(t.get("term"))]
    cps = [{"prompt": _clean(c.get("prompt"), 300), "required": bool(c.get("required", True))} for c in (d.get("checkpoints") or [])[:6] if _clean(c.get("prompt"))]
    return {"outcomes": outs[:count] if count else outs, "terms": terms, "checkpoints": cps}


class DraftIn(BaseModel):
    goals: str = Field("", max_length=1500)
    outcome_count: int = Field(3, ge=1, le=6)
    apply: bool = False


@r.post("/assignments/{aid}/ai/draft")
def ai_draft(aid: str, body: DraftIn, user: User = Depends(teacher), db: Session = Depends(get_db)):
    """Draft outcomes (Bloom's levels, measurable verbs), a four-level rubric, study terms and checkpoints from the reading.
    With apply=true the draft replaces the outcomes, rubric and reader setup; otherwise it is only returned."""
    a = owned_assignment(db, aid, user)
    payload = {"title": a.title, "author": a.author, "text_type": a.text_type, "teacher_goals": body.goals.strip(),
               "outcome_count": body.outcome_count, "passages": _excerpt(a)}
    try:
        draft = _norm_draft(get_provider().draft(payload), body.outcome_count)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(503, AI_DOWN)
    for o in draft["outcomes"]:
        o["check"] = check_outcome(o["text"], o["level"])
    if not body.apply:
        return {"draft": draft, "assignment": None}
    has_results = db.query(ReviewSession).filter(ReviewSession.assignment_id == a.id, ReviewSession.status.in_(["scored", "approved"])).first()
    if has_results:
        raise HTTPException(409, "Students already have results on this assignment, so the AI draft can't replace its outcomes. Edit them by hand instead.")
    for o in list(a.outcomes):
        db.delete(o)
    db.query(StudyTerm).filter_by(assignment_id=a.id).delete()
    db.query(Checkpoint).filter_by(assignment_id=a.id).delete()
    db.flush()
    for i, o in enumerate(draft["outcomes"]):
        row = Outcome(assignment_id=a.id, idx=i, text=o["text"], level=o["level"], weight=o["weight"])
        db.add(row); db.flush()
        for lvl, txt in o["descriptors"].items():
            db.add(Descriptor(outcome_id=row.id, level=int(lvl), text=txt))
    for t in draft["terms"]:
        db.add(StudyTerm(assignment_id=a.id, term=t["term"], definition=t["definition"]))
    for i, c in enumerate(draft["checkpoints"]):
        db.add(Checkpoint(assignment_id=a.id, idx=i, prompt=c["prompt"], required=c["required"]))
    db.commit(); db.refresh(a)
    return {"draft": draft, "assignment": detail(a, True)}


class CompleteIn(BaseModel):
    field: str = Field(pattern="^(outcome|descriptor|term|checkpoint)$")
    draft: str = Field("", max_length=1500)
    level: str | None = None          # Bloom level, for an outcome
    outcome: str | None = None        # the outcome a descriptor belongs to
    rubric_level: int | None = Field(None, ge=1, le=4)
    term: str | None = None           # the word a definition is for


@r.post("/assignments/{aid}/ai/complete")
def ai_complete(aid: str, body: CompleteIn, user: User = Depends(teacher), db: Session = Depends(get_db)):
    """Finish or write one builder field following best practice. The teacher's words are kept where they are sound."""
    a = owned_assignment(db, aid, user)
    payload = {"field": body.field, "draft": body.draft.strip(), "level": body.level or "", "outcome": body.outcome or "",
               "rubric_level": body.rubric_level, "rubric_level_name": {1: "Not Yet", 2: "Developing", 3: "Proficient", 4: "Advanced"}.get(body.rubric_level or 0, ""),
               "term": body.term or "", "title": a.title, "author": a.author, "text_type": a.text_type,
               "other_outcomes": [o.text for o in a.outcomes if not o.retired], "passages": _excerpt(a, 8000)}
    try:
        res = get_provider().complete(payload)
    except Exception:
        raise HTTPException(503, AI_DOWN)
    text = _clean(res.get("text"), 600)
    if not text:
        raise HTTPException(503, AI_DOWN)
    level = res.get("level") if res.get("level") in LEVELS else ""
    out = {"text": text, "level": level}
    if body.field == "outcome":
        out["check"] = check_outcome(text, level or body.level or "Understand")
    return out
