import { db, must } from "./db";
import type { Email } from "./emails";
import type { Settings } from "./types";

export async function getSettings(): Promise<Settings> {
  return must(await db().from("settings").select("*").eq("id", 1).single());
}

export function appUrl(): string {
  return (process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000")).replace(/\/$/, "");
}

interface SendArgs {
  campaignId: string;
  invitationId: string | null;
  to: string;
  email: Email;
  emailMode: string;
  replyToken?: string;
  settings: Settings;
}

/**
 * Records every outgoing email. In "record" mode nothing leaves; in "resend" mode it is
 * also delivered through Resend (redirected to the demo inbox when one is set).
 */
export async function sendEmail({ campaignId, invitationId, to, email, emailMode, replyToken, settings }: SendArgs) {
  let status = "logged";
  if (emailMode === "resend") {
    const key = process.env.RESEND_API_KEY;
    if (!key) {
      status = "failed: RESEND_API_KEY not set";
    } else {
      try {
        const body: Record<string, unknown> = {
          from: settings.from_address,
          to: [settings.demo_redirect?.trim() || to],
          subject: email.subject,
          text: email.body,
        };
        if (replyToken && settings.inbound_domain) body.reply_to = `reply+${replyToken}@${settings.inbound_domain}`;
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        status = res.ok ? "sent" : `failed: ${(await res.text()).slice(0, 160)}`;
      } catch (e) {
        status = `failed: ${(e as Error).message}`;
      }
    }
  }
  must(
    await db().from("messages").insert({
      campaign_id: campaignId,
      invitation_id: invitationId,
      direction: "out",
      kind: email.kind,
      to_email: to,
      from_email: settings.from_address,
      subject: email.subject,
      body: email.body,
      status,
    }),
  );
  return status;
}
