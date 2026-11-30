import { NextResponse } from "next/server";
import { db, must } from "@/lib/db";
import { handleReply } from "@/lib/desk";

/**
 * Inbound email webhook. Accepts any forwarder that posts JSON with to / from / subject / text
 * (top level or under `data`). Replies are matched by the reply+token@ address, falling back
 * to the [INV-xxx] subject tag plus the sender's address.
 */
export async function POST(req: Request) {
  const raw = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!raw) return NextResponse.json({ error: "Expected JSON" }, { status: 400 });
  const d = (raw.data as Record<string, unknown>) ?? raw;
  const flat = (v: unknown): string => (Array.isArray(v) ? v.map(flat).join(",") : typeof v === "object" && v ? String((v as { email?: string }).email ?? "") : String(v ?? ""));
  const to = flat(d.to).toLowerCase();
  const fromRaw = flat(d.from).toLowerCase();
  const from = fromRaw.match(/[^\s<>"]+@[^\s<>"]+/)?.[0] ?? fromRaw;
  const subject = String(d.subject ?? "");
  const text = String(d.text ?? d.plain ?? d.body ?? "").split(/\n\s*on .+wrote:\s*\n|\n-{2,}\s*original message/i)[0]!.trim();
  if (!text) return NextResponse.json({ error: "Empty reply" }, { status: 400 });

  let invitationId: string | null = null;
  const token = to.match(/reply\+([a-f0-9]+)@/)?.[1];
  if (token) {
    const r = must(await db().from("invitations").select("id").eq("reply_token", token).maybeSingle()) as { id: string } | null;
    invitationId = r?.id ?? null;
  }
  if (!invitationId) {
    const code = subject.match(/\[(INV-[^\]]+)\]/i)?.[1];
    const creator = must(await db().from("creators").select("id").eq("email", from).maybeSingle()) as { id: string } | null;
    if (creator) {
      let q = db().from("invitations").select("id").eq("creator_id", creator.id).order("created_at", { ascending: false }).limit(1);
      if (code) q = q.eq("invite_code", code.toUpperCase());
      const r = must(await q) as { id: string }[];
      invitationId = r[0]?.id ?? null;
    }
  }
  if (!invitationId) return NextResponse.json({ ok: false, reason: "No matching invitation" }, { status: 202 });
  const result = await handleReply(invitationId, text.slice(0, 5000), from);
  return NextResponse.json({ ok: true, ...result });
}
