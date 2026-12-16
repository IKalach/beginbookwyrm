// The owner gate. Every page passes through here first: without the gate's signed cookie a page
// is sent to /gate. On Vercel, /api goes straight to the FastAPI service, which checks the same
// cookie itself (api/app/owner_gate.py), so nobody but the owner can spend the AI key.
import { type NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, gateOn, readConfig, readSession } from "@/lib/owner-gate";

const isPublic = (path: string) => path === "/gate" || path.startsWith("/owner/");

export async function middleware(request: NextRequest) {
  if (!gateOn()) return NextResponse.next();
  const path = request.nextUrl.pathname;
  if (isPublic(path)) return NextResponse.next();
  const config = readConfig();
  const user = config.ready ? await readSession(request.cookies.get(SESSION_COOKIE)?.value, config.sessionSecret) : null;
  if (user) return NextResponse.next();
  if (path.startsWith("/api/")) return NextResponse.json({ detail: "Sign in at the owner gate first." }, { status: 401 });
  const gate = request.nextUrl.clone();
  gate.pathname = "/gate";
  gate.search = "";
  return NextResponse.redirect(gate);
}

export const config = {
  // Vercel Services can't run Edge Functions, so the gate runs on the Node.js runtime.
  runtime: "nodejs",
  matcher: ["/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|ico|webmanifest|woff2?)$).*)"],
};
