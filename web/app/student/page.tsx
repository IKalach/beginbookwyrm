"use client";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, BookOpen, Clock, KeyRound, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, fmtDate, rel } from "@/lib/api";
import { useLoad } from "@/lib/hooks";
import { useAuth, useCrumbs } from "@/components/shell";
import { Badge, Button, Card, Counter, Empty, PageHead, Skeleton, Stagger, StatusBadge, useToast } from "@/components/ui";

function JoinCard({ onJoined, focus }: { onJoined: () => void; focus: boolean }) {
  const toast = useToast();
  const [chars, setChars] = useState(["", "", "", "", "", ""]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  useEffect(() => { if (focus) refs.current[0]?.focus(); }, [focus]);

  const set = (i: number, v: string) => {
    const clean = v.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (clean.length > 1) {
      const next = [...chars];
      clean.slice(0, 6 - i).split("").forEach((c, j) => (next[i + j] = c));
      setChars(next); refs.current[Math.min(5, i + clean.length)]?.focus(); return;
    }
    const next = [...chars]; next[i] = clean; setChars(next);
    if (clean && i < 5) refs.current[i + 1]?.focus();
  };
  useEffect(() => {  // arriving from a scanned QR code: the code is already filled in (US-03)
    const c = sessionStorage.getItem("bw_join_code");
    if (c) { sessionStorage.removeItem("bw_join_code"); setChars(c.toUpperCase().slice(0, 6).padEnd(6, " ").split("").map((x) => x.trim())); }
  }, []);
  const join = async () => {
    setErr(""); setBusy(true);
    try {
      const r = await api<any>("/join", { body: { code: chars.join("") } });
      toast(`You joined ${r.name ?? "the class"}.`);
      setChars(["", "", "", "", "", ""]); onJoined();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Card className="stack">
      <div className="row"><span className="empty-ico" style={{ width: 40, height: 40, borderRadius: 12 }}><KeyRound size={18} /></span><div><h3 className="serif" style={{ fontSize: 17 }}>Join a class</h3><p className="hint">Type the six characters your teacher shows.</p></div></div>
      <motion.div className="otp" animate={err ? { x: [0, -8, 8, -4, 0] } : {}} transition={{ duration: 0.35 }}>
        {chars.map((c, i) => (
          <input key={i} ref={(el) => { refs.current[i] = el; }} value={c} maxLength={6} aria-label={`Character ${i + 1}`} inputMode="text" autoComplete="off"
            onChange={(e) => set(i, e.target.value)} onKeyDown={(e) => { if (e.key === "Backspace" && !c && i) refs.current[i - 1]?.focus(); if (e.key === "Enter") join(); }} />
        ))}
      </motion.div>
      <AnimatePresence>{err && <motion.p className="error-text" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>{err}</motion.p>}</AnimatePresence>
      <Button variant="primary" loading={busy} disabled={chars.join("").length !== 6} onClick={join} icon={ArrowRight}>Join class</Button>
    </Card>
  );
}

function action(a: any) {
  if (a.status === "approved" || (a.status === "scored" && a.mode === "formative")) return { href: `/student/feedback/${a.session_id}`, label: "See feedback" };
  if (["ready", "active"].includes(a.status)) return { href: `/student/review/${a.session_id}`, label: a.status === "active" ? "Continue review" : "Start review" };
  if (["submitted", "scored"].includes(a.status)) return { href: `/student/feedback/${a.session_id}`, label: "View status" };
  return { href: `/student/read/${a.id}`, label: "Start reading" };
}

export default function StudentHome() {
  const { user } = useAuth();
  useCrumbs([{ label: "My reading" }]);
  const { data, reload } = useLoad<any>("/student/overview");
  const [focusJoin, setFocusJoin] = useState(false);
  useEffect(() => setFocusJoin(new URLSearchParams(location.search).has("join")), []);
  const all = data?.classes.flatMap((k: any) => k.assignments.map((a: any) => ({ ...a, klass: k.name }))) ?? [];
  const todo = all.filter((a: any) => !["approved", "scored", "submitted"].includes(a.status));

  return (
    <>
      <PageHead title={<>Hi {user?.name.split(" ")[0]}, <em>{!data
        // nothing is said about the count until it has loaded, and it counts up from 1 so it never reads "0 to read"
        ? <span style={{ visibility: "hidden" }}>you&rsquo;re all caught up</span>
        : todo.length ? <><Counter value={todo.length} from={1} /> to read</> : "you're all caught up"}</em></>}
        sub="Read the text, tick off the checkpoints, then talk it through with Bookwyrm. It asks questions; it never gives answers." />
      <div className="split">
        <div className="stack" style={{ gap: 32 }}>
          {!data ? <Skeleton h={240} r={20} /> : data.classes.length === 0 ? (
            <Card pad={false}><Empty icon={BookOpen} title="Join your first class">Ask your teacher for the six-character code and type it in the box on the right.</Empty></Card>
          ) : data.classes.map((k: any) => (
            <section key={k.id}>
              <div className="section-title"><h2>{k.name}</h2><span className="faint" style={{ fontSize: 13 }}>{k.teacher}</span></div>
              {k.assignments.length === 0 ? <Card><p className="muted">Nothing assigned yet.</p></Card> : (
                <Stagger className="grid g2">
                  {k.assignments.map((a: any) => {
                    const act = action(a);
                    return (
                      <Card key={a.id} href={act.href} style={{ minHeight: 210 }}>
                        <div className="stack" style={{ height: "100%" }}>
                          <div className="row"><StatusBadge status={a.status} mode={a.mode} /><Badge tone={a.mode === "summative" ? "rose" : "sky"}>{a.mode === "summative" ? "Graded" : "Practice"}</Badge></div>
                          <div><h3 className="serif" style={{ fontSize: 20, lineHeight: 1.05 }}>{a.title}</h3><p className="faint" style={{ fontSize: 13, marginTop: 4 }}>{a.author}</p></div>
                          <div className="row" style={{ marginTop: "auto", fontSize: 13 }}>
                            <span className="muted row" style={{ gap: 6 }}><Clock size={14} />{a.due_at ? `Due ${rel(a.due_at)}` : "No due date"}</span>
                            <span className="spacer" /><span className="btn sm">{act.label}<ArrowRight /></span>
                          </div>
                        </div>
                      </Card>
                    );
                  })}
                </Stagger>
              )}
            </section>
          ))}
        </div>
        <div className="stack sticky">
          <JoinCard onJoined={reload} focus={focusJoin} />
          <Card className="stack">
            <div className="row"><Sparkles size={16} color="var(--ember)" /><h3 className="serif" style={{ fontSize: 17 }}>How a review works</h3></div>
            {["Read the text and tick off your teacher's checkpoints.", "Press Ready. Your question appears when you press Start, and the timer begins.", "Answer in your own words and point to the text. Bookwyrm asks follow-ups.", "Submit when every part has been discussed. Your teacher checks graded reviews before you see a grade."].map((t, i) => (
              <div key={i} className="row" style={{ alignItems: "flex-start", fontSize: 14 }}><span className="serif num-col" style={{ fontSize: 17, lineHeight: 1, color: "var(--ember)" }}>{i + 1}</span><span className="muted">{t}</span></div>
            ))}
          </Card>
        </div>
      </div>
    </>
  );
}
