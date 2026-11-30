import { NextResponse } from "next/server";
import { db, must } from "@/lib/db";
import { bucket } from "@/lib/format";
import { listCampaigns } from "@/lib/data";

export const dynamic = "force-dynamic";

export async function GET() {
  const campaigns = await listCampaigns();
  const invs = must(await db().from("invitations").select("campaign_id,status")) as { campaign_id: string; status: string }[];
  const out = campaigns.map((c) => {
    const counts: Record<string, number> = { confirmed: 0, needs_you: 0, in_conversation: 0, declined: 0, no_response: 0 };
    for (const i of invs) if (i.campaign_id === c.id) counts[bucket(i.status)]!++;
    return { id: c.id, name: c.name, status: c.status, created_at: c.created_at, is_sample: c.is_sample, counts };
  });
  return NextResponse.json(out);
}
