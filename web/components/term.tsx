"use client";
/* A study term in the reading. Hovering, focusing or tapping it opens a small card with the word and the teacher's definition. */
import { BookA } from "lucide-react";
import { useMemo, useRef } from "react";
import { useAnchorPos, useDismiss, useHoverOpen } from "./floating";

export function Term({ word, definition }: { word: string; definition: string }) {
  const { open, setOpen, show, later } = useHoverOpen();
  const anchor = useRef<HTMLSpanElement>(null);
  const card = useRef<HTMLSpanElement>(null);
  const [pos] = useAnchorPos(open, anchor, 300, 160);
  const refs = useMemo(() => [anchor, card], []);
  useDismiss(open, refs, (viaKey) => { setOpen(false); if (viaKey) anchor.current?.focus(); });
  return (
    <>
      <span ref={anchor} className="term" role="button" tabIndex={0} aria-expanded={open} aria-label={`${word}: show its meaning`}
        onMouseEnter={show} onMouseLeave={later} onFocus={show} onBlur={later} onClick={show}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen((o) => !o); } }}>{word}</span>
      {open && pos && (
        // spans, not a div: the card sits inside the paragraph's <p>
        <span ref={card} role="tooltip" className={`term-card ${pos.up ? "up" : ""}`} style={{ left: pos.left, top: pos.top }} onMouseEnter={show} onMouseLeave={later}>
          <span className="term-card-label"><BookA size={13} />Study term</span>
          <b className="serif">{word}</b>
          <span className="term-card-def">{definition}</span>
        </span>
      )}
    </>
  );
}
