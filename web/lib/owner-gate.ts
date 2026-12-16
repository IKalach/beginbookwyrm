// The owner gate for the public copy. Ported from Offshoot's gate (itself from the portfolio's
// admin sign-in) so all three behave the same way. Web Crypto only, so the middleware and the
// route handlers share one implementation. The API checks the same cookie in api/app/owner_gate.py.
//
// On when OWNER_GATE=on or on any Vercel deployment; off for local development.
// With the gate on and no SESSION_SECRET it stays shut: there is no way in without a secret.

export const SESSION_COOKIE = "bookwyrm_owner";
export const STATE_COOKIE = "bookwyrm_oauth_state";
export const SESSION_DAYS = 7;
export const MIN_PASSWORD = 12;
const DAY = 86_400_000;
const GITHUB = ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET", "OWNER_GITHUB_LOGIN"] as const;

export type SessionUser = { name: string; via: "github" | "password"; exp: number };
export type GateConfig = {
  sessionSecret: string;
  password?: string;
  github?: { clientId: string; clientSecret: string; login: string };
  missing: string[];
  ready: boolean;
};

export const gateOn = () => ["1", "on", "true"].includes((process.env.OWNER_GATE ?? "").trim().toLowerCase()) || process.env.VERCEL === "1";

export function readConfig(env: Record<string, string | undefined> = process.env): GateConfig {
  const get = (n: string) => (env[n] ?? "").trim();
  const missing: string[] = [];
  const sessionSecret = get("SESSION_SECRET").length >= 32 ? get("SESSION_SECRET") : "";
  if (!sessionSecret) missing.push("SESSION_SECRET (32 characters or more)");
  const password = get("GATE_PASSWORD");
  if (password && password.length < MIN_PASSWORD) missing.push(`GATE_PASSWORD (${MIN_PASSWORD} characters or more)`);
  const empty = GITHUB.filter((n) => !get(n));
  if (empty.length > 0 && empty.length < GITHUB.length) missing.push(...empty);
  const github = empty.length === 0 ? { clientId: get(GITHUB[0]), clientSecret: get(GITHUB[1]), login: get(GITHUB[2]) } : undefined;
  const usablePassword = password.length >= MIN_PASSWORD ? password : undefined;
  if (!usablePassword && !github && !missing.some((m) => !m.startsWith("SESSION_SECRET"))) missing.push("GATE_PASSWORD, or the three GitHub settings");
  return { sessionSecret, password: usablePassword, github, missing, ready: missing.length === 0 };
}

const enc = new TextEncoder();
const b64url = (bytes: ArrayBuffer | Uint8Array) => {
  const a = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (const b of a) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromB64url = (s: string) => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

async function sign(body: string, secret: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(body)));
}

/** Compares two strings in time that doesn't depend on where they differ. */
function equal(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** Compares the password by its SHA-256, so neither its length nor its letters leak. */
export async function samePassword(given: string, expected: string) {
  if (!expected) return false;
  const h = async (s: string) => b64url(await crypto.subtle.digest("SHA-256", enc.encode(s)));
  return equal(await h(given), await h(expected));
}

export async function signSession(user: { name: string; via: SessionUser["via"] }, secret: string, now = Date.now()) {
  const body = b64url(enc.encode(JSON.stringify({ name: user.name, via: user.via, exp: now + SESSION_DAYS * DAY })));
  return `${body}.${await sign(body, secret)}`;
}

export async function readSession(cookie: string | undefined, secret: string, now = Date.now()): Promise<SessionUser | null> {
  if (!cookie || !secret) return null;
  const parts = cookie.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  if (!equal(parts[1], await sign(parts[0], secret))) return null;
  try {
    const u = JSON.parse(fromB64url(parts[0]));
    if (typeof u.name !== "string" || typeof u.exp !== "number" || u.exp <= now) return null;
    if (u.via !== "github" && u.via !== "password") return null;
    return { name: u.name, via: u.via, exp: u.exp };
  } catch {
    return null;
  }
}

export const newState = () => b64url(crypto.getRandomValues(new Uint8Array(32)));
export const sameState = (sent?: string | null, back?: string | null) => !!sent && !!back && equal(sent, back);

type Req = { headers: Headers; nextUrl: URL };

/** The site's own address, for GitHub's callback. Set SITE_URL to pin it. */
export function origin(req: Req) {
  const set = process.env.SITE_URL?.trim().replace(/\/$/, "");
  if (set) return set;
  const proto = req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? req.nextUrl.host;
  return `${proto}://${host}`;
}
export const secureCookies = (req: Req) => origin(req).startsWith("https://");
export const cookieOptions = (req: Req, maxAge: number) => ({ httpOnly: true, sameSite: "lax" as const, secure: secureCookies(req), path: "/", maxAge });

export function authorizeUrl(config: GateConfig, callback: string, state: string) {
  if (!config.github) return null;
  return "https://github.com/login/oauth/authorize?" + new URLSearchParams({ client_id: config.github.clientId, redirect_uri: callback, state, scope: "read:user", allow_signup: "false" });
}

/** Trades the one-time code for the visitor's GitHub login. Null on any refusal or failure. The token is dropped. */
export async function fetchLogin(config: GateConfig, callback: string, code: string): Promise<string | null> {
  if (!config.github) return null;
  try {
    const t = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ client_id: config.github.clientId, client_secret: config.github.clientSecret, code, redirect_uri: callback }),
    });
    const token = (await t.json())?.access_token;
    if (!t.ok || typeof token !== "string" || !token) return null;
    const r = await fetch("https://api.github.com/user", { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "bookwyrm-gate" } });
    const u = await r.json();
    return r.ok && typeof u?.login === "string" ? u.login : null;
  } catch {
    return null;
  }
}

export const isOwner = (login: string, config: GateConfig) => !!config.github && !!login && login.toLowerCase() === config.github.login.toLowerCase();
