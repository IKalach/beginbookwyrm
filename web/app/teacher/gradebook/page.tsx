"use client";
/* Standalone gradebook with a class switcher (design canvas "Gradebook" board; US-32, ST-27). */
import { motion } from "framer-motion";
import { GraduationCap } from "lucide-react";
import { useEffect, useState } from "react";
import { useLoad } from "@/lib/hooks";
import { useCrumbs } from "@/components/shell";
import { Gradebook } from "@/components/gradebook";
import { Card, Empty, PageHead, Skeleton } from "@/components/ui";

export default function GradebookPage() {
  useCrumbs([{ label: "Gradebook" }]);
  const { data: classes } = useLoad<any[]>("/classes");
  const [klass, setKlass] = useState<string | null>(null);
  useEffect(() => { if (!klass && classes?.length) setKlass(new URLSearchParams(location.search).get("class") ?? classes[0].id); }, [classes, klass]);
  return (
    <>
      <PageHead title="Gradebook" sub="Approved grades for every student and assignment. Practice reviews are shown but never count toward the grade." />
      {!classes ? <Skeleton h={300} r={20} /> : !classes.length ? (
        <Card pad={false}><Empty icon={GraduationCap} title="No classes yet">Create a class and publish an assignment. Grades appear here as students finish.</Empty></Card>
      ) : (
        <div className="stack">
          <div className="row wrap" role="tablist" aria-label="Class" style={{ gap: 8 }}>
            {classes.map((k) => (
              <button key={k.id} type="button" role="tab" aria-selected={klass === k.id} className={`btn sm ${klass === k.id ? "primary" : ""}`}
                onClick={() => { setKlass(k.id); history.replaceState(null, "", `?class=${k.id}`); }}>{k.name}</button>
            ))}
          </div>
          {klass && <motion.div key={klass} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}><Gradebook id={klass} /></motion.div>}
        </div>
      )}
    </>
  );
}
