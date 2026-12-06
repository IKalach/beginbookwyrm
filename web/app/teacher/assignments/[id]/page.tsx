"use client";
import { motion } from "framer-motion";
import { ArrowUpRight, Cpu, Flame, Inbox, MessageSquareQuote, Pencil, Plus, Scale, Users } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Fragment, useState } from "react";
import { LEVELS, api, fmtDate, initials, rel } from "@/lib/api";
import { useLoad } from "@/lib/hooks";
import { useCrumbs } from "@/components/shell";
import { Badge, Button, Card, Counter, Empty, Field, Level, Modal, PageHead, Ring, Seg, Skeleton, StatusBadge, Tabs, useToast } from "@/components/ui";

export default function AssignmentPage() {
  const { id } = useParams<{ id: string }>();
  const { data: a } = useLoad<any>(`/assignments/${id}`);
  const [tab, setTab] = useState("subs");
  useCrumbs([{ label: "Classes", href: "/teacher/classes" }, { label: "Class", href: a ? `/teacher/classes/${a.class_id}` : undefined }, { label: a?.title ?? "Assignment" }], [a?.title]);
  if (!a) return <Skeleton h={300} r={20} />;
  return (
    <>
      <PageHead
        eyebrow={<><Badge tone={a.published ? "ember" : ""} dot>{a.published ? "Published" : "Draft"}</Badge><Badge tone={a.mode === "summative" ? "rose" : "sky"}>{a.mode === "summative" ? "Graded" : "Practice"}</Badge><span className="faint" style={{ fontSize: 13 }}>{a.time_limit_min} min · {a.due_at ? `due ${fmtDate(a.due_at, true)}` : "no due date"}</span></>}
        title={a.title} sub={`${a.author} · ${a.outcomes.length} outcomes · ${a.passage_count} paragraphs`}
        actions={<Link href={`/teacher/build/${a.id}?step=1`} className="btn"><Pencil />Edit assignment</Link>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: "subs", label: "Submissions", icon: Inbox }, { value: "heat", label: "Heat map", icon: Flame }, { value: "cal", label: "Grader calibration", icon: Scale }, { value: "survey", label: "Student survey", icon: MessageSquareQuote }]} />
      <motion.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
        {tab === "subs" && <Submissions a={a} />}
        {tab === "heat" && <Heat a={a} />}
        {tab === "cal" && <Calibration a={a} />}
        {tab === "survey" && <Survey a={a} />}
      </motion.div>
    </>
  );
}

function Submissions({ a }: any) {
  const { data } = useLoad<any[]>(`/assignments/${a.id}/sessions`);
  if (!data) return <Skeleton h={240} r={20} />;
  if (!data.length) return <Card pad={false}><Empty icon={Users} title="No reviews yet">Students show up here once they press Ready. You&rsquo;ll see each one move from in progress to scored.</Empty></Card>;
  return (
    <Card pad={false}>
      <div className="table-wrap">
        <table className="t">
          <thead><tr><th>Student</th><th>Status</th><th>Grade</th><th>Attempt</th><th>Submitted</th><th /></tr></thead>
          <tbody>
            {data.map((s) => (
              <tr key={s.id}>
                <td><div className="name"><span className="avatar">{initials(s.student)}</span>{s.student}{s.safety && <Badge tone="rose" dot>Safety alert</Badge>}{s.non_ai_alternative && <Badge tone="sky">Non-AI option</Badge>}</div></td>
                <td><StatusBadge status={s.status} mode={a.mode} />{s.needs_review && s.status !== "approved" && <span style={{ marginLeft: 8 }}><Badge tone="coral">Low confidence</Badge></span>}</td>
                <td className="serif" style={{ fontSize: 17 }}>{s.grade ?? <span className="faint">—</span>}</td>
                <td className="muted tnum">{s.attempt}</td>
                <td className="muted">{s.submitted_at ? rel(s.submitted_at) : "—"}</td>
                <td style={{ textAlign: "right" }}>{["submitted", "scored", "approved"].includes(s.status) && <Link className="btn sm" href={`/teacher/reviews/${s.id}`}>{s.status === "approved" ? "View" : "Review"} <ArrowUpRight /></Link>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function Heat({ a }: any) {
  const { data } = useLoad<any>(`/assignments/${a.id}/heatmap`);
  const [cell, setCell] = useState<any>(null);
  if (!data) return <Skeleton h={300} r={20} />;
  if (!data.rows.length) return <Card pad={false}><Empty icon={Flame} title="The heat map fills in as you approve grades">Each square is one student on one outcome. Approved ratings only, so it always matches what students see.</Empty></Card>;
  const cols = `200px repeat(${data.outcomes.length}, minmax(80px, 1fr))`;
  return (
    <div className="split">
      <Card>
        <div className="table-wrap"><div className="heat" style={{ gridTemplateColumns: cols, minWidth: "max-content" }}>
          <span />
          {data.outcomes.map((o: any, i: number) => <span key={o.outcome_id} className="hint" style={{ textAlign: "center" }} title={o.outcome}>Outcome {i + 1}</span>)}
          {data.rows.map((r: any) => (
            <Fragment key={r.session_id}>
              <Link href={`/teacher/reviews/${r.session_id}`} className="row" style={{ fontSize: 14 }}><span className="avatar" style={{ width: 28, height: 28, fontSize: 11 }}>{initials(r.student)}</span>{r.student}</Link>
              {r.cells.map((c: any, j: number) => c.level ? (
                <motion.button key={j} className="heat-cell" aria-label={`${r.student}, outcome ${j + 1}: ${LEVELS[c.level].name}`} onClick={() => setCell({ ...c, student: r.student, outcome: data.outcomes[j].outcome })}
                  
                  style={{ background: LEVELS[c.level].color }}>{LEVELS[c.level].name}</motion.button>
              ) : <span key={j} className="heat-cell none">—</span>)}
            </Fragment>
          ))}
        </div></div>
      </Card>
      <div className="stack sticky">
        {data.reteach && (
          <Card className="stack">
            <span className="label">Worth reteaching</span>
            <p className="serif" style={{ fontSize: 17, lineHeight: 1.3 }}>{data.reteach.outcome}</p>
            <div className="row"><Ring value={(data.reteach.percent ?? 0) / 100} size={64} stroke={6}><span className="ring-num" style={{ fontSize: 18 }}>{data.reteach.percent}%</span></Ring><span className="muted" style={{ fontSize: 14 }}>reached Proficient or above. The lowest of your outcomes.</span></div>
          </Card>
        )}
        <Card className="stack">
          {data.outcomes.map((o: any, i: number) => (
            <div key={o.outcome_id} className="stack-sm">
              <div className="row" style={{ fontSize: 13 }}><span className="muted">Outcome {i + 1}</span><span className="spacer" /><b className="tnum">{o.percent ?? 0}%</b></div>
              <div className="meter"><motion.i initial={{ width: 0 }} animate={{ width: `${o.percent ?? 0}%` }} transition={{ duration: 1, delay: i * 0.1 }} /></div>
            </div>
          ))}
        </Card>
      </div>
      <Modal open={!!cell} onClose={() => setCell(null)} title={cell?.student} sub={cell?.outcome}>
        {cell && <div className="stack"><Level level={cell.level} />{cell.evidence.map((q: string) => <div key={q} className="quote">&ldquo;{q}&rdquo;</div>)}</div>}
      </Modal>
    </div>
  );
}

function Calibration({ a }: any) {
  const toast = useToast();
  const [rater, setRater] = useState("human1");
  const { data: items, reload } = useLoad<any[]>(`/assignments/${a.id}/calibration/items?rater=${rater}`);
  const { data: rep, setData: setRep } = useLoad<any>(`/assignments/${a.id}/calibration/report`);
  const [add, setAdd] = useState(false);
  const [f, setF] = useState({ outcome_idx: 0, transcript: "", subgroup: "general" });
  const [busy, setBusy] = useState(false);

  const score = async (iid: number, level: number) => { await api(`/calibration/items/${iid}`, { method: "PUT", body: { rater, level } }); reload(); };
  const run = async () => { setBusy(true); try { setRep(await api(`/assignments/${a.id}/calibration/run-engine`, { method: "POST" })); toast("Engine scored every transcript."); } finally { setBusy(false); } };
  const save = async () => { await api(`/assignments/${a.id}/calibration/items`, { body: [f] }); setAdd(false); setF({ ...f, transcript: "" }); reload(); };

  const k = (v: number) => (v ?? 0).toFixed(2);
  return (
    <div className="split">
      <div className="stack">
        <div className="row wrap">
          <Seg label="Rater" value={rater} onChange={setRater} options={[{ value: "human1", label: "Rater 1" }, { value: "human2", label: "Rater 2" }]} />
          <span className="hint">Each rater sees only their own scores.</span>
          <span className="spacer" />
          <Button size="sm" icon={Plus} onClick={() => setAdd(true)}>Add transcript</Button>
          <Button size="sm" variant="primary" icon={Cpu} loading={busy} onClick={run}>Run the engine</Button>
        </div>
        {!items ? <Skeleton h={200} r={20} /> : !items.length ? <Card pad={false}><Empty icon={Scale} title="Calibrate before you grade">Add at least 40 anonymized transcripts. Two teachers score them blind, then the engine scores them and Bookwyrm reports how closely everyone agreed.</Empty></Card> : items.map((it) => (
          <Card key={it.id} className="stack">
            <div className="row"><Badge tone="ember">Outcome {it.outcome_idx + 1}</Badge><span className="spacer" /><span className="hint">Your score</span>
              <div className="row" style={{ gap: 6 }}>{[1, 2, 3, 4].map((l) => <button key={l} className={`btn sm ${it.my_score === l ? "primary" : ""}`} onClick={() => score(it.id, l)} aria-label={LEVELS[l].name}>{l}</button>)}</div>
            </div>
            <p className="muted" style={{ fontSize: 14, whiteSpace: "pre-wrap" }}>{it.transcript}</p>
          </Card>
        ))}
      </div>
      <Card className="stack sticky">
        <span className="label">Agreement (weighted kappa)</span>
        {rep && (
          <>
            <div className="row" style={{ gap: 20 }}>
              <Ring value={Math.max(0, rep.engine_vs_humans)} size={110} stroke={8} warn={rep.engine_vs_humans < rep.target}>
                <div><div className="ring-num" style={{ fontSize: 30 }}>{k(rep.engine_vs_humans)}</div><div className="hint">AI vs raters</div></div>
              </Ring>
              <div className="stack-sm" style={{ fontSize: 14 }}>
                <div>Rater vs rater <b className="tnum">{k(rep.human_vs_human)}</b></div>
                <div>Target <b className="tnum">{k(rep.target)}</b></div>
                <div>Scored <b className="tnum">{rep.complete} of {rep.items}</b></div>
              </div>
            </div>
            {Object.entries(rep.subgroups).map(([g, v]: any) => <div key={g} className="row" style={{ fontSize: 14 }}><span className="muted" style={{ textTransform: "capitalize" }}>{g.replace(/_/g, " ")}</span><span className="spacer" /><b className="tnum" style={{ color: v >= rep.target ? "var(--sky)" : "var(--rose)" }}>{k(v)}</b></div>)}
            <div className={`callout ${rep.calibrated ? "" : "warn"}`} style={{ fontSize: 13 }}>{rep.summary}</div>
          </>
        )}
      </Card>
      <Modal open={add} onClose={() => setAdd(false)} title="Add a transcript" sub="Remove names first. Student lines only, one per line."
        footer={<><Button variant="ghost" onClick={() => setAdd(false)}>Cancel</Button><Button variant="primary" disabled={!f.transcript.trim()} onClick={save}>Add transcript</Button></>}>
        <div className="stack">
          <div className="grid g2">
            <Field label="Outcome"><select className="select" value={f.outcome_idx} onChange={(e) => setF({ ...f, outcome_idx: parseInt(e.target.value) })}>{a.outcomes.map((o: any, i: number) => <option key={o.id} value={i}>Outcome {i + 1}</option>)}</select></Field>
            <Field label="Group"><select className="select" value={f.subgroup} onChange={(e) => setF({ ...f, subgroup: e.target.value })}><option value="general">General</option><option value="non_standard_english">Non-standard English</option></select></Field>
          </div>
          <Field label="Transcript"><textarea className="textarea" style={{ minHeight: 160 }} value={f.transcript} onChange={(e) => setF({ ...f, transcript: e.target.value })} /></Field>
        </div>
      </Modal>
    </div>
  );
}

const QUESTIONS: Record<string, string> = { helpful: "The questions helped me think about the reading", fair: "The review felt fair", confident: "I feel more confident about this text" };
function Survey({ a }: any) {
  const { data } = useLoad<any>(`/assignments/${a.id}/survey-results`);
  if (!data) return <Skeleton h={200} r={20} />;
  return (
    <div className="grid g4">
      <Card className="stat" pad={false}><div className="stat-top">Responses</div><div className="stat-num"><Counter value={data.responses} /></div><div className="stat-foot">{data.skipped} skipped</div></Card>
      {Object.entries(QUESTIONS).map(([q, label]) => (
        <Card key={q} className="stat" pad={false}>
          <div className="stat-top">{label}</div>
          <div className="stat-num">{data.averages[q] != null ? <Counter value={data.averages[q]} decimals={1} /> : <span className="faint">—</span>}<span className="faint" style={{ fontSize: 24 }}> / 5</span></div>
          <div className="stat-foot">Class average. Individual answers are never shown.</div>
        </Card>
      ))}
    </div>
  );
}
