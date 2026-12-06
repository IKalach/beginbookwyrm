"use client";
/* Account deletion requests from the teacher's students. A student's own request does nothing until the teacher has
   spoken with the parent or guardian and approves it here; only then is the student signed out and the 30-day purge started. */
import { Trash2, UserX } from "lucide-react";
import { useState } from "react";
import { api, fmtDate } from "@/lib/api";
import { useLoad } from "@/lib/hooks";
import { Button, Card, Checkbox, Field, Modal, Seg, useToast } from "./ui";

const METHODS = [
  { value: "phone call", label: "Phone call" },
  { value: "email", label: "Email" },
  { value: "in person", label: "In person" },
  { value: "signed form", label: "Signed form" },
];

export function DeletionRequests() {
  const { data, reload } = useLoad<any[]>("/teacher/deletion-requests");
  const [open, setOpen] = useState<any>(null);
  if (!data?.length) return null;
  return (
    <section>
      <div className="section-title"><h2>Account deletion requests</h2></div>
      <Card className="stack">
        <p className="muted" style={{ fontSize: 14 }}>Nothing is deleted until you check with the parent or guardian and approve.</p>
        {data.map((d) => (
          <div key={d.id} className="row" style={{ alignItems: "flex-start" }}>
            <span className="empty-ico" style={{ width: 32, height: 32, borderRadius: 10 }}><UserX size={14} /></span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600 }}>{d.student}</div>
              <div className="faint" style={{ fontSize: 12 }}>Asked {fmtDate(d.requested_at)}. Guardian: {d.guardian_name}</div>
            </div>
            <Button size="sm" onClick={() => setOpen(d)}>Review</Button>
          </div>
        ))}
      </Card>
      {open && <Decide req={open} onClose={() => setOpen(null)} onDone={() => { setOpen(null); reload(); }} />}
    </section>
  );
}

function Decide({ req, onClose, onDone }: { req: any; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [confirmed, setConfirmed] = useState(false);
  const [method, setMethod] = useState("phone call");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const decide = async (kind: "approve" | "decline") => {
    setBusy(kind);
    try {
      await api(`/teacher/deletion-requests/${req.id}/${kind}`, { body: { guardian_confirmed: confirmed, consent_method: method, note } });
      toast(kind === "approve" ? `${req.student}'s account is closed. Their data is removed within 30 days.` : `Request declined. ${req.student} keeps their account.`);
      onDone();
    } catch (e: any) { toast(e.message, "err"); } finally { setBusy(""); }
  };
  return (
    <Modal open onClose={onClose} title={`Delete ${req.student}'s account?`}
      sub="Approving signs the student out now and permanently removes their transcripts and grades within 30 days."
      footer={<>
        <Button variant="ghost" loading={busy === "decline"} onClick={() => decide("decline")}>Decline request</Button>
        <Button variant="danger" icon={Trash2} disabled={!confirmed} loading={busy === "approve"} onClick={() => decide("approve")}>Approve deletion</Button>
      </>}>
      <div className="stack">
        <div className="callout">
          <div>
            <b>Parent or guardian:</b> {req.guardian_name}, {req.guardian_contact}
            {req.reason && <p style={{ marginTop: 8 }}><b>Reason given:</b> {req.reason}</p>}
            {req.by_teacher && <p style={{ marginTop: 8 }}>Filed by a teacher on the student&rsquo;s behalf.</p>}
          </div>
        </div>
        <label className="row" style={{ alignItems: "flex-start", cursor: "pointer" }}>
          <input type="checkbox" className="sr" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          <Checkbox checked={confirmed} />
          <span style={{ fontSize: 14 }}>I spoke with {req.guardian_name} and they agree the account should be deleted.</span>
        </label>
        <Field label="How you confirmed it"><Seg label="How you confirmed it" value={method} onChange={setMethod} options={METHODS} /></Field>
        <Field label="Note for the student (optional)" hint="Shown to the student if you decline.">
          <textarea className="textarea" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
