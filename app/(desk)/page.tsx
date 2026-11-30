import { redirect } from "next/navigation";
import { listCampaigns } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function Home() {
  const campaigns = await listCampaigns();
  const firstOwn = campaigns.find((c) => !c.is_sample) ?? campaigns[0];
  redirect(firstOwn ? `/campaigns/${firstOwn.id}` : "/upload");
}
