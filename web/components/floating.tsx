"use client";
/* Small floating panes anchored to a word in the text: the study-term card and the paragraph preview.
   They sit under the word (or above it when there is no room), stay inside the window, and close with Esc,
   a click elsewhere or scrolling, unless the student has pinned them. */
import { RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";

export type Pos = { left: number; top: number; up: boolean };

/** Where to put a pane of about `width` x `height` next to the anchor. */
export function useAnchorPos(open: boolean, anchor: RefObject<HTMLElement | null>, width: number, height: number) {
  const [pos, setPos] = useState<Pos | null>(null);
  useLayoutEffect(() => {
    if (!open || !anchor.current) { setPos(null); return; }
    const r = anchor.current.getBoundingClientRect();
    const w = Math.min(width, window.innerWidth - 16);
    const up = r.bottom + height > window.innerHeight && r.top > height;
    setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - w - 8)), top: up ? r.top - 8 : r.bottom + 8, up });
  }, [open, anchor, width, height]);
  return [pos, setPos] as const;
}

/** Closes the pane on Esc, on a press outside it and its anchor, and on page scroll; off while `enabled` is false. */
export function useDismiss(enabled: boolean, refs: RefObject<HTMLElement | null>[], close: (viaKey: boolean) => void) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!enabled) return;
    const inside = (t: EventTarget | null) => refs.some((r) => r.current?.contains(t as Node));
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") latest.current(true); };
    const away = (e: Event) => { if (!inside(e.target)) latest.current(false); };
    const scroll = (e: Event) => { if (!inside(e.target)) latest.current(false); };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", away);
    window.addEventListener("scroll", scroll, true);
    return () => { document.removeEventListener("keydown", key); document.removeEventListener("pointerdown", away); window.removeEventListener("scroll", scroll, true); };
  }, [enabled, refs]);
}

/** Opens on hover or focus, toggles on tap; a short delay lets the pointer travel from the word to the pane. */
export function useHoverOpen() {
  const [open, setOpen] = useState(false);
  const timer = useRef(0);
  const show = () => { clearTimeout(timer.current); setOpen(true); };
  const later = () => { clearTimeout(timer.current); timer.current = window.setTimeout(() => setOpen(false), 180); };
  useEffect(() => () => clearTimeout(timer.current), []);
  return { open, setOpen, show, later };
}
