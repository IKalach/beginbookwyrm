"use client";
import { ArrowUpRight, BookOpen, CheckCheck, ClipboardCheck, Clock, GraduationCap, Plus, ShieldAlert, Users } from "lucide-react";
import Link from "next/link";
import { fmtDate, initials, plural, rel } from "@/lib/api";
import { useLoad } from "@/lib/hooks";
import { DeletionRequests } from "@/components/deletion-requests";
import { useAuth, useCrumbs } from "@/components/shell";
import { Badge, Button, Card, Counter, Empty, PageHead, Skeleton, Stagger } from "@/components/ui";

const ACTION: Record<string, string> = {
  rating_override: "Changed a rating", grade_approved: "Approved a grade", attempt_reset: "Granted a new attempt", outcome_new_version: "Saved a new outcome version",
  deletion_requested: "Account deletion requested", deletion_approved: "Approved an account deletion", deletion_declined: "Declined an account deletion", deletion_cancelled: "Deletion request cancelled",
};

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export default function TeacherHome() {
  const { user } = useAuth();
  useCrumbs([{ label: "Overview" }]);
  const { data: o } = useLoad<any>("/teacher/overview");
  const { data: classes } = useLoad<any[]>("/classes");

  const stats: any[] | null = o && [
    { label: "Classes", value: o.classes, icon: GraduationCap, foot: plural(o.assignments, "assignment") },
    { label: "Students", value: o.students, icon: Users, foot: "Across active classes" },
    { label: "Awaiting your approval", value: o.awaiting_approval.length, icon: ClipboardCheck, foot: `${o.approved} approved so far` },
    { label: "Safety alerts", value: o.alerts, icon: ShieldAlert, foot: o.alerts ? "Needs attention today" : "Nothing open", hot: o.alerts > 0, href: "/teacher/alerts" },
  ];

  return (
    <>
      <PageHead title={<>{greeting()}, <em>{user?.name}</em></>} sub="Here's where your classes stand. Summative reviews wait for your approval before students see a grade."
        actions={<Button variant="primary" icon={Plus} onClick={() => (location.href = "/teacher/classes?new=1")}>New class</Button>} />

      {!stats ? (
        <div className="grid g4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} h={148} r={20} />)}</div>
      ) : (
        <Stagger className="grid g4">
          {stats.map((s) => (
            <Card key={s.label} className={`stat ${s.hot ? "hot" : ""}`} pad={false} href={s.href}>
              <div className="stat-top"><s.icon />{s.label}</div>
              <div className="stat-num"><Counter value={s.value} /></div>
              <div className="stat-foot">{s.foot}</div>
            </Card>
          ))}
        </Stagger>
      )}

      <div className="split" style={{ marginTop: 32 }}>
        <div className="stack" style={{ gap: 32 }}>
          <section>
            <div className="section-title"><h2>Needs your approval</h2></div>
            <Card pad={false}>
              {!o ? <div className="pad stack"><Skeleton /><Skeleton /><Skeleton /></div> : o.awaiting_approval.length === 0 ? (
                <Empty icon={CheckCheck} title="You're all caught up">Scored reviews land here. Open one to check the evidence, adjust ratings and approve the grade.</Empty>
              ) : (
                <div className="table-wrap">
                  <table className="t">
                    <thead><tr><th>Student</th><th>Assignment</th><th>Suggested grade</th><th>Submitted</th><th /></tr></thead>
                    <tbody>
                      {o.awaiting_approval.map((p: any) => (
                        <tr key={p.session_id}>
                          <td><div className="name"><span className="avatar">{initials(p.student)}</span>{p.student}</div></td>
                          <td>{p.assignment}</td>
                          <td>{p.needs_review ? <Badge tone="rose" dot>Check closely</Badge> : <span className="serif" style={{ fontSize: 17 }}>{p.grade ?? "Rate by hand"}</span>}</td>
                          <td className="muted nowrap">{rel(p.submitted_at)}</td>
                          <td style={{ textAlign: "right" }}><Link className="btn sm" href={`/teacher/reviews/${p.session_id}`}>Review <ArrowUpRight /></Link></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </section>

          <section>
            <div className="section-title">
              <h2>Your classes</h2>
              <div className="right"><Link href="/teacher/classes" className="btn ghost sm">All classes</Link></div>
            </div>
            {!classes ? <div className="grid g2"><Skeleton h={160} r={20} /><Skeleton h={160} r={20} /></div> : classes.length === 0 ? (
              <Card pad={false}><Empty icon={GraduationCap} title="Create your first class" action={<Link className="btn primary" href="/teacher/classes?new=1"><Plus />New class</Link>}>Students join with a six-character code you can show on the board.</Empty></Card>
            ) : (
              <Stagger className="grid g2">
                {classes.map((k) => (
                  <Card key={k.id} href={`/teacher/classes/${k.id}`} style={{ minHeight: 170 }}>
                    <div className="stack" style={{ height: "100%" }}>
                      <div className="row">
                        <Badge tone="ember">{k.subject}</Badge>
                        <span className="faint" style={{ marginLeft: "auto", fontSize: 13 }}>{k.schedule}</span>
                      </div>
                      <h3 className="serif" style={{ fontSize: 20, lineHeight: 1.1 }}>{k.name}</h3>
                      <div className="row muted" style={{ fontSize: 13, marginTop: "auto" }}>
                        <span className="row nowrap" style={{ gap: 6 }}><Users size={14} />{plural(k.student_count, "student")}</span>
                        <span className="spacer" />
                        {k.next_due ? <span className="row nowrap" style={{ gap: 6 }}><Clock size={14} />Due {fmtDate(k.next_due.due_at)}</span> : <span className="faint">Nothing due</span>}
                      </div>
                    </div>
                  </Card>
                ))}
              </Stagger>
            )}
          </section>
        </div>

        <aside className="stack sticky" style={{ gap: 32 }}>
          <DeletionRequests />
          <section>
            <div className="section-title"><h2>Recent activity</h2></div>
            <Card>
              {!o ? <Skeleton h={120} /> : o.activity.length === 0 ? <p className="muted">Your approvals, rating changes and new attempts will be listed here, with what changed.</p> : (
                <div className="stack">
                  {o.activity.map((a: any, i: number) => (
                    <div key={i} className="row" style={{ alignItems: "flex-start" }}>
                      <span className="empty-ico" style={{ width: 32, height: 32, borderRadius: 10 }}><BookOpen size={14} /></span>
                      <div><div style={{ fontSize: 14 }}>{ACTION[a.action] ?? a.action}</div><div className="faint" style={{ fontSize: 12 }}>{rel(a.at)}</div></div>
                    </div>
                  ))}
                  <Link href="/teacher/audit" className="btn sm" style={{ alignSelf: "flex-start" }}>Open audit trail</Link>
                </div>
              )}
            </Card>
          </section>
          <Card className="stack">
            <h3 className="serif" style={{ fontSize: 17 }}>How grading works</h3>
            <p className="muted" style={{ fontSize: 14 }}>Bookwyrm suggests a level for each outcome and quotes the student&rsquo;s own words as evidence. Nothing counts toward a grade until you approve it.</p>
            <p className="muted" style={{ fontSize: 14 }}>Integrity signals such as blocked pastes are shown for context only. They never change a grade.</p>
          </Card>
        </aside>
      </div>
    </>
  );
}
