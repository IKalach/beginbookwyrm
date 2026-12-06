"use client";
import { useEffect, useMemo, useState } from "react";

// Class meeting time, picked instead of typed: days (Mon to Sun), a start and end time, and a time zone.
// Stored as one readable line, e.g. "Mon, Wed, Fri · 9:00 AM – 9:50 AM · Eastern Time (America/New_York)".
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const COMMON = ["America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu", "America/Puerto_Rico"];

function zoneName(tz: string) {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longGeneric" }).formatToParts(new Date());
    return parts.find((p) => p.type === "timeZoneName")?.value ?? tz;
  } catch { return tz; }
}

function allZones(): string[] {
  try { return (Intl as any).supportedValuesOf("timeZone") as string[]; } catch { return COMMON; }
}

function to12(t: string) {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

function to24(t: string) {
  const m = t.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!m) return "";
  let h = parseInt(m[1]) % 12;
  if (m[3].toUpperCase() === "PM") h += 12;
  return `${String(h).padStart(2, "0")}:${m[2]}`;
}

export type Schedule = { days: string[]; start: string; end: string; tz: string; flexible?: boolean };
export const NO_SET_TIME = "No set meeting time";

export function formatSchedule(s: Schedule) {
  if (s.flexible) return NO_SET_TIME;
  if (!s.days.length || !s.start) return "";
  const ordered = DAYS.filter((d) => s.days.includes(d));
  const idx = ordered.map((d) => DAYS.indexOf(d));
  const run = ordered.length >= 3 && idx.every((v, i) => i === 0 || v === idx[i - 1] + 1);
  const days = run ? `${ordered[0]}–${ordered[ordered.length - 1]}` : ordered.join(", ");
  const time = s.end ? `${to12(s.start)} – ${to12(s.end)}` : to12(s.start);
  const full = `${days} · ${time} · ${zoneName(s.tz)} (${s.tz})`;
  return full.length <= 120 ? full : `${days} · ${time} · (${s.tz})`;  // the class record holds 120 characters
}

export function parseSchedule(text: string): Schedule {
  const local = Intl.DateTimeFormat().resolvedOptions().timeZone || "America/New_York";
  if (text === NO_SET_TIME) return { days: [], start: "", end: "", tz: local, flexible: true };
  const range = (text || "").match(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)–(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/);
  const days = range ? DAYS.slice(DAYS.indexOf(range[1]), DAYS.indexOf(range[2]) + 1) : DAYS.filter((d) => new RegExp(`\\b${d}`, "i").test(text || ""));
  const times = (text || "").match(/\d{1,2}:\d{2}\s*(?:AM|PM)/gi) ?? [];
  const tz = (text || "").match(/\(([A-Za-z_]+\/[A-Za-z_\/]+)\)/)?.[1] ?? local;
  return { days, start: times[0] ? to24(times[0]) : "", end: times[1] ? to24(times[1]) : "", tz };
}

export function SchedulePicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [s, setS] = useState<Schedule>(() => parseSchedule(value));
  const zones = useMemo(() => {
    const rest = allZones().filter((z) => !COMMON.includes(z));
    return { common: COMMON, rest };
  }, []);
  useEffect(() => { onChange(formatSchedule(s)); }, [s]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (d: string) => setS({ ...s, days: s.days.includes(d) ? s.days.filter((x) => x !== d) : [...s.days, d] });
  const badEnd = s.start && s.end && s.end <= s.start;

  return (
    <div className="stack-sm schedule">
      <label className="row hint" style={{ gap: 8 }}>
        <input type="checkbox" checked={!!s.flexible} onChange={(e) => setS({ ...s, flexible: e.target.checked })} />
        Any time: this class has no set meeting time
      </label>
      {!s.flexible && <>
      <div className="day-row" role="group" aria-label="Days the class meets">
        {DAYS.map((d) => (
          <button key={d} type="button" className={`day ${s.days.includes(d) ? "on" : ""}`} aria-pressed={s.days.includes(d)} onClick={() => toggle(d)}>{d}</button>
        ))}
      </div>
      <div className="time-row">
        <label className="stack-sm"><span className="hint">Starts</span><input className="input" type="time" step={300} value={s.start} onChange={(e) => setS({ ...s, start: e.target.value })} aria-label="Start time" /></label>
        <label className="stack-sm"><span className="hint">Ends</span><input className="input" type="time" step={300} value={s.end} onChange={(e) => setS({ ...s, end: e.target.value })} aria-label="End time" /></label>
        <label className="stack-sm tz"><span className="hint">Time zone</span>
          <select className="select" value={s.tz} onChange={(e) => setS({ ...s, tz: e.target.value })} aria-label="Time zone">
            {!zones.common.includes(s.tz) && !zones.rest.includes(s.tz) && <option value={s.tz}>{s.tz}</option>}
            <optgroup label="United States">{zones.common.map((z) => <option key={z} value={z}>{zoneName(z)} ({z.split("/").pop()!.replace(/_/g, " ")})</option>)}</optgroup>
            <optgroup label="All time zones">{zones.rest.map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}</optgroup>
          </select>
        </label>
      </div>
      </>}
      <p className="hint" aria-live="polite">{s.flexible ? "Students can work on assignments at any time." : badEnd ? "The end time should be after the start time." : formatSchedule(s) || "Pick at least one day and a start time."}</p>
    </div>
  );
}
