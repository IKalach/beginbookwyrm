"use client";
/* US-04 first-time teacher tutorial (ST-04) and US-03 / US-08 class QR code (ST-03, ST-06). */
import { ArrowRight, GraduationCap, SkipForward } from "lucide-react";
import { SchedulePicker } from "@/components/schedule-picker";
import qrcode from "qrcode-generator";
import { useMemo, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "./shell";
import { Button, Field, Modal, useToast } from "./ui";

/** The join link a phone camera opens: /join?code=XXXXXX fills the code in for the student. */
export function joinUrl(code: string) {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return `${origin}/join?code=${encodeURIComponent(code)}`;
}

export function ClassQr({ code, size = 280, label }: { code: string; size?: number; label?: string }) {
  const svg = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(joinUrl(code));
    qr.make();
    return qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true });
  }, [code]);
  return <div className="qr" role="img" aria-label={label ?? `QR code that opens the join page with code ${code} filled in`} style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: svg }} />;
}

export function TeacherTutorial({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("English");
  const [schedule, setSchedule] = useState("");
  const [busy, setBusy] = useState(false);

  const done = async (created?: any) => {
    const u = await api("/auth/me/tutorial", { body: { done: true } });
    setUser({ ...(user as any), ...u });
    setStep(0); onClose();
    if (created) { toast(`${created.name} is ready. Share its join code with your students.`); window.location.href = `/teacher/classes/${created.id}`; }
  };
  const create = async () => {
    setBusy(true);
    try { const k = await api<any>("/classes", { body: { name: name.trim(), subject: subject.trim(), schedule: schedule.trim() } }); await done(k); }
    catch (e: any) { toast(e.message, "err"); } finally { setBusy(false); }
  };

  const steps = [
    {
      title: "Welcome to Bookwyrm", sub: "Three short steps set up your first class. You can skip now and replay this from Help at any time.",
      body: <ol className="stack-sm muted" style={{ fontSize: 14, paddingLeft: 20 }}><li>Name your class and say when it meets.</li><li>Share the join code or QR code with students.</li><li>Upload a reading and set the outcomes you want to assess.</li></ol>,
      footer: <><Button variant="ghost" icon={SkipForward} onClick={() => done()}>Skip the tutorial</Button><Button variant="primary" icon={ArrowRight} onClick={() => setStep(1)}>Start</Button></>,
    },
    {
      title: "Create your first class", sub: "Students see the class name. The subject and meeting time help you tell sections apart.",
      body: (
        <div className="stack">
          <Field label="Class name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="English 10, Period 2" autoFocus /></Field>
          <Field label="Subject"><input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} /></Field>
          <div className="field"><span className="field-label">Meeting time</span><SchedulePicker value={schedule} onChange={setSchedule} /></div>
        </div>
      ),
      footer: <><Button variant="ghost" onClick={() => done()}>Skip the tutorial</Button><Button variant="primary" icon={GraduationCap} loading={busy} disabled={!name.trim() || !subject.trim() || !schedule.trim()} onClick={create}>Create class and finish</Button></>,
    },
  ];
  const s = steps[step];
  return <Modal open={open} onClose={() => done()} title={s.title} sub={s.sub} footer={s.footer}>{s.body}</Modal>;
}
