// What the gate screen needs to draw itself: which ways in are set up. No secrets.
import { NextResponse } from "next/server";
import { gateOn, readConfig } from "@/lib/owner-gate";

export const dynamic = "force-dynamic";

export async function GET() {
  const config = readConfig();
  return NextResponse.json({ on: gateOn(), ready: config.ready, password: !!config.password, github: !!config.github, missing: config.missing });
}
