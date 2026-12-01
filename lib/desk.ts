import { db, must } from "./db";
import * as E from "./emails";
import { dateFull, duration, inr, STATUS_LABEL } from "./format";
import { appUrl, getSettings, sendEmail } from "./mailer";
import { checkInbox } from "./inbox";
import { summaryLine } from "./summary";
import { parseReply } from "./parse";
import type { Campaign, Creator, Invitation, InvitationWithCreator, ParsedReply, Settings } from "./types";
import { TERMINAL } from "./types";

export async function logEvent(campaignId: string, invitationId: string | null, text: string) {
  must(await db().from("events").insert({ campaign_id: campaignId, invitation_id: invitationId, text }));
}

function ctx(c: Campaign, inv: Invitation, cr: Creator) {
  return {
    code: inv.invite_code,
    creatorName: cr.name,
    campaign: c.name,
    product: c.product,
    deliverables: c.deliverables,
    deadline: c.post_deadline,
  };
}

async function loadInvitation(id: string) {
  const inv = must(await db().from("invitations").select("*, creator:creators(*)").eq("id", id).single()) as InvitationWithCreator;
  const campaign = must(await db().from("campaigns").select("*").eq("id", inv.campaign_id).single()) as Campaign;
  return { inv, campaign };
}

async function updateInvitation(id: string, patch: Partial<Invitation>) {
  must(await db().from("invitations").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id));
}

// ---------------------------------------------------------------- upload → invites

export interface UploadCreator {
  creator_code: string;
  name: string;
  email: string;
  niche: string | null;
  standard_fee: number;
  max_fee: number;
  handle: string | null;
  followers: number | null;
  er: number | null;
  avg_views: number | null;
  city: string | null;
}

export interface UploadCampaign {
  name: string;
  product: string | null;
  deliverables: string;
  post_deadline: string;
  manager_email: string;
  invites: { invite_code: string; creator_code: string }[];
}

export async function startCampaigns(creators: UploadCreator[], campaigns: UploadCampaign[], sourceFile: string) {
  const settings = await getSettings();
  const ids: string[] = [];

  // Upsert creators by email; keep audience numbers we already know when the sheet leaves them blank.
  const emails = creators.map((c) => c.email.toLowerCase());
  const existing = must(await db().from("creators").select("*").in("email", emails)) as Creator[];
  const byEmail = new Map(existing.map((c) => [c.email.toLowerCase(), c]));
  const rows = creators.map((c) => {
    const prev = byEmail.get(c.email.toLowerCase());
    return {
      ...(prev ? { id: prev.id } : {}),
      creator_code: c.creator_code,
      name: c.name,
      email: c.email.toLowerCase(),
      niche: c.niche ?? prev?.niche ?? null,
      standard_fee: c.standard_fee,
      max_fee: c.max_fee,
      handle: c.handle ?? prev?.handle ?? null,
      followers: c.followers ?? prev?.followers ?? null,
      er: c.er ?? prev?.er ?? null,
      avg_views: c.avg_views ?? prev?.avg_views ?? null,
      city: c.city ?? prev?.city ?? null,
      do_not_email: prev?.do_not_email ?? false,
      is_sample: false,
    };
  });
  const saved = must(await db().from("creators").upsert(rows, { onConflict: "email" }).select("*")) as Creator[];
  const byCode = new Map<string, Creator>();
  for (const c of creators) {
    const s = saved.find((x) => x.email === c.email.toLowerCase());
    if (s) byCode.set(c.creator_code, s);
  }

  for (const camp of campaigns) {
    const campaign = must(
      await db()
        .from("campaigns")
        .insert({
          name: camp.name,
          product: camp.product,
          deliverables: camp.deliverables,
          post_deadline: camp.post_deadline,
          manager_email: camp.manager_email,
          source_file: sourceFile,
          reminder_minutes: settings.reminder_minutes,
          close_minutes: settings.close_minutes,
          email_mode: settings.email_mode,
        })
        .select("*")
        .single(),
    ) as Campaign;
    ids.push(campaign.id);
    await logEvent(campaign.id, null, `List uploaded with ${camp.invites.length} invitation${camp.invites.length === 1 ? "" : "s"}`);

    const invRows = camp.invites.map((i) => {
      const cr = byCode.get(i.creator_code)!;
      return {
        campaign_id: campaign.id,
        creator_id: cr.id,
        invite_code: i.invite_code,
        standard_fee: cr.standard_fee,
        max_fee: cr.max_fee,
        offer: cr.standard_fee,
        status: "invited",
      };
    });
    const invs = must(await db().from("invitations").insert(invRows).select("*, creator:creators(*)")) as InvitationWithCreator[];
    invs.sort((a, b) => a.invite_code.localeCompare(b.invite_code));

    for (const inv of invs) {
      const now = new Date().toISOString();
      if (inv.creator.do_not_email) {
        await updateInvitation(inv.id, { status: "declined", reason: "On the do-not-email list; not contacted", closed_at: now });
        await logEvent(campaign.id, inv.id, `${inv.creator.name} skipped: asked not to be emailed`);
        continue;
      }
      await sendEmail({
        campaignId: campaign.id,
        invitationId: inv.id,
        to: inv.creator.email,
        email: E.invite(ctx(campaign, inv, inv.creator), inv.offer),
        emailMode: campaign.email_mode,
        replyToken: inv.reply_token,
        settings,
      });
      await updateInvitation(inv.id, { last_outbound_at: now });
      await logEvent(campaign.id, inv.id, `${inv.creator.name} invited at ${inr(inv.offer)}`);
    }
    await maybeClose(campaign.id, settings);
  }
  return ids;
}

// ---------------------------------------------------------------- replies

export async function handleReply(invitationId: string, text: string, from: string) {
  const settings = await getSettings();
  const { inv, campaign } = await loadInvitation(invitationId);
  const cr = inv.creator;
  const now = new Date().toISOString();
  const closed = TERMINAL.includes(inv.status);

  const parsed: ParsedReply = closed
    ? { intent: "unclear", fee: null, terms: [], source: "keywords", note: "Invitation already closed; logged only" }
    : await parseReply(text, inv.pending_fee ?? inv.offer);

  must(
    await db().from("messages").insert({
      campaign_id: campaign.id,
      invitation_id: inv.id,
      direction: "in",
      kind: "reply",
      from_email: from,
      to_email: settings.from_address,
      subject: `Reply from ${from}`,
      body: text,
      status: "received",
      parsed,
    }),
  );
  await updateInvitation(inv.id, {
    reply_count: inv.reply_count + 1,
    first_reply_at: inv.first_reply_at ?? now,
    last_reply: text,
  });

  if (closed) {
    await logEvent(campaign.id, inv.id, `${cr.name} replied after the invitation closed; logged only`);
    return { decision: "Logged only: invitation already closed", parsed };
  }

  const c = ctx(campaign, inv, cr);
  const send = (email: E.Email, to = cr.email) =>
    sendEmail({ campaignId: campaign.id, invitationId: inv.id, to, email, emailMode: campaign.email_mode, replyToken: inv.reply_token, settings });
  const close = async (patch: Partial<Invitation>, reason: string) => {
    await updateInvitation(inv.id, { ...patch, reason, closed_at: now });
    await logEvent(campaign.id, inv.id, `${cr.name}: ${reason}`);
    return reason;
  };
  const keepTalking = async (patch: Partial<Invitation>, reason: string) => {
    // The waiting clock restarts, but a creator only ever gets one reminder.
    await updateInvitation(inv.id, { ...patch, status: "in_conversation", reason, last_outbound_at: now });
    await logEvent(campaign.id, inv.id, `${cr.name}: ${reason}`);
    return reason;
  };
  const onTable = inv.pending_fee ?? inv.offer;
  let decision: string;

  if (parsed.intent === "opt_out") {
    must(await db().from("creators").update({ do_not_email: true }).eq("id", cr.id));
    decision = await close({ status: "declined" }, "Creator asked not to be emailed again");
  } else if (parsed.terms.length || parsed.intent === "question") {
    const why = parsed.terms.length
      ? `Creator asked for terms not in the brief: ${parsed.terms.join(", ")}`
      : "Creator asked a question the brief doesn't answer";
    await send(E.escalation({ ...c, creatorEmail: cr.email, standard: inv.standard_fee, max: inv.max_fee, offer: onTable }, why, text, `${appUrl()}/campaigns/${campaign.id}`), campaign.manager_email);
    await send(E.holding(c));
    decision = await close({ status: "needs_you", escalation_terms: parsed.terms.join(", ") || "question", last_outbound_at: now }, why);
  } else if (parsed.fee !== null && (parsed.intent === "counter" || parsed.intent === "accept") && parsed.fee !== onTable) {
    const F = parsed.fee;
    if (F < onTable) {
      await send(E.confirm(c, F));
      decision = await close({ status: "confirmed", agreed_fee: F, asked_fee: F, offer: F, fee_discussed: true, last_outbound_at: now }, `Creator accepted ${inr(F)}`);
    } else if (F <= inv.max_fee) {
      await send(E.agree(c, F));
      decision = await keepTalking({ offer: F, pending_fee: F, asked_fee: F, fee_discussed: true }, `Asked ${inr(F)}, within approved max ${inr(inv.max_fee)}; offered it, awaiting explicit yes`);
    } else if (!inv.counter_used) {
      await send(E.counter(c, inv.max_fee));
      decision = await keepTalking(
        { offer: inv.max_fee, pending_fee: inv.max_fee, asked_fee: F, counter_used: true, fee_discussed: true },
        `Asked ${inr(F)}, above max ${inr(inv.max_fee)}; one counter-offer at the max`,
      );
    } else {
      await send(E.politeNo(c, inv.max_fee));
      decision = await close({ status: "declined", asked_fee: F, last_outbound_at: now }, `Still asked ${inr(F)} after counter at max ${inr(inv.max_fee)}; politely declined`);
    }
  } else if (parsed.intent === "accept" || (parsed.intent === "counter" && parsed.fee === onTable)) {
    await send(E.confirm(c, onTable));
    decision = await close({ status: "confirmed", agreed_fee: onTable, offer: onTable, last_outbound_at: now }, `Creator clearly accepted ${inr(onTable)}`);
  } else if (parsed.intent === "decline") {
    await send(inv.counter_used ? E.politeNo(c, inv.max_fee) : E.thanksAnyway(c));
    decision = await close({ status: "declined", last_outbound_at: now }, "Creator declined");
  } else if (!inv.clarify_used) {
    await send(E.clarify(c, onTable));
    decision = await keepTalking({ clarify_used: true }, "Reply was unclear; asked once for clarification");
  } else {
    decision = await close({ status: "declined" }, "Reply was unclear after one clarification; treated as no");
  }

  await maybeClose(campaign.id, settings);
  return { decision, parsed };
}

// ---------------------------------------------------------------- manager decisions

export type DecideAction = "approve" | "offer" | "decline";

/**
 * The manager settles a "Needs you" invitation from the dashboard:
 * approve the extra terms at a fee, offer the brief without them, or decline.
 */
export async function decide(invitationId: string, action: DecideAction, feeIn: number | null, note: string) {
  const settings = await getSettings();
  const { inv, campaign } = await loadInvitation(invitationId);
  if (inv.status !== "needs_you") throw new DeskError("This creator isn't waiting on a decision any more.");
  const cr = inv.creator;
  const c = ctx(campaign, inv, cr);
  const now = new Date().toISOString();
  const terms = !inv.escalation_terms || inv.escalation_terms === "question" ? "the points you raised" : inv.escalation_terms;
  const fee = Math.round(feeIn ?? inv.pending_fee ?? inv.offer);
  if (action !== "decline" && (!Number.isFinite(fee) || fee <= 0)) throw new DeskError("Enter a fee above ₹0.");
  const send = (email: E.Email) =>
    sendEmail({ campaignId: campaign.id, invitationId: inv.id, to: cr.email, email, emailMode: campaign.email_mode, replyToken: inv.reply_token, settings });

  let reason: string;
  if (action === "approve") {
    await send(E.approveTerms(c, fee, terms, note));
    reason = `You approved ${terms} at ${inr(fee)}${fee > inv.max_fee ? `, above max ${inr(inv.max_fee)}` : ""}`;
    await updateInvitation(inv.id, { status: "confirmed", agreed_fee: fee, offer: fee, pending_fee: null, reason, last_outbound_at: now, closed_at: now });
  } else if (action === "decline") {
    await send(E.declineTerms(c, terms, note));
    reason = `You declined ${terms}`;
    await updateInvitation(inv.id, { status: "declined", pending_fee: null, reason, last_outbound_at: now, closed_at: now });
  } else {
    await send(E.offerWithout(c, fee, terms, note));
    reason = `You offered ${inr(fee)} without ${terms}; awaiting their yes`;
    // Back into negotiation: the usual rules (counter, reminder, close) apply from here.
    await updateInvitation(inv.id, {
      status: "in_conversation", offer: fee, pending_fee: fee, escalation_terms: null, reason,
      last_outbound_at: now, closed_at: null,
    });
    if (campaign.status === "closed") {
      must(await db().from("campaigns").update({ status: "running", closed_at: null }).eq("id", campaign.id));
      await logEvent(campaign.id, null, "Campaign reopened while a creator reconsiders");
    }
  }
  await logEvent(campaign.id, inv.id, `${cr.name}: ${reason}`);
  await maybeClose(campaign.id, settings);
  return { reason };
}

export class DeskError extends Error {}

// ---------------------------------------------------------------- pause / resume / close now

export type ControlAction = "pause" | "resume" | "close";

/**
 * Pause stops reminders and no-response closing (replies are still answered).
 * Resume restarts the waiting clock for open invites so nobody gets an instant reminder.
 * Close now ends every open invite, optionally telling those creators, and sends the summary.
 */
export async function controlCampaign(campaignId: string, action: ControlAction, notify: boolean) {
  const settings = await getSettings();
  const campaign = must(await db().from("campaigns").select("*").eq("id", campaignId).maybeSingle()) as Campaign | null;
  if (!campaign) throw new DeskError("Campaign not found.");
  if (campaign.status === "closed") throw new DeskError("This campaign is already closed.");
  const now = new Date().toISOString();

  if (action === "pause") {
    if (campaign.status === "paused") throw new DeskError("Already paused.");
    must(await db().from("campaigns").update({ status: "paused", paused_at: now }).eq("id", campaignId).eq("status", "running"));
    await logEvent(campaignId, null, "You paused reminders");
    return { status: "paused" };
  }

  const open = must(
    await db().from("invitations").select("*, creator:creators(*)").eq("campaign_id", campaignId).in("status", ["invited", "in_conversation"]),
  ) as InvitationWithCreator[];

  if (action === "resume") {
    if (campaign.status !== "paused") throw new DeskError("This campaign isn't paused.");
    for (const inv of open) {
      // Restart whichever clock was running: before the reminder, or after it.
      const patch = inv.reminder_sent_at ? { reminder_sent_at: now } : { last_outbound_at: now };
      await updateInvitation(inv.id, patch);
    }
    must(await db().from("campaigns").update({ status: "running", paused_at: null }).eq("id", campaignId).eq("status", "paused"));
    await logEvent(campaignId, null, `You resumed reminders; waiting clock restarted for ${open.length} open invite${open.length === 1 ? "" : "s"}`);
    return { status: "running" };
  }

  // close now
  for (const inv of open) {
    if (notify && !inv.creator.do_not_email) {
      await sendEmail({
        campaignId,
        invitationId: inv.id,
        to: inv.creator.email,
        email: E.campaignClosed(ctx(campaign, inv, inv.creator)),
        emailMode: campaign.email_mode,
        replyToken: inv.reply_token,
        settings,
      });
    }
    await updateInvitation(inv.id, { status: "no_response", reason: "Campaign closed early by you", closed_at: now, pending_fee: null });
    await logEvent(campaignId, inv.id, `${inv.creator.name}: Campaign closed early by you${notify ? "; told the creator" : ""}`);
  }
  await logEvent(campaignId, null, `You closed the campaign early (${open.length} open invite${open.length === 1 ? "" : "s"} ended)`);
  await maybeClose(campaignId, settings);
  return { status: "closed", ended: open.length };
}

// ---------------------------------------------------------------- timers

/**
 * A creator gets one reminder in total. Once it has been sent, silence closes the invite:
 * close_minutes after the reminder, or, if the reminder was used earlier in the conversation,
 * reminder + close minutes after our latest email.
 */
function silentLongEnough(inv: Invitation, campaign: Campaign, now: number) {
  const reminded = new Date(inv.reminder_sent_at!).getTime();
  const lastOut = inv.last_outbound_at ? new Date(inv.last_outbound_at).getTime() : 0;
  if (reminded >= lastOut) return now - reminded >= campaign.close_minutes * 60000;
  return now - lastOut >= (campaign.reminder_minutes + campaign.close_minutes) * 60000;
}

/** Sends due reminders, closes silent creators, and wraps up finished campaigns. Safe to call often. */
export async function tick() {
  // Read new creator replies first, so a reply that just arrived beats its reminder.
  const inbox = await checkInbox(handleReply);
  const settings = await getSettings();
  const running = must(await db().from("campaigns").select("*").eq("status", "running")) as Campaign[];
  let reminders = 0;
  let closedSilent = 0;
  for (const campaign of running) {
    const invs = must(
      await db().from("invitations").select("*, creator:creators(*)").eq("campaign_id", campaign.id).in("status", ["invited", "in_conversation"]),
    ) as InvitationWithCreator[];
    const now = Date.now();
    for (const inv of invs) {
      const nowIso = new Date().toISOString();
      if (!inv.reminder_sent_at && inv.last_outbound_at && now - new Date(inv.last_outbound_at).getTime() >= campaign.reminder_minutes * 60000) {
        // Claim the reminder first so two ticks can't both send it.
        const claimed = must(
          await db().from("invitations").update({ reminder_sent_at: nowIso, updated_at: nowIso }).eq("id", inv.id).is("reminder_sent_at", null).select("id"),
        ) as { id: string }[];
        if (!claimed.length) continue;
        await sendEmail({
          campaignId: campaign.id,
          invitationId: inv.id,
          to: inv.creator.email,
          email: E.reminder(ctx(campaign, inv, inv.creator), inv.pending_fee ?? inv.offer),
          emailMode: campaign.email_mode,
          replyToken: inv.reply_token,
          settings,
        });
        await logEvent(campaign.id, inv.id, `Reminder sent to ${inv.creator.name}`);
        reminders++;
      } else if (inv.reminder_sent_at && silentLongEnough(inv, campaign, now)) {
        // The one reminder was either sent in this round, or already used earlier in the conversation.
        const claimed = must(
          await db()
            .from("invitations")
            .update({ status: "no_response", reason: "No reply after one reminder", closed_at: nowIso, updated_at: nowIso })
            .eq("id", inv.id)
            .in("status", ["invited", "in_conversation"])
            .select("id"),
        ) as { id: string }[];
        if (!claimed.length) continue;
        await logEvent(campaign.id, inv.id, `${inv.creator.name}: No reply after one reminder`);
        closedSilent++;
      }
    }
    await maybeClose(campaign.id, settings);
  }
  return { campaigns: running.length, reminders, closedSilent, inbox };
}

async function maybeClose(campaignId: string, settings: Settings) {
  const invs = must(await db().from("invitations").select("*, creator:creators(*)").eq("campaign_id", campaignId)) as InvitationWithCreator[];
  if (!invs.length || invs.some((i) => !TERMINAL.includes(i.status))) return;
  const before = must(await db().from("campaigns").select("summary_sent_at").eq("id", campaignId).single()) as { summary_sent_at: string | null };
  const updated = !!before.summary_sent_at;
  const nowIso = new Date().toISOString();
  const claimed = must(
    await db()
      .from("campaigns")
      .update({ status: "closed", closed_at: nowIso, summary_sent_at: nowIso, paused_at: null })
      .eq("id", campaignId)
      .in("status", ["running", "paused"])
      .select("*"),
  ) as Campaign[];
  if (!claimed.length) return;
  const campaign = claimed[0]!;
  await sendEmail({
    campaignId,
    invitationId: null,
    to: campaign.manager_email,
    email: { kind: "summary", subject: "Creator outreach summary", body: (updated ? "Updated: a creator came back into the conversation after the first summary.\n\n" : "") + summaryText(campaign, invs) },
    emailMode: campaign.email_mode,
    settings,
  });
  await logEvent(campaignId, null, `${updated ? "Updated summary" : "Summary"} emailed to ${campaign.manager_email}`);
}

export function summaryText(campaign: Campaign, invs: InvitationWithCreator[]): string {
  const by = (s: string) => invs.filter((i) => (s === "in_conversation" ? i.status === "invited" || i.status === "in_conversation" : i.status === s));
  const confirmed = by("confirmed");
  const spend = confirmed.reduce((a, i) => a + (i.agreed_fee ?? 0), 0);
  const ceiling = invs.reduce((a, i) => a + i.max_fee, 0);
  const line = (i: InvitationWithCreator) =>
    `- ${i.creator.name} (${i.invite_code}): ${STATUS_LABEL[i.status]}${i.agreed_fee ? ` at ${inr(i.agreed_fee)}` : ""}. ${i.reason ?? ""}`.trim();
  const section = (title: string, list: InvitationWithCreator[]) => (list.length ? `\n${title} (${list.length})\n${list.map(line).join("\n")}\n` : "");
  const took = campaign.closed_at ? duration(new Date(campaign.closed_at).getTime() - new Date(campaign.created_at).getTime()) : null;
  const sorted = [...invs].sort((a, b) => a.invite_code.localeCompare(b.invite_code));
  return `${sorted.map(summaryLine).join("\n")}

${campaign.name}${campaign.product && campaign.product !== campaign.name ? ` (${campaign.product})` : ""}
Deliverables: ${campaign.deliverables}
Post by: ${dateFull(campaign.post_deadline)}
${took ? `Every creator accounted for in ${took}.\n` : ""}
Deals locked: ${confirmed.length} of ${invs.length}
Committed spend: ${inr(spend)} of ${inr(ceiling)} approved
${section("Confirmed", confirmed)}${section("Needs your decision", by("needs_you"))}${section("Still in conversation", by("in_conversation"))}${section("Declined", by("declined"))}${section("No response", by("no_response"))}
Open the dashboard: ${appUrl()}/campaigns/${campaign.id}`;
}
