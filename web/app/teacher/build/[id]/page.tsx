"use client";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, ArrowLeft, ArrowRight, BookMarked, BookOpen, Check, ClipboardPaste, FileUp, Filter, Info, Library, Lightbulb, Plus, Rocket, Save, Search, Sparkles, Trash2, Wand2, X } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/hooks";
import { useCrumbs } from "@/components/shell";
import { Badge, Button, Card, Checkbox, Field, Modal, MultiSelect, PageHead, Seg, Skeleton, Switch, useToast } from "@/components/ui";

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
      <PageHead title={isNew ? "New assignment" : a?.title ?? "…"} sub="Five short steps: the reading, outcomes, rubric, reader and publish. The AI can draft any of them, and you can come back to any step before you publish." />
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
          {step === 1 && a && <OutcomesStep key={(a.outcomes ?? []).map((o: any) => o.id).join("-")} a={a} onSaved={(na: any) => { setA(na); setStep(2); }} onReplaced={(na: any) => setA(na)} />}
          {step === 2 && a && <RubricStep a={a} onSaved={(na: any) => { setA(na); setStep(3); }} />}
          {step === 3 && a && <ReaderStep a={a} onSaved={(na: any) => { setA(na); setStep(4); }} />}
          {step === 4 && a && <PublishStep a={a} setA={setA} goTo={setStep} />}
        </motion.div>
      </AnimatePresence>
    </>
  );
}

function Nav({ back, children }: any) {
  return <div className="row wrap" style={{ marginTop: 24 }}>{back && <Button variant="ghost" icon={ArrowLeft} onClick={back}>Back</Button>}<span className="spacer" />{children}</div>;
}

/* ---------------------------------------------------------------- shared */
// One line per Bloom level, shown under the level picker so a teacher knows what each level asks of a student.
const BLOOM_HELP: Record<string, string> = {
  Remember: "Recall facts from the text: who, what, where. Verbs: identify, list, recall, define.",
  Understand: "Explain ideas in their own words. Verbs: explain, summarize, interpret, describe.",
  Apply: "Use an idea from the text in a new situation. Verbs: apply, use, illustrate, relate.",
  Analyze: "Take the text apart: how and why it works. Verbs: analyze, compare, contrast, examine.",
  Evaluate: "Make and defend a judgement with evidence. Verbs: evaluate, justify, argue, critique.",
  Create: "Make something new from the text. Verbs: compose, design, propose, construct.",
};

function StepIntro({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="callout step-intro">
      <Info />
      <div className="stack-sm"><b style={{ color: "var(--text)" }}>{title}</b><div>{children}</div></div>
    </div>
  );
}

/** Asks the AI to write or finish one field. The teacher's words are kept where they are sound. */
function useAiComplete(aid: string) {
  const toast = useToast();
  return async (body: any): Promise<any | null> => {
    try { return await api(`/assignments/${aid}/ai/complete`, { body }); }
    catch (e: any) { toast(e.message, "err"); return null; }
  };
}

function AiButton({ onClick, label = "Complete with AI", busy, compact = false }: any) {
  return (
    <button type="button" className={`btn sm ai-btn ${compact ? "icon-only" : ""}`} onClick={onClick} disabled={busy} aria-label={compact ? label : undefined} title={compact ? label : undefined}>
      {busy ? <span className="spin" /> : <Sparkles />}{!compact && label}
    </button>
  );
}

/* ---------------------------------------------------------------- reading */
const POPULAR = ["Edgar Allan Poe", "Shakespeare", "Frederick Douglass", "Jane Austen", "Mark Twain", "Mary Shelley", "Federalist Papers", "Charles Dickens"];

const MAX_GENRES = 8;

function LibraryPicker({ onPick }: { onPick: (book: any, text: string, part: string) => void }) {
  const [q, setQ] = useState("");
  const [res, setRes] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [book, setBook] = useState<any>(null);
  const [loading, setLoading] = useState<number | null>(null);
  const [part, setPart] = useState("all");
  const [shelves, setShelves] = useState<{ id: string; label: string; group: string }[]>([]);
  // what the list shows: the searched words (or none) within the chosen genres (or the whole library)
  const [query, setQuery] = useState("");
  const [genres, setGenres] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [tries, setTries] = useState(0); // pressing Search again with the same words still runs it, so a failed search can be retried

  const load = async (words: string, picked: string[], pg = 1) => {
    const topics = picked.map((t) => `&topic=${encodeURIComponent(t)}`).join("");
    const path = words ? `/library/search?q=${encodeURIComponent(words)}&page=${pg}${topics}` : `/library/browse?page=${pg}${topics || "&topic=popular"}`;
    pg === 1 ? setBusy(true) : setMore(true);
    setErr(""); setBook(null);
    try {
      const r: any = await api(path);
      setPage(pg);
      setRes((prev: any) => pg === 1 || !prev ? r : { ...r, results: [...prev.results, ...r.results.filter((b: any) => !prev.results.some((p: any) => p.id === b.id))] });
    } catch (e: any) {
      setErr(e.message);
      if (pg === 1) setRes(null); // don't leave the old list under a heading for words that failed
    } finally { setBusy(false); setMore(false); }
  };
  useEffect(() => { api<any[]>("/library/topics").then((t) => setShelves(t.filter((x) => x.id !== "popular"))).catch(() => {}); }, []);
  useEffect(() => { load(query, genres); }, [query, genres, tries]); // eslint-disable-line react-hooks/exhaustive-deps
  const search = (term = q) => {
    if (term.trim().length < 2) return;
    setQ(term); setQuery(term.trim()); setTries((n) => n + 1);
  };
  const clearSearch = () => { setQ(""); setQuery(""); };
  const label = (id: string) => shelves.find((x) => x.id === id)?.label ?? id;
  const names = genres.length <= 2 ? genres.map(label).join(" and ") : `${genres.length} genres`;
  const heading = query ? `Results for \u201c${query}\u201d${genres.length ? ` in ${names}` : ""}` : `${genres.length ? names : "Most popular"}, most read first`;
  const open = async (id: number) => {
    setLoading(id); setErr("");
    try { const b = await api(`/library/books/${id}`); setBook(b); setPart("all"); onPick(b, b.text, "all"); } catch (e: any) { setErr(e.message); } finally { setLoading(null); }
  };
  const choosePart = (v: string) => {
    setPart(v);
    if (v === "all") return onPick(book, book.text, "all");
    const c = book.chapters[parseInt(v)];
    onPick(book, book.text.slice(c.start, c.end), c.title);
  };

  return (
    <div className="stack">
      <p className="hint">Project Gutenberg has more than 70,000 books that are free to use because they are in the public domain in the United States. Search by title or author, pick genres, or both.</p>
      <form className="lib-bar" onSubmit={(e) => { e.preventDefault(); search(); }}>
        <input className="input" aria-label="Search the free library" placeholder="The Tell-Tale Heart, Frederick Douglass, Hamlet…" value={q}
          onChange={(e) => { setQ(e.target.value); if (!e.target.value.trim() && query) setQuery(""); }} />
        {shelves.length > 0 && (
          <MultiSelect label="Genres" icon={Filter} searchable max={MAX_GENRES} placeholder="Find a genre or topic" value={genres} onChange={setGenres}
            options={shelves.map((x) => ({ value: x.id, label: x.label, group: x.group }))} />
        )}
        <Button type="submit" icon={Search} loading={busy && !!q.trim()} disabled={q.trim().length < 2}>Search</Button>
      </form>
      {(query || genres.length > 0) ? (
        <div className="gb-chips" aria-label="Active filters">
          {query && <span className="gb-chip">&ldquo;{query}&rdquo;<button type="button" aria-label="Clear search" onClick={clearSearch}><X /></button></span>}
          {genres.map((g) => <span key={g} className="gb-chip">{label(g)}<button type="button" aria-label={`Remove genre: ${label(g)}`} onClick={() => setGenres(genres.filter((x) => x !== g))}><X /></button></span>)}
          <button type="button" className="linkish" onClick={() => { clearSearch(); setGenres([]); }}>Clear all</button>
        </div>
      ) : (
        <div className="row wrap" style={{ gap: 8 }}><span className="hint">Often taught:</span>{POPULAR.map((p) => <button key={p} type="button" className="btn sm ghost" onClick={() => search(p)}>{p}</button>)}</div>
      )}
      {err && <div className="callout warn"><AlertTriangle />{err}</div>}
      {book && (
        <div className="callout">
          <Library />
          <div className="stack-sm" style={{ flex: 1 }}>
            <span><b style={{ color: "var(--text)" }}>{book.title}</b>{book.author && <> by {book.author}</>}, {book.words.toLocaleString()} words.</span>
            {book.chapters.length > 0 && (
              <label className="row hint" style={{ gap: 8 }}>Assign
                <select className="select" style={{ height: 32, maxWidth: 360 }} value={part} onChange={(e) => choosePart(e.target.value)}>
                  <option value="all">The whole book</option>
                  {book.chapters.map((c: any, i: number) => <option key={i} value={i}>{c.title} ({c.words.toLocaleString()} words)</option>)}
                </select>
              </label>
            )}
            <span className="hint">The text is filled in below. You can trim it before you save.</span>
            <div><button type="button" className="btn sm ghost" onClick={() => setBook(null)}><ArrowLeft />Back to results</button></div>
          </div>
        </div>
      )}
      {busy && !book && <Skeleton h={220} />}
      {res && !book && !busy && (
        <div className="lib-list" aria-live="polite">
          <div className="label lib-head">{heading}</div>
          {res.results.length === 0 && <p className="muted lib-more">{query ? <>No free books matched. Try the author&rsquo;s last name, a shorter title or fewer genres.</> : "Nothing in these genres right now. Try another genre or search instead."}</p>}
          {res.results.map((b: any) => (
            <div key={b.id} className="lib-item">
              <div style={{ minWidth: 0 }}>
                <div className="lib-title">{b.title}</div>
                <div className="hint">{b.author || "Unknown author"}{b.subjects?.[0] ? ` · ${b.subjects[0]}` : ""}{b.downloads ? ` · ${b.downloads.toLocaleString()} downloads`: ""}</div>
              </div>
              <Button size="sm" icon={BookOpen} loading={loading === b.id} onClick={() => open(b.id)}>Use this text</Button>
            </div>
          ))}
          {res.has_more && <div className="lib-more"><Button size="sm" loading={more} onClick={() => load(query, genres, page + 1)}>Show more books</Button></div>}
        </div>
      )}
    </div>
  );
}

function ReadingStep({ a, meta, onCreated, onSaved }: any) {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [f, setF] = useState({ title: a?.title ?? "", author: a?.author ?? "", text_type: a?.text_type ?? "short story", length_label: a?.length_label ?? "short-term", text: "" });
  const [source, setSource] = useState("paste");
  const [file, setFile] = useState<File | null>(null);
  const [from, setFrom] = useState("");
  const [over, setOver] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [ai, setAi] = useState({ on: true, goals: "", count: 3 });

  const wordsIn = f.text.trim() ? f.text.trim().split(/\s+/).length : 0;
  const hasReading = !!a || (source === "file" ? !!file : f.text.trim().length >= 40);
  const why = !f.title.trim() ? "Add a title to continue." : !hasReading ? (source === "file" ? "Choose a file to continue." : source === "library" ? "Pick a book from the library to continue." : "Paste at least a few sentences of the reading to continue.") : "";

  const pick = (book: any, text: string, part: string) => {
    setF((x) => ({ ...x, text, title: part === "all" ? book.title : `${book.title}: ${part}`, author: book.author || x.author,
      text_type: part === "all" ? (book.words > 40000 ? "novel" : x.text_type) : "chapter", length_label: text.split(/\s+/).length > 8000 ? "long-term" : "short-term" }));
    setFrom(`${book.title} (Project Gutenberg)`);
  };

  const go = async () => {
    setErr(""); setBusy(true);
    try {
      if (a) {
        onSaved(await api(`/assignments/${a.id}/settings`, { method: "PUT", body: { title: f.title, text_type: f.text_type, length_label: f.length_label } }));
        return;
      }
      const cid = new URLSearchParams(location.search).get("class")!;
      let na: any;
      if (source === "file" && file) {
        const fd = new FormData();
        (["title", "author", "text_type", "length_label"] as const).forEach((k) => fd.append(k, f[k]));
        fd.append("file", file);
        na = await api(`/classes/${cid}/assignments`, { form: fd });
      } else {
        na = await api(`/classes/${cid}/assignments/text`, { body: f });
      }
      if (ai.on) {
        try {
          await api(`/assignments/${na.id}/ai/draft`, { body: { goals: ai.goals, outcome_count: ai.count, apply: true } });
          toast("Reading saved. The AI drafted the outcomes, rubric and reader. Check each step and change anything.");
        } catch (e: any) { toast(`Reading saved. ${e.message}`, "err"); }
      } else {
        toast("Reading saved. Now write what students should show they learned.");
      }
      onCreated(na);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="split">
      <div className="stack" style={{ gap: 24 }}>
        <Card className="stack" style={{ gap: 20 }}>
          <div className="grid g2">
            <Field label="Title" hint="Students see this."><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="The Tell-Tale Heart" /></Field>
            <Field label="Author"><input className="input" value={f.author} onChange={(e) => setF({ ...f, author: e.target.value })} placeholder="Edgar Allan Poe" /></Field>
          </div>
          <div className="grid g2">
            <Field label="Type of text" hint="Picks the reading guide students see before, during and after reading."><select className="select" value={f.text_type} onChange={(e) => setF({ ...f, text_type: e.target.value })}>{(meta?.text_types ?? ["short story"]).map((t: string) => <option key={t}>{t}</option>)}</select></Field>
            <Field label="Length" hint="Short-term is read in one sitting. Long-term spans several days."><Seg label="Length" value={f.length_label} onChange={(v) => setF({ ...f, length_label: v })} options={[{ value: "short-term", label: "Short-term" }, { value: "long-term", label: "Long-term" }]} /></Field>
          </div>
        </Card>
        {!a && (
          <Card className="stack" style={{ gap: 16 }}>
            <div className="row wrap"><h3 className="serif" style={{ fontSize: 18 }}>The reading</h3><span className="spacer" />
              <Seg label="Where the reading comes from" value={source} onChange={(v) => { setSource(v); setErr(""); }} options={[{ value: "paste", label: "Paste text", icon: <ClipboardPaste size={14} /> }, { value: "file", label: "Upload a file", icon: <FileUp size={14} /> }, { value: "library", label: "Free library", icon: <Library size={14} /> }]} />
            </div>
            {source === "library" && <LibraryPicker onPick={pick} />}
            {source === "file" ? (
              <div className={`dropzone ${over ? "over" : ""}`} role="button" tabIndex={0} onClick={() => fileRef.current?.click()} onKeyDown={(e) => e.key === "Enter" && fileRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); setFile(e.dataTransfer.files[0]); }}>
                <FileUp />
                <div style={{ fontWeight: 500 }}>{file ? file.name : "Drop a file here, or click to choose one"}</div>
                <div className="hint">{file ? `${(file.size / 1024 / 1024).toFixed(1)} MB` : "PDF, Word (.docx) or plain text, up to 20 MB. Scanned pages without a text layer can't be read."}</div>
                {file && <div style={{ marginTop: 8 }}><button type="button" className="btn sm ghost" onClick={(e) => { e.stopPropagation(); setFile(null); }}><X />Remove file</button></div>}
                <input ref={fileRef} type="file" accept=".pdf,.docx,.txt" hidden onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </div>
            ) : (source === "paste" || f.text) && (
              <div className="stack-sm">
                {from && source === "library" && <span className="hint">From {from}. Edit or trim the text if you only want part of it.</span>}
                <textarea className="textarea" aria-label="Reading text" style={{ minHeight: source === "library" ? 180 : 260, fontFamily: "var(--serif)", fontSize: 16 }}
                  placeholder="Paste the reading here, from a website, a Word document or a PDF. Leave a blank line between paragraphs so Bookwyrm can number them."
                  value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} />
                <div className="row hint"><span className="tnum">{wordsIn.toLocaleString()} words</span><span className="spacer" />{f.text && <button type="button" className="btn sm ghost" onClick={() => { setF({ ...f, text: "" }); setFrom(""); }}>Clear</button>}</div>
              </div>
            )}
          </Card>
        )}
        {!a && (
          <Card className="stack" style={{ gap: 16 }}>
            <div className="row" style={{ alignItems: "flex-start" }}>
              <div className="stack-sm" style={{ flex: 1 }}>
                <h3 className="serif" style={{ fontSize: 18 }}>Let AI draft the rest</h3>
                <p className="hint">After the reading is saved, the AI writes learning outcomes with Bloom&rsquo;s verbs, a four-level rubric, study terms and checkpoints from the text. Nothing is published: you check and change every step.</p>
              </div>
              <Switch label="Let AI draft the rest" checked={ai.on} onChange={(v) => setAi({ ...ai, on: v })} />
            </div>
            {ai.on && (
              <div className="grid g2">
                <Field label="What should students get out of this reading? (optional)" hint="For example: how Poe builds suspense, and whether the narrator can be trusted.">
                  <textarea className="textarea" style={{ minHeight: 72 }} value={ai.goals} onChange={(e) => setAi({ ...ai, goals: e.target.value })} />
                </Field>
                <Field label="Number of outcomes" hint="Three works well for a ten-minute review."><select className="select" value={ai.count} onChange={(e) => setAi({ ...ai, count: parseInt(e.target.value) })}>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}</select></Field>
              </div>
            )}
          </Card>
        )}
        {err && <div className="callout warn"><AlertTriangle />{err}</div>}
      </div>
      <Card className="stack sticky">
        <h3 className="serif" style={{ fontSize: 17 }}>Step 1: the reading</h3>
        <p className="muted" style={{ fontSize: 14 }}>Add the text students will read. Paste it, upload a PDF or Word file, or pick a free book from Project Gutenberg.</p>
        <p className="muted" style={{ fontSize: 14 }}>Bookwyrm splits the reading into numbered paragraphs. Every question the AI asks a student points back to one of them, so the conversation stays grounded in the text.</p>
        <p className="muted" style={{ fontSize: 14 }}>Students never see your outcomes or rubric. They see the reading, your study terms and checkpoints, and a guide for this type of text.</p>
      </Card>
      <div style={{ gridColumn: "1 / -1" }}>
        <Nav>{why && <span className="hint">{why}</span>}<Button variant="primary" icon={ArrowRight} loading={busy} disabled={!!why} onClick={go}>{a ? "Save and continue" : ai.on ? "Save reading and draft with AI" : "Save reading and continue"}</Button></Nav>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- outcomes */
function OutcomeRow({ aid, o, i, onChange, onRemove }: any) {
  const [chk, setChk] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const complete = useAiComplete(aid);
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
  const ai = async () => {
    setBusy(true);
    const r = await complete({ field: "outcome", draft: o.text, level: o.level || null });
    if (r) onChange({ ...o, text: r.text, level: r.level || o.level });
    setBusy(false);
  };
  return (
    <motion.div layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} className="card pad stack" style={{ gap: 16 }}>
      <div className="row outcome-row" style={{ alignItems: "flex-start" }}>
        <span className="serif outcome-num" style={{ fontSize: 20, lineHeight: 1, width: 32, color: "var(--faint)" }}>{i + 1}</span>
        <div className="stack outcome-body" style={{ flex: 1, gap: 12 }}>
          <textarea className="textarea" style={{ minHeight: 64 }} aria-label={`Outcome ${i + 1}`} placeholder="Students will analyze how the author builds suspense." value={o.text} onChange={(e) => onChange({ ...o, text: e.target.value })} />
          <div className="row wrap" style={{ gap: 8 }}>
            <AiButton busy={busy} onClick={ai} label={o.text.trim() ? "Complete with AI" : "Write with AI"} />
            <span className="hint">{o.text.trim() ? "Finishes what you wrote and makes it measurable." : "Writes an outcome for the level you pick."}</span>
          </div>
          <div className="stack-sm">
            <span className="label">Thinking level (Bloom&rsquo;s taxonomy)</span>
            <div className="row wrap" style={{ gap: 6 }}>
              {BLOOM.map((b) => (
                <button key={b} className={`btn sm ${o.level === b ? "primary" : ""}`} onClick={() => onChange({ ...o, level: b })} aria-pressed={o.level === b}>{b}</button>
              ))}
              <span className="spacer" />
              <label className="row hint" style={{ gap: 8 }} title="How much this outcome counts toward the grade, compared with the others.">Weight
                <input className="input tnum" style={{ width: 72, height: 32 }} type="number" min={0.1} max={1} step={0.1} value={o.weight} onChange={(e) => onChange({ ...o, weight: parseFloat(e.target.value) || 0.1 })} />
              </label>
            </div>
            <span className="hint">{o.level ? BLOOM_HELP[o.level] : "Pick the kind of thinking this outcome asks for. Lower levels check recall; higher levels ask for reasons and evidence."}</span>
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

function OutcomesStep({ a, onSaved, onReplaced }: any) {
  const toast = useToast();
  const [list, setList] = useState<any[]>(a.outcomes?.length ? a.outcomes.map((o: any) => ({ id: o.id, text: o.text, level: o.level, weight: o.weight })) : [{ text: "", level: "", weight: 1 }]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [drafting, setDrafting] = useState<"" | "outcomes" | "all">("");
  const [goals, setGoals] = useState("");
  const [gen, setGen] = useState(0);
  const total = list.reduce((s, o) => s + (o.weight || 0), 0);
  const save = async () => {
    setErr(""); setBusy(true);
    try { onSaved(await api(`/assignments/${a.id}/outcomes`, { method: "PUT", body: list })); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const draft = async (all: boolean) => {
    setDrafting(all ? "all" : "outcomes"); setErr("");
    try {
      const r = await api(`/assignments/${a.id}/ai/draft`, { body: { goals, outcome_count: Math.max(list.filter((o) => o.text.trim()).length, 3), apply: all } });
      if (all) { toast("The AI drafted the outcomes, rubric, study terms and checkpoints. Check each step."); onReplaced(r.assignment); }
      else { setList(r.draft.outcomes.map((o: any) => ({ text: o.text, level: o.level, weight: 1 }))); setGen(gen + 1); toast("Draft outcomes added. Edit them, then save."); }
    } catch (e: any) { setErr(e.message); } finally { setDrafting(""); }
  };
  return (
    <div className="split">
      <div className="stack">
        <StepIntro title="Step 2: what students should show">
          A learning outcome is one thing a student should be able to show in the conversation, such as &ldquo;Students will analyze how Poe uses repetition to build suspense.&rdquo; Start with &ldquo;Students will&rdquo;, use one measurable verb, and name something specific in this text. The AI uses the outcomes to choose its questions and to suggest a level for each one.
        </StepIntro>
        <Card className="stack" style={{ gap: 12 }}>
          <div className="row"><Sparkles size={18} style={{ color: "var(--accent)" }} /><h3 className="serif" style={{ fontSize: 17 }}>Draft with AI</h3></div>
          <p className="hint">The AI reads the text and writes outcomes with Bloom&rsquo;s verbs. Tell it what you care about, or leave it blank.</p>
          <input className="input" aria-label="What should students get out of this reading?" placeholder="Optional: what should students get out of this reading?" value={goals} onChange={(e) => setGoals(e.target.value)} />
          <div className="row wrap" style={{ gap: 8 }}>
            <Button size="sm" icon={Sparkles} loading={drafting === "outcomes"} disabled={!!drafting} onClick={() => draft(false)}>Draft outcomes</Button>
            <Button size="sm" icon={Wand2} loading={drafting === "all"} disabled={!!drafting} onClick={() => draft(true)}>Draft the whole assignment</Button>
          </div>
          <p className="hint">&ldquo;Draft the whole assignment&rdquo; also fills the rubric, study terms and checkpoints, and replaces what is there now.</p>
        </Card>
        <AnimatePresence>{list.map((o, i) => <OutcomeRow key={o.id ?? `n${gen}-${i}`} aid={a.id} o={o} i={i} onChange={(n: any) => setList(list.map((x, j) => (j === i ? n : x)))} onRemove={() => setList(list.filter((_, j) => j !== i))} />)}</AnimatePresence>
        {list.length < 6 && <Button icon={Plus} onClick={() => setList([...list, { text: "", level: "", weight: 1 }])} style={{ alignSelf: "flex-start" }}>Add outcome</Button>}
        {err && <div className="callout warn"><AlertTriangle />{err}</div>}
      </div>
      <Card className="stack sticky">
        <h3 className="serif" style={{ fontSize: 17 }}>Outcomes</h3>
        <p className="muted" style={{ fontSize: 14 }}>One to six things a student should be able to show. Each needs a thinking level. Bookwyrm asks harder, evidence-based questions for Analyze, Evaluate and Create.</p>
        <div className="divider" style={{ margin: 0 }} />
        <div className="row"><span className="muted">Outcomes</span><span className="spacer" /><b className="tnum">{list.length} of 6</b></div>
        <div className="row"><span className="muted">Total weight</span><span className="spacer" /><b className="tnum">{total.toFixed(1)}</b></div>
        <p className="hint">Weight is how much an outcome counts toward the grade compared with the others. Weights are normalized, so they don&rsquo;t need to add up to 1.</p>
        <p className="hint">Editing an outcome after students have results saves a new version. Old grades keep the version they were scored against.</p>
      </Card>
      <div style={{ gridColumn: "1 / -1" }}><Nav><Button variant="primary" icon={ArrowRight} loading={busy} onClick={save} disabled={!list.length}>Save outcomes</Button></Nav></div>
    </div>
  );
}

/* ----------------------------------------------------------------- rubric */
function RubricStep({ a, onSaved }: any) {
  const toast = useToast();
  const complete = useAiComplete(a.id);
  const [aiCell, setAiCell] = useState("");
  const [filling, setFilling] = useState(false);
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
  const fillCell = async (o: any, l: number) => {
    const key = `${o.id}:${l}`;
    setAiCell(key);
    const r = await complete({ field: "descriptor", draft: cells[key], outcome: o.text, level: o.level, rubric_level: l });
    if (r) setCells((c) => ({ ...c, [key]: r.text }));
    setAiCell("");
  };
  const fillEmpty = async () => {
    setFilling(true);
    for (const o of a.outcomes) for (const l of [1, 2, 3, 4]) if (!cells[`${o.id}:${l}`]?.trim()) await fillCell(o, l);
    setFilling(false);
    toast("Empty cells filled. Read them over before you save.");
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
      <StepIntro title="Step 3: what each level looks like">
        For each outcome, describe what a student&rsquo;s answers look like at each of the four levels. The AI compares the conversation with these descriptions to suggest a level, and you approve it. Proficient means the student meets the outcome with specific details from the text; Advanced goes further. Bookwyrm pre-fills each row from the outcome, so edit rather than start from blank.
      </StepIntro>
      <div className="row wrap">
        <p className="muted">The Proficient column is required to publish.</p>
        <span className="spacer" />
        {Object.values(cells).some((v) => !v.trim()) && <Button size="sm" icon={Sparkles} loading={filling} onClick={fillEmpty}>Fill empty cells with AI</Button>}
        {templates?.length ? <select className="select" style={{ width: 220, height: 36 }} defaultValue="" onChange={(e) => e.target.value && apply(parseInt(e.target.value))}><option value="">Apply a template</option>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select> : null}
        <Button size="sm" icon={BookMarked} onClick={() => setTpl(true)}>Save as template</Button>
      </div>
      <Card pad={false}>
        <div className="table-wrap">
          <table className="t rubric-t" style={{ tableLayout: "fixed", minWidth: 980 }}>
            <thead><tr><th style={{ width: 220 }}>Outcome</th>{LEVEL_NAMES.map((n, i) => <th key={n} style={{ color: `var(--l${i + 1})` }}>{n}{i === 2 && " (required)"}</th>)}</tr></thead>
            <tbody>
              {a.outcomes.map((o: any) => (
                <tr key={o.id}>
                  <td className="rubric-outcome" style={{ verticalAlign: "top" }}><div style={{ fontSize: 14 }}>{o.text}</div><Badge tone="ember">{o.level}</Badge></td>
                  {[1, 2, 3, 4].map((l) => (
                    <td key={l} data-label={`${LEVEL_NAMES[l - 1]}${l === 3 ? " (required)" : ""}`} style={{ verticalAlign: "top" }}>
                      <div className="cell-ai"><AiButton compact busy={aiCell === `${o.id}:${l}`} label={`Write the ${LEVEL_NAMES[l - 1]} description with AI`} onClick={() => fillCell(o, l)} /></div>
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
  const complete = useAiComplete(a.id);
  const toast = useToast();
  const [aiRow, setAiRow] = useState("");
  const [suggesting, setSuggesting] = useState(false);
  const suggest = async () => {
    setSuggesting(true);
    try {
      const r = await api(`/assignments/${a.id}/ai/draft`, { body: { outcome_count: Math.max(1, a.outcomes?.length || 1) } });
      const haveT = new Set(terms.map((t) => t.term.trim().toLowerCase()));
      setTerms([...terms.filter((t) => t.term.trim()), ...r.draft.terms.filter((t: any) => !haveT.has(t.term.toLowerCase()))]);
      setCps([...cps.filter((c) => c.prompt.trim()), ...r.draft.checkpoints]);
      toast("Suggestions added. Remove any you don't want.");
    } catch (e: any) { toast(e.message, "err"); } finally { setSuggesting(false); }
  };
  const define = async (i: number) => {
    setAiRow(`t${i}`);
    const r = await complete({ field: "term", term: terms[i].term, draft: terms[i].definition });
    if (r) setTerms((ts) => ts.map((x, j) => (j === i ? { ...x, definition: r.text } : x)));
    setAiRow("");
  };
  const checkpoint = async (i: number) => {
    setAiRow(`c${i}`);
    const r = await complete({ field: "checkpoint", draft: cps[i].prompt });
    if (r) setCps((cs) => cs.map((x, j) => (j === i ? { ...x, prompt: r.text } : x)));
    setAiRow("");
  };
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
        <StepIntro title="Step 4: what students see while reading">
          Study terms are words or ideas students may not know; they appear underlined in the reading with your definition. Checkpoints are short tasks students tick off as they read, such as &ldquo;Find two places where the pace speeds up&rdquo;. They help students read closely, and they never give away answers.
        </StepIntro>
        <div className="row"><span className="spacer" /><Button size="sm" icon={Sparkles} loading={suggesting} onClick={suggest}>Suggest terms and checkpoints with AI</Button></div>
        <Card className="stack">
          <div className="row wrap"><h3 className="serif" style={{ fontSize: 18 }}>Study terms</h3><span className="spacer" /><Button size="sm" icon={Plus} onClick={() => setTerms([...terms, { term: "", definition: "" }])}>Add term</Button></div>
          {terms.map((t, i) => (
            <div key={i} className="row edit-row">
              <input className="input term" placeholder="Term" aria-label="Term" value={t.term} onChange={(e) => setTerms(terms.map((x, j) => (j === i ? { ...x, term: e.target.value } : x)))} />
              <textarea className="input grow" rows={1} placeholder="Student-friendly definition" aria-label="Definition" value={t.definition} onChange={(e) => setTerms(terms.map((x, j) => (j === i ? { ...x, definition: e.target.value } : x)))} />
              <AiButton compact busy={aiRow === `t${i}`} label="Write the definition with AI" onClick={() => t.term.trim() ? define(i) : toast("Type the term first.", "err")} />
              <Button variant="ghost" size="sm" icon={X} aria-label="Remove term" onClick={() => setTerms(terms.filter((_, j) => j !== i))} />
            </div>
          ))}
        </Card>
        <Card className="stack">
          <div className="row wrap"><h3 className="serif" style={{ fontSize: 18 }}>Checkpoints</h3><span className="spacer" /><Button size="sm" icon={Plus} onClick={() => setCps([...cps, { prompt: "", required: true }])}>Add checkpoint</Button></div>
          <p className="hint">Students tick these off while reading. The review can&rsquo;t start until every required checkpoint is done.</p>
          {cps.map((c, i) => (
            <div key={i} className="row edit-row">
              <textarea className="input grow" rows={1} placeholder="Find two places where the pace speeds up." aria-label="Checkpoint" value={c.prompt} onChange={(e) => setCps(cps.map((x, j) => (j === i ? { ...x, prompt: e.target.value } : x)))} />
              <AiButton compact busy={aiRow === `c${i}`} label={c.prompt.trim() ? "Complete the checkpoint with AI" : "Write a checkpoint with AI"} onClick={() => checkpoint(i)} />
              <label className="row hint req" style={{ gap: 8, whiteSpace: "nowrap" }}>Required <Switch label="Required" checked={c.required} onChange={(v) => setCps(cps.map((x, j) => (j === i ? { ...x, required: v } : x)))} /></label>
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
      <div style={{ gridColumn: "1 / -1" }}>
        <StepIntro title="Step 5: when and how students take it">
          Practice reviews give students feedback right away and never count toward the grade. Graded reviews wait for you to approve each grade. Set the time limit and the dates, then publish. Students see the assignment once it opens.
        </StepIntro>
      </div>
      <Card className="stack" style={{ gap: 24 }}>
        <Field label="Review type" hint={f.mode === "summative" ? "Counts toward the grade. You approve every grade before the student sees it. One attempt by default." : "Practice. Feedback goes to the student right away and never counts toward the grade."}>
          <Seg value={f.mode} onChange={(v) => setF({ ...f, mode: v, attempts_allowed: v === "summative" ? 1 : 0 })} options={[{ value: "formative", label: "Practice (formative)" }, { value: "summative", label: "Graded (summative)" }]} />
        </Field>
        <Field label={`Time limit: ${f.time_limit_min} minutes`} hint="Students with extended time get more automatically.">
          <input type="range" aria-label="Time limit in minutes" min={5} max={30} value={f.time_limit_min} onChange={(e) => setF({ ...f, time_limit_min: parseInt(e.target.value) })} style={{ accentColor: "var(--accent)", minHeight: 24 }} />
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
