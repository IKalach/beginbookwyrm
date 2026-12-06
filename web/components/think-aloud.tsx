"use client";
/* Think-aloud helpers for the review conversation: dictation (record, then a verbatim transcript from the server),
   a self-rated confidence picker, and read-aloud for the AI's questions. The idea of a separate "thinking" channel,
   read as the main evidence of how a student reasons, comes from LearnHarness (github.com/amosblomqvist/learnharness). */
import { Loader2, Mic, Square, Volume2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { token } from "@/lib/api";

type RecState = "idle" | "recording" | "transcribing";
const SILENCE_RMS = 0.002; // quieter than this for the whole clip counts as no speech; laptop mic arrays with noise suppression can speak below 0.008

function pickMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  for (const m of ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"]) if (MediaRecorder.isTypeSupported(m)) return m;
  return "";
}

/** A plain sentence for each way the browser can refuse the microphone, so the student knows what to fix. */
export function micErrorMessage(name?: string): string {
  if (name === "NotAllowedError" || name === "SecurityError")
    return "Your browser is blocking the microphone for Bookwyrm. Click the icon left of the address bar, allow the microphone, then reload the page.";
  if (name === "NotFoundError" || name === "OverconstrainedError")
    return "No microphone was found. Plug one in or turn it on, then try again, or type instead.";
  if (name === "NotReadableError" || name === "AbortError")
    return "Another app is using your microphone. Close it or end its call, then try again, or type instead.";
  return "Bookwyrm can't use your microphone. Allow it in your browser, or type instead.";
}

export const voiceSupported = () => typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";

/** Records one clip at a time and returns the server's verbatim transcript (fillers, restarts and pauses kept). The audio is never kept. */
export function useDictation(sid: string, maxSeconds: number, onText: (field: "answer" | "thinking", text: string) => void, onError: (msg: string) => void) {
  const [state, setState] = useState<RecState>("idle");
  const [field, setField] = useState<"answer" | "thinking" | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [level, setLevel] = useState(-1); // live loudness while recording, 0 to 1; -1 when it can't be measured
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const startedAt = useRef(0);
  const peak = useRef(0);       // loudest moment of the clip, 0 to 1
  const meter = useRef<{ ctx: AudioContext; timer: number } | null>(null);

  const stop = useCallback(() => { if (rec.current?.state === "recording") rec.current.stop(); }, []);

  const upload = useCallback(async (blob: Blob, f: "answer" | "thinking", seconds: number) => {
    setState("transcribing");
    try {
      const form = new FormData();
      form.append("audio", blob, `clip.${blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm"}`);
      form.append("field", f);
      form.append("seconds", String(Math.round(seconds * 10) / 10));
      if (peak.current >= 0) form.append("level", String(Math.round(peak.current * 10000) / 10000));
      const t = token.get();
      const res = await fetch(`/api/reviews/session/${sid}/transcribe`, { method: "POST", body: form, headers: t ? { Authorization: `Bearer ${t}` } : {} });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data?.detail === "string" ? data.detail : "We couldn't transcribe that clip. Try again, or type instead.");
      if (data.text) onText(f, data.text);
      else onError("We didn't catch anything. Try again a little closer to the microphone.");
    } catch (e: any) { onError(e.message); } finally { setState("idle"); setField(null); setElapsed(0); }
  }, [sid, onText, onError]);

  const start = useCallback(async (f: "answer" | "thinking") => {
    if (state !== "idle") return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      const mime = pickMime();
      const r = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunks.current = [];
      r.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
      // level meter: a clip with no speech is not sent, because a model asked to transcribe silence can invent words
      peak.current = 0;
      try {
        const ctx = new AudioContext();
        // Chrome starts an AudioContext created after an await as "suspended"; a suspended meter reads only zeros,
        // which would make every clip look silent. If it can't run, skip the meter and let the server decide.
        await ctx.resume().catch(() => {});
        if (ctx.state !== "running") { ctx.close().catch(() => {}); throw new Error("meter unavailable"); }
        const an = ctx.createAnalyser(); an.fftSize = 1024;
        ctx.createMediaStreamSource(stream).connect(an);
        const buf = new Float32Array(an.fftSize);
        const timer = window.setInterval(() => {
          an.getFloatTimeDomainData(buf);
          let sum = 0; for (const v of buf) sum += v * v;
          const rms = Math.sqrt(sum / buf.length);
          peak.current = Math.max(peak.current, rms);
          setLevel(rms);
        }, 100);
        meter.current = { ctx, timer };
      } catch { peak.current = -1; setLevel(-1); }  // no meter available: let the server decide
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (meter.current) { clearInterval(meter.current.timer); meter.current.ctx.close().catch(() => {}); meter.current = null; }
        setLevel(-1);
        if (peak.current >= 0 && peak.current < SILENCE_RMS) {
          setState("idle"); setField(null); setElapsed(0);
          const name = stream.getAudioTracks()[0]?.label;
          onError(name
            ? `We didn't hear anything from "${name}". If that isn't your microphone, pick another one with the camera or microphone icon in the address bar, then reload the page.`
            : "We didn't hear anything. Check that the right microphone is on, then try again, or type instead.");
          return;
        }
        const blob = new Blob(chunks.current, { type: (r.mimeType || mime || "audio/webm").split(";")[0] });
        const seconds = (Date.now() - startedAt.current) / 1000;
        if (blob.size) upload(blob, f, seconds); else { setState("idle"); setField(null); }
      };
      rec.current = r; startedAt.current = Date.now();
      r.start(1000);
      setField(f); setState("recording"); setElapsed(0);
    } catch (e: any) {
      onError(micErrorMessage(e?.name));
    }
  }, [state, upload, onError]);

  useEffect(() => {
    if (state !== "recording") return;
    const t = setInterval(() => {
      const s = Math.floor((Date.now() - startedAt.current) / 1000);
      setElapsed(s);
      if (s >= maxSeconds) stop();
    }, 250);
    return () => clearInterval(t);
  }, [state, maxSeconds, stop]);

  useEffect(() => () => { if (rec.current?.state === "recording") rec.current.stop(); }, []);
  return { state, field, elapsed, level, start, stop };
}

export function MicButton({ active, busy, disabled, onStart, onStop, label, elapsed, level = -1 }: { active: boolean; busy: boolean; disabled?: boolean; onStart: () => void; onStop: () => void; label: string; elapsed: number; level?: number }) {
  const mm = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`;
  return (
    <button type="button" className={`mic-btn ${active ? "on" : ""}`} aria-pressed={active} disabled={disabled || busy}
      aria-label={active ? `Stop recording (${mm})` : busy ? "Transcribing" : label} title={active ? "Stop and transcribe" : label}
      onClick={active ? onStop : onStart}>
      {busy ? <Loader2 className="spin" /> : active ? <Square /> : <Mic />}
      {active && <span className="tnum">{mm}</span>}
      {active && level >= 0 && (
        // three bars that rise with the voice, so a student can see the microphone is hearing them
        <span className="mic-level" aria-hidden>{[0.01, 0.03, 0.07].map((t) => <i key={t} className={level >= t ? "on" : ""} />)}</span>
      )}
    </button>
  );
}

export const CONFIDENCE = [
  { value: "25", label: "Guessing" },
  { value: "50", label: "Unsure" },
  { value: "75", label: "Fairly sure" },
  { value: "95", label: "Sure" },
];
export const confidenceLabel = (c?: number | null) => (c == null ? null : CONFIDENCE.reduce((best, o) => (Math.abs(+o.value - c) < Math.abs(+best.value - c) ? o : best)).label);

export function speak(text: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.rate = 0.95;
  window.speechSynthesis.speak(u);
}

/** Reads an AI question aloud with the browser's own voice (nothing leaves the device). */
export function SpeakButton({ text }: { text: string }) {
  const [on, setOn] = useState(false);
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const speak = () => {
    window.speechSynthesis.cancel();
    if (on) { setOn(false); return; }
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.95; u.onend = () => setOn(false); u.onerror = () => setOn(false);
    setOn(true); window.speechSynthesis.speak(u);
  };
  return (
    <button type="button" className="speak-btn" onClick={speak} aria-label={on ? "Stop reading aloud" : "Read this question aloud"} aria-pressed={on}>
      <Volume2 />
    </button>
  );
}
