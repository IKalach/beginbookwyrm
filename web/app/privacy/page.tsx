"use client";
import { ArrowLeft, ShieldCheck, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { api, fmtDate } from "@/lib/api";
import { useLoad } from "@/lib/hooks";
import { Atmosphere, useAuth } from "@/components/shell";
import { Button, Card, Field, Modal, Wyrm, useToast } from "@/components/ui";

export default function Privacy() {
  const { user } = useAuth();
  const toast = useToast();
  const { data } = useLoad<any>("/privacy/summary");
  const student = user?.role === "student";
  const { data: mine, reload } = useLoad<any>(student ? "/privacy/deletion-request" : null);
  const req = mine?.request;
  const [ask, setAsk] = useState(false);
  const [g, setG] = useState({ guardian_name: "", guardian_contact: "", reason: "" });
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      const r = await api<any>("/privacy/deletion-request", { body: g });
      setAsk(false); toast(r.message); reload();
    } catch (e: any) { toast(e.message, "err"); } finally { setBusy(false); }
  };
  const cancel = async () => {
    try { await api("/privacy/deletion-request", { method: "DELETE" }); toast("Request cancelled. Your account stays as it is."); reload(); }
    catch (e: any) { toast(e.message, "err"); }
  };
  const lines: string[] = data?.summary.split("\n").filter((l: string) => l.trim()) ?? [];
  return (
    <>
      <Atmosphere />
      <main id="main" style={{ position: "relative", zIndex: 2, maxWidth: 760, margin: "0 auto", padding: "48px 24px 96px" }}>
        <div className="row" style={{ marginBottom: 48 }}>
          <Link href={user ? `/${user.role}` : "/"} className="btn ghost sm"><ArrowLeft />Back</Link>
          <span className="spacer" /><Wyrm size={32} /><span className="brand-name" style={{ fontSize: 24 }}>Bookwyrm</span>
        </div>
        <h1 className="serif" style={{ fontSize: 26, lineHeight: 1, letterSpacing: "-0.02em" }}>{lines[0] ?? "Privacy and data"}</h1>
        <p className="muted" style={{ marginTop: 16, fontSize: 18 }}>For students, parents and guardians. Plain language, no fine print.</p>
        <Card className="stack" style={{ marginTop: 32, gap: 16 }}>
          {lines.slice(1).map((l, i) => l.startsWith("- ") ? (
            <div key={i} className="row" style={{ alignItems: "flex-start" }}><ShieldCheck size={18} color="var(--ember)" style={{ flex: "none", marginTop: 3 }} /><p>{l.slice(2)}</p></div>
          ) : <p key={i} className="muted">{l}</p>)}
        </Card>
        {student && (
          req?.status === "pending" ? (
            <Card className="row wrap" style={{ marginTop: 24 }}>
              <div style={{ flex: 1, minWidth: 240 }}><b>Deletion requested {fmtDate(req.requested_at)}</b>
                <p className="hint">Your teacher will check with {req.guardian_name}. Nothing is deleted until they both agree, and you can keep using Bookwyrm until then.</p></div>
              <Button variant="ghost" onClick={cancel}>Cancel request</Button>
            </Card>
          ) : (
            <Card className="row wrap" style={{ marginTop: 24 }}>
              <div style={{ flex: 1, minWidth: 240 }}><b>Delete my data</b>
                <p className="hint">{req?.status === "declined"
                  ? `Your last request was declined${req.note ? `: ${req.note}` : "."} You can ask again.`
                  : "A parent or guardian has to agree, and your teacher has to approve, before anything is deleted."}</p></div>
              <Button variant="danger" icon={Trash2} onClick={() => setAsk(true)}>Ask to delete my data</Button>
            </Card>
          )
        )}
        <Modal open={ask} onClose={() => setAsk(false)} title="Ask to delete your data"
          sub="Your teacher will contact your parent or guardian. If they agree and your teacher approves, your account is closed and everything is removed within 30 days. Until then nothing changes."
          footer={<><Button variant="ghost" onClick={() => setAsk(false)}>Keep my account</Button>
            <Button variant="danger" icon={Trash2} loading={busy} disabled={!g.guardian_name.trim() || !g.guardian_contact.trim()} onClick={send}>Send request to my teacher</Button></>}>
          <div className="stack">
            <Field label="Parent or guardian's name"><input className="input" value={g.guardian_name} onChange={(e) => setG({ ...g, guardian_name: e.target.value })} /></Field>
            <Field label="Their phone number or email" hint="Only your teacher sees this, to check with them."><input className="input" value={g.guardian_contact} onChange={(e) => setG({ ...g, guardian_contact: e.target.value })} /></Field>
            <Field label="Why (optional)"><textarea className="textarea" rows={2} value={g.reason} onChange={(e) => setG({ ...g, reason: e.target.value })} /></Field>
          </div>
        </Modal>
      </main>
    </>
  );
}
