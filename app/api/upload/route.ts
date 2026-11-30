import { NextResponse } from "next/server";
import { startCampaigns } from "@/lib/desk";
import { parseWorkbook } from "@/lib/upload";

export const maxDuration = 60;

export async function POST(req: Request) {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ errors: ["Choose an .xlsx file first."] }, { status: 400 });
  if (file.size > 5 * 1024 * 1024) return NextResponse.json({ errors: ["File is over 5 MB."] }, { status: 400 });
  const parsed = await parseWorkbook(await file.arrayBuffer());
  if (parsed.errors.length) return NextResponse.json({ errors: parsed.errors }, { status: 422 });
  const ids = await startCampaigns(parsed.creators, parsed.campaigns, file.name);
  return NextResponse.json({ campaignIds: ids });
}
