import { NextResponse } from "next/server";
import { db, must } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().replace(/[%,()]/g, "");
  if (q.length < 2) return NextResponse.json([]);
  const like = `%${q.replace(/^@/, "")}%`;
  const rows = must(
    await db().from("creators").select("id,name,handle,city,niche,email").or(`name.ilike.${like},handle.ilike.${like},city.ilike.${like}`).limit(8),
  );
  return NextResponse.json(rows);
}
