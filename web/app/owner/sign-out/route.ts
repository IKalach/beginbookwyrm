import { type NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, origin } from "@/lib/owner-gate";

export async function POST(request: NextRequest) {
  const res = NextResponse.redirect(`${origin(request)}/gate`, 303);
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
