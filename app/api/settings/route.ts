import { NextResponse } from "next/server";
import { db, must } from "@/lib/db";
import { getSettings, gmailFrom, smtpReady } from "@/lib/mailer";

export const dynamic = "force-dynamic";

export async function GET() {
  const s = await getSettings();
  return NextResponse.json({ ...s, ai: !!process.env.ANTHROPIC_API_KEY, resendKey: !!process.env.RESEND_API_KEY, gmail: smtpReady() ? gmailFrom(s) : null });
}

export async function POST(req: Request) {
  const b = (await req.json()) as Record<string, unknown>;
  const int = (v: unknown, d: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) && n >= 1 && n <= 60 * 24 * 14 ? n : d;
  };
  const cur = await getSettings();
  const patch = {
    reminder_minutes: int(b.reminder_minutes, cur.reminder_minutes),
    close_minutes: int(b.close_minutes, cur.close_minutes),
    email_mode: b.email_mode === "resend" || b.email_mode === "smtp" ? b.email_mode : "record",
    from_address: String(b.from_address ?? cur.from_address).trim() || cur.from_address,
    demo_redirect: String(b.demo_redirect ?? "").trim() || null,
    inbound_domain: String(b.inbound_domain ?? "").trim().replace(/^@/, "") || null,
    updated_at: new Date().toISOString(),
  };
  must(await db().from("settings").update(patch).eq("id", 1));
  return NextResponse.json({ ok: true });
}
