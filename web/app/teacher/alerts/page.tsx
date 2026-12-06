"use client";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpRight, Check, HeartHandshake, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { api, initials, rel } from "@/lib/api";
import { useLoad } from "@/lib/hooks";
import { useCrumbs } from "@/components/shell";
import { Button, Card, Empty, PageHead, Skeleton, useToast } from "@/components/ui";

export default function Alerts() {
  useCrumbs([{ label: "Overview", href: "/teacher" }, { label: "Safety alerts" }]);
  const toast = useToast();
  const { data, setData } = useLoad<any[]>("/alerts");
  const ack = async (id: number) => {
    await api(`/alerts/${id}/ack`, { method: "POST" });
    setData((d) => d!.filter((a) => a.id !== id));
    toast("Marked as handled.");
  };
  return (
    <>
      <PageHead title="Safety alerts" sub="When a student writes something that suggests they may be at risk, Bookwyrm stops grading that review, shows the student crisis resources, and alerts you here right away." />
      {!data ? <Skeleton h={200} r={20} /> : !data.length ? (
        <Card pad={false}><Empty icon={ShieldCheck} title="No open alerts">If one arrives, follow your school&rsquo;s safety protocol first. Then mark it handled here.</Empty></Card>
      ) : (
        <div className="stack">
          <AnimatePresence>
            {data.map((a) => (
              <motion.div key={a.id} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 40, height: 0 }}>
                <Card className="row" style={{ alignItems: "flex-start", gap: 20, borderLeft: "3px solid var(--rose)" }}>
                  <span className="avatar" style={{ background: "var(--rose)" }}>{initials(a.student)}</span>
                  <div className="stack-sm" style={{ flex: 1 }}>
                    <div className="row"><b>{a.student}</b><span className="faint" style={{ fontSize: 13 }}>{rel(a.at)}</span></div>
                    <div className="quote" style={{ borderLeftColor: "var(--rose)" }}>&ldquo;{a.excerpt}&rdquo;</div>
                    <p className="hint"><HeartHandshake size={13} style={{ verticalAlign: -2 }} /> The student was shown 988 and told to reach a trusted adult. This review is excluded from automatic grading.</p>
                  </div>
                  <div className="stack-sm">
                    <Link className="btn sm" href={`/teacher/reviews/${a.session_id}`}>Open review <ArrowUpRight /></Link>
                    <Button size="sm" variant="primary" icon={Check} onClick={() => ack(a.id)}>Mark handled</Button>
                  </div>
                </Card>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
    </>
  );
}
