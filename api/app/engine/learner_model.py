"""The learner model: a running picture of how a student reasons about each outcome during one review.

Adapted from the probe idea in LearnHarness (github.com/amosblomqvist/learnharness): the student's reasoning,
not just their answer, is the main evidence. For each outcome we keep what the student reasons *from*, where
their reasoning ran out, any misconception, and honest gaps ("I don't know yet"). The model is updated after
every student turn, fed back to the AI so the next question builds on it, and shown to the teacher.

It is context only. It never sets or changes a level: ratings still come from the rubric and verbatim quotes.
"""

FIELDS = ("reasons_from", "ran_out", "misconceptions", "gaps")
MAX_ITEMS = 4
MAX_CHARS = 200

# How the AI moves along the student's edge (binary-search bracketing):
#   raise   the answer was well reasoned, so ask something harder about the same outcome
#   narrow  reasoning ran out or the student said they don't know, so ask a smaller, more concrete question
#   press   the claim is there but the support isn't, so ask for the line or the "why"
#   clarify the answer (often dictated) is ambiguous, so ask what they meant
MOVES = ("raise", "narrow", "press", "clarify")


def empty() -> dict:
    return {f: [] for f in FIELDS} | {"confidence": [], "turns": 0}


def _clip(v) -> str:
    return " ".join(str(v).split())[:MAX_CHARS]


def merge(model: dict | None, outcome_idx: int, update: dict | None, confidence: int | None, dont_know: bool) -> dict:
    """Return a new learner model with one turn's update applied to one outcome. Never mutates the input."""
    model = {k: dict(v, **{f: list(v.get(f, [])) for f in FIELDS}, confidence=list(v.get("confidence", [])))
             for k, v in (model or {}).items()}
    key = str(outcome_idx)
    entry = model.get(key) or empty()
    update = update or {}
    for src, dst in (("reasons_from", "reasons_from"), ("ran_out", "ran_out"), ("misconception", "misconceptions"), ("gap", "gaps")):
        val = update.get(src)
        vals = val if isinstance(val, list) else [val]
        for v in vals:
            if v and isinstance(v, (str, int, float)):
                c = _clip(v)
                if c and c not in entry[dst]:
                    entry[dst] = (entry[dst] + [c])[-MAX_ITEMS:]
    if dont_know and "Said they don't know this yet" not in entry["gaps"]:
        entry["gaps"] = (entry["gaps"] + ["Said they don't know this yet"])[-MAX_ITEMS:]
    if confidence is not None:
        entry["confidence"] = (entry["confidence"] + [int(confidence)])[-6:]
    entry["turns"] = int(entry.get("turns", 0)) + 1
    model[key] = entry
    return model


def summary_for_prompt(model: dict | None) -> dict:
    """The compact form sent to the model (already free of names: it only holds the student's redacted words and AI notes)."""
    return {k: {f: v.get(f, []) for f in FIELDS} | {"recent_confidence": v.get("confidence", [])[-3:]} for k, v in (model or {}).items()}
