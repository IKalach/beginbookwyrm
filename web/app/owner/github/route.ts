// Start GitHub sign-in: remember a random state, then send the visitor to GitHub.
import { type NextRequest, NextResponse } from "next/server";
import { STATE_COOKIE, authorizeUrl, cookieOptions, newState, origin, readConfig } from "@/lib/owner-gate";

export async function GET(request: NextRequest) {
  const config = readConfig();
  const state = newState();
  const url = config.ready ? authorizeUrl(config, `${origin(request)}/owner/github/callback`, state) : null;
  if (!url) return NextResponse.redirect(`${origin(request)}/gate`);
  const res = NextResponse.redirect(url);
  res.cookies.set(STATE_COOKIE, state, cookieOptions(request, 600));
  return res;
}
