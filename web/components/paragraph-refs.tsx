"use client";
/* Turns "paragraph 3" or "paragraphs 2 and 5" in an AI question into an underlined reference. Hovering, focusing or
   tapping it opens a small pane with that part of the reading, so a student can check the text without leaving the review. */
import { BookOpen, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

type Passage = { idx: number; text: string };
const REF = /\b(paragraphs?)\s+(\d+(?:\s*(?:,|and|&|or|-|–|to)\s*\d+)*)/gi;

/** Paragraph numbers (1-based) named in a reference such as "1, 3 and 5" or "2-4". */
export function refNumbers(list: string): number[] {
  const out: number[] = [];
  for (const part of list.split(/\s*(?:,|and|&|or)\s*/i)) {
    const range = part.match(/^(\d+)\s*(?:-|–|to)\s*(\d+)$/i);
    if (range) {
      const [a, b] = [+range[1], +range[2]];
      for (let n = a; n <= b && n - a < 10; n++) out.push(n);
    } else if (/^\d+$/.test(part.trim())) out.push(+part.trim());
  }
  return out;
}

export function ParagraphRefs({ text, passages, aid }: { text: string; passages: Passage[] | null | undefined; aid: string }) {
  if (!passages?.length) return <>{text}</>;
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(REF)) {
    const nums = refNumbers(m[2]).filter((n) => passages.some((p) => p.idx === n - 1));
    if (!nums.length) continue;
    parts.push(text.slice(last, m.index));
    parts.push(<Ref key={m.index} label={m[0]} nums={nums} passages={passages} aid={aid} />);
    last = (m.index ?? 0) + m[0].length;
  }
  parts.push(text.slice(last));
  return <>{parts}</>;
}

function Ref({ label, nums, passages, aid }: { label: string; nums: number[]; passages: Passage[]; aid: string }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; up: boolean } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pane = useRef<HTMLDivElement>(null);
  const hide = useRef<number>(0);
  const id = `ref-${aid}-${nums.join("-")}-${label.length}`;

  const show = () => { clearTimeout(hide.current); setOpen(true); };
  const later = () => { clearTimeout(hide.current); hide.current = window.setTimeout(() => setOpen(false), 180); };

  // place the pane under the reference, or above it when there's no room, and keep it inside the window
  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const w = Math.min(420, window.innerWidth - 16);
    const up = r.bottom + 320 > window.innerHeight && r.top > 320;
    setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - w - 8)), top: up ? r.top - 8 : r.bottom + 8, up });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); btn.current?.focus(); } };
    const away = (e: Event) => { if (!pane.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false); };
    const scroll = (e: Event) => { if (!pane.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", away);
    window.addEventListener("scroll", scroll, true);
    return () => { document.removeEventListener("keydown", key); document.removeEventListener("pointerdown", away); window.removeEventListener("scroll", scroll, true); };
  }, [open]);

  return (
    <>
      <button ref={btn} type="button" className="para-ref" aria-expanded={open} aria-controls={id}
        onMouseEnter={show} onMouseLeave={later} onFocus={show} onClick={() => setOpen((o) => !o)}>{label}</button>
      {open && pos && (
        <div ref={pane} id={id} role="dialog" aria-label={`Text of ${label}`} className={`para-pane ${pos.up ? "up" : ""}`}
          style={{ left: pos.left, top: pos.top }} onMouseEnter={show} onMouseLeave={later}>
          <div className="para-pane-head">
            <span className="label">{nums.length > 1 ? `Paragraphs ${nums.slice(0, -1).join(", ")} and ${nums[nums.length - 1]}` : `Paragraph ${nums[0]}`}</span>
            <button type="button" className="icon-btn" aria-label="Close" onClick={() => setOpen(false)}><X size={14} /></button>
          </div>
          <div className="para-pane-body">
            {nums.map((n) => {
              const p = passages.find((x) => x.idx === n - 1)!;
              return <p key={n}>{nums.length > 1 && <span className="pn">{n}</span>}{p.text}</p>;
            })}
          </div>
          <Link className="btn sm ghost" href={`/student/read/${aid}#p-${nums[0] - 1}`} target="_blank"><BookOpen />Read it in the full text</Link>
        </div>
      )}
    </>
  );
}
