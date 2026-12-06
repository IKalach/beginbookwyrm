"use client";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, Check, CheckCircle2, ChevronDown, Info, X } from "lucide-react";
import React, { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { LEVELS } from "@/lib/api";

/* -------------------------------------------------------------- spotlight card */
export function Card({ children, className = "", pad = true, as = "div", href, onClick, style, ...rest }: any) {
  const ref = useRef<HTMLElement>(null);
  const onMove = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${e.clientX - r.left}px`);
    el.style.setProperty("--my", `${e.clientY - r.top}px`);
  };
  const Tag: any = href ? "a" : as;
  return (
    <Tag ref={ref} href={href} onClick={onClick} onPointerMove={onMove} style={style} className={`card ${pad ? "pad" : ""} ${className}`} {...rest}>
      {children}
    </Tag>
  );
}

/* ------------------------------------------------------------------- button */
export function Button({ children, variant = "", size = "", loading = false, icon: Icon, ...rest }: any) {
  return (
    <button className={`btn ${variant} ${size}`} disabled={loading || rest.disabled} {...rest}>
      {loading ? <span className="spin" /> : Icon ? <Icon /> : null}
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------ counter */
export function Counter({ value, decimals = 0 }: { value: number; decimals?: number }) {
  // shown at its real value straight away: numbers that count up from 0 read as a loading glitch
  return <span className="tnum">{value.toFixed(decimals)}</span>;
}

/* --------------------------------------------------------------------- ring */
export function Ring({ value, size = 120, stroke = 8, children, track = "var(--line)", warn = false }: any) {
  const id = useId().replace(/:/g, "");
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="ring-wrap" style={{ width: size, height: size }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)", overflow: "visible" }} aria-hidden>
        <defs>
          <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={warn ? "#b42318" : "#d1424b"} />
            <stop offset="100%" stopColor={warn ? "#b42318" : "#d1424b"} />
          </linearGradient>
          <filter id={`f${id}`} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="4" />
          </filter>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`url(#g${id})`} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - v) }} transition={{ duration: 1, ease: [0.2, 0.8, 0.2, 1] }} />
      </svg>
      <div className="ring-label">{children}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ badges */
// `dot` is accepted for old call sites but no longer drawn: status dots read as decoration, the label says it all
export function Badge({ tone = "", children }: any) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

const STATUS: Record<string, [string, string]> = {
  not_started: ["", "Not started"], ready: ["ember", "Ready to start"], active: ["ember", "In progress"], alternative: ["sky", "Non-AI option"],
  submitted: ["coral", "Scoring"], scored: ["sky", "Awaiting approval"], approved: ["ember", "Approved"],
};
export function StatusBadge({ status, mode }: { status: string; mode?: string }) {
  let [tone, label] = STATUS[status] ?? ["", status];
  if (status === "scored" && mode === "formative") [tone, label] = ["ember", "Feedback ready"];
  return <Badge tone={tone} dot>{label}</Badge>;
}

export function Level({ level, showName = true }: { level: number | null | undefined; showName?: boolean }) {
  if (!level) return <span className="faint">Not rated</span>;
  const L = LEVELS[level];
  return (
    <span className="level" style={{ ["--c" as any]: L.color, color: L.color }}>
      <span className="level-bars">{[1, 2, 3, 4].map((i) => <i key={i} className={i <= level ? "on" : ""} />)}</span>
      {showName && L.name}
    </span>
  );
}

/* ------------------------------------------------------------------ inputs */
export function Field({ label, hint, error, children }: any) {
  // ties the label to its input (WCAG 1.3.1 / 4.1.2, ST-31) unless the input already has an id
  const auto = useId();
  const only = React.isValidElement(children) ? (children as React.ReactElement<any>) : null;
  const id = only?.props?.id ?? auto;
  const child = only && !only.props.id ? React.cloneElement(only, { id }) : children;
  return (
    <div className="field">
      {label && <label htmlFor={only ? id : undefined}>{label}</label>}
      {child}
      {error ? <span className="error-text">{error}</span> : hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className="switch" onClick={() => onChange(!checked)}>
      <i />
    </button>
  );
}

export function Seg({ value, options, onChange, label }: { value: string; options: { value: string; label: string; icon?: React.ReactNode }[]; onChange: (v: string) => void; label?: string }) {
  const id = useId();
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className={value === o.value ? "on" : ""} onClick={() => onChange(o.value)}>
          {value === o.value && <motion.span layoutId={`seg${id}`} className="seg-pill" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
          {o.icon ? <span className="seg-label">{o.icon}{o.label}</span> : o.label}
        </button>
      ))}
    </div>
  );
}

export function Tabs({ tabs, value, onChange }: { tabs: { value: string; label: string; icon?: any; count?: number }[]; value: string; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.value} role="tab" aria-selected={value === t.value} className={value === t.value ? "on" : ""} onClick={() => onChange(t.value)}>
          {t.icon && <t.icon />}
          {t.label}
          {t.count ? <span className="badge rose" style={{ height: 20 }}>{t.count}</span> : null}
          {value === t.value && <motion.span layoutId={`tab${id}`} className="tab-line" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
        </button>
      ))}
    </div>
  );
}

export function Checkbox({ checked }: { checked: boolean }) {
  return (
    <span className={`check ${checked ? "on" : ""}`} aria-hidden>
      <AnimatePresence>{checked && <motion.span initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} exit={{ scale: 0 }}><Check strokeWidth={3} /></motion.span>}</AnimatePresence>
    </span>
  );
}

/* ------------------------------------------------------------------- modal */
export function Modal({ open, onClose, title, sub, children, footer, width }: any) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose?.();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
          <motion.div role="dialog" aria-modal aria-label={title} className="modal" style={width ? { width } : undefined}
            initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
            {title && <h2>{title}</h2>}
            {sub && <p className="muted" style={{ marginBottom: 24 }}>{sub}</p>}
            {children}
            {footer && <div className="foot">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ------------------------------------------------------------------- toast */
type T = { id: number; kind: "ok" | "err" | "info"; text: string };
const ToastCtx = createContext<(text: string, kind?: T["kind"]) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: any) {
  const [items, setItems] = useState<T[]>([]);
  const push = useCallback((text: string, kind: T["kind"] = "ok") => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, kind, text }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 4200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">
        <AnimatePresence>
          {items.map((t) => (
            <motion.div key={t.id} layout className={`toast ${t.kind}`} initial={{ opacity: 0, x: 40, scale: 0.95 }} animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 40, transition: { duration: 0.2 } }} transition={{ type: "spring", stiffness: 420, damping: 32 }}>
              {t.kind === "ok" ? <CheckCircle2 /> : t.kind === "err" ? <AlertTriangle /> : <Info />}
              <span style={{ flex: 1 }}>{t.text}</span>
              <button className="btn ghost sm" style={{ padding: 0, width: 28 }} aria-label="Dismiss" onClick={() => setItems((x) => x.filter((i) => i.id !== t.id))}><X /></button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}

/* ------------------------------------------------------------ misc pieces */
export function Skeleton({ h = 20, w = "100%", r }: any) {
  return <div className="sk" style={{ height: h, width: w, borderRadius: r }} />;
}

export function Empty({ icon: Icon, title, children, action }: any) {
  return (
    <div className="empty">
      <div className="empty-ico"><Icon /></div>
      <h3>{title}</h3>
      {children && <p style={{ maxWidth: "46ch" }}>{children}</p>}
      {action}
    </div>
  );
}

export function Stagger({ children, className = "", delay = 0 }: any) {
  return (
    // no entrance animation: content fading and sliding in while the previous page is still painted looked like overlapping text
    <div className={className} data-delay={delay || undefined}>
      {React.Children.map(children, (c) => c && <div>{c}</div>)}
    </div>
  );
}

export function PageHead({ title, sub, actions, eyebrow }: any) {
  return (
    <div className="page-head">
      <div style={{ minWidth: 0 }}>
        {eyebrow && <div className="row" style={{ marginBottom: 12 }}>{eyebrow}</div>}
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}

export function Wyrm({ size = 36 }: { size?: number }) {
  // Original mark: a coiled ember wyrm curling around an open book.
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-label="Bookwyrm" role="img">
      <defs>
        <linearGradient id="wg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#d1424b" />
          <stop offset=".55" stopColor="#d1424b" />
          <stop offset="1" stopColor="#d1424b" />
        </linearGradient>
      </defs>
      <path d="M8 34c5-2 11-2 16 1 5-3 11-3 16-1V15c-5-2-11-2-16 1-5-3-11-3-16-1z" fill="#fff" stroke="#86827a" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M24 16v19" stroke="#86827a" strokeWidth="1.5" />
      <path d="M13 27c0-7 6-12 12-12 5 0 9 3 9 7s-3 6-6 6-5-2-5-4 2-3 3-3" fill="none" stroke="url(#wg)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="35.5" cy="14.5" r="2.6" fill="url(#wg)" />
      <path d="M37 12.5l3-2.5M36.4 17l3.4 1.2" stroke="#d1424b" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

/* --------------------------------------------------------- multi-select */
export type MultiOption = { value: string; label: string; hint?: string; group?: string };

/** A filter button that opens a checklist. Several values can be picked; the button shows how many are on. */
export function MultiSelect({ label, options, value, onChange, icon: Icon, searchable, max, placeholder }: {
  label: string; options: MultiOption[]; value: string[]; onChange: (v: string[]) => void; icon?: any; searchable?: boolean;
  /** at most this many can be picked; "Select all" is hidden and the rest are disabled once it is reached */
  max?: number; placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  const shown = q.trim() ? options.filter((o) => `${o.label} ${o.group ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())) : options;
  // read the latest selection from a ref, so two quick toggles in a row both count
  const latest = useRef(value); latest.current = value;
  const toggle = (v: string) => {
    const cur = latest.current;
    if (!cur.includes(v) && max && cur.length >= max) return;
    const next = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v];
    latest.current = next; onChange(next);
  };
  const full = !!max && value.length >= max;
  let lastGroup: string | undefined;
  return (
    <div className="ms" ref={box}>
      <button type="button" className={`btn sm ms-btn ${value.length ? "on" : ""}`} aria-haspopup="true" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {Icon && <Icon />}{label}{value.length > 0 && <span className="ms-count tnum">{value.length}</span>}<ChevronDown className="ms-chev" />
      </button>
      {open && (
        <div className="ms-pop" id={id} role="group" aria-label={label}>
          {searchable && options.length > 6 && <input className="input ms-search" autoFocus placeholder={placeholder ?? `Find ${label.toLowerCase()}`} aria-label={`Find ${label.toLowerCase()}`} value={q} onChange={(e) => setQ(e.target.value)} />}
          <div className="ms-list">
            {shown.map((o) => {
              const head = o.group && o.group !== lastGroup ? <div className="ms-group">{o.group}</div> : null;
              lastGroup = o.group;
              return (
                <React.Fragment key={o.value}>
                  {head}
                  <label className={`ms-item ${full && !value.includes(o.value) ? "off" : ""}`}>
                    <input type="checkbox" className="sr-check" checked={value.includes(o.value)} disabled={full && !value.includes(o.value)} onChange={() => toggle(o.value)} />
                    <Checkbox checked={value.includes(o.value)} />
                    <span className="ms-label">{o.label}</span>
                    {o.hint && <span className="hint tnum">{o.hint}</span>}
                  </label>
                </React.Fragment>
              );
            })}
            {!shown.length && <p className="hint" style={{ padding: 8 }}>No matches.</p>}
          </div>
          <div className="ms-foot">
            {max ? <span className="hint">{full ? `Up to ${max} at a time` : `Pick up to ${max}`}</span>
              : <button type="button" className="linkish" onClick={() => onChange(options.map((o) => o.value))}>Select all</button>}
            <button type="button" className="linkish" onClick={() => onChange([])} disabled={!value.length}>Clear</button>
          </div>
        </div>
      )}
    </div>
  );
}
