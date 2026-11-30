import { NextResponse } from "next/server";
import { tick } from "@/lib/desk";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Called every minute by Supabase pg_cron, and by any open dashboard. Idempotent. */
async function run() {
  const result = await tick();
  return NextResponse.json({ ok: true, at: new Date().toISOString(), ...result });
}
export const GET = run;
export const POST = run;
