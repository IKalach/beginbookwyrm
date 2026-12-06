"use client";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Check, Info, Lock, Mic } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { api, token } from "@/lib/api";
import { Atmosphere, useAuth } from "@/components/shell";
import { Button, Card, Field, Seg, Wyrm } from "@/components/ui";
import { OtherIcon, StudentIcon, TeacherIcon } from "@/components/role-icons";

// copy and layout from the approved canvas board "Sign in" (design/canvas/Main.dc.html)
const SAMPLE = [
  { who: "ai", text: "The narrator insists he is calm. In paragraph 4 he takes an hour to open a door. Does that sound calm to you?" },
  { who: "me", text: "Not really. Spending an hour on that is obsessive, so he only wants to look calm." },
];
const PROMISES = ["Never gives away answers", "Evidence in the student's words", "Teacher approves every grade"];

// The sample plays once: Bookwyrm "types" (three dots), its question appears, then the student's reply comes in
// as live dictation (mic, waveform, words appearing as they're heard). The last frame is exactly the static sample, and the box never changes size.
function Dots() {
  return <span className="preview-dots" aria-hidden><i /><i /><i /></span>;
}

function Listening() {
  return <span className="preview-voice" aria-hidden><Mic size={12} /><span className="preview-wave"><i /><i /><i /><i /><i /></span></span>;
}

function Preview() {
  const reply = SAMPLE[1].text.split(" ");
  const [stage, setStage] = useState<"typing" | "asked" | "done">("typing");
  const [words, setWords] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setStage("done"); setWords(reply.length); return; }
    const t = setTimeout(() => setStage("asked"), 1400);
    return () => clearTimeout(t);
  }, [reply.length]);
  useEffect(() => {
    if (stage !== "asked") return;
    if (words >= reply.length) { setStage("done"); return; }
    const t = setTimeout(() => setWords((w) => w + 1), words === 0 ? 900 : 230);
    return () => clearTimeout(t);
  }, [stage, words, reply.length]);

  return (
    <motion.div className="preview-chat" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.15 }}
      role="img" aria-label={`Sample conversation. Bookwyrm: ${SAMPLE[0].text} Student: ${SAMPLE[1].text}`}>
      <div className="preview-tag">Sample conversation, The Tell-Tale Heart</div>
      {/* an invisible copy of the finished sample holds the size, so nothing below moves while it plays */}
      <div className="preview-stack" aria-hidden>
        <div className="preview-ghost">{SAMPLE.map((m, i) => <p key={i} className={`preview-bubble ${m.who}`}>{m.text}</p>)}</div>
        <div className="preview-live">
          {stage === "typing"
            ? <p className="preview-bubble ai preview-wait"><Dots /></p>
            : <motion.p className="preview-bubble ai" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }}>{SAMPLE[0].text}</motion.p>}
          {stage !== "typing" && (
            // the reply arrives like live dictation: a small mic with a moving waveform, words appearing as they're heard,
            // and the newest word lighter until the next one confirms it (as speech-to-text shows interim words)
            <p className="preview-bubble me">
              {reply.slice(0, words).map((w, i) => (
                <span key={i} className={`preview-word ${stage !== "done" && i === words - 1 ? "interim" : ""}`}>{i ? " " : ""}{w}</span>
              ))}
              {stage !== "done" && <> <Listening /></>}
            </p>
          )}
        </div>
      </div>
    </motion.div>
  );
}

function Auth() {
  const router = useRouter();
  const { user, ready, setUser } = useAuth();
  const [role, setRole] = useState("student");
  const [mode, setMode] = useState<"in" | "up">("in");
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [expired, setExpired] = useState(false);

  useEffect(() => setExpired(new URLSearchParams(window.location.search).has("expired")), []);
  const home = (r: string) => (r === "teacher" ? "/teacher" : r === "student" ? "/student" : "/privacy");
  useEffect(() => { if (ready && user) router.replace(home(user.role)); }, [ready, user, router]);
  useEffect(() => { if (new URLSearchParams(window.location.search).has("join")) setRole("student"); }, []);

  const submit = async (e?: React.FormEvent, creds?: { email: string; password: string }) => {
    e?.preventDefault();
    setErr(""); setBusy(true);
    try {
      const login = !!creds || mode === "in" || role === "other";  // Other is sign-in only (administrators)
      const body = creds ?? (login ? { email: f.email, password: f.password } : f);
      const path = login ? "/auth/login" : `/auth/${role}/register`;
      const r = await api<any>(path, { body });
      token.set(r.token);
      setUser(r.user);
      router.push(home(r.user.role));
    } catch (x: any) {
      setErr(x.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Atmosphere />
      <div className="auth">
        <section className="auth-hero">
          <div className="brand">
            <span style={{ width: 40, height: 40, borderRadius: 12, background: "#fff", display: "grid", placeItems: "center", boxShadow: "0 8px 20px -8px rgba(80,10,20,.45)" }}><Wyrm size={28} /></span>
            <div className="brand-name" style={{ fontSize: 22 }}>Bookwyrm</div>
          </div>
          <span className="hero-orb" aria-hidden /><span className="hero-ring one" aria-hidden /><span className="hero-ring two" aria-hidden />
          <div className="hero-copy">
            <h1>Reading review that helps every student think deeper.</h1>
            <p className="lede">Students talk through the assigned reading in a short guided conversation. Teachers get clear, evidence-based ratings to review and approve.</p>
          </div>
          <Preview />
          <ul className="hero-promises">{PROMISES.map((p) => <li key={p}><Check size={16} strokeWidth={2.4} aria-hidden />{p}</li>)}</ul>
        </section>

        <section className="auth-panel">
          <div style={{ width: "min(420px,100%)" }}>
            <Card className="auth-card" pad={false}>
              <div className="stack" style={{ gap: 24 }}>
                <div>
                  <h2>{mode === "in" ? "Welcome back!" : "Create your account"}</h2>
                  <p className="muted" style={{ marginTop: 8, fontStyle: "italic" }}>I am a . . .</p>
                </div>
                <div className="role-seg"><Seg label="Role" value={role} onChange={setRole} options={[{ value: "student", label: "Student", icon: <StudentIcon /> }, { value: "teacher", label: "Teacher", icon: <TeacherIcon /> }, { value: "other", label: "Other", icon: <OtherIcon /> }]} /></div>
                <AnimatePresence mode="wait">
                  {role === "other" ? (
                    <motion.form key="other" onSubmit={submit} className="stack" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                      <div className="callout">
                        <Info />
                        <div><b style={{ color: "var(--text)" }}>Parents and guardians:</b> Bookwyrm accounts are for students and their teachers. Read exactly what we store, and how to request deletion, on the <Link href="/privacy" style={{ color: "var(--ember)" }}>guardian information page</Link>.</div>
                      </div>
                      <p className="label">Administrator sign-in</p>
                      <Field label="School email"><input className="input" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" /></Field>
                      <Field label="Password"><input className="input" type="password" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="current-password" /></Field>
                      {err && <div className="callout warn"><Info />{err}</div>}
                      <Button type="submit" loading={busy} icon={ArrowRight}>Sign in as an administrator</Button>
                    </motion.form>
                  ) : (
                    <motion.form key={mode + role} onSubmit={submit} className="stack" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                      {expired && <div className="callout"><Lock />You were signed out after 30 minutes without activity. Sign in again to continue.</div>}
                      {mode === "up" && (
                        <Field label="Full name"><input className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" /></Field>
                      )}
                      <Field label={role === "teacher" ? "School email" : "Email"} hint={mode === "up" && role === "teacher" ? "Use your district email. Personal addresses like Gmail aren't accepted." : undefined}>
                        <input className="input" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" />
                      </Field>
                      <Field label="Password" hint={mode === "up" ? (role === "teacher" ? "At least 12 characters." : "At least 8 characters.") : undefined}>
                        <input className="input" type="password" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete={mode === "in" ? "current-password" : "new-password"} />
                      </Field>
                      {err && <motion.div className="callout warn" initial={{ opacity: 0 }} animate={{ opacity: 1 }}><Info />{err}</motion.div>}
                      <Button variant="primary" size="lg" type="submit" loading={busy} icon={ArrowRight}>{mode === "in" ? "Sign in" : "Create account"}</Button>
                      <button type="button" className="btn ghost" onClick={() => { setMode(mode === "in" ? "up" : "in"); setErr(""); }}>
                        {mode === "in" ? "New here? Create an account" : "Already have an account? Sign in"}
                      </button>
                    </motion.form>
                  )}
                </AnimatePresence>
                <div>
                  <div className="divider" style={{ marginTop: 0 }} />
                  <p className="hint" style={{ marginBottom: 12 }}>Demo accounts for the class presentation</p>
                  <div className="demo-row">
                    <button className="demo-btn" onClick={() => submit(undefined, { email: "ms.smith@westbrook.k12.fl.us", password: "bookwyrm-teacher" })}>
                      <span className="avatar">MS</span><span><b>Ms. Smith</b><small className="role-line"><TeacherIcon size={12} />Teacher</small></span>
                    </button>
                    <button className="demo-btn" onClick={() => submit(undefined, { email: "marcus.t@westbrook.k12.fl.us", password: "bookwyrm-student" })}>
                      <span className="avatar">MT</span><span><b>Marcus</b><small className="role-line"><StudentIcon size={12} />Student</small></span>
                    </button>
                  </div>
                </div>
              </div>
            </Card>
          </div>
        </section>
      </div>
    </>
  );
}

export default function Page() {
  return <Suspense><Auth /></Suspense>;
}
