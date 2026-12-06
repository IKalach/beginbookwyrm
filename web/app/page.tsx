"use client";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Info, Lock } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { api, token } from "@/lib/api";
import { Atmosphere, useAuth } from "@/components/shell";
import { Button, Card, Field, Seg, Wyrm } from "@/components/ui";

const SAMPLE = [
  { who: "ai", text: "You wrote that the narrator “seems calm.” In paragraph 4 he takes an hour to move his head through the door. Does that sound calm to you?" },
  { who: "me", text: "Not really. Spending an hour on that is obsessive, so he is trying to look calm but he isn't." },
  { who: "ai", text: "Good. So why might Poe let him insist on his calm so loudly? What does that do to how much you trust him?" },
];

function Typed({ text, start, onDone }: { text: string; start: boolean; onDone?: () => void }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!start) return;
    if (n >= text.length) { onDone?.(); return; }
    const t = setTimeout(() => setN((x) => x + 2), 18);
    return () => clearTimeout(t);
  }, [n, start, text, onDone]);
  return <>{text.slice(0, n)}{n < text.length && start && <span style={{ opacity: 0.6 }}>|</span>}</>;
}

function Preview() {
  return (
    <Card className="preview-chat" pad={false}>
      <div className="row" style={{ fontSize: 13 }}>
        <span className="badge ember">Sample review</span>
        <span className="faint">The Tell-Tale Heart, outcome 1 of 3</span>
      </div>
      {SAMPLE.map((m, i) => (
        <div key={i} className={`msg ${m.who}`} style={{ maxWidth: "100%" }}>
          {m.who === "ai" && <span className="who"><Wyrm size={18} /></span>}
          <div className="bubble" style={{ fontSize: 14, background: "var(--surface)" }}>{m.text}</div>
        </div>
      ))}
    </Card>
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
          <h1>Reading review for English and social studies classrooms</h1>
          <p className="lede">
            A short conversation about the reading replaces the worksheet. Bookwyrm asks follow-up questions grounded in the text, never hands out answers,
            and gives teachers evidence they can check line by line.
          </p>
          <Preview />
        </section>

        <section className="auth-panel">
          <div style={{ width: "min(420px,100%)" }}>
            <Card className="auth-card" pad={false}>
              <div className="stack" style={{ gap: 24 }}>
                <div>
                  <h2>{mode === "in" ? "Welcome back" : "Create your account"}</h2>
                  <p className="muted" style={{ marginTop: 8 }}>I am a</p>
                </div>
                <Seg label="Role" value={role} onChange={setRole} options={[{ value: "student", label: "Student" }, { value: "teacher", label: "Teacher" }, { value: "other", label: "Other" }]} />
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
                      <span className="avatar">MS</span><span><b>Ms. Smith</b><small>Teacher</small></span>
                    </button>
                    <button className="demo-btn" onClick={() => submit(undefined, { email: "marcus.t@westbrook.k12.fl.us", password: "bookwyrm-student" })}>
                      <span className="avatar">MT</span><span><b>Marcus</b><small>Student</small></span>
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
