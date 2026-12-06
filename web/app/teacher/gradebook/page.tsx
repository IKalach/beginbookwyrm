"use client";
/* Standalone gradebook across every class (design canvas "Gradebook" board; US-32, ST-27).
   A link with ?class=<id> (from a class card) opens with that class already selected as a filter. */
import { GraduationCap } from "lucide-react";
import { useEffect, useState } from "react";
import { useLoad } from "@/lib/hooks";
import { useCrumbs } from "@/components/shell";
import { Gradebook } from "@/components/gradebook";
import { Card, Empty, PageHead, Skeleton } from "@/components/ui";

export default function GradebookPage() {
  useCrumbs([{ label: "Gradebook" }]);
  const { data: classes } = useLoad<any[]>("/classes");
  const [start, setStart] = useState<string[] | null>(null);
  useEffect(() => { const c = new URLSearchParams(location.search).get("class"); setStart(c ? [c] : []); }, []);
  return (
    <>
      <PageHead title="Gradebook" sub="Every student and assignment across your classes. Search, or filter by class, assignment, status and type. Practice reviews are shown but never count toward the grade." />
      {!classes || !start ? <Skeleton h={300} r={20} /> : !classes.length ? (
        <Card pad={false}><Empty icon={GraduationCap} title="No classes yet">Create a class and publish an assignment. Grades appear here as students finish.</Empty></Card>
      ) : <Gradebook initialClasses={start} />}
    </>
  );
}
