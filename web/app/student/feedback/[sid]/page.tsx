"use client";
import { motion } from "framer-motion";
import { BookOpen, Hourglass, MessageCircle, Quote } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { LEVELS, fmtDate } from "@/lib/api";
import { useLoad } from "@/lib/hooks";
import { useCrumbs } from "@/components/shell";
import { Badge, Card, Level, PageHead, Skeleton, Stagger } from "@/components/ui";

export default function Feedback() {
  const { sid } = useParams<{ sid: string }>();
  const { data: f } = useLoad<any>(`/feedback/${sid}`);
  useCrumbs([{ label: "Feedback", href: "/student/feedback" }, { label: f?.title ?? "Your feedback" }], [f?.title]);
  if (!f) return <Skeleton h={400} r={20} />;
  if (!f.released) return (
    <Card className="stack" style={{ maxWidth: 620, margin: "8vh auto", alignItems: "center", textAlign: "center", padding: 48 }}>
      <span className="empty-ico"><Hourglass /></span>
      <h1 className="serif" style={{ fontSize: 26, lineHeight: 1.05 }}>Waiting for your teacher</h1>
      <p className="muted">Your review was submitted. Your teacher reads every graded review and approves it before you see a grade. You&rsquo;ll find your feedback here as soon as that happens.</p>
      <Link className="btn" href="/student">Back to my reading</Link>
    </Card>
  );
  return (
    <>
      <PageHead eyebrow={<><Badge tone={f.mode === "summative" ? "rose" : "sky"}>{f.mode === "summative" ? "Graded review" : "Practice review"}</Badge>{f.approved_at && <span className="faint" style={{ fontSize: 13 }}>Approved {fmtDate(f.approved_at)}</span>}</>}
        title={f.title} sub="Here's what you showed for each part of the reading, in your own words." />
      <div className="split" style={{ gridTemplateColumns: "300px minmax(0,1fr)" }}>
        <div className="stack sticky">
          {f.overall && (
            <Card className="stack" style={{ alignItems: "center", textAlign: "center", padding: 32 }}>
              <span className="label">Overall grade</span>
              <div className="big-letter">{f.overall}</div>
            </Card>
          )}
          <Card className="stack">
            {f.outcomes.map((o: any, i: number) => (
              <div key={i} className="stack-sm">
                <div className="row" style={{ fontSize: 13 }}><span className="muted">Part {i + 1}</span><span className="spacer" /><span style={{ color: LEVELS[o.level].color }}>{o.level_name}</span></div>
                <div className="meter"><motion.i initial={{ width: 0 }} animate={{ width: `${o.level * 25}%` }} transition={{ duration: 1, delay: 0.3 + i * 0.12 }} style={{ background: LEVELS[o.level].color }} /></div>
              </div>
            ))}
          </Card>
        </div>
        <Stagger className="stack">
          {f.outcomes.map((o: any, i: number) => (
            <Card key={i} className="stack" style={{ gap: 20 }}>
              <div className="row" style={{ alignItems: "flex-start" }}>
                <span className="serif" style={{ fontSize: 26, lineHeight: 1, color: "var(--faint)", width: 36 }}>{i + 1}</span>
                <div className="stack-sm" style={{ flex: 1 }}><p style={{ fontSize: 16 }}>{o.outcome}</p><Level level={o.level} /></div>
              </div>
              {o.explanation && <p className="muted">{o.explanation}</p>}
              {o.evidence?.length > 0 && (
                <div className="stack-sm">
                  <span className="label row" style={{ gap: 6 }}><Quote size={14} />What you said</span>
                  {o.evidence.map((q: string) => <div key={q} className="quote">&ldquo;{q}&rdquo;</div>)}
                </div>
              )}
              {o.teacher_comment && <div className="callout"><MessageCircle /><div><b style={{ color: "var(--text)" }}>From your teacher</b><p>{o.teacher_comment}</p></div></div>}
              {o.revisit_passage != null && <RevisitLink sid={sid} idx={o.revisit_passage} />}
            </Card>
          ))}
        </Stagger>
      </div>
    </>
  );
}

function RevisitLink({ sid, idx }: { sid: string; idx: number }) {
  const { data } = useLoad<any>(`/reviews/session/${sid}`);
  if (!data) return null;
  return <Link className="btn sm" style={{ alignSelf: "flex-start" }} href={`/student/read/${data.assignment_id}#p-${idx}`}><BookOpen />Revisit paragraph {idx + 1}</Link>;
}
