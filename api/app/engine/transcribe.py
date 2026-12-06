"""Speech to text for the think-aloud channel (US-26, ST-35).

A clip goes to one transcription service and is then dropped: Bookwyrm keeps only the transcript.
Default: Gemini Flash-Lite, the cheapest option and the same key as the AI model. Deepgram (nova-3) is used instead
when DEEPGRAM_API_KEY is set, or TRANSCRIBER=deepgram. The mock answers in tests. Only the server's .env picks one;
students and teachers never choose.
Either way the transcript is verbatim: filler words stay in, and a gap of PAUSE_SECONDS or more becomes "[pause]",
because hesitations are evidence of where a student's reasoning slowed down.
"""
import httpx

from ..config import get_settings
from .providers import GeminiProvider, MockProvider, get_provider

DEEPGRAM_URL = "https://api.deepgram.com/v1/listen"


SILENCE_RMS = 0.002  # same threshold as the browser's level meter (0 to 1 scale); only near-digital silence is dropped


class TranscriptionError(Exception):
    pass


def is_silent(audio: bytes, mime: str, level: float | None) -> bool:
    """True when the clip has no speech, so it never reaches a model that might invent words for it.
    Uses the browser's measured level when sent, and measures WAV clips itself."""
    if level is not None and level < SILENCE_RMS:
        return True
    if mime in ("audio/wav", "audio/x-wav"):
        rms = pcm_wav_rms(audio)
        return rms is not None and rms < SILENCE_RMS
    return False


def pcm_wav_rms(audio: bytes) -> float | None:
    import io
    import struct
    import wave
    try:
        with wave.open(io.BytesIO(audio)) as w:
            if w.getsampwidth() != 2:
                return None
            frames = w.readframes(w.getnframes())
    except (wave.Error, EOFError):
        return None
    n = len(frames) // 2
    if not n:
        return 0.0
    samples = struct.unpack(f"<{n}h", frames[: n * 2])
    # loudest 100 ms window, like the browser meter's peak
    win = max(1, min(n, 1600))
    best = 0.0
    for i in range(0, n, win):
        chunk = samples[i:i + win]
        best = max(best, (sum(x * x for x in chunk) / len(chunk)) ** 0.5 / 32768)
    return best


class DeepgramTranscriber:
    name = "deepgram"

    def __init__(self, api_key: str, model: str = "nova-3", mip_opt_out: bool = True, pause_seconds: float = 2.0, timeout: float = 30.0):
        self.key, self.model, self.mip_opt_out, self.pause, self.timeout = api_key, model, mip_opt_out, pause_seconds, timeout

    def params(self) -> dict:
        p = {"model": self.model, "language": "en", "filler_words": "true", "punctuate": "true"}
        if self.mip_opt_out:
            p["mip_opt_out"] = "true"
        return p

    def transcribe(self, audio: bytes, mime: str) -> dict:
        if not audio:
            return {"text": "", "pauses": 0}
        try:
            r = httpx.post(DEEPGRAM_URL, params=self.params(), content=audio, timeout=self.timeout,
                           headers={"Authorization": f"Token {self.key}", "Content-Type": (mime or "audio/webm").split(";")[0]})
        except httpx.HTTPError as e:
            raise TranscriptionError(f"Deepgram unreachable: {e.__class__.__name__}") from e
        if r.status_code != 200:
            raise TranscriptionError(f"Deepgram returned HTTP {r.status_code}")
        return self.from_response(r.json(), self.pause)

    @staticmethod
    def from_response(data: dict, pause: float = 2.0) -> dict:
        """Rebuild the transcript from Deepgram's word timings so long silences show as [pause]."""
        try:
            alt = data["results"]["channels"][0]["alternatives"][0]
        except (KeyError, IndexError, TypeError):
            return {"text": "", "pauses": 0}
        words = alt.get("words") or []
        if not words:
            return {"text": (alt.get("transcript") or "").strip(), "pauses": 0}
        out, pauses, last_end = [], 0, None
        for w in words:
            if last_end is not None and w.get("start", 0) - last_end >= pause:
                out.append("[pause]"); pauses += 1
            out.append(w.get("punctuated_word") or w.get("word", ""))
            last_end = w.get("end", w.get("start", 0))
        return {"text": " ".join(x for x in out if x).strip(), "pauses": pauses}


def get_transcriber():
    """The configured transcriber. Anything with .transcribe(audio, mime) -> {"text", "pauses"}."""
    s = get_settings()
    choice = s.transcriber.lower()
    if choice == "deepgram" or (choice == "auto" and s.deepgram_api_key and s.ai_provider != "mock"):
        if not s.deepgram_api_key:
            raise TranscriptionError("TRANSCRIBER is deepgram but DEEPGRAM_API_KEY is empty in .env")
        return DeepgramTranscriber(s.deepgram_api_key, s.deepgram_model, s.deepgram_mip_opt_out, s.pause_seconds)
    if choice == "mock":
        return MockProvider()
    if choice == "gemini" and s.ai_provider != "gemini":
        if not s.gemini_api_key:
            raise TranscriptionError("TRANSCRIBER is gemini but GEMINI_API_KEY is empty in .env")
        return GeminiProvider(s.gemini_api_key, s.gemini_chat_model, s.gemini_scoring_model, s.ai_timeout_seconds, s.gemini_transcribe_model)
    return get_provider()


def transcriber_name() -> str:
    try:
        return get_transcriber().name
    except Exception:
        return "unavailable"
