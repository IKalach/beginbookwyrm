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
