"use client";
import { AnimatePresence, motion, useScroll, useSpring } from "framer-motion";
import { ALargeSmall, ArrowRight, BookA, Compass, Lock, Pause, Timer, Volume2 } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { api, fmtDate } from "@/lib/api";
import { useLoad } from "@/lib/hooks";
import { useCrumbs } from "@/components/shell";
import { Badge, Button, Card, Checkbox, Ring, Skeleton, Tabs, useToast } from "@/components/ui";

export default function Reader() {
  const { aid } = useParams<{ aid: string }>();
  const router = useRouter();
  const toast = useToast();
  const { data: r, setData: setR } = useLoad<any>(`/reader/${aid}`);
  const [size, setSize] = useState(22);
  const [side, setSide] = useState("checkpoints");
  const [speaking, setSpeaking] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const { scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 30 });
  useCrumbs([{ label: "My reading", href: "/student" }, { label: r?.title ?? "Reading" }], [r?.title]);

  useEffect(() => {
    const h = location.hash.match(/p-(\d+)/);
    if (!h || !r) return;
    const el = document.getElementById(`p-${h[1]}`);
    setTimeout(() => { el?.scrollIntoView({ behavior: "smooth", block: "center" }); el?.classList.add("flash"); setTimeout(() => el?.classList.remove("flash"), 2600); }, 400);
  }, [r]);
  useEffect(() => () => { if (typeof window !== "undefined") window.speechSynthesis?.cancel(); }, []);

  const termRe = useMemo(() => (r?.terms?.length ? new RegExp(`\\b(${r.terms.map((t: any) => t.term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "gi") : null), [r]);
  const defs = useMemo(() => Object.fromEntries((r?.terms ?? []).map((t: any) => [t.term.toLowerCase(), t.definition])), [r]);

  const toggle = async (c: any) => {
    setR({ ...r, checkpoints: r.checkpoints.map((x: any) => (x.id === c.id ? { ...x, done: !x.done } : x)) });
    setR(await api(`/reader/${aid}/checkpoints/${c.id}`, { body: { done: !c.done } }));
  };
  const speak = (idx: number, text: string) => {
    const s = window.speechSynthesis;
    if (!s) return toast("Read aloud isn't available in this browser.", "err");
    s.cancel();
    if (speaking === idx) return setSpeaking(null);
    const u = new SpeechSynthesisUtterance(text); u.rate = 0.95; u.onend = () => setSpeaking(null);
    setSpeaking(idx); s.speak(u);
  };
  const ready = async () => {
    setBusy(true);
    try { const s = await api<any>(`/reviews/${aid}/ready`, { method: "POST" }); router.push(`/student/review/${s.id}`); }
    catch (e: any) { toast(e.message, "err"); setBusy(false); }
  };

  if (!r) return <div className="stack"><Skeleton h={60} w="40%" /><Skeleton h={400} r={20} /></div>;
  const req = r.checkpoints.filter((c: any) => c.required);
  const doneReq = req.filter((c: any) => c.done).length;
  return (
    <>
      <motion.div style={{ scaleX: progress, transformOrigin: "0 50%", position: "fixed", top: 0, left: 0, right: 0, height: 3, background: "var(--accent)", zIndex: 40 }} />
      <div className="split" style={{ gridTemplateColumns: "minmax(0,1fr) 360px" }}>
        <article className="reader" style={{ ["--read-size" as any]: `${size}px` }}>
          <header className="reader-head">
            <div className="row" style={{ marginBottom: 16 }}><Badge tone="ember">{r.text_type}</Badge><Badge tone={r.mode === "summative" ? "rose" : "sky"}>{r.mode === "summative" ? "Graded review" : "Practice review"}</Badge></div>
            <h1>{r.title}</h1>
            <p className="muted" style={{ marginTop: 12, fontSize: 18 }}>{r.author}</p>
            <div className="row" style={{ marginTop: 24 }}>
              <Button size="sm" variant="ghost" icon={ALargeSmall} onClick={() => setSize(size >= 28 ? 18 : size + 2)}>Text size</Button>
              <span className="hint">{r.read_aloud ? "Read aloud is on for you. Press the speaker next to any paragraph." : "Hover a paragraph to hear it read aloud."}</span>
            </div>
          </header>
          {r.passages.map((p: any) => (
            <div key={p.idx} id={`p-${p.idx}`} className="passage">
              <div className="stack-sm" style={{ alignItems: "flex-end" }}>
                <span className="pn">{p.idx + 1}</span>
                <button className="icon-btn" style={{ width: 30, height: 30, opacity: r.read_aloud || speaking === p.idx ? 1 : 0.35 }} aria-label={`Read paragraph ${p.idx + 1} aloud`} onClick={() => speak(p.idx, p.text)}>
                  {speaking === p.idx ? <Pause size={14} /> : <Volume2 size={14} />}
                </button>
              </div>
              <p>{termRe ? p.text.split(termRe).map((part: string, i: number) => (defs[part.toLowerCase()] ? <span key={i} className="term" title={defs[part.toLowerCase()]} tabIndex={0}>{part}</span> : part)) : p.text}</p>
            </div>
          ))}
        </article>

        <aside className="stack sticky">
          <Card className="row" style={{ gap: 20 }}>
            <Ring value={req.length ? doneReq / req.length : 1} size={84} stroke={7}>
              <div className="ring-num" style={{ fontSize: 24 }}>{doneReq}/{req.length}</div>
            </Ring>
            <div className="stack-sm" style={{ flex: 1 }}>
              <span className="label">Ready for your review?</span>
              <span className="hint row" style={{ gap: 6 }}><Timer size={13} />{r.time_limit_min} minutes{r.extended && " (extended)"}{r.due_at && `, due ${fmtDate(r.due_at)}`}</span>
              <Button variant="primary" icon={r.ready_enabled ? ArrowRight : Lock} disabled={!r.ready_enabled} loading={busy} onClick={ready}>I&rsquo;m ready</Button>
            </div>
          </Card>
          <AnimatePresence>{!r.ready_enabled && r.ready_reason && <motion.p className="hint" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} style={{ padding: "0 8px" }}>{r.ready_reason}</motion.p>}</AnimatePresence>
          <Card pad={false} style={{ padding: "8px 20px 20px" }}>
            <Tabs value={side} onChange={setSide} tabs={[{ value: "checkpoints", label: "Checkpoints" }, { value: "terms", label: "Terms", icon: BookA }, { value: "guide", label: "Guide", icon: Compass }]} />
            {side === "checkpoints" && (
              <div className="stack-sm">
                {r.checkpoints.map((c: any) => (
                  <button key={c.id} className="row btn ghost" style={{ height: "auto", padding: "10px 8px", justifyContent: "flex-start", whiteSpace: "normal", textAlign: "left", alignItems: "flex-start" }} onClick={() => toggle(c)} aria-pressed={c.done}>
                    <Checkbox checked={c.done} />
                    <span style={{ color: c.done ? "var(--muted)" : "var(--text)", textDecoration: c.done ? "line-through" : "none", textDecorationColor: "var(--faint)" }}>{c.prompt}{!c.required && <span className="faint"> (optional)</span>}</span>
                  </button>
                ))}
              </div>
            )}
            {side === "terms" && <div className="stack">{r.terms.map((t: any) => <div key={t.term}><b className="serif" style={{ fontSize: 20, fontWeight: 400 }}>{t.term}</b><p className="muted" style={{ fontSize: 14 }}>{t.definition}</p></div>)}</div>}
            {side === "guide" && <div className="stack">{["before", "during", "after"].map((k) => <div key={k}><span className="label" style={{ textTransform: "capitalize" }}>{k} reading</span><p className="muted" style={{ fontSize: 14, marginTop: 4 }}>{r.guide[k]}</p></div>)}</div>}
          </Card>
        </aside>
      </div>
    </>
  );
}
