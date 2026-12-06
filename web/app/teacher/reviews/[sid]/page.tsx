"use client";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, BadgeCheck, Bot, Brain, ClipboardPaste, EyeOff, Info, Mic, RotateCcw, Save, ShieldAlert, Zap } from "lucide-react";
import { useParams } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { LEVELS, api, fmtDate, initials } from "@/lib/api";
import { useLoad } from "@/lib/hooks";
import { useCrumbs } from "@/components/shell";
import { Badge, Button, Card, Level, Modal, PageHead, Ring, Skeleton, StatusBadge, Wyrm, useToast } from "@/components/ui";
import { confidenceLabel } from "@/components/think-aloud";

const MOVE: Record<string, string> = { raise: "raised the difficulty", narrow: "narrowed to a smaller question", press: "asked for evidence", clarify: "asked what they meant" };

const EVENT: Record<string, [any, string]> = {
  paste_blocked: [ClipboardPaste, "Paste blocked"], tab_switch: [EyeOff, "Left the review tab"], fast_long_answer: [Zap, "Long answer typed very fast"],
  answer_request: [Info, "Asked for the answer"], manipulation: [AlertTriangle, "Tried to change the AI's instructions"], off_topic: [Info, "Went off topic"],
  disconnect: [Info, "Lost connection"], reconnect: [Info, "Reconnected"],
};
const LETTERS: [number, string][] = [[3.75, "A"], [3.5, "A-"], [3.25, "B+"], [3.0, "B"], [2.75, "B-"], [2.5, "C+"], [2.25, "C"], [2.0, "C-"], [1.5, "D"], [0, "F"]];

export default function Review() {
  const { sid } = useParams<{ sid: string }>();
  const toast = useToast();
  const { data: r, setData: setR, reload } = useLoad<any>(`/reviews/session/${sid}/teacher`);
  const [flash, setFlash] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  useCrumbs([{ label: "Assignment", href: r ? `/teacher/assignments/${r.assignment.id}` : undefined }, { label: r ? `${r.student.name}` : "Review" }], [r?.student?.name]);

  const avg = useMemo(() => {
    if (!r?.ratings?.length) return null;
    const w = r.ratings.reduce((s: number, x: any) => s + x.weight, 0) || 1;
    const v = r.ratings.reduce((s: number, x: any) => s + x.level * x.weight, 0) / w;
    return { v, letter: LETTERS.find(([c]) => v >= c)![1] };
  }, [r]);

  const setRating = async (rt: any, patch: any) => {
    setR({ ...r, ratings: r.ratings.map((x: any) => (x.id === rt.id ? { ...x, ...("level" in patch ? { level: patch.level, level_name: LEVELS[patch.level].name } : {}), ...("comment" in patch ? { comment: patch.comment } : {}) } : x)) });
    await api(`/ratings/${rt.id}`, { method: "PATCH", body: patch });
    if ("level" in patch) toast(`Set to ${LEVELS[patch.level].name}. The change is in the audit trail.`);
  };

  const approve = async () => {
    setBusy(true);
    try { const a = await api(`/reviews/session/${sid}/approve`, { method: "POST" }); toast(`Approved: ${a.grade}. The student can see their feedback now.`); setConfirm(false); reload(); }
    catch (e: any) { toast(e.message, "err"); } finally { setBusy(false); }
  };
  const reset = async () => { await api(`/reviews/session/${sid}/reset`, { method: "POST" }); toast(`${r.student.name} can start a new attempt.`); };

  const jump = (q: string) => {
    setFlash(q);
    const el = [...(scroller.current?.querySelectorAll("[data-turn]") ?? [])].find((n) => n.textContent?.includes(q.slice(0, 40)));
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => setFlash(null), 2400);
  };

  const highlight = (text: string) => {
    if (!flash || !text.includes(flash)) return text;
    const i = text.indexOf(flash);
    return <>{text.slice(0, i)}<mark style={{ background: "#f6e3b4", color: "inherit", borderRadius: 4 }}>{flash}</mark>{text.slice(i + flash.length)}</>;
  };

  if (!r) return <Skeleton h={400} r={20} />;
  return (
    <>
      <PageHead eyebrow={<><StatusBadge status={r.status} mode={r.assignment.mode} />{r.safety && <Badge tone="rose" dot>Safety alert</Badge>}{r.needs_review && <Badge tone="coral">Low-confidence rating</Badge>}</>}
        title={<>{r.student.name} <em>on</em> {r.assignment.title}</>} sub={`Submitted ${fmtDate(r.submitted_at, true)}. Check the quoted evidence, change any rating, then approve.`}
        actions={<Button variant="ghost" icon={RotateCcw} onClick={reset}>Allow another attempt</Button>} />

      <div className="split" style={{ gridTemplateColumns: "minmax(0,1fr) 440px" }}>
        <div className="stack">
          <Card pad={false} className="convo" style={{ height: "auto" }}>
            <div className="convo-scroll" ref={scroller} style={{ maxHeight: "66vh" }}>
              {r.turns.map((t: any, i: number) => (
                <div key={i} data-turn className={`msg ${t.role === "ai" ? "ai" : "me"}`} style={{ maxWidth: "88%" }}>
                  {t.role === "ai" ? <span className="who"><Wyrm size={20} /></span> : <span className="avatar" style={{ width: 32, height: 32, fontSize: 11 }}>{initials(r.student.name)}</span>}
                  <div>
                    <div className="bubble">
                      {t.role === "student" ? highlight(t.text) : t.text}
                      {t.role === "student" && t.thinking && (
                        <div className="thought"><span className="row" style={{ gap: 4, fontWeight: 600 }}><Brain size={14} />Thinking out loud</span><p>{highlight(t.thinking)}</p></div>
                      )}
                      {t.role === "student" && t.voice?.length > 0 && (
                        <details className="thought">
                          <summary><Mic size={14} />What they said ({t.voice.length} {t.voice.length === 1 ? "clip" : "clips"}, word for word)</summary>
                          {t.voice.map((v: any, j: number) => <p key={j}><span className="faint">{v.field === "answer" ? "Answer" : "Thinking"}, {Math.round(v.seconds)} s{v.pauses ? `, ${v.pauses} long ${v.pauses === 1 ? "pause" : "pauses"}` : ""}:</span> {v.transcript}</p>)}
                        </details>
                      )}
                    </div>
                    {t.role === "student" && (t.confidence != null || t.dont_know || t.input_mode !== "typed") && (
                      <div className="msg-flag row" style={{ gap: 6, justifyContent: "flex-end" }}>
                        {t.dont_know && <Badge tone="sky">Said they don&rsquo;t know yet</Badge>}
                        {t.confidence != null && <Badge>Self-rated: {confidenceLabel(t.confidence)}</Badge>}
                        {t.input_mode && t.input_mode !== "typed" && <Badge>{t.input_mode === "voice" ? "Spoken" : "Spoken and typed"}</Badge>}
                      </div>
                    )}
                    {t.flags?.category && t.flags.category !== "on_topic" && <div className="msg-flag"><Badge tone="coral">{EVENT[t.flags.category]?.[1] ?? t.flags.category}</Badge></div>}
                    {t.role === "ai" && t.flags?.outcome_idx != null && <div className="msg-flag hint">Probing outcome {t.flags.outcome_idx + 1}{t.flags.passages?.length ? `, paragraph ${t.flags.passages.map((p: number) => p + 1).join(", ")}` : ""}{t.flags.move && MOVE[t.flags.move] ? `. Bookwyrm ${MOVE[t.flags.move]}.` : ""}</div>}
                  </div>
                </div>
              ))}
            </div>
          </Card>
          {r.learner_model?.length > 0 && (
            <Card className="stack">
              <div className="row wrap card-title"><h3 className="serif" style={{ fontSize: 17 }}>How they reasoned</h3><span className="spacer" /><span className="hint">Built from their answers during the review. Context only, never a grade.</span></div>
              {r.learner_model.map((m: any) => (
                <div key={m.outcome_idx} className="stack-sm" style={{ paddingTop: 8, borderTop: "1px solid var(--line)" }}>
                  <b style={{ fontSize: 14 }}>Outcome {m.outcome_idx + 1}: <span className="muted" style={{ fontWeight: 400 }}>{m.outcome}</span></b>
                  <dl className="lm-list">
                    {m.reasons_from.length > 0 && <div><dt>Reasons from</dt><dd>{m.reasons_from.join("; ")}</dd></div>}
                    {m.ran_out.length > 0 && <div><dt>Where reasoning ran out</dt><dd>{m.ran_out.join("; ")}</dd></div>}
                    {m.misconceptions.length > 0 && <div><dt>Possible misconceptions</dt><dd>{m.misconceptions.join("; ")}</dd></div>}
                    {m.gaps.length > 0 && <div><dt>Gaps they named</dt><dd>{m.gaps.join("; ")}</dd></div>}
                    {m.confidence.length > 0 && <div><dt>Self-rated confidence over the review</dt><dd>{m.confidence.map((c: number) => confidenceLabel(c)).join(" → ")}</dd></div>}
                  </dl>
                </div>
              ))}
            </Card>
          )}
          <Card className="stack">
            <div className="row wrap card-title"><h3 className="serif" style={{ fontSize: 17 }}>Integrity signals</h3><span className="spacer" /><span className="hint">{r.note}</span></div>
            {r.integrity.length === 0 ? <p className="muted" style={{ fontSize: 14 }}>Nothing unusual during this review.</p> : (
              <div className="stack-sm">
                {r.integrity.map((e: any, i: number) => { const [Ic, label] = EVENT[e.kind] ?? [Info, e.kind]; return (
                  <div key={i} className="row" style={{ fontSize: 14 }}><Ic size={16} color="var(--coral)" /><span>{label}{e.detail?.seconds ? ` for ${Math.round(e.detail.seconds)} s` : ""}</span><span className="spacer" /><span className="faint">{fmtDate(e.at, true)}</span></div>
                ); })}
              </div>
            )}
          </Card>
        </div>

        <div className="stack sticky">
          <Card className="row" style={{ gap: 20 }}>
            <Ring value={avg ? avg.v / 4 : 0} size={104} stroke={8}>
              <div className="ring-num" style={{ fontSize: 44 }}>{r.status === "approved" ? r.grade : avg?.letter ?? "—"}</div>
            </Ring>
            <div className="stack-sm" style={{ flex: 1 }}>
              <span className="label">{r.status === "approved" ? "Approved grade" : "Grade if you approve now"}</span>
              <span className="muted" style={{ fontSize: 13 }}>Weighted average {avg ? avg.v.toFixed(2) : "—"} of 4</span>
              {r.status !== "approved" && <Button variant="primary" icon={BadgeCheck} onClick={() => setConfirm(true)} disabled={!r.ratings.length}>Approve grade</Button>}
            </div>
          </Card>
          {r.safety && !r.ratings.length && <div className="callout warn"><ShieldAlert />This review was excluded from automatic grading because of a safety alert. Check in with the student first; grade it by hand when appropriate.</div>}
          {r.ratings.map((rt: any, i: number) => <RatingCard key={rt.id} i={i} rt={rt} onLevel={(l: number) => setRating(rt, { level: l })} onComment={(c: string) => setRating(rt, { comment: c })} onQuote={jump} locked={r.status === "approved"} />)}
        </div>
      </div>
      <Modal open={confirm} onClose={() => setConfirm(false)} title={`Approve ${avg?.letter}?`} sub={`${r.student.name} will see their levels, the quoted evidence and your comments. Approvals are recorded in the audit trail.`}
        footer={<><Button variant="ghost" onClick={() => setConfirm(false)}>Not yet</Button><Button variant="primary" icon={BadgeCheck} loading={busy} onClick={approve}>Approve and release</Button></>} />
    </>
  );
}

function RatingCard({ rt, i, onLevel, onComment, onQuote, locked }: any) {
  const [c, setC] = useState(rt.comment ?? "");
  const changed = rt.ai_level != null && rt.ai_level !== rt.level;
  return (
    <Card className="stack">
      <div className="row" style={{ alignItems: "flex-start" }}>
        <div style={{ flex: 1 }}><span className="hint">Outcome {i + 1}{rt.outcome_version > 1 ? `, version ${rt.outcome_version}` : ""}</span><p style={{ fontSize: 14, marginTop: 4 }}>{rt.outcome}</p></div>
        {rt.confidence === "low" && <Badge tone="coral">Low confidence</Badge>}
      </div>
      <div className="grid g4" style={{ gap: 6 }}>
        {[1, 2, 3, 4].map((l) => (
          <button key={l} disabled={locked} onClick={() => onLevel(l)} aria-pressed={rt.level === l} className="btn sm" style={{ position: "relative", height: 52, flexDirection: "column", gap: 2, ...(rt.level === l ? { borderColor: LEVELS[l].color, background: "var(--sunken)", boxShadow: `inset 0 0 0 1px ${LEVELS[l].color}` } : {}) }}>
            <span style={{ color: LEVELS[l].color, fontWeight: 600 }}>{l}</span><span style={{ fontSize: 11 }}>{LEVELS[l].name}</span>
            {rt.ai_level === l && <span title="AI suggestion" style={{ position: "absolute", top: 4, right: 6 }}><Bot size={12} color="var(--faint)" /></span>}
          </button>
        ))}
      </div>
      <AnimatePresence mode="wait"><motion.p key={rt.level} className="hint" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>{rt.descriptors?.[rt.level]}</motion.p></AnimatePresence>
      {changed && <span className="hint">AI suggested <Level level={rt.ai_level} /></span>}
      <div className="stack-sm">
        <span className="label">Evidence from the student</span>
        {rt.evidence?.length ? rt.evidence.map((q: string) => <button key={q} className="quote btnlike" onClick={() => onQuote(q)} title="Show in transcript">&ldquo;{q}&rdquo;</button>) : <span className="hint">No quote found. Read the transcript before approving.</span>}
      </div>
      {rt.rationale && <p className="muted" style={{ fontSize: 13 }}>{rt.rationale}</p>}
      <div className="row">
        <input className="input" style={{ height: 38 }} placeholder="Comment for the student" value={c} disabled={locked} onChange={(e) => setC(e.target.value)} onKeyDown={(e) => e.key === "Enter" && onComment(c)} />
        <Button size="sm" icon={Save} disabled={locked || c === (rt.comment ?? "")} onClick={() => onComment(c)} aria-label="Save comment" />
      </div>
    </Card>
  );
}
