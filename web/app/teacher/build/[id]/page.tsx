"use client";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, ArrowLeft, ArrowRight, BookMarked, Check, FileUp, Lightbulb, Plus, Rocket, Save, Trash2, Wand2, X } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/hooks";
import { useCrumbs } from "@/components/shell";
import { Badge, Button, Card, Checkbox, Field, Modal, PageHead, Seg, Skeleton, Switch, useToast } from "@/components/ui";

const STEPS = ["Reading", "Outcomes", "Rubric", "Reader", "Publish"];
const BLOOM = ["Remember", "Understand", "Apply", "Analyze", "Evaluate", "Create"];
const LEVEL_NAMES = ["Not Yet", "Developing", "Proficient", "Advanced"];

export default function Builder() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const isNew = id === "new";
  const { data: a, setData: setA } = useLoad<any>(isNew ? null : `/assignments/${id}`);
  const { data: meta } = useLoad<any>("/meta");
  useCrumbs([{ label: "Classes", href: "/teacher/classes" }, { label: a?.title ?? "New assignment" }], [a?.title]);

  useEffect(() => {
    if (!isNew) {
      const s = parseInt(new URLSearchParams(location.search).get("step") ?? "1", 10);
      setStep(Math.max(0, Math.min(4, s)));
    }
  }, [isNew]);

  const done = (i: number) => !isNew && (i === 0 || (i === 1 && a?.outcomes?.length) || (i === 3 && a?.checkpoints?.length));

  return (
    <>
      <PageHead title={isNew ? "New assignment" : a?.title ?? "…"} sub="Five short steps. You can come back to any of them before you publish." />
      <div className="steps" role="tablist">
        {STEPS.map((s, i) => (
          <button key={s} role="tab" aria-selected={step === i} className={`step ${step === i ? "on" : ""} ${done(i) ? "done" : ""}`} disabled={isNew && i > 0} onClick={() => setStep(i)}>
            <b>{done(i) && step !== i ? <Check size={14} /> : i + 1}</b>{s}
          </button>
        ))}
      </div>
      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.3, ease: [0.2, 0.8, 0.2, 1] }}>
          {step === 0 && <ReadingStep a={a} meta={meta} onCreated={(na: any) => router.replace(`/teacher/build/${na.id}?step=1`)} onSaved={(na: any) => { setA(na); setStep(1); }} />}
          {step > 0 && !a && <Skeleton h={300} r={20} />}
          {step === 1 && a && <OutcomesStep a={a} onSaved={(na: any) => { setA(na); setStep(2); }} />}
          {step === 2 && a && <RubricStep a={a} onSaved={(na: any) => { setA(na); setStep(3); }} />}
          {step === 3 && a && <ReaderStep a={a} onSaved={(na: any) => { setA(na); setStep(4); }} />}
          {step === 4 && a && <PublishStep a={a} setA={setA} goTo={setStep} />}
        </motion.div>
      </AnimatePresence>
    </>
  );
}

function Nav({ back, children }: any) {
  return <div className="row" style={{ marginTop: 24 }}>{back && <Button variant="ghost" icon={ArrowLeft} onClick={back}>Back</Button>}<span className="spacer" />{children}</div>;
}

/* ---------------------------------------------------------------- reading */
function ReadingStep({ a, meta, onCreated, onSaved }: any) {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [f, setF] = useState({ title: a?.title ?? "", author: a?.author ?? "", text_type: a?.text_type ?? "short story", length_label: a?.length_label ?? "short-term", text: "" });
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const go = async () => {
    setErr(""); setBusy(true);
    try {
      if (a) {
        onSaved(await api(`/assignments/${a.id}/settings`, { method: "PUT", body: { title: f.title, text_type: f.text_type, length_label: f.length_label } }));
      } else {
        const fd = new FormData();
        Object.entries(f).forEach(([k, v]) => fd.append(k, v));
        if (file) fd.append("file", file);
        const cid = new URLSearchParams(location.search).get("class")!;
        const na = await api(`/classes/${cid}/assignments`, { form: fd });
        toast("Reading uploaded. Now write what students should show they learned.");
        onCreated(na);
      }
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="split">
      <Card className="stack" style={{ gap: 20 }}>
        <div className="grid g2">
          <Field label="Title"><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="The Tell-Tale Heart" /></Field>
          <Field label="Author"><input className="input" value={f.author} onChange={(e) => setF({ ...f, author: e.target.value })} placeholder="Edgar Allan Poe" /></Field>
        </div>
        <div className="grid g2">
          <Field label="Type of text" hint="Sets the reading guide students see."><select className="select" value={f.text_type} onChange={(e) => setF({ ...f, text_type: e.target.value })}>{(meta?.text_types ?? ["short story"]).map((t: string) => <option key={t}>{t}</option>)}</select></Field>
          <Field label="Length"><Seg value={f.length_label} onChange={(v) => setF({ ...f, length_label: v })} options={[{ value: "short-term", label: "Short-term" }, { value: "long-term", label: "Long-term" }]} /></Field>
        </div>
        {!a && (
          <>
            <div className={`dropzone ${over ? "over" : ""}`} role="button" tabIndex={0} onClick={() => fileRef.current?.click()} onKeyDown={(e) => e.key === "Enter" && fileRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); setFile(e.dataTransfer.files[0]); }}>
              <FileUp />
              <div style={{ fontWeight: 500 }}>{file ? file.name : "Drop a PDF here, or click to choose one"}</div>
              <div className="hint">{file ? `${(file.size / 1024 / 1024).toFixed(1)} MB` : "Text-based PDFs up to 20 MB. Scanned images can't be read."}</div>
              <input ref={fileRef} type="file" accept=".pdf,.txt" hidden onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </div>
            <div className="row faint" style={{ fontSize: 13 }}><span className="divider" style={{ flex: 1, margin: 0 }} />or paste the text<span className="divider" style={{ flex: 1, margin: 0 }} /></div>
            <textarea className="textarea" style={{ minHeight: 200, fontFamily: "var(--serif)", fontSize: 17 }} placeholder="Paste the reading. Blank lines separate paragraphs." value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} disabled={!!file} />
          </>
        )}
        {err && <div className="callout warn"><AlertTriangle />{err}</div>}
      </Card>
      <Card className="stack">
        <h3 className="serif" style={{ fontSize: 17 }}>What happens next</h3>
        <p className="muted" style={{ fontSize: 14 }}>Bookwyrm splits the reading into numbered paragraphs. Every question it asks a student points back to one of them, so the conversation stays grounded in the text.</p>
        <p className="muted" style={{ fontSize: 14 }}>Students never see your outcomes or rubric. They see the reading, your study terms and checkpoints, and a guide for this type of text.</p>
      </Card>
      <div style={{ gridColumn: "1 / -1" }}>
        <Nav><Button variant="primary" icon={ArrowRight} loading={busy} disabled={!f.title.trim() || (!a && !file && f.text.trim().length < 40)} onClick={go}>{a ? "Save and continue" : "Upload reading"}</Button></Nav>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- outcomes */
function OutcomeRow({ o, i, onChange, onRemove }: any) {
  const [chk, setChk] = useState<any>(null);
  useEffect(() => {
    if (!o.text.trim()) return setChk(null);
    const t = setTimeout(() => api("/outcomes/check", { body: { text: o.text, level: o.level || "Understand" } }).then(setChk).catch(() => {}), 350);
    return () => clearTimeout(t);
  }, [o.text, o.level]);
  const swap = (verb: string) => {
    const v = chk.vague?.[0];
    if (!v) return;
    onChange({ ...o, text: o.text.replace(new RegExp(`\\b${v}\\b`, "i"), verb) });
  };
  return (
    <motion.div layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} className="card pad stack" style={{ gap: 16 }}>
      <div className="row" style={{ alignItems: "flex-start" }}>
        <span className="serif" style={{ fontSize: 20, lineHeight: 1, width: 32, color: "var(--faint)" }}>{i + 1}</span>
        <div className="stack" style={{ flex: 1, gap: 12 }}>
          <textarea className="textarea" style={{ minHeight: 64 }} aria-label={`Outcome ${i + 1}`} placeholder="Students will analyze how the author builds suspense." value={o.text} onChange={(e) => onChange({ ...o, text: e.target.value })} />
          <div className="row wrap" style={{ gap: 6 }}>
            {BLOOM.map((b) => (
              <button key={b} className={`btn sm ${o.level === b ? "primary" : ""}`} onClick={() => onChange({ ...o, level: b })} aria-pressed={o.level === b}>{b}</button>
            ))}
            <span className="spacer" />
            <label className="row hint" style={{ gap: 8 }}>Weight
              <input className="input tnum" style={{ width: 72, height: 32 }} type="number" min={0.1} max={1} step={0.1} value={o.weight} onChange={(e) => onChange({ ...o, weight: parseFloat(e.target.value) || 0.1 })} />
            </label>
          </div>
          <AnimatePresence>
            {chk && !chk.ok && chk.vague?.length > 0 && (
              <motion.div className="callout" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
                <Lightbulb />
                <div className="stack-sm">
                  <span>&ldquo;{chk.vague[0]}&rdquo; is hard to observe in a conversation. Try a measurable verb for {o.level || "this level"}:</span>
                  <div className="row wrap" style={{ gap: 6 }}>{chk.suggestions.slice(0, 6).map((s: string) => <button key={s} className="btn sm" onClick={() => swap(s)}><Wand2 />{s}</button>)}</div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <Button variant="ghost" size="sm" icon={Trash2} aria-label={`Remove outcome ${i + 1}`} onClick={onRemove} />
      </div>
    </motion.div>
  );
}

function OutcomesStep({ a, onSaved }: any) {
  const [list, setList] = useState<any[]>(a.outcomes?.length ? a.outcomes.map((o: any) => ({ id: o.id, text: o.text, level: o.level, weight: o.weight })) : [{ text: "", level: "", weight: 1 }]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const total = list.reduce((s, o) => s + (o.weight || 0), 0);
  const save = async () => {
    setErr(""); setBusy(true);
    try { onSaved(await api(`/assignments/${a.id}/outcomes`, { method: "PUT", body: list })); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="split">
      <div className="stack">
        <AnimatePresence>{list.map((o, i) => <OutcomeRow key={o.id ?? `n${i}`} o={o} i={i} onChange={(n: any) => setList(list.map((x, j) => (j === i ? n : x)))} onRemove={() => setList(list.filter((_, j) => j !== i))} />)}</AnimatePresence>
        {list.length < 6 && <Button icon={Plus} onClick={() => setList([...list, { text: "", level: "", weight: 1 }])} style={{ alignSelf: "flex-start" }}>Add outcome</Button>}
        {err && <div className="callout warn"><AlertTriangle />{err}</div>}
      </div>
      <Card className="stack sticky">
        <h3 className="serif" style={{ fontSize: 17 }}>Outcomes</h3>
        <p className="muted" style={{ fontSize: 14 }}>One to six things a student should be able to show. Each needs a thinking level. Bookwyrm asks harder, evidence-based questions for Analyze, Evaluate and Create.</p>
        <div className="divider" style={{ margin: 0 }} />
        <div className="row"><span className="muted">Outcomes</span><span className="spacer" /><b className="tnum">{list.length} of 6</b></div>
        <div className="row"><span className="muted">Total weight</span><span className="spacer" /><b className="tnum">{total.toFixed(1)}</b></div>
        <p className="hint">Weights are normalized, so they don&rsquo;t need to add up to 1.</p>
        <p className="hint">Editing an outcome after students have results saves a new version. Old grades keep the version they were scored against.</p>
      </Card>
      <div style={{ gridColumn: "1 / -1" }}><Nav><Button variant="primary" icon={ArrowRight} loading={busy} onClick={save} disabled={!list.length}>Save outcomes</Button></Nav></div>
    </div>
  );
}

/* ----------------------------------------------------------------- rubric */
function RubricStep({ a, onSaved }: any) {
  const toast = useToast();
  const [cells, setCells] = useState<Record<string, string>>(() => {
    const c: Record<string, string> = {};
    a.outcomes.forEach((o: any) => [1, 2, 3, 4].forEach((l) => (c[`${o.id}:${l}`] = o.descriptors?.[l] ?? "")));
    return c;
  });
  const [busy, setBusy] = useState(false);
  const [tpl, setTpl] = useState(false);
  const [tplName, setTplName] = useState("");
  const { data: templates } = useLoad<any[]>("/templates");
  const save = async () => {
    setBusy(true);
    try {
      const body = Object.entries(cells).map(([k, text]) => { const [oid, l] = k.split(":"); return { outcome_id: parseInt(oid), level: parseInt(l), text }; });
      onSaved(await api(`/assignments/${a.id}/rubric`, { method: "PUT", body }));
    } finally { setBusy(false); }
  };
  const saveTpl = async () => {
    await save();
    await api(`/assignments/${a.id}/template`, { body: { name: tplName } });
    toast(`Saved "${tplName}" as a rubric template.`); setTpl(false);
  };
  const apply = async (tid: number) => {
    const na = await api(`/assignments/${a.id}/apply-template/${tid}`, { method: "POST" });
    toast("Template applied."); onSaved(na);
  };
  return (
    <div className="stack">
      <div className="row wrap">
        <p className="muted">Describe what each level looks like for each outcome. The Proficient column is required to publish.</p>
        <span className="spacer" />
        {templates?.length ? <select className="select" style={{ width: 220, height: 36 }} defaultValue="" onChange={(e) => e.target.value && apply(parseInt(e.target.value))}><option value="">Apply a template</option>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select> : null}
        <Button size="sm" icon={BookMarked} onClick={() => setTpl(true)}>Save as template</Button>
      </div>
      <Card pad={false}>
        <div className="table-wrap">
          <table className="t" style={{ tableLayout: "fixed", minWidth: 980 }}>
            <thead><tr><th style={{ width: 220 }}>Outcome</th>{LEVEL_NAMES.map((n, i) => <th key={n} style={{ color: `var(--l${i + 1})` }}>{n}{i === 2 && " (required)"}</th>)}</tr></thead>
            <tbody>
              {a.outcomes.map((o: any) => (
                <tr key={o.id}>
                  <td style={{ verticalAlign: "top" }}><div style={{ fontSize: 14 }}>{o.text}</div><Badge tone="ember">{o.level}</Badge></td>
                  {[1, 2, 3, 4].map((l) => (
                    <td key={l} style={{ verticalAlign: "top" }}>
                      <textarea className="textarea" aria-label={`${LEVEL_NAMES[l - 1]} for ${o.text}`} style={{ minHeight: 110, fontSize: 13, borderColor: l === 3 && !cells[`${o.id}:${l}`].trim() ? "var(--rose)" : undefined }}
                        value={cells[`${o.id}:${l}`]} onChange={(e) => setCells({ ...cells, [`${o.id}:${l}`]: e.target.value })} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Nav><Button variant="primary" icon={ArrowRight} loading={busy} onClick={save}>Save rubric</Button></Nav>
      <Modal open={tpl} onClose={() => setTpl(false)} title="Save as template" sub="Reuse these outcomes and descriptors on another reading."
        footer={<><Button variant="ghost" onClick={() => setTpl(false)}>Cancel</Button><Button variant="primary" icon={Save} disabled={!tplName.trim()} onClick={saveTpl}>Save template</Button></>}>
        <Field label="Template name"><input className="input" autoFocus value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="Unreliable narrator unit" /></Field>
      </Modal>
    </div>
  );
}

/* ----------------------------------------------------------------- reader */
function ReaderStep({ a, onSaved }: any) {
  const [terms, setTerms] = useState<any[]>(a.terms?.length ? a.terms : [{ term: "", definition: "" }]);
  const [cps, setCps] = useState<any[]>(a.checkpoints?.length ? a.checkpoints : [{ prompt: "", required: true }]);
  const { data: guide } = useLoad<any>(`/guides/${encodeURIComponent(a.text_type)}`);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { onSaved(await api(`/assignments/${a.id}/reader`, { method: "PUT", body: { terms: terms.filter((t) => t.term.trim()), checkpoints: cps.filter((c) => c.prompt.trim()) } })); } finally { setBusy(false); }
  };
  return (
    <div className="split">
      <div className="stack" style={{ gap: 24 }}>
        <Card className="stack">
          <div className="row"><h3 className="serif" style={{ fontSize: 18 }}>Study terms</h3><span className="spacer" /><Button size="sm" icon={Plus} onClick={() => setTerms([...terms, { term: "", definition: "" }])}>Add term</Button></div>
          {terms.map((t, i) => (
            <div key={i} className="row">
              <input className="input" style={{ width: 200 }} placeholder="Term" aria-label="Term" value={t.term} onChange={(e) => setTerms(terms.map((x, j) => (j === i ? { ...x, term: e.target.value } : x)))} />
              <input className="input" placeholder="Student-friendly definition" aria-label="Definition" value={t.definition} onChange={(e) => setTerms(terms.map((x, j) => (j === i ? { ...x, definition: e.target.value } : x)))} />
              <Button variant="ghost" size="sm" icon={X} aria-label="Remove term" onClick={() => setTerms(terms.filter((_, j) => j !== i))} />
            </div>
          ))}
        </Card>
        <Card className="stack">
          <div className="row"><h3 className="serif" style={{ fontSize: 18 }}>Checkpoints</h3><span className="spacer" /><Button size="sm" icon={Plus} onClick={() => setCps([...cps, { prompt: "", required: true }])}>Add checkpoint</Button></div>
          <p className="hint">Students tick these off while reading. The review can&rsquo;t start until every required checkpoint is done.</p>
          {cps.map((c, i) => (
            <div key={i} className="row">
              <input className="input" placeholder="Find two places where the pace speeds up." aria-label="Checkpoint" value={c.prompt} onChange={(e) => setCps(cps.map((x, j) => (j === i ? { ...x, prompt: e.target.value } : x)))} />
              <label className="row hint" style={{ gap: 8, whiteSpace: "nowrap" }}>Required <Switch label="Required" checked={c.required} onChange={(v) => setCps(cps.map((x, j) => (j === i ? { ...x, required: v } : x)))} /></label>
              <Button variant="ghost" size="sm" icon={X} aria-label="Remove checkpoint" onClick={() => setCps(cps.filter((_, j) => j !== i))} />
            </div>
          ))}
        </Card>
      </div>
      <Card className="stack sticky">
        <h3 className="serif" style={{ fontSize: 17 }}>Reading guide for a {a.text_type}</h3>
        <p className="hint">Shown to students automatically.</p>
        {guide && ["before", "during", "after"].map((k) => (
          <div key={k} className="stack-sm">
            <span className="label" style={{ textTransform: "capitalize" }}>{k} reading</span>
            <div className="row" style={{ alignItems: "flex-start", fontSize: 14 }}><Checkbox checked={false} /><span className="muted">{guide[k]}</span></div>
          </div>
        ))}
      </Card>
      <div style={{ gridColumn: "1 / -1" }}><Nav><Button variant="primary" icon={ArrowRight} loading={busy} onClick={save}>Save reader</Button></Nav></div>
    </div>
  );
}

/* ---------------------------------------------------------------- publish */
function PublishStep({ a, setA, goTo }: any) {
  const toast = useToast();
  const router = useRouter();
  const local = (d?: string) => (d ? new Date(d.endsWith("Z") ? d : d + "Z").toISOString().slice(0, 16) : "");
  const [f, setF] = useState({ mode: a.mode, time_limit_min: a.time_limit_min, attempts_allowed: a.attempts_allowed, due_at: local(a.due_at), release_at: local(a.release_at) });
  const [missing, setMissing] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const publish = async () => {
    setBusy(true); setMissing([]);
    try {
      await api(`/assignments/${a.id}/settings`, { method: "PUT", body: { ...f, due_at: f.due_at ? new Date(f.due_at).toISOString() : null, release_at: f.release_at ? new Date(f.release_at).toISOString() : null } });
      const na = await api(`/assignments/${a.id}/publish`, { method: "POST" });
      setA(na); toast(`${a.title} is published. Students can start reading.`);
      router.push(`/teacher/assignments/${a.id}`);
    } catch (e: any) {
      if (e.data?.detail?.missing) setMissing(e.data.detail.missing); else toast(e.message, "err");
    } finally { setBusy(false); }
  };
  return (
    <div className="split">
      <Card className="stack" style={{ gap: 24 }}>
        <Field label="Review type" hint={f.mode === "summative" ? "Counts toward the grade. You approve every grade before the student sees it. One attempt by default." : "Practice. Feedback goes to the student right away and never counts toward the grade."}>
          <Seg value={f.mode} onChange={(v) => setF({ ...f, mode: v, attempts_allowed: v === "summative" ? 1 : 0 })} options={[{ value: "formative", label: "Practice (formative)" }, { value: "summative", label: "Graded (summative)" }]} />
        </Field>
        <Field label={`Time limit: ${f.time_limit_min} minutes`} hint="Students with extended time get more automatically.">
          <input type="range" min={5} max={30} value={f.time_limit_min} onChange={(e) => setF({ ...f, time_limit_min: parseInt(e.target.value) })} style={{ accentColor: "#d1424b" }} />
        </Field>
        <div className="grid g3">
          <Field label="Attempts" hint="0 means unlimited."><input className="input tnum" type="number" min={0} max={10} value={f.attempts_allowed} onChange={(e) => setF({ ...f, attempts_allowed: parseInt(e.target.value) || 0 })} /></Field>
          <Field label="Opens"><input className="input" type="datetime-local" value={f.release_at} onChange={(e) => setF({ ...f, release_at: e.target.value })} /></Field>
          <Field label="Due"><input className="input" type="datetime-local" value={f.due_at} onChange={(e) => setF({ ...f, due_at: e.target.value })} /></Field>
        </div>
        <AnimatePresence>
          {missing.length > 0 && (
            <motion.div className="callout warn" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <AlertTriangle />
              <div className="stack-sm">
                <b>Every outcome needs a Proficient descriptor before you can publish.</b>
                {missing.map((m) => <span key={m}>{m}</span>)}
                <div><Button size="sm" onClick={() => goTo(2)}>Open the rubric</Button></div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </Card>
      <Card className="stack sticky">
        <h3 className="serif" style={{ fontSize: 17 }}>Checklist</h3>
        {[["Reading uploaded", a.passage_count > 0, 0], ["Outcomes written", a.outcomes?.length > 0, 1], ["Proficient descriptors", a.outcomes?.every((o: any) => o.descriptors?.["3"]?.trim()), 2], ["Checkpoints set", a.checkpoints?.length > 0, 3]].map(([l, ok, s]: any) => (
          <button key={l} className="row btn ghost" style={{ justifyContent: "flex-start", height: 36, padding: 0 }} onClick={() => goTo(s)}><Checkbox checked={!!ok} /><span>{l}</span></button>
        ))}
        <div className="divider" style={{ margin: 0 }} />
        <Button variant="primary" size="lg" icon={Rocket} loading={busy} onClick={publish}>{a.published ? "Save and stay published" : "Publish assignment"}</Button>
      </Card>
    </div>
  );
}
