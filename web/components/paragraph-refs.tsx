"use client";
/* Turns "paragraph 3" or "paragraphs 2 and 5" in an AI question into an underlined reference. Hovering, focusing or
   tapping it opens a small pane with that part of the reading, so a student can check the text without leaving the review. */
import { BookOpen, ExternalLink, GripHorizontal, Maximize2, Minimize2, Pin, PinOff, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { useAnchorPos, useDismiss, useHoverOpen } from "./floating";
import { richText } from "./rich-text";

type Passage = { idx: number; text: string };
// the size a student last stretched a pinned preview to, kept while the page is open so every preview reuses it
let remembered: { w: number; h: number } | null = null;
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
    last = (m.index ?? 0) + m[0].length;
    // keep closing punctuation on the same line as the link, so "paragraph 2." never leaves "." alone on a line
    const tail = text.slice(last).match(/^[.,;:!?)\]"'’”]+/)?.[0] ?? "";
    parts.push(<span key={m.index} className="nowrap"><Ref label={m[0]} nums={nums} passages={passages} aid={aid} />{tail}</span>);
    last += tail.length;
  }
  parts.push(text.slice(last));
  return <>{parts}</>;
}

function Ref({ label, nums, passages, aid }: { label: string; nums: number[]; passages: Passage[]; aid: string }) {
  const { open, setOpen, show, later } = useHoverOpen();
  const [pinned, setPinned] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const pane = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useAnchorPos(open, btn, 420, 320);
  const refs = useMemo(() => [btn, pane], []);
  const close = (viaKey = false) => { setOpen(false); setPinned(false); setSize(null); setBig(false); if (viaKey) btn.current?.focus(); };
  useDismiss(open && !pinned, refs, close);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  // a pinned pane can also be stretched from its corner, or expanded to a large reading size
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [big, setBig] = useState(false);
  const grow = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
  const before = useRef<{ size: { w: number; h: number } | null; pos: { left: number; top: number } } | null>(null);
  const resize = (next: { w: number; h: number }) => { remembered = next; setSize(next); };
  const id = `ref-${aid}-${nums.join("-")}-${label.length}`;

  // a pinned pane stays open and can be dragged by its header anywhere in the window
  const startDrag = (e: React.PointerEvent) => {
    if (!pinned || !pos || (e.target as HTMLElement).closest("button, a")) return;
    const top = pos.up ? pane.current!.getBoundingClientRect().top : pos.top;
    drag.current = { dx: e.clientX - pos.left, dy: e.clientY - top };
    setPos({ left: pos.left, top, up: false });
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const moveDrag = (e: React.PointerEvent) => {
    if (!drag.current || !pane.current) return;
    const w = pane.current.offsetWidth, h = pane.current.offsetHeight;
    setPos({ left: Math.max(4, Math.min(e.clientX - drag.current.dx, window.innerWidth - w - 4)),
             top: Math.max(4, Math.min(e.clientY - drag.current.dy, window.innerHeight - h - 4)), up: false });
  };
  const topOf = () => (pos!.up ? pane.current!.getBoundingClientRect().top : pos!.top);
  const startResize = (e: React.PointerEvent) => {
    if (!pos || !pane.current) return;
    e.preventDefault();
    const r = pane.current.getBoundingClientRect();
    setPos({ left: pos.left, top: topOf(), up: false });
    grow.current = { x: e.clientX, y: e.clientY, w: r.width, h: r.height };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const moveResize = (e: React.PointerEvent) => {
    if (!grow.current || !pos) return;
    const g = grow.current;
    resize({ w: Math.max(280, Math.min(g.w + e.clientX - g.x, window.innerWidth - pos.left - 4)),
             h: Math.max(200, Math.min(g.h + e.clientY - g.y, window.innerHeight - pos.top - 4)) });
    setBig(false);
  };
  const keyResize = (e: React.KeyboardEvent) => {
    const step = { ArrowRight: [24, 0], ArrowLeft: [-24, 0], ArrowDown: [0, 24], ArrowUp: [0, -24] }[e.key];
    if (!step || !pos || !pane.current) return;
    e.preventDefault();
    const r = pane.current.getBoundingClientRect(), top = topOf();
    setPos({ left: pos.left, top, up: false }); setBig(false);
    resize({ w: Math.max(280, Math.min(r.width + step[0], window.innerWidth - pos.left - 4)), h: Math.max(200, Math.min(r.height + step[1], window.innerHeight - top - 4)) });
  };
  const fitRemembered = () => {
    if (!remembered || !pos) return;
    const top = topOf();
    const w = Math.min(remembered.w, window.innerWidth - 8), h = Math.min(remembered.h, window.innerHeight - 8);
    setSize({ w, h });
    setPos({ left: Math.max(4, Math.min(pos.left, window.innerWidth - w - 4)), top: Math.max(4, Math.min(top, window.innerHeight - h - 4)), up: false });
  };
  const toggleBig = () => {
    if (big) {
      // back to the size and place it had before Expand
      const b = before.current; setBig(false); setSize(b?.size ?? null);
      if (b) setPos({ left: b.pos.left, top: b.pos.top, up: false });
      return;
    }
    if (pos) before.current = { size, pos: { left: pos.left, top: topOf() } };
    const w = Math.min(760, window.innerWidth - 16), h = Math.min(Math.round(window.innerHeight * 0.8), window.innerHeight - 16);
    setPinned(true); setBig(true); setSize({ w, h });
    setPos({ left: Math.round((window.innerWidth - w) / 2), top: Math.round((window.innerHeight - h) / 2), up: false });
  };
  const popOut = () => {
    // its own window: the reader in focus mode, showing just these paragraphs
    window.open(`/student/read/${aid}?focus=1&only=${nums.join(",")}`, `bw-paragraph-${aid}`, "popup,width=560,height=720");
    close();
  };
  const title = nums.length > 1 ? `Paragraphs ${nums.slice(0, -1).join(", ")} and ${nums[nums.length - 1]}` : `Paragraph ${nums[0]}`;

  return (
    <>
      <button ref={btn} type="button" className="para-ref" aria-expanded={open} aria-controls={id}
        onMouseEnter={show} onMouseLeave={() => !pinned && later()} onFocus={show} onClick={show}>{label}</button>
      {open && pos && (
        <div ref={pane} id={id} role="dialog" aria-label={title} className={`para-pane ${pos.up ? "up" : ""} ${pinned ? "pinned" : ""} ${size ? "sized" : ""}`}
          style={{ left: pos.left, top: pos.top, ...(size ? { width: size.w, height: size.h } : {}) }} onMouseEnter={show} onMouseLeave={() => !pinned && later()}>
          <div className="para-pane-head" onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={() => (drag.current = null)}>
            {pinned && <GripHorizontal size={14} className="faint" aria-hidden />}
            <span className="label">{title}</span>
            <span className="spacer" />
            <button type="button" className="icon-btn" aria-pressed={pinned} aria-label={pinned ? "Unpin" : "Keep open and move"} title={pinned ? "Unpin" : "Keep open and move"}
              onClick={() => { if (pinned) { setSize(null); setBig(false); } else if (remembered) fitRemembered(); setPinned((v) => !v); }}>{pinned ? <PinOff size={14} /> : <Pin size={14} />}</button>
            <button type="button" className="icon-btn" aria-pressed={big} aria-label={big ? "Make smaller" : "Expand"} title={big ? "Make smaller" : "Expand"} onClick={toggleBig}>
              {big ? <Minimize2 size={14} /> : <Maximize2 size={14} />}</button>
            <button type="button" className="icon-btn" aria-label="Open in its own window" title="Open in its own window" onClick={popOut}><ExternalLink size={14} /></button>
            <button type="button" className="icon-btn" aria-label="Close" onClick={() => close(true)}><X size={14} /></button>
          </div>
          <div className="para-pane-body">
            {nums.map((n) => {
              const p = passages.find((x) => x.idx === n - 1)!;
              return <p key={n}>{nums.length > 1 && <span className="pn">{n}</span>}{richText(p.text)}</p>;
            })}
          </div>
          <Link className="btn sm ghost" href={`/student/read/${aid}#p-${nums[0] - 1}`} target="_blank"><BookOpen />Read it in the full text</Link>
          {pinned && <button type="button" className="para-resize" aria-label="Resize. Drag the corner, or use the arrow keys." title="Drag to resize"
            onPointerDown={startResize} onPointerMove={moveResize} onPointerUp={() => (grow.current = null)} onKeyDown={keyResize} />}
        </div>
      )}
    </>
  );
}
