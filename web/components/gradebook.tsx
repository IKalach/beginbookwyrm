"use client";
/* Class gradebook (US-32, ST-27): used on the class page's Gradebook tab and on the standalone Gradebook page. */
import { motion } from "framer-motion";
import { ArrowDownUp, Download, FileSpreadsheet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { fmtDate, initials, token } from "@/lib/api";
import { useLoad } from "@/lib/hooks";
import { Badge, Button, Card, Empty, Skeleton, StatusBadge } from "./ui";

const SORTS = [{ v: "name", l: "Name" }, { v: "assignment", l: "Assignment" }, { v: "grade", l: "Grade" }, { v: "completion", l: "Completion" }, { v: "newest", l: "Newest" }, { v: "oldest", l: "Oldest" }];

export function Gradebook({ id }: { id: string }) {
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
              <thead><tr><th>Student</th><th>Completed</th><th>Assignment</th><th>Grade</th><th>Status</th><th>Date</th><th><span className="sr">Open</span></th></tr></thead>
              <tbody>
                {data.map((r, i) => (
                  <motion.tr key={r.student_id + r.assignment_id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.02 }}>
                    <td><div className="name"><span className="avatar">{initials(r.student)}</span>{r.student}</div></td>
                    <td>{r.completed ? <Badge tone="ember" dot>Yes</Badge> : <Badge>No</Badge>}</td>
                    <td>{r.assignment} {!r.counts_toward_grade && <span className="faint" style={{ fontSize: 12 }}>(practice)</span>}</td>
                    <td className="serif" style={{ fontSize: 17 }}>{r.grade ?? <span className="faint" style={{ fontFamily: "var(--sans)", fontSize: 13 }}>{r.needs_review ? "Needs review" : "—"}</span>}</td>
                    <td><StatusBadge status={r.status} mode={r.mode} /></td>
                    <td className="muted">{r.date ? fmtDate(r.date) : ""}</td>
                    <td style={{ textAlign: "right" }}>{r.session_id && r.status !== "ready" && <Link className="btn sm" href={`/teacher/reviews/${r.session_id}`} aria-label={`Review ${r.student}, ${r.assignment}`}>Review</Link>}</td>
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

