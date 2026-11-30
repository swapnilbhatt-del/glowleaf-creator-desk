import { NextResponse } from "next/server";
import { db, must } from "@/lib/db";
import { handleReply } from "@/lib/desk";

/** "Reply as creator": test the desk without real email. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { text } = (await req.json().catch(() => ({}))) as { text?: string };
  if (!text?.trim()) return NextResponse.json({ error: "Write what the creator says first." }, { status: 400 });
  const inv = must(await db().from("invitations").select("id, creator:creators(email)").eq("id", id).maybeSingle()) as
    | { id: string; creator: { email: string } }
    | null;
  if (!inv) return NextResponse.json({ error: "Invitation not found" }, { status: 404 });
  const result = await handleReply(id, text.trim().slice(0, 5000), inv.creator.email);
  return NextResponse.json(result);
}
