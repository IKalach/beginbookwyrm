"""Checks the AI model and the voice transcriber configured in api/.env. Run from the api folder:

    python scripts/check_ai.py

It never prints a key. It sends one sample review turn to the AI model, one second of silence to the transcriber
(enough to prove the key and model work), and lists the Gemini models your key can use if a model name is wrong.
"""
import io
import struct
import sys
import time
import wave

sys.path.insert(0, ".")
from app.config import get_settings  # noqa: E402
from app.engine.providers import get_provider  # noqa: E402
from app.engine.transcribe import get_transcriber  # noqa: E402

s = get_settings()
ok = True


def silent_wav(seconds: float = 1.0, rate: int = 16000) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate)
        w.writeframes(struct.pack("<h", 0) * int(rate * seconds))
    return buf.getvalue()


def gemini_models():
    try:
        from google import genai
        names = [m.name.split("/")[-1] for m in genai.Client(api_key=s.gemini_api_key).models.list()]
        print("  Gemini models this key can use:", ", ".join(n for n in names if "gemini" in n and ("flash" in n or "pro" in n)))
    except Exception as e:  # noqa: BLE001
        print("  Could not list models:", e.__class__.__name__)


print(f"AI model: {s.ai_provider} (chat {s.gemini_chat_model}, scoring {s.gemini_scoring_model})")
if s.ai_provider == "gemini" and (not s.gemini_api_key or s.gemini_api_key.startswith("paste")):
    sys.exit("  No Gemini key. Put GEMINI_API_KEY=... in api/.env, then run this again.")
try:
    t = time.time()
    out = get_provider().turn({
        "reading": {"title": "The Tell-Tale Heart", "type": "short story"}, "student": "S-check001",
        "target_outcome": {"index": 0, "text": "Students will evaluate whether the narrator is reliable.", "level": "Evaluate"},
        "passages": [{"id": 1, "text": "TRUE!—nervous—very, very dreadfully nervous I had been and am; but why will you say that I am mad?"}],
        "history": [{"role": "ai", "text": "What does the narrator want you to believe about him?"}],
        "student_answer": "He says he is calm but he keeps saying he is nervous, so I don't trust him.", "probes_for_target": 1})
    print(f"  OK in {time.time() - t:.1f} s. Next question: {out.get('question', '')[:140]}")
except Exception as e:  # noqa: BLE001
    ok = False
    print(f"  FAILED: {e.__class__.__name__}: {str(e)[:200]}")
    if s.ai_provider == "gemini":
        gemini_models()

try:
    tr = get_transcriber()
    label = tr.name + (f" ({s.deepgram_model})" if tr.name == "deepgram" else f" ({s.gemini_transcribe_model})" if tr.name == "gemini" else "")
    print(f"Voice transcriber: {label}")
    t = time.time()
    res = tr.transcribe(silent_wav(), "audio/wav")
    print(f"  OK in {time.time() - t:.1f} s (silence came back as {res.get('text', '')!r})")
except Exception as e:  # noqa: BLE001
    ok = False
    print(f"  FAILED: {e.__class__.__name__}: {str(e)[:200]}")
    if s.ai_provider == "gemini" or s.transcriber == "gemini":
        gemini_models()

sys.exit(0 if ok else 1)
