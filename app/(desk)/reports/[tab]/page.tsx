import { notFound } from "next/navigation";
import Reports from "@/components/Reports";

export default async function Page({ params }: { params: Promise<{ tab: string }> }) {
  const { tab } = await params;
  if (!["campaigns", "creators", "cohorts"].includes(tab)) notFound();
  return <Reports tab={tab as "campaigns" | "creators" | "cohorts"} />;
}
