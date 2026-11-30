/**
 * Loads three fictional sample campaigns so every report has something to show.
 * Run with: npm run seed   (reads SUPABASE_URL / SUPABASE_KEY from .env.local)
 * Re-running replaces the previous sample data; your own uploads are untouched.
 */
import { createClient } from "@supabase/supabase-js";
import * as E from "../lib/emails";
import { inr } from "../lib/format";

try {
  process.loadEnvFile(".env.local");
} catch {}
const sb = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_KEY!, { auth: { persistSession: false } });
const FROM = "Glowleaf Partnerships <onboarding@resend.dev>";
const MANAGER = "manager@example.com";

const CREATORS = [
  ["LS", "Lakshmi Srinivas", "lakshmi.s@example.com", "@mysoreskin", 9000, 0.069, 5600, "Food", "Mysuru", 4500, 6500],
  ["AM", "Arjun Mehta", "arjun.mehta@example.com", "@arjungrooms", 41000, 0.031, 18000, "Grooming", "Mumbai", 8000, 11000],
  ["RK", "Riya Kapoor", "riya.kapoor@example.com", "@riyaglowdiary", 64000, 0.026, 30000, "Skincare", "Bengaluru", 10000, 14000],
  ["KR", "Kabir Rao", "kabir.rao@example.com", "@kabir.lives", 92000, 0.022, 35000, "Lifestyle", "Pune", 9000, 12000],
  ["MS", "Meher Shah", "meher.shah@example.com", "@meherskinlab", 23000, 0.044, 12000, "Skincare", "Ahmedabad", 7000, 9500],
  ["DM", "Dev Malhotra", "dev.m@example.com", "@devlifts", 18000, 0.052, 9000, "Fitness", "Delhi", 6000, 8000],
  ["SQ", "Sana Qureshi", "sana.q@example.com", "@sanabeautyedit", 150000, 0.019, 52000, "Beauty", "Hyderabad", 12000, 16000],
  ["AR", "Ananya Rao", "ananya.rao@example.com", "@ananya.skin", 310000, 0.015, 120000, "Skincare", "Bengaluru", 18000, 24000],
  ["PM", "Pooja Menon", "pooja.menon@example.com", "@poojaglows", 88000, 0.018, 39000, "Skincare", "Kochi", 11000, 15000],
  ["TI", "Tara Iyer", "tara.iyer@example.com", "@tarawellness", 120000, 0.017, 41000, "Wellness", "Chennai", 11000, 15000],
] as const;

type Plan =
  | { k: "accept"; text?: string }
  | { k: "within"; fee: number }
  | { k: "above"; fee: number; then: "yes" | number }
  | { k: "terms"; text: string; terms: string }
  | { k: "optout" }
  | { k: "unclear2" }
  | { k: "silent" }
  | { k: "decline" };

interface CampaignSpec {
  name: string;
  deliverables: string;
  start: string; // IST
  deadline: string;
  remind: number;
  close: number;
  replyMins: number[]; // first-reply delay per invite
  step: number; // minutes between later exchanges
  invites: [string, Plan][];
}

const CAMPAIGNS: CampaignSpec[] = [
  {
    name: "Monsoon Munch", deliverables: "1 Reel", start: "2026-08-04T11:00:00+05:30", deadline: "2026-08-25", remind: 240, close: 120,
    replyMins: [18, 42, 25, 30, 0, 55], step: 20,
    invites: [["LS", { k: "accept" }], ["RK", { k: "within", fee: 11500 }], ["AM", { k: "accept" }], ["MS", { k: "accept", text: "Yes, count me in" }], ["PM", { k: "silent" }], ["KR", { k: "within", fee: 10500 }]],
  },
  {
    name: "Independence Day Bites", deliverables: "1 Reel and 1 Story", start: "2026-09-08T10:00:00+05:30", deadline: "2026-09-20", remind: 240, close: 120,
    replyMins: [28, 35, 61, 210, 40, 75], step: 25,
    invites: [["LS", { k: "within", fee: 5000 }], ["RK", { k: "within", fee: 12000 }], ["TI", { k: "accept" }], ["AR", { k: "above", fee: 30000, then: 28000 }], ["DM", { k: "decline" }], ["KR", { k: "terms", text: "Happy to, but you'd need to pay extra if you want to run it as paid ads", terms: "ad usage rights" }]],
  },
  {
    name: "Glow Serum Launch", deliverables: "1 Reel and 2 Stories", start: "2026-11-12T18:42:00+05:30", deadline: "2026-12-15", remind: 2, close: 2,
    replyMins: [1, 1, 1, 1, 0, 1, 1], step: 0.5,
    invites: [["RK", { k: "accept", text: "Yes, happy to do it!" }], ["AM", { k: "within", fee: 10500 }], ["SQ", { k: "above", fee: 25000, then: 22000 }], ["KR", { k: "terms", text: "Sounds good but I'd need 3 months category exclusivity", terms: "exclusivity" }], ["MS", { k: "silent" }], ["TI", { k: "optout" }], ["DM", { k: "unclear2" }]],
  },
];

const must = <T>(r: { data: T | null; error: { message: string } | null }) => {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
};

async function main() {
  // Clear previous sample data.
  must(await sb.from("campaigns").delete().eq("is_sample", true));
  must(await sb.from("creators").delete().eq("is_sample", true));

  const creators = must(
    await sb
      .from("creators")
      .upsert(
        CREATORS.map(([code, name, email, handle, followers, er, views, niche, city, std, max]) => ({
          creator_code: code, name, email, handle, followers, er, avg_views: views, niche, city,
          standard_fee: std, max_fee: max, is_sample: true, do_not_email: code === "TI",
        })),
        { onConflict: "email" },
      )
      .select("*"),
  ) as { id: string; creator_code: string; name: string; email: string; standard_fee: number; max_fee: number }[];
  const byCode = new Map(creators.map((c) => [c.creator_code, c]));

  for (const spec of CAMPAIGNS) {
    const t0 = new Date(spec.start).getTime();
    const at = (min: number) => new Date(t0 + min * 60000).toISOString();
    const campaign = must(
      await sb.from("campaigns").insert({
        name: spec.name, deliverables: spec.deliverables, post_deadline: spec.deadline, manager_email: MANAGER,
        source_file: `Sample_${spec.name.replace(/\W+/g, "_")}.xlsx`, status: "running", reminder_minutes: spec.remind,
        close_minutes: spec.close, email_mode: "record", is_sample: true, created_at: at(0),
      }).select("*").single(),
    ) as { id: string };

    const msgs: Record<string, unknown>[] = [];
    const evs: Record<string, unknown>[] = [{ campaign_id: campaign.id, text: `List uploaded with ${spec.invites.length} invitations`, created_at: at(0) }];
    let lastMin = 0;

    for (const [n, [code, plan]] of spec.invites.entries()) {
      const cr = byCode.get(code)!;
      const invCode = `INV-${String(n + 1).padStart(3, "0")}`;
      const inv = must(
        await sb.from("invitations").insert({
          campaign_id: campaign.id, creator_id: cr.id, invite_code: invCode, standard_fee: cr.standard_fee, max_fee: cr.max_fee,
          offer: cr.standard_fee, status: "invited", created_at: at(0.5),
        }).select("*").single(),
      ) as { id: string };
      const ctx = { code: invCode, creatorName: cr.name, campaign: spec.name, deliverables: spec.deliverables, deadline: spec.deadline };
      const base = { campaign_id: campaign.id, invitation_id: inv.id };
      let m = 0.5 + n * 0.05;
      const out = (e: E.Email, to = cr.email) => msgs.push({ ...base, direction: "out", kind: e.kind, to_email: to, from_email: FROM, subject: e.subject, body: e.body, status: "logged", created_at: at(m) });
      const reply = (text: string, intent: string, fee: number | null = null, terms: string[] = []) =>
        msgs.push({ ...base, direction: "in", kind: "reply", from_email: cr.email, to_email: FROM, subject: `Reply from ${cr.email}`, body: text, status: "received", parsed: { intent, fee, terms, source: "keywords" }, created_at: at(m) });
      const ev = (text: string) => evs.push({ ...base, text, created_at: at(m) });

      out(E.invite(ctx, cr.standard_fee));
      ev(`${cr.name} invited at ${inr(cr.standard_fee)}`);
      const patch: Record<string, unknown> = { last_outbound_at: at(m) };
      m += spec.replyMins[n] ?? 30;
      let replies = 0;
      const firstReply = () => { if (!patch.first_reply_at) patch.first_reply_at = at(m); replies++; };

      switch (plan.k) {
        case "accept": {
          firstReply(); reply(plan.text ?? "Yes, works for me", "accept");
          m += 1; out(E.confirm(ctx, cr.standard_fee));
          Object.assign(patch, { status: "confirmed", agreed_fee: cr.standard_fee, reason: `Creator clearly accepted ${inr(cr.standard_fee)}` });
          ev(`${cr.name}: Creator clearly accepted ${inr(cr.standard_fee)}`);
          break;
        }
        case "within": {
          firstReply(); reply(`My rate for this is ${inr(plan.fee)}`, "counter", plan.fee);
          m += 1; out(E.agree(ctx, plan.fee));
          ev(`${cr.name}: Asked ${inr(plan.fee)}, within approved max ${inr(cr.max_fee)}; offered it, awaiting explicit yes`);
          m += spec.step; firstReply(); reply("Yes, works for me", "accept");
          m += 1; out(E.confirm(ctx, plan.fee));
          Object.assign(patch, { status: "confirmed", agreed_fee: plan.fee, asked_fee: plan.fee, offer: plan.fee, fee_discussed: true, reason: `Creator clearly accepted ${inr(plan.fee)}` });
          ev(`${cr.name}: Creator clearly accepted ${inr(plan.fee)}`);
          break;
        }
        case "above": {
          firstReply(); reply(`I usually charge ${plan.fee / 1000}k for this`, "counter", plan.fee);
          m += 1; out(E.counter(ctx, cr.max_fee));
          ev(`${cr.name}: Asked ${inr(plan.fee)}, above max ${inr(cr.max_fee)}; one counter-offer at the max`);
          m += spec.step;
          if (plan.then === "yes") {
            firstReply(); reply("Okay, yes", "accept"); m += 1; out(E.confirm(ctx, cr.max_fee));
            Object.assign(patch, { status: "confirmed", agreed_fee: cr.max_fee, asked_fee: plan.fee, offer: cr.max_fee, counter_used: true, fee_discussed: true, reason: `Creator clearly accepted ${inr(cr.max_fee)}` });
            ev(`${cr.name}: Creator clearly accepted ${inr(cr.max_fee)}`);
          } else {
            firstReply(); reply(`Sorry, I'd still need ${plan.then / 1000}k, could you do ${plan.then / 1000}k?`, "counter", plan.then);
            m += 1; out(E.politeNo(ctx, cr.max_fee));
            const reason = `Still asked ${inr(plan.then)} after counter at max ${inr(cr.max_fee)}; politely declined`;
            Object.assign(patch, { status: "declined", asked_fee: plan.then, offer: cr.max_fee, counter_used: true, fee_discussed: true, reason });
            ev(`${cr.name}: ${reason}`);
          }
          break;
        }
        case "terms": {
          firstReply(); reply(plan.text, "accept", null, [plan.terms]);
          m += 1;
          const why = `Creator asked for terms not in the brief: ${plan.terms}`;
          out(E.escalation({ ...ctx, creatorEmail: cr.email, standard: cr.standard_fee, max: cr.max_fee, offer: cr.standard_fee }, why, plan.text, "https://your-desk.vercel.app"), MANAGER);
          out(E.holding(ctx));
          Object.assign(patch, { status: "needs_you", escalation_terms: plan.terms, reason: why, last_reply: plan.text });
          ev(`${cr.name}: ${why}`);
          break;
        }
        case "optout": {
          firstReply(); reply("Please stop emailing me", "opt_out");
          Object.assign(patch, { status: "declined", reason: "Creator asked not to be emailed again" });
          ev(`${cr.name}: Creator asked not to be emailed again`);
          break;
        }
        case "decline": {
          firstReply(); reply("Not this time, thanks", "decline");
          m += 1; out(E.thanksAnyway(ctx));
          Object.assign(patch, { status: "declined", reason: "Creator declined" });
          ev(`${cr.name}: Creator declined`);
          break;
        }
        case "unclear2": {
          firstReply(); reply("hmm let me think", "unclear");
          m += 1; out(E.clarify(ctx, cr.standard_fee));
          ev(`${cr.name}: Reply was unclear; asked once for clarification`);
          m += spec.step; firstReply(); reply("maybe, will see", "unclear");
          Object.assign(patch, { status: "declined", clarify_used: true, reason: "Reply was unclear after one clarification; treated as no" });
          ev(`${cr.name}: Reply was unclear after one clarification; treated as no`);
          break;
        }
        case "silent": {
          m = 0.5 + spec.remind; out(E.reminder(ctx, cr.standard_fee)); ev(`Reminder sent to ${cr.name}`);
          patch.reminder_sent_at = at(m);
          m += spec.close;
          Object.assign(patch, { status: "no_response", reason: "No reply after one reminder" });
          ev(`${cr.name}: No reply after one reminder`);
          break;
        }
      }
      patch.reply_count = replies;
      patch.closed_at = at(m);
      patch.updated_at = at(m);
      must(await sb.from("invitations").update(patch).eq("id", inv.id));
      lastMin = Math.max(lastMin, m);
    }

    const closeAt = at(lastMin + 1);
    must(await sb.from("campaigns").update({ status: "closed", closed_at: closeAt, summary_sent_at: closeAt }).eq("id", campaign.id));
    msgs.push({ campaign_id: campaign.id, direction: "out", kind: "summary", to_email: MANAGER, from_email: FROM, subject: `Creator outreach summary: ${spec.name}`, body: `Summary of ${spec.name} (sample data).`, status: "logged", created_at: closeAt });
    evs.push({ campaign_id: campaign.id, text: `Summary emailed to ${MANAGER}`, created_at: closeAt });
    must(await sb.from("messages").insert(msgs));
    must(await sb.from("events").insert(evs));
    console.log(`Seeded ${spec.name}: ${spec.invites.length} invites, ${msgs.length} emails`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
