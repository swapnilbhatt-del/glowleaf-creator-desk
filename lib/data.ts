import { db, must } from "./db";
import { bucket, feeBand, sizeTier } from "./format";
import type { Campaign, Creator, DeskEvent, Invitation, InvitationWithCreator, Message } from "./types";

export async function listCampaigns() {
  return must(await db().from("campaigns").select("*").order("created_at", { ascending: false })) as Campaign[];
}

export async function campaignDetail(id: string) {
  const [c, invs, msgs, evs] = await Promise.all([
    db().from("campaigns").select("*").eq("id", id).maybeSingle(),
    db().from("invitations").select("*, creator:creators(*)").eq("campaign_id", id).order("invite_code"),
    db().from("messages").select("*").eq("campaign_id", id).order("created_at", { ascending: false }),
    db().from("events").select("*").eq("campaign_id", id).order("created_at", { ascending: false }),
  ]);
  const campaign = must(c) as Campaign | null;
  if (!campaign) return null;
  return {
    campaign,
    invitations: must(invs) as InvitationWithCreator[],
    messages: must(msgs) as Message[],
    events: must(evs) as DeskEvent[],
  };
}

export type CampaignDetail = NonNullable<Awaited<ReturnType<typeof campaignDetail>>>;

// ---------------------------------------------------------------- creator history

export type NextTime = "Rebook" | "Keep" | "Renegotiate" | "Review terms" | "Try later" | "Don't contact";

export interface CreatorRow extends Creator {
  size: string;
  invites: number;
  deals: number;
  feesPaid: number;
  avgFee: number | null;
  vsStandard: number | null;
  replyRate: number | null;
  firstReplyMs: number | null;
  lastResult: string | null;
  lastStatus: string | null;
  nextTime: NextTime;
  score: number;
}

export function nextTimeFor(cr: Creator, invs: Invitation[]): NextTime {
  if (cr.do_not_email) return "Don't contact";
  const sorted = [...invs].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const deals = sorted.filter((i) => i.status === "confirmed");
  if (deals.length) {
    const last = deals[0]!;
    return (last.agreed_fee ?? 0) <= last.standard_fee ? "Rebook" : "Keep";
  }
  if (sorted.some((i) => (i.asked_fee ?? 0) > i.max_fee)) return "Renegotiate";
  if (sorted.some((i) => i.status === "needs_you")) return "Review terms";
  if (sorted.some((i) => i.status === "declined")) return "Review terms";
  return "Try later";
}

export function creatorRows(creators: Creator[], invs: Invitation[]): CreatorRow[] {
  const byCreator = new Map<string, Invitation[]>();
  for (const i of invs) byCreator.set(i.creator_id, [...(byCreator.get(i.creator_id) ?? []), i]);
  return creators.map((cr) => {
    const mine = byCreator.get(cr.id) ?? [];
    const deals = mine.filter((i) => i.status === "confirmed");
    const feesPaid = deals.reduce((a, i) => a + (i.agreed_fee ?? 0), 0);
    const replied = mine.filter((i) => i.reply_count > 0);
    const firsts = mine.filter((i) => i.first_reply_at).map((i) => new Date(i.first_reply_at!).getTime() - new Date(i.created_at).getTime());
    const last = [...mine].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    const vs = deals.length ? deals.reduce((a, i) => a + ((i.agreed_fee ?? 0) - i.standard_fee) / i.standard_fee, 0) / deals.length : null;
    const replyRate = mine.length ? replied.length / mine.length : null;
    return {
      ...cr,
      size: sizeTier(cr.followers),
      invites: mine.length,
      deals: deals.length,
      feesPaid,
      avgFee: deals.length ? feesPaid / deals.length : null,
      vsStandard: vs,
      replyRate,
      firstReplyMs: firsts.length ? firsts.reduce((a, b) => a + b, 0) / firsts.length : null,
      lastResult: last ? bucket(last.status) : null,
      lastStatus: last?.status ?? null,
      nextTime: nextTimeFor(cr, mine),
      score: deals.length * 1000 + (1 - Math.min(1, Math.max(0, vs ?? 0))) * 100 + (replyRate ?? 0) * 10,
    };
  });
}

export async function creatorDirectory() {
  const [cs, is] = await Promise.all([db().from("creators").select("*"), db().from("invitations").select("*")]);
  const rows = creatorRows(must(cs) as Creator[], must(is) as Invitation[]);
  const hasSample = rows.some((r) => r.is_sample);
  return { rows, hasSample };
}

// ---------------------------------------------------------------- reports

export type Period = "30d" | "quarter" | "last_quarter" | "fy" | "all";

function periodStart(p: Period, now = new Date()): [Date | null, Date | null] {
  const ist = new Date(now.getTime() + 5.5 * 3600000);
  const y = ist.getUTCFullYear();
  const m = ist.getUTCMonth();
  const mk = (yy: number, mm: number) => new Date(Date.UTC(yy, mm, 1) - 5.5 * 3600000);
  switch (p) {
    case "30d":
      return [new Date(now.getTime() - 30 * 86400000), null];
    case "quarter": {
      const q = Math.floor(m / 3) * 3;
      return [mk(y, q), null];
    }
    case "last_quarter": {
      const q = Math.floor(m / 3) * 3;
      return [mk(y, q - 3), mk(y, q)];
    }
    case "fy": {
      const fyStartYear = m >= 3 ? y : y - 1;
      return [mk(fyStartYear, 3), null];
    }
    default:
      return [null, null];
  }
}

export interface CampaignRow {
  campaign: Campaign;
  invites: number;
  locked: number;
  conversion: number;
  spend: number;
  ceiling: number;
  vsStandard: number | null;
  replyRate: number;
  needsYou: number;
  timeToCloseMs: number | null;
  outcomes: Record<string, number>;
}

export interface CohortRow {
  key: string;
  invites: number;
  creators: number;
  deals: number;
  conversion: number;
  spend: number;
  avgFee: number | null;
  vsStandard: number | null;
  replyRate: number;
  firstReplyMs: number | null;
}

export async function reportData(period: Period) {
  const [start, end] = periodStart(period);
  let q = db().from("campaigns").select("*").order("created_at", { ascending: false });
  if (start) q = q.gte("created_at", start.toISOString());
  if (end) q = q.lt("created_at", end.toISOString());
  const campaigns = must(await q) as Campaign[];
  const ids = campaigns.map((c) => c.id);
  const invs = ids.length
    ? (must(await db().from("invitations").select("*, creator:creators(*)").in("campaign_id", ids)) as InvitationWithCreator[])
    : [];
  const allCreators = must(await db().from("creators").select("*")) as Creator[];
  const hasSample = campaigns.some((c) => c.is_sample);

  const deals = invs.filter((i) => i.status === "confirmed");
  const replied = invs.filter((i) => i.reply_count > 0);
  const firsts = invs.filter((i) => i.first_reply_at).map((i) => new Date(i.first_reply_at!).getTime() - new Date(i.created_at).getTime());
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

  const outcomes = { confirmed: 0, needs_you: 0, in_conversation: 0, declined: 0, no_response: 0 } as Record<string, number>;
  for (const i of invs) outcomes[bucket(i.status)]!++;

  const campaignRows: CampaignRow[] = campaigns.map((c) => {
    const mine = invs.filter((i) => i.campaign_id === c.id);
    const d = mine.filter((i) => i.status === "confirmed");
    const o = { confirmed: 0, needs_you: 0, in_conversation: 0, declined: 0, no_response: 0 } as Record<string, number>;
    for (const i of mine) o[bucket(i.status)]!++;
    return {
      campaign: c,
      invites: mine.length,
      locked: d.length,
      conversion: mine.length ? d.length / mine.length : 0,
      spend: d.reduce((a, i) => a + (i.agreed_fee ?? 0), 0),
      ceiling: mine.reduce((a, i) => a + i.max_fee, 0),
      vsStandard: avg(d.map((i) => ((i.agreed_fee ?? 0) - i.standard_fee) / i.standard_fee)),
      replyRate: mine.length ? mine.filter((i) => i.reply_count > 0).length / mine.length : 0,
      needsYou: mine.filter((i) => i.status === "needs_you").length,
      timeToCloseMs: c.closed_at ? new Date(c.closed_at).getTime() - new Date(c.created_at).getTime() : null,
      outcomes: o,
    };
  });

  const cohort = (keyOf: (i: InvitationWithCreator) => string): CohortRow[] => {
    const groups = new Map<string, InvitationWithCreator[]>();
    for (const i of invs) {
      const k = keyOf(i);
      groups.set(k, [...(groups.get(k) ?? []), i]);
    }
    return [...groups.entries()]
      .map(([key, list]) => {
        const d = list.filter((i) => i.status === "confirmed");
        const spend = d.reduce((a, i) => a + (i.agreed_fee ?? 0), 0);
        const fr = list.filter((i) => i.first_reply_at).map((i) => new Date(i.first_reply_at!).getTime() - new Date(i.created_at).getTime());
        return {
          key,
          invites: list.length,
          creators: new Set(list.map((i) => i.creator_id)).size,
          deals: d.length,
          conversion: list.length ? d.length / list.length : 0,
          spend,
          avgFee: d.length ? spend / d.length : null,
          vsStandard: avg(d.map((i) => ((i.agreed_fee ?? 0) - i.standard_fee) / i.standard_fee)),
          replyRate: list.length ? list.filter((i) => i.reply_count > 0).length / list.length : 0,
          firstReplyMs: avg(fr),
        };
      })
      .sort((a, b) => b.conversion - a.conversion || b.invites - a.invites);
  };
  const sizeOrder = ["Nano", "Micro", "Mid", "Unknown"];
  const cohorts = {
    size: cohort((i) => sizeTier(i.creator.followers)).sort((a, b) => sizeOrder.indexOf(a.key) - sizeOrder.indexOf(b.key)),
    niche: cohort((i) => i.creator.niche || "Unknown"),
    city: cohort((i) => i.creator.city || "Unknown"),
    fee: cohort((i) => feeBand(i.standard_fee)),
  };

  const inPeriodCreatorIds = new Set(invs.map((i) => i.creator_id));
  const creators = creatorRows(
    allCreators.filter((c) => inPeriodCreatorIds.has(c.id)),
    invs,
  ).sort((a, b) => b.score - a.score);

  return {
    period,
    hasSample,
    kpis: {
      spend: deals.reduce((a, i) => a + (i.agreed_fee ?? 0), 0),
      deals: deals.length,
      dealCreators: new Set(deals.map((i) => i.creator_id)).size,
      invites: invs.length,
      conversion: invs.length ? deals.length / invs.length : 0,
      vsStandard: avg(deals.map((i) => ((i.agreed_fee ?? 0) - i.standard_fee) / i.standard_fee)),
      keptUnderMax: deals.reduce((a, i) => a + (i.max_fee - (i.agreed_fee ?? 0)), 0),
      aboveMax: deals.filter((i) => (i.agreed_fee ?? 0) > i.max_fee).length,
      replyRate: invs.length ? replied.length / invs.length : 0,
      firstReplyMs: avg(firsts),
      waiting: invs.filter((i) => i.status === "needs_you").length,
    },
    outcomes,
    campaigns: campaignRows,
    cohorts,
    creators,
  };
}

export type ReportData = Awaited<ReturnType<typeof reportData>>;
