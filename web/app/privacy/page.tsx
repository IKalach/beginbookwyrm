"use client";
import { ArrowLeft, ShieldCheck, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/hooks";
import { Atmosphere, useAuth } from "@/components/shell";
import { Button, Card, Modal, Wyrm, useToast } from "@/components/ui";

export default function Privacy() {
  const { user } = useAuth();
  const toast = useToast();
  const { data } = useLoad<any>("/privacy/summary");
  const [ask, setAsk] = useState(false);
  const del = async () => {
    const r = await api<any>("/privacy/deletion-request", { method: "POST" });
    setAsk(false); toast(r.message); setTimeout(() => (location.href = "/"), 2500);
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
        {user && (
          <Card className="row" style={{ marginTop: 24 }}>
            <div style={{ flex: 1 }}><b>Delete my data</b><p className="hint">Signs you out now. Transcripts and grades are removed within 30 days.</p></div>
            <Button variant="danger" icon={Trash2} onClick={() => setAsk(true)}>Request deletion</Button>
          </Card>
        )}
        <Modal open={ask} onClose={() => setAsk(false)} title="Delete your data?" sub="Your account is closed right away and everything is permanently removed within 30 days. This can't be undone."
          footer={<><Button variant="ghost" onClick={() => setAsk(false)}>Keep my account</Button><Button variant="danger" icon={Trash2} onClick={del}>Request deletion</Button></>} />
      </main>
    </>
  );
}
