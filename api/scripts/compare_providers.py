"""EN-2: run the same graded transcripts through two model configurations and compare agreement with teacher scores.
Usage (from the api folder):  python scripts/compare_providers.py gemini-3.5-flash gemini-3.1-pro-preview
Uses the calibration items of the demo assignment that already have both human scores."""
import sys
import time

sys.path.insert(0, ".")
from app.config import get_settings  # noqa: E402
from app.db import SessionLocal  # noqa: E402
from app.engine.kappa import weighted_kappa  # noqa: E402
from app.engine.providers import GeminiProvider, MockProvider  # noqa: E402
from app.models import Assignment, CalibrationItem  # noqa: E402

s = get_settings()
models = sys.argv[1:] or [s.gemini_scoring_model, "mock"]
with SessionLocal() as db:
    items = [i for i in db.query(CalibrationItem).all() if i.human1 and i.human2]
    if not items:
        sys.exit("No double-scored calibration items yet. Add and score them on the Grader calibration tab first.")
    a = db.get(Assignment, items[0].assignment_id)
    outs = {o.idx: o for o in a.outcomes if not o.retired}
    print(f"{len(items)} transcripts, {a.title}\n")
    for m in models:
        prov = MockProvider() if m == "mock" else GeminiProvider(s.gemini_api_key, m, m, s.ai_timeout_seconds)
        levels, t = [], time.time()
        for it in items:
            o = outs[it.outcome_idx]
            r = prov.score({"reading": {"title": a.title, "type": a.text_type}, "student": "calibration",
                            "outcomes": [{"index": o.idx, "text": o.text, "level": o.level, "descriptors": {str(d.level): d.text for d in o.descriptors}}],
                            "student_lines": [l for l in it.transcript.split("\n") if l.strip()]})
            levels.append(min(4, max(1, int((r.get("ratings") or [{}])[0].get("level", 1)))))
        k1 = weighted_kappa(levels, [i.human1 for i in items]); k2 = weighted_kappa(levels, [i.human2 for i in items])
        print(f"{m:28s} kappa vs rater 1 {k1:.2f}   vs rater 2 {k2:.2f}   mean {(k1 + k2) / 2:.2f}   {(time.time() - t) / len(items):.1f} s per transcript")
