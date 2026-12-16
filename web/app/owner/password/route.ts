// Sign in with the owner's password. Wrong guesses are slowed down per address and overall.
import { type NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, SESSION_DAYS, cookieOptions, origin, readConfig, samePassword, signSession } from "@/lib/owner-gate";

const WINDOW = 10 * 60_000;
const MAX_TRIES = 5;
const MAX_OVERALL = 30;
const tries = new Map<string, { n: number; since: number }>();
let overall = { n: 0, since: 0 };

export async function POST(request: NextRequest) {
  const from = request.headers.get("origin");
  if (from && from !== origin(request)) return NextResponse.json({ error: "That request didn't come from this site." }, { status: 403 });
  const config = readConfig();
  if (!config.ready || !config.password) return NextResponse.json({ error: "Password sign-in isn't set up." }, { status: 400 });
  const who = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const now = Date.now();
  const seen = tries.get(who);
  if (seen && now - seen.since > WINDOW) tries.delete(who);
  if (now - overall.since > WINDOW) overall = { n: 0, since: now };
  if ((tries.get(who)?.n ?? 0) >= MAX_TRIES || overall.n >= MAX_OVERALL) return NextResponse.json({ error: "Too many tries. Wait ten minutes." }, { status: 429 });
  const given = await request.json().then((j) => (typeof j?.password === "string" ? j.password : "")).catch(() => "");
  if (!(await samePassword(given, config.password))) {
    const t = tries.get(who) ?? { n: 0, since: now };
    tries.set(who, { n: t.n + 1, since: t.since });
    overall.n += 1;
    return NextResponse.json({ error: "That password was turned away." }, { status: 401 });
  }
  tries.delete(who);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, await signSession({ name: "Owner", via: "password" }, config.sessionSecret), cookieOptions(request, SESSION_DAYS * 86_400));
  return res;
}
