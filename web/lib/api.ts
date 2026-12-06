export class ApiError extends Error {
  status: number;
  data: any;
  constructor(msg: string, status: number, data: any) {
    super(msg);
    this.status = status;
    this.data = data;
  }
}

const KEY = "bw_token";
export const token = {
  get: () => (typeof window === "undefined" ? null : localStorage.getItem(KEY)),
  set: (t: string) => localStorage.setItem(KEY, t),
  clear: () => localStorage.removeItem(KEY),
};

type Opts = { method?: string; body?: unknown; form?: FormData; raw?: boolean };

export async function api<T = any>(path: string, opts: Opts = {}): Promise<T> {
  const t = token.get();
  const headers: Record<string, string> = {};
  if (t) headers.Authorization = `Bearer ${t}`;
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`/api${path}`, {
    method: opts.method ?? (opts.body !== undefined || opts.form ? "POST" : "GET"),
    headers,
    body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  });
  if (res.status === 401 && !path.startsWith("/auth/login")) {
    token.clear();
    if (typeof window !== "undefined" && window.location.pathname !== "/") window.location.href = "/?expired=1";
  }
  if (opts.raw) return res as unknown as T;
  const ct = res.headers.get("content-type") || "";
  const data = ct.includes("json") ? await res.json() : await res.text();
  if (!res.ok) {
    const d = (data as any)?.detail;
    const msg = typeof d === "string" ? d : d?.message ?? (Array.isArray(d) ? d[0]?.msg : "Something went wrong. Try again.");
    throw new ApiError(msg, res.status, data);
  }
  return data as T;
}

export const LEVELS: Record<number, { name: string; color: string }> = {
  1: { name: "Not Yet", color: "var(--l1)" },
  2: { name: "Developing", color: "var(--l2)" },
  3: { name: "Proficient", color: "var(--l3)" },
  4: { name: "Advanced", color: "var(--l4)" },
};

export function fmtDate(d?: string | null, withTime = false) {
  if (!d) return "No date";
  const dt = new Date(d.endsWith("Z") || d.includes("+") ? d : d + "Z");
  return dt.toLocaleString(undefined, { month: "short", day: "numeric", ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}) });
}

export function rel(d?: string | null) {
  if (!d) return "";
  const dt = new Date(d.endsWith("Z") || d.includes("+") ? d : d + "Z");
  const s = (dt.getTime() - Date.now()) / 1000;
  const a = Math.abs(s);
  const r = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  if (a < 60) return r.format(Math.round(s), "second");
  if (a < 3600) return r.format(Math.round(s / 60), "minute");
  if (a < 86400) return r.format(Math.round(s / 3600), "hour");
  return r.format(Math.round(s / 86400), "day");
}

export const initials = (n: string) => n.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
export const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
