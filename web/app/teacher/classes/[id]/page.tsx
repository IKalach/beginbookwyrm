"use client";
import { motion } from "framer-motion";
import { ArrowDownUp, BookOpen, CalendarPlus, Check, Download, FileSpreadsheet, Maximize2, Plus, RefreshCw, Settings, Trash2, UserMinus, Users, X } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { api, fmtDate, initials, plural, token } from "@/lib/api";
import { useLoad } from "@/lib/hooks";
import { ClassQr } from "@/components/onboarding";
import { useCrumbs } from "@/components/shell";
import { Badge, Button, Card, Empty, Field, Modal, PageHead, Skeleton, Stagger, StatusBadge, Switch, Tabs, useToast } from "@/components/ui";

export default function ClassPage() {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();
  const { data: k, setData: setK, reload } = useLoad<any>(`/classes/${id}`);
  const [tab, setTab] = useState("assignments");
  const [proj, setProj] = useState(false);
  useCrumbs([{ label: "Classes", href: "/teacher/classes" }, { label: k?.name ?? "Class" }], [k?.name]);

  const regen = async () => {
    const r = await api<any>(`/classes/${id}/code`, { method: "POST" });
    setK({ ...k, join_code: r.join_code });
    toast(`New join code: ${r.join_code}. The old one no longer works.`);
  };

  const closeProj = () => { setProj(false); if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); };
  if (!k) return <div className="stack"><Skeleton h={80} w="50%" /><Skeleton h={300} r={20} /></div>;
  return (
    <>
      <PageHead eyebrow={<><Badge tone="ember">{k.subject}</Badge>{k.archived && <Badge>Archived</Badge>}<span className="faint" style={{ fontSize: 13 }}>{k.schedule}</span></>}
        title={k.name} sub={`${plural(k.student_count, "student")} enrolled.`}
        actions={
          <Card className="row" style={{ padding: 12, gap: 12 }}>
            <div style={{ paddingLeft: 4 }}><div className="hint">Join code</div><div className="code-tile" style={{ marginTop: 4 }}>{k.join_code.split("").map((c: string, i: number) => <span key={i} style={{ width: 34, height: 42, fontSize: 24, borderRadius: 10 }}>{c}</span>)}</div></div>
            <div className="stack-sm">
              <Button size="sm" icon={Maximize2} onClick={() => { setProj(true); document.documentElement.requestFullscreen?.().catch(() => {}); }}>Show on board</Button>
              <Button size="sm" variant="ghost" icon={RefreshCw} onClick={regen}>New code</Button>
            </div>
          </Card>
        } />
      <Tabs value={tab} onChange={setTab} tabs={[
        { value: "assignments", label: "Assignments", icon: BookOpen }, { value: "roster", label: "Roster", icon: Users },
        { value: "gradebook", label: "Gradebook", icon: FileSpreadsheet }, { value: "settings", label: "Settings", icon: Settings }]} />
      <motion.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
        {tab === "assignments" && <Assignments id={id} />}
        {tab === "roster" && <Roster id={id} />}
        {tab === "gradebook" && <Gradebook id={id} />}
        {tab === "settings" && <ClassSettings k={k} onSaved={reload} />}
      </motion.div>
      {proj && (
        <motion.div className="projector" role="dialog" aria-modal="true" aria-label="Join code and QR code" initial={{ opacity: 0 }} animate={{ opacity: 1 }} onClick={closeProj}>
          <div className="stack" style={{ alignItems: "center", gap: 32 }}>
            <p className="serif" style={{ fontSize: 20, color: "var(--muted)" }}>Join <span style={{ color: "var(--text)" }}>{k.name}</span> on Bookwyrm</p>
            <div className="code-tile">{k.join_code.split("").map((c: string, i: number) => (
              <motion.span key={i} >{c}</motion.span>))}
            </div>
            <ClassQr code={k.join_code} size={300} />
            <p className="muted" style={{ fontSize: 20 }}>Scan the code with your phone, or sign in, choose Join a class, and type these six characters.</p>
            <Button icon={X} onClick={closeProj}>Close</Button>
          </div>
        </motion.div>
      )}
    </>
  );
}

function Assignments({ id }: { id: string }) {
  const { data } = useLoad<any[]>(`/classes/${id}/assignments`);
  if (!data) return <div className="grid g3"><Skeleton h={180} r={20} /><Skeleton h={180} r={20} /></div>;
  return (
    <Stagger className="grid g3">
      <Card href={`/teacher/build/new?class=${id}`} style={{ minHeight: 200, display: "grid", placeItems: "center", borderStyle: "dashed" }}>
        <div className="stack" style={{ alignItems: "center", textAlign: "center" }}>
          <span className="empty-ico"><Plus /></span>
          <div className="card-title">New assignment</div>
          <p className="card-sub">Upload a reading, write outcomes, publish.</p>
        </div>
      </Card>
      {data.map((a) => (
        <Card key={a.id} href={a.published ? `/teacher/assignments/${a.id}` : `/teacher/build/${a.id}`} style={{ minHeight: 200 }}>
          <div className="stack" style={{ height: "100%" }}>
            <div className="row">
              {a.published ? <Badge tone="ember" dot>Published</Badge> : <Badge>Draft</Badge>}
              <Badge tone={a.mode === "summative" ? "rose" : "sky"}>{a.mode === "summative" ? "Graded" : "Practice"}</Badge>
            </div>
            <div>
              <h3 className="serif" style={{ fontSize: 18, lineHeight: 1.1 }}>{a.title}</h3>
              <p className="faint" style={{ fontSize: 13, marginTop: 4 }}>{a.author} · {a.text_type}</p>
            </div>
            <div className="row muted" style={{ fontSize: 13, marginTop: "auto" }}>
              <span>{a.outcomes?.length ?? 0} outcomes</span><span className="spacer" />
              <span>{a.due_at ? `Due ${fmtDate(a.due_at)}` : "No due date"}</span>
            </div>
          </div>
        </Card>
      ))}
    </Stagger>
  );
}

function Roster({ id }: { id: string }) {
  const toast = useToast();
  const { data, setData } = useLoad<any[]>(`/classes/${id}/roster`);
  const { data: assigns } = useLoad<any[]>(`/classes/${id}/assignments`);
  const [ext, setExt] = useState<any>(null);
  const [rm, setRm] = useState<any>(null);

  const patch = async (sid: string, body: any) => {
    setData((d) => d!.map((s) => (s.id === sid ? { ...s, ...body } : s)));
    await api(`/classes/${id}/roster/${sid}`, { method: "PATCH", body });
    toast("Accommodation saved. It applies to every review from now on.");
  };
  const grant = async () => {
    await api(`/assignments/${ext.aid}/extensions`, { body: { student_id: ext.student.id, due_at: new Date(ext.due).toISOString() } });
    toast(`${ext.student.name} now has until ${fmtDate(ext.due, true)}.`); setExt(null);
  };
  const remove = async () => {
    await api(`/classes/${id}/roster/${rm.id}`, { method: "DELETE" });
    setData((d) => d!.filter((s) => s.id !== rm.id)); toast(`${rm.name} removed from the class.`); setRm(null);
  };

  if (!data) return <Skeleton h={240} r={20} />;
  if (!data.length) return <Card pad={false}><Empty icon={Users} title="No students yet">Share the join code. Students appear here as soon as they join.</Empty></Card>;
  return (
    <Card pad={false}>
      <div className="table-wrap">
        <table className="t">
          <thead><tr><th>Student</th><th>Joined</th><th>Extended time</th><th>Read aloud</th><th>Non-AI option</th><th /></tr></thead>
          <tbody>
            {data.map((s) => (
              <tr key={s.id}>
                <td><div className="name"><span className="avatar">{initials(s.name)}</span><div><div>{s.name}</div><div className="faint" style={{ fontSize: 12, fontWeight: 400 }}>{s.email}</div></div></div></td>
                <td className="muted">{fmtDate(s.joined_at)}</td>
                <td>
                  <select className="select" style={{ height: 34, width: 136 }} aria-label={`Extended time for ${s.name}`} value={s.extended_time} onChange={(e) => patch(s.id, { extended_time: parseFloat(e.target.value) })}>
                    <option value={1}>Standard</option><option value={1.5}>1.5×</option><option value={2}>2×</option>
                  </select>
                </td>
                <td><Switch label={`Read aloud for ${s.name}`} checked={s.read_aloud} onChange={(v) => patch(s.id, { read_aloud: v })} /></td>
                <td><Switch label={`Non-AI option for ${s.name}`} checked={s.ai_opt_out} onChange={(v) => patch(s.id, { ai_opt_out: v })} /></td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                  <Button size="sm" variant="ghost" icon={CalendarPlus} onClick={() => setExt({ student: s, aid: assigns?.[0]?.id ?? "", due: "" })}>Extension</Button>
                  <Button size="sm" variant="ghost" icon={UserMinus} onClick={() => setRm(s)} aria-label={`Remove ${s.name}`} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Modal open={!!ext} onClose={() => setExt(null)} title="Give an extension" sub={ext && `A new due date for ${ext.student.name} only.`}
        footer={<><Button variant="ghost" onClick={() => setExt(null)}>Cancel</Button><Button variant="primary" icon={Check} disabled={!ext?.aid || !ext?.due} onClick={grant}>Give extension</Button></>}>
        {ext && (
          <div className="stack">
            <Field label="Assignment"><select className="select" value={ext.aid} onChange={(e) => setExt({ ...ext, aid: e.target.value })}>{assigns?.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}</select></Field>
            <Field label="New due date"><input className="input" type="datetime-local" value={ext.due} onChange={(e) => setExt({ ...ext, due: e.target.value })} /></Field>
          </div>
        )}
      </Modal>
      <Modal open={!!rm} onClose={() => setRm(null)} title="Remove student?" sub={rm && `${rm.name} will leave this class. Their past transcripts and grades are kept.`}
        footer={<><Button variant="ghost" onClick={() => setRm(null)}>Cancel</Button><Button variant="danger" icon={Trash2} onClick={remove}>Remove student</Button></>} />
    </Card>
  );
}

const SORTS = [{ v: "name", l: "Name" }, { v: "assignment", l: "Assignment" }, { v: "grade", l: "Grade" }, { v: "completion", l: "Completion" }, { v: "newest", l: "Newest" }, { v: "oldest", l: "Oldest" }];

function Gradebook({ id }: { id: string }) {
  const [sort, setSort] = useState("name");
  const { data } = useLoad<any[]>(`/classes/${id}/gradebook?sort=${sort}`);
  const download = async () => {
    const res = await fetch(`/api/classes/${id}/gradebook.csv?sort=${sort}`, { headers: { Authorization: `Bearer ${token.get()}` } });
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a"); a.href = url; a.download = "gradebook.csv"; a.click(); URL.revokeObjectURL(url);
  };
  return (
    <div className="stack">
      <div className="row wrap">
        <span className="label"><ArrowDownUp size={14} style={{ verticalAlign: -2 }} /> Sort by</span>
        {SORTS.map((s) => <button key={s.v} className={`btn sm ${sort === s.v ? "primary" : ""}`} onClick={() => setSort(s.v)}>{s.l}</button>)}
        <span className="spacer" />
        <Button size="sm" icon={Download} onClick={download}>Export CSV</Button>
      </div>
      <Card pad={false}>
        {!data ? <div className="pad"><Skeleton h={200} /></div> : !data.length ? <Empty icon={FileSpreadsheet} title="Nothing to grade yet">Publish an assignment and grades will appear here as students finish their reviews.</Empty> : (
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th>Student</th><th>Completed</th><th>Assignment</th><th>Grade</th><th>Status</th><th>Date</th></tr></thead>
              <tbody>
                {data.map((r, i) => (
                  <motion.tr key={r.student_id + r.assignment_id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.02 }}>
                    <td><div className="name"><span className="avatar">{initials(r.student)}</span>{r.student}</div></td>
                    <td>{r.completed ? <Badge tone="ember" dot>Yes</Badge> : <Badge>No</Badge>}</td>
                    <td>{r.assignment} {!r.counts_toward_grade && <span className="faint" style={{ fontSize: 12 }}>(practice)</span>}</td>
                    <td className="serif" style={{ fontSize: 17 }}>{r.grade ?? <span className="faint" style={{ fontFamily: "var(--sans)", fontSize: 13 }}>{r.needs_review ? "Needs review" : "—"}</span>}</td>
                    <td><StatusBadge status={r.status} mode={r.mode} /></td>
                    <td className="muted">{r.date ? fmtDate(r.date) : ""}</td>
                  </motion.tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <p className="hint">Practice (formative) reviews are shown but never count toward the course grade.</p>
    </div>
  );
}

function ClassSettings({ k, onSaved }: any) {
  const toast = useToast();
  const [f, setF] = useState({ name: k.name, subject: k.subject, schedule: k.schedule });
  const save = async (extra: any = {}) => {
    await api(`/classes/${k.id}`, { method: "PATCH", body: { ...f, ...extra } });
    toast(extra.archived === undefined ? "Class saved." : extra.archived ? "Class archived. Grades and transcripts are kept." : "Class restored.");
    onSaved();
  };
  return (
    <div className="grid g2">
      <Card className="stack">
        <h3 className="serif" style={{ fontSize: 18 }}>Details</h3>
        <Field label="Class name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Subject"><select className="select" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })}><option>English</option><option>Social Studies</option></select></Field>
        <Field label="Schedule"><input className="input" value={f.schedule} onChange={(e) => setF({ ...f, schedule: e.target.value })} /></Field>
        <div><Button variant="primary" onClick={() => save()}>Save changes</Button></div>
      </Card>
      <Card className="stack">
        <h3 className="serif" style={{ fontSize: 18 }}>{k.archived ? "Restore class" : "Archive class"}</h3>
        <p className="muted">{k.archived ? "Bring this class back to your active list." : "Archiving hides the class from your active list and stops new joins. Grades and transcripts are kept."}</p>
        <div><Button onClick={() => save({ archived: !k.archived })}>{k.archived ? "Restore class" : "Archive class"}</Button></div>
      </Card>
    </div>
  );
}
