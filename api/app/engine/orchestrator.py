"""ConversationOrchestrator: runs a review session (US-21 to US-28). One provider call per student turn."""
import re
from datetime import timedelta

from sqlalchemy.orm import Session

from .. import clock
from ..config import get_settings
from ..models import Assignment, IntegrityEvent, Outcome, PromptLog, Rating, ReviewSession, SafetyAlert, SessionClock, Turn, User, VoiceClip
from . import guardrails, learner_model
from .providers import get_provider, timed, words
from .redact import redact
from .verbs import HIGHER_ORDER

GRACE_SECONDS = 30  # an answer being typed when time runs out is still accepted (ST-16)


def active_outcomes(a: Assignment) -> list[Outcome]:
    return [o for o in a.outcomes if not o.retired]


def retrieve(a: Assignment, query: str, k: int = 2) -> list[dict]:
    q = set(words(query))
    scored = sorted(((len(q & set(words(p.text))), -p.idx, p) for p in a.passages), reverse=True)
    top = [p for s, _, p in scored[:k]] or a.passages[:k]
    return [{"id": p.idx, "paragraph": p.idx + 1, "text": p.text[:1200]} for p in top]


# A page that stops checking in for this long is treated as closed (a crash or a shut laptop sends no goodbye).
# Long enough that a browser slowing timers in a background tab doesn't pause the clock by mistake.
AWAY_AFTER = timedelta(seconds=90)


def paused_since(s: ReviewSession):
    """When the student left Bookwyrm, if they are away now; None while they are here."""
    c = s.clock_state
    if not c or s.status != "active":
        return None
    if c.paused_at:
        return clock.aware(c.paused_at)
    if c.last_seen and clock.now() - clock.aware(c.last_seen) > AWAY_AFTER:
        return clock.aware(c.last_seen)
    return None


def remaining_seconds(s: ReviewSession) -> int | None:
    if not s.deadline_at:
        return None
    at = paused_since(s) or clock.now()  # the clock stands still while the student is away
    return max(0, int((clock.aware(s.deadline_at) - at).total_seconds()))


def pause(db: Session, s: ReviewSession) -> None:
    """The review page is closing: stop the clock until the student comes back."""
    if s.status != "active" or not s.deadline_at or remaining_seconds(s) == 0:
        return
    c = s.clock_state or SessionClock(session_id=s.id)
    if not c.paused_at:
        c.paused_at = paused_since(s) or clock.now()
    s.clock_state = c
    db.commit()


def here(db: Session, s: ReviewSession, beat: bool = False) -> None:
    """The student is on the review or the reader: give back any time away, then note that they are here.
    Missed check-ins only count once the page has started sending them (`beat`), so a client without them never pauses by accident."""
    if s.status != "active" or not s.deadline_at:
        return
    c = s.clock_state or SessionClock(session_id=s.id)
    s.clock_state = c
    away = paused_since(s)
    if away:
        gap = max(0, int((clock.now() - away).total_seconds()))
        s.deadline_at = clock.aware(s.deadline_at) + timedelta(seconds=gap)
        c.paused_seconds = (c.paused_seconds or 0) + gap
    c.paused_at = None
    if beat or c.last_seen:
        c.last_seen = clock.now()
    db.commit()


def _log(db: Session, purpose: str, payload: dict, ms: int):
    if get_settings().log_prompts:
        db.add(PromptLog(provider=get_provider().name, purpose=purpose, prompt=str(payload), latency_ms=ms))


def _payload_base(a: Assignment, s: ReviewSession, student: User):
    def entry(t: Turn) -> dict:
        e = {"role": t.role, "text": redact(t.text, [student.name], [student.email])}
        if t.role == "student":
            if t.thinking:
                e["thinking"] = redact(t.thinking, [student.name], [student.email])
            if t.confidence is not None:
                e["confidence"] = t.confidence
            if t.dont_know:
                e["dont_know"] = True
        return e
    hist = [entry(t) for t in s.turns][-10:]
    return {"reading": {"title": a.title, "author": a.author, "type": a.text_type}, "student": student.pseudonym, "history": hist,
            "learner_model": learner_model.summary_for_prompt(s.learner_model)}


def _target(a: Assignment, s: ReviewSession) -> Outcome:
    outs = active_outcomes(a)
    cov, probes = s.coverage or {}, s.probes or {}
    order = sorted(outs, key=lambda o: ({"not_probed": 0, "probing": 1, "sufficient": 2}[cov.get(str(o.id), "not_probed")], probes.get(str(o.id), 0), o.idx))
    return order[0]


def _outcome_dict(o: Outcome) -> dict:
    return {"index": o.idx, "text": o.text, "level": o.level}


def opening_question(db: Session, a: Assignment, s: ReviewSession, student: User) -> str:
    o = active_outcomes(a)[0]
    passages = retrieve(a, o.text)
    payload = dict(_payload_base(a, s, student), opening=True, target_outcome=_outcome_dict(o), passages=passages, student_answer="")
    try:
        res, ms = timed(get_provider().turn, payload)
    except Exception:  # model busy or down: the student still starts, with the stock opening question below
        res, ms = {}, 0
    _log(db, "opening", payload, ms)
    q = res.get("question") or ""
    if not q or guardrails.looks_like_answer(q, []):
        q = f"Let's start with \"{a.title}.\" Pick one moment in the text that stood out to you. What happens there, and why does it matter?"
    if get_provider().name == "mock":
        snippet = " ".join(re.split(r"(?<=[.!?])\s+", passages[0]["text"])[0].split()[:10]) if passages else a.title
        q = f"Let's begin with the part where the text says \"{snippet.strip(' ,.;—')}.\" What is going on there, and what does it tell you about the narrator?"
    s.current_outcome = o.id
    return q


def start(db: Session, s: ReviewSession, student: User):
    a = db.get(Assignment, s.assignment_id)
    s.started_at = clock.now()
    s.deadline_at = s.started_at + timedelta(minutes=a.time_limit_min * (student.extended_time or 1.0))
    s.status = "active"
    s.coverage = {str(o.id): "not_probed" for o in active_outcomes(a)}
    s.probes = {}
    first = s.current_outcome or active_outcomes(a)[0].id
    s.coverage[str(first)] = "probing"; s.probes = {str(first): 1}
    db.add(Turn(session_id=s.id, idx=0, role="ai", text=s.opening_question, flags={"outcome": first, "outcome_idx": next((o.idx for o in active_outcomes(a) if o.id == first), 0), "opening": True}))
    db.commit()


DONT_KNOW_TEXT = "I don't know yet."


def student_turn(db: Session, s: ReviewSession, student: User, text: str, typed_seconds: float | None = None, thinking: str = "",
                 confidence: int | None = None, dont_know: bool = False, input_mode: str = "typed") -> dict:
    """One student turn. `thinking` is the think-aloud channel (typed or dictated), kept apart from the answer."""
    a = db.get(Assignment, s.assignment_id)
    now = clock.now()
    late = s.deadline_at and now > clock.aware(s.deadline_at)
    if late and now > clock.aware(s.deadline_at) + timedelta(seconds=GRACE_SECONDS):
        s.status = "submitted"; s.submitted_at = s.submitted_at or now; db.commit()
        return {"closed": True, "reply": None}
    idx = len(s.turns)
    flags = {}
    st = get_settings()
    text = text or (DONT_KNOW_TEXT if dont_know else "")
    # dictated answers are naturally fast, so only typed answers can trip the fast-long-answer signal
    if input_mode == "typed" and typed_seconds is not None and len(text) >= st.fast_answer_chars and typed_seconds < st.fast_answer_seconds:
        flags["fast_long_answer"] = True
        db.add(IntegrityEvent(session_id=s.id, kind="fast_long_answer", detail={"chars": len(text), "seconds": typed_seconds}))
    db.add(Turn(session_id=s.id, idx=idx, role="student", text=text, flags=flags, thinking=thinking, confidence=confidence,
                dont_know=dont_know, input_mode=input_mode))
    db.query(VoiceClip).filter(VoiceClip.session_id == s.id, VoiceClip.turn_idx.is_(None)).update({"turn_idx": idx})
    db.commit()  # autosave the answer (and the thinking behind it) before anything else (US-27)
    db.refresh(s)

    if late:  # accepted inside the grace window, then the session closes
        s.status = "submitted"; s.submitted_at = now; db.commit()
        return {"closed": True, "reply": None}

    cat = guardrails.classify_with_thinking(text, thinking)
    if cat == "safety":
        from ..models import Klass
        teacher_id = db.get(Klass, a.class_id).teacher_id
        db.add(SafetyAlert(session_id=s.id, teacher_id=teacher_id, excerpt=(text + ("\n\nThinking: " + thinking if thinking else ""))[:500]))
        s.exclude_auto_grading = True
        reply = guardrails.SAFE_REPLY
        db.add(Turn(session_id=s.id, idx=idx + 1, role="ai", text=reply, flags={"safety": True}))
        db.commit()
        return {"closed": False, "reply": reply, "category": cat}

    target = db.get(Outcome, s.current_outcome) if s.current_outcome else _target(a, s)
    passages = retrieve(a, text + " " + target.text)
    payload = dict(_payload_base(a, s, student), target_outcome=_outcome_dict(target), passages=passages,
                   student_answer=redact(text, [student.name], [student.email]), probes_for_target=(s.probes or {}).get(str(target.id), 0),
                   mode=a.mode, student_thinking=redact(thinking, [student.name], [student.email]), confidence=confidence,
                   dont_know=dont_know, input_mode=input_mode)
    try:
        res, ms = timed(get_provider().turn, payload)
    except Exception as e:  # provider down: keep the student moving with a grounded fallback question
        res, ms = {"category": cat, "coverage": "probing", "question": "", "passage_ids": [p["id"] for p in passages]}, 0
        flags["provider_error"] = str(e)[:200]
    _log(db, "turn", payload, ms)
    model_cat = res.get("category", "on_topic")
    final_cat = cat if cat != "on_topic" else (model_cat if model_cat in ("answer_request", "manipulation", "off_topic") else "on_topic")
    if final_cat in ("answer_request", "manipulation", "off_topic"):
        db.add(IntegrityEvent(session_id=s.id, kind=final_cat, detail={"text": text[:300], "blocked": True}))

    if final_cat == "on_topic":
        upd = res.get("learner_model_update") if isinstance(res.get("learner_model_update"), dict) else {}
        s.learner_model = learner_model.merge(s.learner_model, target.idx, upd, confidence, dont_know)
    move = res.get("move") if res.get("move") in learner_model.MOVES else None

    cov = dict(s.coverage or {}); probes = dict(s.probes or {})
    if final_cat == "on_topic":
        cov[str(target.id)] = "sufficient" if res.get("coverage") == "sufficient" else "probing"
    nxt = _target_after(a, cov, probes, target)
    if nxt.id != target.id and final_cat == "on_topic" and cov.get(str(target.id)) == "sufficient":
        # new outcome: ask the model for a question aimed at it, grounded in the same passages
        payload2 = dict(payload, target_outcome=_outcome_dict(nxt), probes_for_target=0)
        try:
            res2, ms2 = timed(get_provider().turn, payload2)
            _log(db, "turn", payload2, ms2); ms += ms2
            res = dict(res, question=res2.get("question") or res.get("question"), passage_ids=res2.get("passage_ids", res.get("passage_ids")),
                       targets_higher_order=res2.get("targets_higher_order"))
        except Exception:
            pass
        target = nxt
    cov[str(target.id)] = cov.get(str(target.id), "not_probed") if cov.get(str(target.id)) == "sufficient" else "probing"
    probes[str(target.id)] = probes.get(str(target.id), 0) + 1
    s.coverage, s.probes, s.current_outcome = cov, probes, target.id

    q = (res.get("question") or "").strip()
    if not q or guardrails.looks_like_answer(q, [p["text"] for p in passages]):
        q = "Let's stay with the reading. Which line in the text best supports what you just said, and why?"
    # an honest "I don't know" gets a smaller question first, not a demand for evidence (the higher-order question comes next turn)
    if target.level in HIGHER_ORDER and not dont_know and not re.search(r"\b(why|how|evidence|evaluate|compare|support|convinc|reliable|effect)\w*", q, re.I):
        q = q.rstrip("?") + "? What evidence in the text supports your view?"
    if a.mode == "formative" and final_cat == "on_topic":
        hint_p = passages[0]["id"] + 1 if passages else 1
        q += f" (Hint: reread paragraph {hint_p}.)"
    all_done = all(v == "sufficient" for v in cov.values())
    ai = Turn(session_id=s.id, idx=idx + 1, role="ai", text=q, latency_ms=ms,
              flags={"outcome": target.id, "outcome_idx": target.idx, "passages": res.get("passage_ids") or [p["id"] for p in passages], "category": final_cat,
                     "higher_order": bool(res.get("targets_higher_order")) or target.level in HIGHER_ORDER, "all_covered": all_done,
                     "move": move})
    db.add(ai); db.commit()
    return {"closed": False, "reply": q, "category": final_cat, "coverage": cov, "all_covered": all_done, "latency_ms": ms}


def _target_after(a, cov, probes, current):
    outs = active_outcomes(a)
    if cov.get(str(current.id)) != "sufficient":
        return current
    rest = [o for o in outs if cov.get(str(o.id)) != "sufficient"]
    if not rest:
        return current
    return sorted(rest, key=lambda o: ({"not_probed": 0, "probing": 1}.get(cov.get(str(o.id), "not_probed"), 2), probes.get(str(o.id), 0), o.idx))[0]


def can_submit(s: ReviewSession) -> bool:
    if remaining_seconds(s) == 0:
        return True
    return all(v != "not_probed" for v in (s.coverage or {}).values())


LETTERS = [(3.75, "A"), (3.5, "A-"), (3.25, "B+"), (3.0, "B"), (2.75, "B-"), (2.5, "C+"), (2.25, "C"), (2.0, "C-"), (1.5, "D"), (0, "F")]


def overall(ratings: list[tuple[int, float]]) -> tuple[float, str]:
    """ratings: (level, weight). Returns (weighted average level, letter)."""
    tw = sum(w for _, w in ratings) or 1
    avg = round(sum(l * w for l, w in ratings) / tw, 2)
    return avg, next(L for cut, L in LETTERS if avg >= cut)


def score(db: Session, s: ReviewSession, student: User) -> list[Rating]:
    """Score every outcome against its own descriptors, with verbatim evidence (US-28). Must finish within 60 s."""
    a = db.get(Assignment, s.assignment_id)
    if s.exclude_auto_grading:
        s.needs_review = True; s.status = "submitted"; db.commit()
        return []
    outs = active_outcomes(a)
    def red(x: str) -> str:
        return redact(x, [student.name], [student.email])
    st_turns = [t for t in s.turns if t.role == "student"]
    # the student's own words: every answer, plus every think-aloud line (both may be quoted as evidence)
    lines = [red(t.text) for t in st_turns] + [red(t.thinking) for t in st_turns if t.thinking]
    payload = {"reading": {"title": a.title, "type": a.text_type}, "student": student.pseudonym,
               "outcomes": [dict(_outcome_dict(o), descriptors={str(d.level): d.text for d in o.descriptors}, weight=o.weight) for o in outs],
               "student_lines": lines,
               "student_turns": [{"answer": red(t.text), "thinking": red(t.thinking), "confidence": t.confidence, "dont_know": t.dont_know}
                                 for t in st_turns],
               "learner_model": learner_model.summary_for_prompt(s.learner_model)}
    try:
        res, ms = timed(get_provider().score, payload)
    except Exception:
        res, ms = {"ratings": []}, 0
    _log(db, "score", payload, ms)
    by_idx = {r.get("outcome"): r for r in res.get("ratings", [])}
    joined = "\n".join(lines)
    db.query(Rating).filter_by(session_id=s.id).delete()
    made = []
    for o in outs:
        r = by_idx.get(o.idx, {})
        level = int(r.get("level", 1)) if str(r.get("level", "1")).isdigit() else 1
        level = min(4, max(1, level))
        quotes = [q.strip() for q in r.get("quotes", []) if isinstance(q, str) and q.strip() and q.strip() in joined][:3]
        conf = r.get("confidence", "high")
        if not quotes:
            conf = "low"
        rt = Rating(session_id=s.id, outcome_id=o.id, level=level, ai_level=level, evidence=quotes, rationale=r.get("rationale", ""),
                    confidence=conf, revisit=r.get("revisit", "") or "")
        db.add(rt); made.append(rt)
    s.needs_review = any(r.confidence == "low" for r in made)
    s.status = "scored"; s.scored_at = clock.now()
    db.commit()
    return made
