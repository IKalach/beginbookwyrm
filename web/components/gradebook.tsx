"use client";
/* Gradebook (US-32, ST-27). On the standalone Gradebook page it covers every class the teacher has; on a class page it is
   locked to that class. Search matches student, assignment and class names; each filter takes several values at once
   (values inside one filter widen it, different filters narrow each other). The CSV holds exactly the rows on screen. */
import { ArrowDownUp, BookOpen, CircleDot, Download, FileSpreadsheet, Layers, Search, Users, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { fmtDate, initials, token } from "@/lib/api";
import { useLoad } from "@/lib/hooks";
import { Badge, Button, Card, Empty, MultiSelect, Skeleton, StatusBadge } from "./ui";

const SORTS = [{ v: "name", l: "Name" }, { v: "assignment", l: "Assignment" }, { v: "grade", l: "Grade" }, { v: "completion", l: "Completion" }, { v: "newest", l: "Newest" }, { v: "oldest", l: "Oldest" }];
const STATUS_LABEL: Record<string, string> = { not_started: "Not started", in_progress: "In progress", needs_review: "Needs your review", approved: "Approved", practice_done: "Practice finished" };
const MODES = [{ value: "summative", label: "Graded" }, { value: "formative", label: "Practice" }];

type Filters = { q: string; classes: string[]; assignments: string[]; statuses: string[]; modes: string[] };
const EMPTY: Filters = { q: "", classes: [], assignments: [], statuses: [], modes: [] };

function query(f: Filters, sort: string, fixedClass?: string) {
  const p = new URLSearchParams({ sort });
  if (f.q.trim()) p.set("q", f.q.trim());
  (fixedClass ? [fixedClass] : f.classes).forEach((c) => p.append("class_id", c));
  f.assignments.forEach((a) => p.append("assignment_id", a));
  f.statuses.forEach((s) => p.append("status", s));
  f.modes.forEach((m) => p.append("mode", m));
  return p.toString();
}

export function Gradebook({ classId, initialClasses = [] }: { classId?: string; initialClasses?: string[] }) {
  const [sort, setSort] = useState("name");
  const [typed, setTyped] = useState("");
  const [f, setF] = useState<Filters>({ ...EMPTY, classes: initialClasses });
  useEffect(() => { const t = setTimeout(() => setF((x) => ({ ...x, q: typed })), 250); return () => clearTimeout(t); }, [typed]);
  const qs = query(f, sort, classId);
  const { data } = useLoad<any>(`/gradebook?${qs}`);
  // keep the last result on screen while the next one loads, so the table never flashes empty
  const [shown, setShown] = useState<any>(null);
  useEffect(() => { if (data) setShown(data); }, [data]);

  const opts = shown?.options;
  const fixedName = classId ? opts?.classes?.find((c: any) => c.id === classId)?.name : undefined;
  const classOpts = (opts?.classes ?? []).map((c: any) => ({ value: c.id, label: c.name + (c.archived ? " (archived)" : ""), hint: String(c.rows) }));
  const assignOpts = (opts?.assignments ?? []).filter((a: any) => !classId || a.class === fixedName)
    .map((a: any) => ({ value: a.id, label: a.name, group: classId ? undefined : a.class, hint: String(a.rows) }));
  const statusOpts = (opts?.statuses ?? []).map((s: any) => ({ value: s.id, label: STATUS_LABEL[s.id] ?? s.id, hint: String(s.rows) }));
  const label = (list: { value: string; label: string }[], v: string) => list.find((o) => o.value === v)?.label ?? "Filter";

  const chips = [
    ...(classId ? [] : f.classes.map((v) => ({ k: `c${v}`, text: label(classOpts, v), drop: () => setF({ ...f, classes: f.classes.filter((x) => x !== v) }) }))),
    ...f.assignments.map((v) => ({ k: `a${v}`, text: label(assignOpts, v), drop: () => setF({ ...f, assignments: f.assignments.filter((x) => x !== v) }) })),
    ...f.statuses.map((v) => ({ k: `s${v}`, text: label(statusOpts, v), drop: () => setF({ ...f, statuses: f.statuses.filter((x) => x !== v) }) })),
    ...f.modes.map((v) => ({ k: `m${v}`, text: label(MODES, v), drop: () => setF({ ...f, modes: f.modes.filter((x) => x !== v) }) })),
  ];
  const clearAll = () => { setTyped(""); setF(EMPTY); };
  const filtering = !!(f.q.trim() || chips.length);
  const showClass = !classId && (opts?.classes?.length ?? 0) > 1;

  const download = async () => {
    const res = await fetch(`/api/gradebook.csv?${qs}`, { headers: { Authorization: `Bearer ${token.get()}` } });
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a"); a.href = url; a.download = "gradebook.csv"; a.click(); URL.revokeObjectURL(url);
  };

  return (
    <div className="stack">
      <div className="gb-tools" role="search">
        <label className="gb-search">
          <Search aria-hidden />
          <input className="input" type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Search a student, assignment or class" aria-label="Search the gradebook" />
        </label>
        {!classId && <MultiSelect label={`Classes${classOpts.length ? ` (${classOpts.length})` : ""}`} icon={Users} options={classOpts} value={f.classes} onChange={(v) => setF((x) => ({ ...x, classes: v }))} searchable />}
        <MultiSelect label="Assignments" icon={BookOpen} options={assignOpts} value={f.assignments} onChange={(v) => setF((x) => ({ ...x, assignments: v }))} searchable />
        <MultiSelect label="Status" icon={CircleDot} options={statusOpts} value={f.statuses} onChange={(v) => setF((x) => ({ ...x, statuses: v }))} />
        <MultiSelect label="Type" icon={Layers} options={MODES} value={f.modes} onChange={(v) => setF((x) => ({ ...x, modes: v }))} />
        <span className="spacer" />
        <Button size="sm" icon={Download} onClick={download} disabled={!shown?.rows?.length}>Export CSV</Button>
      </div>

      {filtering && (
        <div className="gb-chips" aria-label="Active filters">
          {f.q.trim() && <span className="gb-chip">&ldquo;{f.q.trim()}&rdquo;<button type="button" aria-label="Clear search" onClick={() => { setTyped(""); setF({ ...f, q: "" }); }}><X /></button></span>}
          {chips.map((c) => <span key={c.k} className="gb-chip">{c.text}<button type="button" aria-label={`Remove filter: ${c.text}`} onClick={c.drop}><X /></button></span>)}
          <button type="button" className="linkish" onClick={clearAll}>Clear all</button>
        </div>
      )}

      <div className="row wrap" style={{ gap: 6 }}>
        <span className="label"><ArrowDownUp size={14} style={{ verticalAlign: -2 }} /> Sort by</span>
        {SORTS.map((s) => <button key={s.v} type="button" className={`btn sm ${sort === s.v ? "primary" : ""}`} aria-pressed={sort === s.v} onClick={() => setSort(s.v)}>{s.l}</button>)}
        <span className="spacer" />
        {shown && <span className="hint tnum" role="status">{filtering ? `Showing ${shown.rows.length} of ${shown.total}` : `${shown.total} ${shown.total === 1 ? "row" : "rows"}`}</span>}
      </div>

      <Card pad={false}>
        {!shown ? <div className="pad"><Skeleton h={200} /></div> : !shown.total ? (
          <Empty icon={FileSpreadsheet} title="Nothing to grade yet">Publish an assignment and grades will appear here as students finish their reviews.</Empty>
        ) : !shown.rows.length ? (
          <Empty icon={Search} title="No rows match" action={<Button size="sm" onClick={clearAll}>Clear filters</Button>}>Try fewer filters or a shorter search.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th>Student</th>{showClass && <th>Class</th>}<th>Completed</th><th>Assignment</th><th>Grade</th><th>Status</th><th>Date</th><th><span className="sr">Open</span></th></tr></thead>
              <tbody>
                {shown.rows.map((r: any) => (
                  <tr key={r.student_id + r.assignment_id}>
                    <td><div className="name"><span className="avatar">{initials(r.student)}</span>{r.student}</div></td>
                    {showClass && <td className="muted">{r.class}</td>}
                    <td>{r.completed ? <Badge tone="ember">Yes</Badge> : <Badge>No</Badge>}</td>
                    <td>{r.assignment} {!r.counts_toward_grade && <span className="faint" style={{ fontSize: 12 }}>(practice)</span>}</td>
                    <td className="serif" style={{ fontSize: 17 }}>{r.grade ?? <span className="faint" style={{ fontFamily: "var(--sans)", fontSize: 13 }}>{r.needs_review ? "Needs review" : "—"}</span>}</td>
                    <td><StatusBadge status={r.status} mode={r.mode} /></td>
                    <td className="muted">{r.date ? fmtDate(r.date) : ""}</td>
                    <td style={{ textAlign: "right" }}>{r.session_id && r.status !== "ready" && <Link className="btn sm" href={`/teacher/reviews/${r.session_id}`} aria-label={`Review ${r.student}, ${r.assignment}`}>Review</Link>}</td>
                  </tr>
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
