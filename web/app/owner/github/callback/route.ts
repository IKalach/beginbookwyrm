// GitHub sends the visitor back here. Only the owner's account gets a session.
import { type NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, SESSION_DAYS, STATE_COOKIE, cookieOptions, fetchLogin, isOwner, origin, readConfig, sameState, signSession } from "@/lib/owner-gate";

export async function GET(request: NextRequest) {
  const config = readConfig();
  const here = origin(request);
  const denied = () => {
    const res = NextResponse.redirect(`${here}/gate?denied=1`);
    res.cookies.delete(STATE_COOKIE);
    return res;
  };
  const code = request.nextUrl.searchParams.get("code");
  if (!config.ready || !config.github || !code) return denied();
  if (!sameState(request.cookies.get(STATE_COOKIE)?.value, request.nextUrl.searchParams.get("state"))) return denied();
  const login = await fetchLogin(config, `${here}/owner/github/callback`, code);
  if (!login || !isOwner(login, config)) return denied();
  const res = NextResponse.redirect(`${here}/`);
  res.cookies.delete(STATE_COOKIE);
  res.cookies.set(SESSION_COOKIE, await signSession({ name: login, via: "github" }, config.sessionSecret), cookieOptions(request, SESSION_DAYS * 86_400));
  return res;
}
