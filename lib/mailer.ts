import nodemailer, { type Transporter } from "nodemailer";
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

let smtp: Transporter | null = null;
function gmail(): Transporter | null {
  if (!process.env.SMTP_USER || !process.env.SMTP_PASSWORD) return null;
  smtp ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT || 587) === 465,
    requireTLS: true,
    // Google shows app passwords in groups of four; the spaces aren't part of it.
    auth: { user: process.env.SMTP_USER.trim(), pass: process.env.SMTP_PASSWORD.replace(/\s+/g, "") },
  });
  return smtp;
}

/** Display name from settings, but always the Gmail account's own address (Gmail rewrites it anyway). */
export function gmailFrom(settings: Settings): string {
  const name = settings.from_address.match(/^\s*"?([^"<]+?)"?\s*</)?.[1] ?? "Glowleaf Partnerships";
  return `${name} <${process.env.SMTP_USER}>`;
}

export function smtpReady() {
  return !!(process.env.SMTP_USER && process.env.SMTP_PASSWORD);
}

/**
 * Records every outgoing email. In "record" mode nothing leaves; in "resend" mode it is
 * delivered through Resend, and in "smtp" mode through Gmail. A demo inbox, when set,
 * receives every email instead of the real recipient.
 */
export async function sendEmail({ campaignId, invitationId, to, email, emailMode, replyToken, settings }: SendArgs) {
  let status = "logged";
  let from = settings.from_address;
  if (emailMode === "smtp") {
    const t = gmail();
    if (!t) {
      status = "failed: Gmail settings (SMTP_USER, SMTP_PASSWORD) not set";
    } else {
      from = gmailFrom(settings);
      try {
        await t.sendMail({ from, to: settings.demo_redirect?.trim() || to, subject: email.subject, text: email.body });
        status = "sent";
      } catch (e) {
        status = `failed: ${(e as Error).message.slice(0, 160)}`;
      }
    }
  } else if (emailMode === "resend") {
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
      from_email: from,
      subject: email.subject,
      body: email.body,
      status,
    }),
  );
  return status;
}
