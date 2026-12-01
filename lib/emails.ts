import { dateFull, firstName, inr } from "./format";

export const BRAND = "Glowleaf";
const SIGNOFF = "Warm regards,\nGlowleaf Partnerships\nGlowleaf Skincare, Mumbai";

interface Ctx {
  code: string;
  product?: string | null;
  creatorName: string;
  campaign: string;
  deliverables: string;
  deadline: string; // yyyy-mm-dd
}

function brief(c: Ctx, feeLine?: string) {
  return [
    `Campaign: ${c.campaign}`,
    ...(c.product && c.product !== c.campaign ? [`Product: ${c.product}`] : []),
    `What we'd need: ${c.deliverables}`,
    `Post by: ${dateFull(c.deadline)}`,
    ...(feeLine ? [feeLine] : []),
  ].join("\n");
}

export interface Email {
  kind: string;
  subject: string;
  body: string;
}

export function invite(c: Ctx, fee: number): Email {
  return {
    kind: "invite",
    subject: `[${c.code}] Paid collaboration: ${c.campaign} × ${BRAND}`,
    body: `Hi ${firstName(c.creatorName)},

We love your content and would like you to be part of our ${c.campaign} campaign.

${brief(c, `Fee: ${inr(fee)}`)}

If this works for you, just reply "Yes" and we'll lock it in. If you have questions, reply to this email.

${SIGNOFF}`,
  };
}

export function reminder(c: Ctx, fee: number): Email {
  return {
    kind: "reminder",
    subject: `[${c.code}] Reminder: ${c.campaign} collaboration`,
    body: `Hi ${firstName(c.creatorName)},

Just following up on our invitation in case it got buried.

${brief(c, `Fee: ${inr(fee)}`)}

A quick "Yes" or "No" by reply is all we need.

${SIGNOFF}`,
  };
}

export function agree(c: Ctx, fee: number): Email {
  return {
    kind: "agree",
    subject: `[${c.code}] ${inr(fee)} works for us. Please confirm`,
    body: `Hi ${firstName(c.creatorName)},

Good news: we can do ${inr(fee)} for this collaboration.

${brief(c)}

Please reply "Yes" to confirm and we'll lock it in.

${SIGNOFF}`,
  };
}

export function counter(c: Ctx, max: number): Email {
  return {
    kind: "counter",
    subject: `[${c.code}] Our best offer for ${c.campaign}`,
    body: `Hi ${firstName(c.creatorName)},

Thank you for sharing your rate. The most we're able to offer for this campaign is ${inr(max)}, and this is our final number.

${brief(c)}

If that works, reply "Yes" and we'll confirm right away.

${SIGNOFF}`,
  };
}

export function politeNo(c: Ctx, max: number): Email {
  return {
    kind: "decline",
    subject: `[${c.code}] Thank you, ${c.campaign}`,
    body: `Hi ${firstName(c.creatorName)},

Thank you for considering this. Unfortunately we can't go above ${inr(max)} for this campaign, so we'll have to pass this time. We'd love to work together on a future campaign.

${SIGNOFF}`,
  };
}

export function thanksAnyway(c: Ctx): Email {
  return {
    kind: "decline",
    subject: `[${c.code}] Thank you, ${c.campaign}`,
    body: `Hi ${firstName(c.creatorName)},

Thanks for letting us know. We understand this one isn't a fit, and we'd love to work together on a future campaign.

${SIGNOFF}`,
  };
}

export function confirm(c: Ctx, fee: number): Email {
  return {
    kind: "confirm",
    subject: `[${c.code}] Confirmed: ${c.campaign} at ${inr(fee)}`,
    body: `Hi ${firstName(c.creatorName)},

Wonderful, you're confirmed!

${brief(c, `Agreed fee: ${inr(fee)}`)}

Our brand manager will be in touch with the product and posting details.

${SIGNOFF}`,
  };
}

export function clarify(c: Ctx, fee: number): Email {
  return {
    kind: "clarify",
    subject: `[${c.code}] Quick check on your reply`,
    body: `Hi ${firstName(c.creatorName)},

Thanks for getting back to us! We want to make sure we understood you correctly.

${brief(c, `Fee: ${inr(fee)}`)}

Could you reply with a clear "Yes" to go ahead at this fee, or "No" if it doesn't work for you this time?

${SIGNOFF}`,
  };
}

export function holding(c: Ctx): Email {
  return {
    kind: "holding",
    subject: `[${c.code}] Checking with our team`,
    body: `Hi ${firstName(c.creatorName)},

Thanks for your reply. Part of what you've asked for needs a decision from our brand manager, so I've passed it along. They'll get back to you directly on this thread.

${SIGNOFF}`,
  };
}

function noteBlock(note?: string) {
  return note?.trim() ? `\n${note.trim()}\n` : "";
}

/** Manager approved the out-of-brief terms. */
export function approveTerms(c: Ctx, fee: number, terms: string, note?: string): Email {
  return {
    kind: "confirm",
    subject: `[${c.code}] Confirmed: ${c.campaign} at ${inr(fee)}`,
    body: `Hi ${firstName(c.creatorName)},

Thanks for your patience. Our brand manager has approved your request (${terms}), so you're confirmed!
${noteBlock(note)}
${brief(c, `Agreed fee: ${inr(fee)}`)}

Our brand manager will be in touch with the product and posting details.

${SIGNOFF}`,
  };
}

/** Manager can't agree to the terms but still wants the collaboration. */
export function offerWithout(c: Ctx, fee: number, terms: string, note?: string): Email {
  return {
    kind: "offer",
    subject: `[${c.code}] An update on ${c.campaign}`,
    body: `Hi ${firstName(c.creatorName)},

Thanks for your patience. We aren't able to include ${terms} for this campaign, but we'd still love to work with you on the brief as it stands.
${noteBlock(note)}
${brief(c, `Fee: ${inr(fee)}`)}

If that works, reply "Yes" and we'll lock it in.

${SIGNOFF}`,
  };
}

/** Manager declined the terms and is closing the invite. */
export function declineTerms(c: Ctx, terms: string, note?: string): Email {
  return {
    kind: "decline",
    subject: `[${c.code}] Thank you, ${c.campaign}`,
    body: `Hi ${firstName(c.creatorName)},

Thanks for your patience. We aren't able to agree to ${terms} for this campaign, so we'll have to pass this time.
${noteBlock(note)}
We'd love to work together on a future campaign.

${SIGNOFF}`,
  };
}

/** The manager closed the campaign before this creator finished. */
export function campaignClosed(c: Ctx): Email {
  return {
    kind: "closed",
    subject: `[${c.code}] ${c.campaign} is now closed`,
    body: `Hi ${firstName(c.creatorName)},

Thank you for your time. We've now closed the creator list for ${c.campaign}, so we won't be able to take this collaboration forward this time.

We'd love to work together on a future campaign.

${SIGNOFF}`,
  };
}

export function escalation(
  c: Ctx & { creatorEmail: string; standard: number; max: number; offer: number },
  why: string,
  reply: string,
  appUrl: string,
): Email {
  return {
    kind: "escalation",
    subject: `[${c.code}] ESCALATION [${c.code}]: ${c.creatorName} needs your decision`,
    body: `${c.creatorName} (${c.creatorEmail}) replied to the ${c.campaign} invitation with something the brief doesn't cover.

Why this needs you: ${why}
Fee on the table: ${inr(c.offer)} (standard ${inr(c.standard)}, approved max ${inr(c.max)})

Their reply:
----
${reply.trim()}
----

CollabFlow has NOT agreed to or refused these terms. The creator was told you'll get back to them. Nothing more will be sent to them automatically.

Open in dashboard: ${appUrl}`,
  };
}
