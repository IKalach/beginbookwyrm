"use client";

import { useEffect, useRef } from "react";

const CELL = 8;
const STEP = 16;
const BAND = 168;
const hash = (x: number, y: number, s: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
  return n - Math.floor(n);
};

/**
 * The pixel wave from the portfolio's admin sign-in: a drifting field of small squares in the
 * canvas's text colour, quiet around any sibling marked data-wave-quiet. Under
 * prefers-reduced-motion it paints one still frame. The maths is the portfolio's, unchanged.
 */
export function PixelWave({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let stopped = false;

    const paint = (t: number) => {
      const ctx = c.getContext("2d");
      const w = c.clientWidth;
      const h = c.clientHeight;
      if (!ctx || !w || !h) return;
      const dpr = window.devicePixelRatio || 1;
      const pw = Math.round(w * dpr);
      const ph = Math.round(h * dpr);
      if (c.width !== pw || c.height !== ph) {
        c.width = pw;
        c.height = ph;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = getComputedStyle(c).color;
      const cr = c.getBoundingClientRect();
      const quiet = Array.from(c.parentElement?.querySelectorAll("[data-wave-quiet]") ?? []).map((e) => {
        const r = e.getBoundingClientRect();
        return [r.left - cr.left, r.top - cr.top, r.right - cr.left, r.bottom - cr.top];
      });
      const cols = Math.ceil(w / CELL);
      const rows = Math.ceil(h / CELL);
      const seed = Math.floor(t * 3);
      for (let i = 0; i < cols; i++) {
        const px = i * CELL;
        const off = Math.round((54 * Math.sin(px / 170 + t * 0.45) + 20 * Math.sin(px / 61 - t * 0.3 + 1.4)) / STEP) * STEP;
        for (let j = 0; j < rows; j++) {
          let v = 0.5 + 0.5 * Math.sin(((j * CELL + off) / BAND) * 6.2832 - t * 0.6);
          v = v * v * v;
          const g = hash(i, j, seed);
          let a = 0.07;
          let s = 2;
          if (g < v * 1.5) {
            let f = 1;
            const cy = j * CELL;
            for (const r of quiet) {
              const d = Math.max(r[0] - px, px - r[2], r[1] - cy, cy - r[3], 0);
              f = Math.min(f, 0.2 + 0.8 * Math.min(1, d / 48));
            }
            a = 0.07 + (0.05 + 0.4 * v * (0.65 + 0.35 * g)) * f;
            s = v > 0.6 && f > 0.6 ? 4 : 3;
          }
          ctx.globalAlpha = a;
          ctx.fillRect(px + (CELL - s) / 2, j * CELL + (CELL - s) / 2, s, s);
        }
      }
      ctx.globalAlpha = 1;
    };

    const frame = (ms: number) => {
      if (stopped) return;
      paint((ms || 0) / 1000);
      if (!still) raf = requestAnimationFrame(frame);
    };
    frame(0);
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
    };
  }, []);

  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
