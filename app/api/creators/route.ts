import { NextResponse } from "next/server";
import { creatorDirectory } from "@/lib/data";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await creatorDirectory());
}
