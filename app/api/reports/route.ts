import { NextResponse } from "next/server";
import { reportData, type Period } from "@/lib/data";

export const dynamic = "force-dynamic";
const PERIODS: Period[] = ["30d", "quarter", "last_quarter", "fy", "all"];

export async function GET(req: Request) {
  const p = new URL(req.url).searchParams.get("period") as Period;
  return NextResponse.json(await reportData(PERIODS.includes(p) ? p : "all"));
}
