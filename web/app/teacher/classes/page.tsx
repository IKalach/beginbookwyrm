"use client";
import { Archive, Clock, GraduationCap, Plus, Users } from "lucide-react";
import { SchedulePicker } from "@/components/schedule-picker";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, fmtDate, plural } from "@/lib/api";
import { useLoad } from "@/lib/hooks";
import { useCrumbs } from "@/components/shell";
import { Badge, Button, Card, Empty, Field, Modal, PageHead, Seg, Skeleton, Stagger, useToast } from "@/components/ui";

export default function Classes() {
  useCrumbs([{ label: "Overview", href: "/teacher" }, { label: "Classes" }]);
  const router = useRouter();
  const toast = useToast();
  const [view, setView] = useState("active");
  const { data, reload } = useLoad<any[]>(`/classes?archived=${view === "archived"}`);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", subject: "English", schedule: "" });
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (new URLSearchParams(location.search).has("new")) setOpen(true); }, []);

  const create = async () => {
    if (!f.name.trim()) return;
    setBusy(true);
    try {
      const k = await api<any>("/classes", { body: f });
      toast(`${k.name} created. Share code ${k.join_code} with students.`);
      router.push(`/teacher/classes/${k.id}`);
    } catch (e: any) { toast(e.message, "err"); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHead title="Classes" sub="Each class has its own join code, roster, assignments and gradebook."
        actions={<><Seg label="Show" value={view} onChange={setView} options={[{ value: "active", label: "Active" }, { value: "archived", label: "Archived" }]} /><Button variant="primary" icon={Plus} onClick={() => setOpen(true)}>New class</Button></>} />
      {!data ? <div className="grid g3">{[0, 1, 2].map((i) => <Skeleton key={i} h={180} r={20} />)}</div> : data.length === 0 ? (
        <Card pad={false}>
          {view === "active"
            ? <Empty icon={GraduationCap} title="No classes yet" action={<Button variant="primary" icon={Plus} onClick={() => setOpen(true)}>New class</Button>}>Create a class, then show its join code on the board so students can add themselves.</Empty>
            : <Empty icon={Archive} title="No archived classes">Archived classes keep their grades and transcripts. You can restore one from its settings.</Empty>}
        </Card>
      ) : (
        <Stagger className="grid g3">
          {data.map((k) => (
            <Card key={k.id} href={`/teacher/classes/${k.id}`} style={{ minHeight: 190 }}>
              <div className="stack" style={{ height: "100%" }}>
                <div className="row"><Badge tone="ember">{k.subject}</Badge><span className="spacer" /><span className="serif tnum" style={{ fontSize: 20, letterSpacing: "0.12em" }}>{k.join_code}</span></div>
                <h3 className="serif" style={{ fontSize: 20, lineHeight: 1.1 }}>{k.name}</h3>
                <p className="faint" style={{ fontSize: 13 }}>{k.schedule || "No schedule set"}</p>
                <div className="row muted" style={{ fontSize: 13, marginTop: "auto" }}>
                  <Users size={14} />{plural(k.student_count, "student")}<span className="spacer" />
                  {k.next_due ? <><Clock size={14} />Due {fmtDate(k.next_due.due_at)}</> : <span className="faint">Nothing due</span>}
                </div>
              </div>
            </Card>
          ))}
        </Stagger>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="New class" sub="You'll get a join code right away."
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button variant="primary" loading={busy} onClick={create} disabled={!f.name.trim()}>Create class</Button></>}>
        <div className="stack">
          <Field label="Class name"><input className="input" autoFocus placeholder="English 10, Period 2" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} onKeyDown={(e) => e.key === "Enter" && create()} /></Field>
          <Field label="Subject"><select className="select" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })}><option>English</option><option>Social Studies</option></select></Field>
          <div className="field"><span className="field-label">Meeting time</span><SchedulePicker value={f.schedule} onChange={(v) => setF((x) => ({ ...x, schedule: v }))} /></div>
        </div>
      </Modal>
    </>
  );
}
