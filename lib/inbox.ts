import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { db, must } from "./db";

/**
 * Reads creator replies from the Gmail inbox the desk sends from, using the same app password.
 * The inbox is opened read-only, so nothing is marked as read, moved or deleted.
 * Each email is handled once (tracked by Message-ID in inbound_seen).
 */
export async function checkInbox(
  handle: (invitationId: string, text: string, from: string) => Promise<{ decision: string }>,
): Promise<{ checked: number; handled: number; skipped?: string; error?: string }> {
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASSWORD?.replace(/\s+/g, "");
  if (!user || !pass) return { checked: 0, handled: 0, skipped: "Gmail not configured" };

  // At most one inbox check per ~45s, however many ticks arrive.
  const cutoff = new Date(Date.now() - 45000).toISOString();
  const claimed = must(
    await db()
      .from("settings")
      .update({ inbox_checked_at: new Date().toISOString() })
      .eq("id", 1)
      .or(`inbox_checked_at.is.null,inbox_checked_at.lt.${cutoff}`)
      .select("id"),
  ) as { id: number }[];
  if (!claimed.length) return { checked: 0, handled: 0, skipped: "checked recently" };

  const client = new ImapFlow({ host: "imap.gmail.com", port: 993, secure: true, auth: { user, pass }, logger: false });
  let checked = 0;
  let handled = 0;
  try {
    await client.connect();
    // Gmail's "All Mail" covers the inbox, every tab and archived mail; Spam is separate.
    const boxes = await client.list();
    const all = boxes.find((b) => b.specialUse === "\\All")?.path;
    const junk = boxes.find((b) => b.specialUse === "\\Junk")?.path;
    const paths = [all ?? "INBOX", ...(junk ? [junk] : [])];
    const since = new Date(Date.now() - 14 * 86400000);
    const msgs: { id: string; from: string; subject: string; date: Date; source: Buffer }[] = [];
    for (const path of paths) {
      const lock = await client.getMailboxLock(path, { readOnly: true });
      try {
        const uids = await client.search({ since, subject: "INV-" }, { uid: true });
        if (!uids || !uids.length) continue;
        // Newest 200 per folder at most.
        for await (const m of client.fetch(uids.slice(-200), { envelope: true, source: true, internalDate: true }, { uid: true })) {
          const from = m.envelope?.from?.[0]?.address?.toLowerCase() ?? "";
          if (!from || from === user.toLowerCase() || !m.source) continue; // our own sent copies
          const date = m.internalDate instanceof Date ? m.internalDate : new Date(m.internalDate ?? Date.now());
          msgs.push({ id: m.envelope?.messageId || `uid-${path}-${m.uid}`, from, subject: m.envelope?.subject ?? "", date, source: m.source });
        }
      } finally {
        lock.release();
      }
    }
    // Oldest first so a conversation is replayed in order; one entry per email.
    msgs.sort((a, b) => a.date.getTime() - b.date.getTime());
    const uniq = new Map(msgs.map((m) => [m.id, m]));
    msgs.length = 0;
    msgs.push(...uniq.values());

    const ids = msgs.map((m) => m.id);
    const seen = ids.length
      ? new Set((must(await db().from("inbound_seen").select("message_id").in("message_id", ids)) as { message_id: string }[]).map((r) => r.message_id))
      : new Set<string>();

    for (const m of msgs) {
      if (seen.has(m.id)) continue;
      checked++;
      // Claim the email first so two checks can't both act on it.
      const won = must(
        await db()
          .from("inbound_seen")
          .upsert({ message_id: m.id, from_email: m.from, subject: m.subject.slice(0, 300), received_at: m.date.toISOString() }, { onConflict: "message_id", ignoreDuplicates: true })
          .select("message_id"),
      ) as unknown[];
      if (!won.length) continue;

      const invitationId = await matchInvitation(m.from, m.subject, m.date);
      if (!invitationId) {
        await db().from("inbound_seen").update({ outcome: "no matching invitation" }).eq("message_id", m.id);
        continue;
      }
      const parsed = await simpleParser(m.source);
      const text = stripQuoted(parsed.text ?? "");
      if (!text) {
        await db().from("inbound_seen").update({ invitation_id: invitationId, outcome: "empty reply" }).eq("message_id", m.id);
        continue;
      }
      const r = await handle(invitationId, text.slice(0, 5000), m.from);
      await db().from("inbound_seen").update({ invitation_id: invitationId, outcome: r.decision.slice(0, 300) }).eq("message_id", m.id);
      handled++;
    }
    await client.logout();
    await db().from("settings").update({ inbox_status: handled ? `Read ${handled} new repl${handled === 1 ? "y" : "ies"}` : "No new replies" }).eq("id", 1);
    return { checked, handled };
  } catch (e) {
    const msg = (e as { responseText?: string }).responseText || (e as Error).message;
    await db().from("settings").update({ inbox_status: `Couldn’t open the inbox: ${msg}`.slice(0, 300) }).eq("id", 1);
    try {
      await client.logout();
    } catch {}
    return { checked, handled, error: msg };
  }
}

/** Sender must be the invited creator; the [INV-xxx] tag picks the invite when they have several. */
async function matchInvitation(from: string, subject: string, date: Date): Promise<string | null> {
  const creator = must(await db().from("creators").select("id").eq("email", from).maybeSingle()) as { id: string } | null;
  if (!creator) return null;
  const code = subject.match(/\[(INV-[^\]\s]+)\]/i)?.[1]?.toUpperCase();
  let q = db()
    .from("invitations")
    .select("id")
    .eq("creator_id", creator.id)
    .lt("created_at", date.toISOString())
    .order("created_at", { ascending: false })
    .limit(1);
  if (code) q = q.eq("invite_code", code);
  const rows = must(await q) as { id: string }[];
  return rows[0]?.id ?? null;
}

/** Keep only what the creator wrote, not the quoted email underneath. */
export function stripQuoted(text: string): string {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!;
    if (/^\s*>/.test(l)) break;
    if (/^\s*On .{0,300}wrote:\s*$/i.test(l)) break;
    if (/^\s*On .{0,300}$/i.test(l) && /wrote:\s*$/i.test(lines[i + 1] ?? "")) break;
    if (/^-{2,}\s*(Original Message|Forwarded message)/i.test(l)) break;
    if (/^\s*From:\s.+/i.test(l) && /^\s*(Sent|Date):\s/i.test(lines[i + 1] ?? "")) break;
    if (/^__+\s*$/.test(l)) break;
    if (/^\s*(Sent from my |Get Outlook for )/i.test(l)) break;
    out.push(l);
  }
  return out.join("\n").trim();
}
