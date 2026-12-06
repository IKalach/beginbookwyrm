"use client";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUp, BookOpen, CheckCircle2, ClipboardX, Flag, Hourglass, Lightbulb, Play, Send, Sparkles } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, initials } from "@/lib/api";
import { useLoad } from "@/lib/hooks";
import { useAuth, useCrumbs } from "@/components/shell";
import { Badge, Button, Card, Modal, Ring, Skeleton, Wyrm, useToast } from "@/components/ui";

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function Reveal({ text, animate }: { text: string; animate: boolean }) {
  if (!animate) return <>{text}</>;
  const words = text.split(" ");
  return (
    <motion.span initial="h" animate="s" variants={{ s: { transition: { staggerChildren: 0.012 } } }} aria-label={text}>
      {words.map((w, i) => (
        <motion.span key={i} aria-hidden variants={{ h: { opacity: 0 }, s: { opacity: 1, transition: { duration: 0.2 } } }} style={{ display: "inline-block", whiteSpace: "pre" }}>
          {w}{i < words.length - 1 ? " " : ""}
        </motion.span>
      ))}
    </motion.span>
  );
}

export default function ReviewSession() {
  const { sid } = useParams<{ sid: string }>();
  const { user } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const { data: s, setData: setS, reload } = useLoad<any>(`/reviews/session/${sid}`);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [left, setLeft] = useState<number | null>(null);
  const [announce, setAnnounce] = useState("");
  const [fresh, setFresh] = useState(-1);
  const [survey, setSurvey] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const typedFrom = useRef<number | null>(null);
  const hiddenAt = useRef<number | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  useCrumbs([{ label: "My reading", href: "/student" }, { label: s?.title ?? "Review" }], [s?.title]);

  /* timer */
  useEffect(() => { if (s?.status === "active") setLeft(s.remaining_seconds); }, [s?.remaining_seconds, s?.status]);
  useEffect(() => {
    if (left == null || s?.status !== "active") return;
    if ([300, 60, 30].includes(left)) setAnnounce(`${mmss(left)} left in your review.`);
    if (left === 0) { setAnnounce("Time is up. You have 30 seconds to send your last answer."); setTimeout(() => reload(), 31000); return; }
    const t = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(t);
  }, [left, s?.status, reload]);

  /* tab switches are recorded for the teacher, never graded */
  useEffect(() => {
    if (s?.status !== "active") return;
    const v = () => {
      if (document.hidden) hiddenAt.current = Date.now();
      else if (hiddenAt.current) {
        const seconds = (Date.now() - hiddenAt.current) / 1000; hiddenAt.current = null;
        if (seconds > 2) api(`/reviews/session/${sid}/event`, { body: { kind: "tab_switch", detail: { seconds } } }).catch(() => {});
      }
    };
    document.addEventListener("visibilitychange", v);
    return () => document.removeEventListener("visibilitychange", v);
  }, [s?.status, sid]);

  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" }); }, [s?.turns?.length, sending]);

  const start = async () => {
    const n = await api(`/reviews/session/${sid}/start`, { method: "POST" });
    setFresh(0); setS(n); setTimeout(() => area.current?.focus(), 400);
  };

  const send = useCallback(async () => {
    const t = text.trim();
    if (!t || sending) return;
    const typed = typedFrom.current ? (Date.now() - typedFrom.current) / 1000 : null;
    setSending(true); setText(""); typedFrom.current = null;
    setS((x: any) => ({ ...x, turns: [...x.turns, { role: "student", text: t }] }));
    try {
      const r = await api<any>(`/reviews/session/${sid}/turn`, { body: { text: t, typed_seconds: typed } });
      setFresh(r.turns.length - 1); setS(r);
      if (r.closed) toast("Time is up. Your review was submitted.", "info");
    } catch (e: any) { toast(e.message, "err"); reload(); } finally { setSending(false); setTimeout(() => area.current?.focus(), 50); }
  }, [text, sending, sid, toast, reload]);

  const submit = async () => {
    setSubmitting(true);
    try { const r = await api<any>(`/reviews/session/${sid}/submit`, { method: "POST" }); setS(r); if (r.show_survey) setSurvey(true); }
    catch (e: any) { toast(e.message, "err"); } finally { setSubmitting(false); }
  };

  const onPaste = (e: React.ClipboardEvent) => {
    if (s.paste_allowed) return;
    e.preventDefault();
    toast("Pasting is turned off for graded reviews. Type your answer in your own words.", "info");
    api(`/reviews/session/${sid}/event`, { body: { kind: "paste_blocked", detail: { chars: e.clipboardData.getData("text").length } } }).catch(() => {});
  };

  if (!s) return <Skeleton h={500} r={20} />;

  if (s.status === "alternative") return (
    <Card className="stack" style={{ maxWidth: 640, margin: "8vh auto", textAlign: "center", alignItems: "center", padding: 48 }}>
      <span className="empty-ico"><BookOpen /></span>
      <h1 className="serif" style={{ fontSize: 26 }}>Your teacher has a different option for you</h1>
      <p className="muted">You&rsquo;re set up to complete this review without the AI. Your teacher will give you the questions directly and grade them the same way.</p>
      <Link href="/student" className="btn">Back to my reading</Link>
    </Card>
  );

  if (s.status === "ready") return (
    <div style={{ display: "grid", placeItems: "center", minHeight: "70vh" }}>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} style={{ width: "min(640px,100%)" }}>
        <Card className="stack" style={{ padding: 48, gap: 24, alignItems: "center", textAlign: "center" }}>
          <Wyrm size={48} />
          <div><h1 className="serif" style={{ fontSize: 26, lineHeight: 1 }}>Your question is ready</h1><p className="muted" style={{ marginTop: 12 }}>It stays hidden until you press Start. Then the timer begins.</p></div>
          <div className="grid g3" style={{ width: "100%", textAlign: "left" }}>
            <div className="callout" style={{ flexDirection: "column", gap: 6 }}><Hourglass /><b style={{ color: "var(--text)" }}>{mmss(s.remaining_seconds)} minutes</b>Pace yourself. You&rsquo;ll hear a reminder at 5 and 1 minute.</div>
            <div className="callout" style={{ flexDirection: "column", gap: 6 }}><Lightbulb /><b style={{ color: "var(--text)" }}>Point to the text</b>Answers that quote or name a moment score higher.</div>
            <div className="callout" style={{ flexDirection: "column", gap: 6 }}>{s.paste_allowed ? <Sparkles /> : <ClipboardX />}<b style={{ color: "var(--text)" }}>{s.paste_allowed ? "Practice mode" : "Your own words"}</b>{s.paste_allowed ? "This one doesn't count toward your grade." : "Pasting is off. Leaving the tab is noted for your teacher."}</div>
          </div>
          <Button variant="primary" size="lg" icon={Play} onClick={start}>Start my review</Button>
        </Card>
      </motion.div>
    </div>
  );

  const closed = !["active"].includes(s.status);
  const cov = s.coverage;
  const pct = cov.total ? cov.probed / cov.total : 0;
  const warn = left != null && left <= 60;
  return (
    <>
      <div className="sr" aria-live="assertive">{announce}</div>
      <div className="convo-shell">
        <Card pad={false} className="convo">
          <div className="convo-scroll" ref={scroller}>
            {s.turns.map((t: any, i: number) => (
              <motion.div key={i} className={`msg ${t.role === "ai" ? "ai" : "me"}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}>
                {t.role === "ai" ? <span className="who"><Wyrm size={20} /></span> : <span className="avatar" style={{ width: 32, height: 32, fontSize: 11 }}>{initials(user?.name ?? "")}</span>}
                <div className="bubble">{t.role === "ai" ? <Reveal text={t.text} animate={i === fresh} /> : t.text}</div>
              </motion.div>
            ))}
            <AnimatePresence>
              {sending && (
                <motion.div className="msg ai" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                  <span className="who"><Wyrm size={20} /></span>
                  <div className="bubble thinking" style={{ fontFamily: "var(--sans)", fontSize: 14 }}><span className="dots"><i /><i /><i /></span><span className="shimmer-text">Reading your answer against the text</span></div>
                </motion.div>
              )}
            </AnimatePresence>
            {closed && (
              <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="card pad stack" style={{ alignItems: "center", textAlign: "center", alignSelf: "center", maxWidth: 520, marginTop: 16 }}>
                <CheckCircle2 size={36} color="var(--accent)" />
                <h2 className="serif" style={{ fontSize: 20 }}>Review submitted</h2>
                <p className="muted">{s.mode === "formative" ? "Your feedback is ready now." : "Your teacher will check the ratings before you see a grade."}</p>
                <Link className="btn primary" href={`/student/feedback/${sid}`}>{s.mode === "formative" ? "See my feedback" : "Check status"}</Link>
              </motion.div>
            )}
          </div>
          {!closed && (
            <div className="composer">
              <div className="composer-box">
                <textarea ref={area} rows={1} value={text} disabled={sending} placeholder="Answer in your own words. Point to a moment in the text."
                  aria-label="Your answer" onPaste={onPaste}
                  onChange={(e) => { if (!typedFrom.current) typedFrom.current = Date.now(); setText(e.target.value); e.target.style.height = "auto"; e.target.style.height = `${e.target.scrollHeight}px`; }}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
                <Button variant="primary" icon={ArrowUp} aria-label="Send answer" onClick={send} disabled={!text.trim() || sending} style={{ width: 44, height: 44, padding: 0, borderRadius: 14 }} />
              </div>
              <div className="composer-meta"><span><kbd>Enter</kbd> send</span><span><kbd>Shift Enter</kbd> new line</span>{!s.paste_allowed && <span>Pasting is off</span>}<span className="spacer" /><span>Saved after every answer</span></div>
            </div>
          )}
        </Card>

        <div className="stack">
          <Card className="stack" style={{ alignItems: "center", textAlign: "center" }}>
            <Ring value={left != null && s.total_seconds ? left / s.total_seconds : 0} size={150} stroke={9} warn={warn}>
              <div><motion.div className="ring-num tnum" style={{ fontSize: 44, color: warn ? "var(--rose)" : undefined }} >{closed ? "Done" : mmss(left ?? 0)}</motion.div><div className="hint">{closed ? "" : left === 0 ? "30 s grace" : "left"}</div></div>
            </Ring>
          </Card>
          <Card className="stack">
            <div className="row"><span className="label">Parts discussed</span><span className="spacer" /><b className="tnum" style={{ whiteSpace: "nowrap" }}>{cov.probed} of {cov.total}</b></div>
            <div className="row" style={{ gap: 6 }}>
              {Array.from({ length: cov.total }).map((_, i) => (
                <motion.span key={i} style={{ flex: 1, height: 8, borderRadius: 4, background: i < cov.probed ? "var(--grad)" : "var(--glass-3)", boxShadow: "none" }}
                  initial={false} animate={{ opacity: 1 }} />
              ))}
            </div>
            <p className="hint">{pct < 1 ? "Keep going. Submit unlocks once every part has come up." : "Every part has come up. Add more or submit when you're happy."}</p>
            {!closed && <Button variant={s.can_submit ? "primary" : ""} icon={Flag} disabled={!s.can_submit} loading={submitting} onClick={submit}>Submit review</Button>}
          </Card>
          <Card className="stack">
            <div className="row"><Lightbulb size={16} color="var(--ember)" /><span className="label">Stuck?</span></div>
            <p className="muted" style={{ fontSize: 14 }}>Say what you noticed, even if you&rsquo;re unsure. &ldquo;I think&hellip; because in paragraph&hellip;&rdquo; is a great start.</p>
            <span style={{ alignSelf: "flex-start" }}><Badge tone="sky">{s.mode === "formative" ? "Practice: hints are on" : "Graded review"}</Badge></span>
          </Card>
        </div>
      </div>
      <SurveyModal open={survey} aid={s.assignment_id} onClose={() => { setSurvey(false); }} />
    </>
  );
}

const QS = [["helpful", "The questions helped me think about the reading"], ["fair", "The review felt fair"], ["confident", "I feel more confident about this text"]];
function SurveyModal({ open, aid, onClose }: any) {
  const toast = useToast();
  const [ans, setAns] = useState<Record<string, number>>({});
  const send = async (skipped = false) => {
    await api(`/surveys/${aid}`, { body: { answers: ans, skipped } });
    if (!skipped) toast("Thanks. Your teacher only sees the class average.");
    onClose();
  };
  return (
    <Modal open={open} onClose={() => send(true)} title="Two quick questions" sub="Optional. Skipping is fine and changes nothing. Your teacher only sees class averages, never your name."
      footer={<><Button variant="ghost" onClick={() => send(true)}>Skip</Button><Button variant="primary" icon={Send} disabled={Object.keys(ans).length < QS.length} onClick={() => send()}>Send</Button></>}>
      <div className="stack">
        {QS.map(([k, q]) => (
          <div key={k} className="stack-sm">
            <span style={{ fontSize: 14 }}>{q}</span>
            <div className="row" style={{ gap: 6 }}>{[1, 2, 3, 4, 5].map((n) => <button key={n} className={`btn sm ${ans[k] === n ? "primary" : ""}`} style={{ flex: 1 }} onClick={() => setAns({ ...ans, [k]: n })} aria-label={`${n} of 5`}>{n}</button>)}</div>
          </div>
        ))}
        <div className="row hint"><span>Disagree</span><span className="spacer" /><span>Agree</span></div>
      </div>
    </Modal>
  );
}
