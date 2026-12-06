"use client";
import { ArrowRight, Sparkles } from "lucide-react";
import { useLoad } from "@/lib/hooks";
import { useCrumbs } from "@/components/shell";
import { Card, Empty, PageHead, Skeleton, Stagger, StatusBadge } from "@/components/ui";

export default function FeedbackList() {
  useCrumbs([{ label: "Feedback" }]);
  const { data } = useLoad<any>("/student/overview");
  const items = data?.classes.flatMap((k: any) => k.assignments.filter((a: any) => ["submitted", "scored", "approved"].includes(a.status)).map((a: any) => ({ ...a, klass: k.name }))) ?? [];
  return (
    <>
      <PageHead title="Feedback" sub="Practice feedback arrives right away. Graded reviews appear once your teacher approves them." />
      {!data ? <Skeleton h={200} r={20} /> : !items.length ? <Card pad={false}><Empty icon={Sparkles} title="No feedback yet">Finish a review and your feedback will show up here.</Empty></Card> : (
        <Stagger className="grid g3">
          {items.map((a: any) => (
            <Card key={a.id} href={`/student/feedback/${a.session_id}`} style={{ minHeight: 170 }}>
              <div className="stack" style={{ height: "100%" }}>
                <StatusBadge status={a.status} mode={a.mode} />
                <h3 className="serif" style={{ fontSize: 18, lineHeight: 1.1 }}>{a.title}</h3>
                <div className="row muted" style={{ fontSize: 13, marginTop: "auto" }}>{a.klass}<span className="spacer" /><ArrowRight size={16} /></div>
              </div>
            </Card>
          ))}
        </Stagger>
      )}
    </>
  );
}
