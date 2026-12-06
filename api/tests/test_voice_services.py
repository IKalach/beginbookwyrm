"""Voice transcription services (US-26, ST-35): which one runs is set only in the server's .env, the transcript keeps
fillers and pauses, and the audio is never stored. No network: Deepgram is stubbed."""
import pytest

from app.config import get_settings
from app.engine import transcribe as tr
from conftest import finish_review, setup_class_with_student, start_review  # noqa: F401

DG_RESPONSE = {"results": {"channels": [{"alternatives": [{"transcript": "um I think he's calm no he's not", "words": [
    {"word": "um", "punctuated_word": "Um,", "start": 0.1, "end": 0.3},
    {"word": "i", "punctuated_word": "I", "start": 0.4, "end": 0.5},
    {"word": "think", "punctuated_word": "think", "start": 0.5, "end": 0.8},
    {"word": "he's", "punctuated_word": "he's", "start": 0.8, "end": 1.0},
    {"word": "calm", "punctuated_word": "calm,", "start": 1.0, "end": 1.4},
    {"word": "no", "punctuated_word": "no,", "start": 3.9, "end": 4.1},
    {"word": "he's", "punctuated_word": "he's", "start": 4.2, "end": 4.4},
    {"word": "not", "punctuated_word": "not.", "start": 4.4, "end": 4.7}]}]}]}}


@pytest.fixture
def settings(monkeypatch):
    s = get_settings()
    for k, v in {"transcriber": "auto", "deepgram_api_key": "", "ai_provider": "mock", "gemini_api_key": ""}.items():
        monkeypatch.setattr(s, k, v)
    return s


def test_deepgram_keeps_fillers_and_marks_pauses():
    out = tr.DeepgramTranscriber.from_response(DG_RESPONSE, pause=2.0)
    assert out == {"text": "Um, I think he's calm, [pause] no, he's not.", "pauses": 1}
    assert tr.DeepgramTranscriber.from_response({}, 2.0) == {"text": "", "pauses": 0}


def test_deepgram_request(monkeypatch):
    seen = {}

    class Resp:
        status_code = 200

        def json(self):
            return DG_RESPONSE

    def fake_post(url, params=None, content=None, headers=None, timeout=None):
        seen.update(url=url, params=params, headers=headers, size=len(content))
        return Resp()
    monkeypatch.setattr(tr.httpx, "post", fake_post)
    out = tr.DeepgramTranscriber("dg-test-key").transcribe(b"abc", "audio/webm;codecs=opus")
    assert out["pauses"] == 1
    assert seen["url"] == tr.DEEPGRAM_URL
    assert seen["params"]["filler_words"] == "true" and seen["params"]["mip_opt_out"] == "true" and seen["params"]["model"] == "nova-3"
    assert seen["headers"] == {"Authorization": "Token dg-test-key", "Content-Type": "audio/webm"}


def test_deepgram_failure_is_an_error(monkeypatch):
    class Resp:
        status_code = 401
    monkeypatch.setattr(tr.httpx, "post", lambda *a, **k: Resp())
    with pytest.raises(tr.TranscriptionError):
        tr.DeepgramTranscriber("bad").transcribe(b"abc", "audio/webm")


def test_choice_comes_only_from_server_settings(settings):
    assert tr.get_transcriber().name == "mock"            # tests and offline demos
    settings.deepgram_api_key = "dg-key"
    assert tr.get_transcriber().name == "mock"            # auto never calls a paid service while the AI is the mock
    settings.transcriber = "deepgram"
    assert tr.get_transcriber().name == "deepgram"
    settings.deepgram_api_key = ""
    with pytest.raises(tr.TranscriptionError):
        tr.get_transcriber()
    settings.transcriber = "mock"
    assert tr.get_transcriber().name == "mock"


def test_review_uses_configured_transcriber_and_keeps_only_text(api, settings, monkeypatch):
    calls = []

    class Fake:
        name = "fake"

        def transcribe(self, audio, mime):
            calls.append((len(audio), mime))
            return {"text": "Um, he hears the heart [pause] so he's guilty.", "pauses": 1}
    monkeypatch.setattr(tr, "get_transcriber", lambda: Fake())
    t, k, s, su, a = setup_class_with_student(api)
    sid = start_review(api, s, a["id"])
    r = api.call("POST", f"/reviews/session/{sid}/transcribe", s, data={"field": "thinking", "seconds": "4"},
                 files={"audio": ("clip.webm", b"\x1aE\xdf\xa3fake-opus", "audio/webm")})
    assert r.status_code == 200, r.text
    assert r.json()["text"].startswith("Um, he hears") and calls == [(len(b"\x1aE\xdf\xa3fake-opus"), "audio/webm")]
    # a failing service gives the student a plain message and a way forward
    monkeypatch.setattr(tr, "get_transcriber", lambda: (_ for _ in ()).throw(tr.TranscriptionError("down")))
    r = api.call("POST", f"/reviews/session/{sid}/transcribe", s, data={"field": "answer"}, files={"audio": ("c.webm", b"x", "audio/webm")})
    assert r.status_code == 503 and "type instead" in r.json()["detail"]


def test_gemini_answer_without_speech_gives_no_words():
    from app.engine.providers import parse_transcript
    assert parse_transcript('{"speech": false, "text": "So, um, the main character, like..."}') == {"text": "", "pauses": 0}
    assert parse_transcript('```json\n{"speech": true, "text": "Um, he hears it [pause] so he is guilty."}\n```') == {"text": "Um, he hears it [pause] so he is guilty.", "pauses": 1}
    assert parse_transcript("not json at all") == {"text": "", "pauses": 0}


def _wav(amplitude: int, seconds: float = 1.0, rate: int = 16000) -> bytes:
    import io, math, struct, wave  # noqa: E401
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate)
        w.writeframes(b"".join(struct.pack("<h", int(amplitude * math.sin(i / 8))) for i in range(int(rate * seconds))))
    return buf.getvalue()


def test_silent_clips_never_reach_the_model(api, settings, monkeypatch):
    """A model asked to transcribe silence can invent a whole answer, so silence is caught before any service is called."""
    calls = []

    class Fake:
        name = "fake"

        def transcribe(self, audio, mime):
            calls.append(mime)
            return {"text": "Okay, so, um, the main character is upset.", "pauses": 0}
    monkeypatch.setattr(tr, "get_transcriber", lambda: Fake())
    t, k, s, su, a = setup_class_with_student(api)
    sid = start_review(api, s, a["id"])
    send = lambda audio, mime, **extra: api.call("POST", f"/reviews/session/{sid}/transcribe", s, data={"field": "thinking", **extra},  # noqa: E731
                                                 files={"audio": ("clip", audio, mime)}).json()
    assert send(_wav(0), "audio/wav") == {"text": "", "field": "thinking", "silent": True}
    assert send(_wav(30), "audio/wav")["text"] == ""             # a mic that only carries silence, e.g. a virtual one
    assert send(b"\x1aE\xdf\xa3opus", "audio/webm", level="0.001")["text"] == ""  # the browser measured silence
    assert calls == []
    assert send(_wav(9000), "audio/wav")["text"].startswith("Okay")  # speech-level audio goes through
    assert send(b"\x1aE\xdf\xa3opus", "audio/webm", level="0.2")["text"].startswith("Okay")
    assert send(b"\x1aE\xdf\xa3opus", "audio/webm", level="0.005")["text"].startswith("Okay")  # a quiet laptop mic array still counts
    assert calls == ["audio/wav", "audio/webm", "audio/webm"]


# ---- the AI model is busy (Gemini 503 / 504): students can still start, and the lighter model is tried once

class _BusyError(Exception):
    code = 503


def test_ready_works_when_the_model_is_busy(api, monkeypatch):
    from conftest import setup_class_with_student
    from app.engine import orchestrator

    class Busy:
        name = "gemini"
        def turn(self, payload):
            raise _BusyError("503 UNAVAILABLE: This model is currently experiencing high demand")

    t, k, s, su, a = setup_class_with_student(api)
    api.read_all(s, a["id"])
    monkeypatch.setattr(orchestrator, "get_provider", lambda: Busy())
    r = api.call("POST", f"/reviews/{a['id']}/ready", s)
    assert r.status_code == 200, r.text
    r = api.call("POST", f"/reviews/session/{r.json()['id']}/start", s)
    assert r.status_code == 200, r.text
    turns = r.json()["turns"]
    assert turns and turns[0]["role"] == "ai" and a["title"] in turns[0]["text"]


def test_gemini_tries_the_lighter_model_once_when_busy():
    import types as pytypes
    from app.engine.providers import GeminiProvider, is_busy_error
    calls = []

    class Models:
        def generate_content(self, model, contents, config):
            calls.append(model)
            if model == "big":
                raise _BusyError("503 UNAVAILABLE")
            return pytypes.SimpleNamespace(text='{"question": "Why?"}')

    g = GeminiProvider.__new__(GeminiProvider)
    g.types = pytypes.SimpleNamespace(GenerateContentConfig=lambda **kw: kw)
    g.client = pytypes.SimpleNamespace(models=Models())
    g.transcribe_model = "lite"
    assert g._json("big", "sys", {}, 0.2) == {"question": "Why?"}
    assert calls == ["big", "lite"]
    assert not is_busy_error(ValueError("400 INVALID_ARGUMENT"))
