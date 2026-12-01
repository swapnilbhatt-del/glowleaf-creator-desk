import { NextResponse } from "next/server";
import { decide, DeskError, type DecideAction } from "@/lib/desk";

const ACTIONS: DecideAction[] = ["approve", "offer", "decline"];

/** The manager settles a "Needs you" item: approve the terms, offer without them, or decline. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = (await req.json().catch(() => ({}))) as { action?: string; fee?: number | string | null; note?: string };
  if (!ACTIONS.includes(b.action as DecideAction)) return NextResponse.json({ error: "Choose approve, offer or decline." }, { status: 400 });
  const fee = b.fee === null || b.fee === undefined || b.fee === "" ? null : Number(b.fee);
  try {
    const result = await decide(id, b.action as DecideAction, fee, String(b.note ?? "").slice(0, 1000));
    return NextResponse.json(result);
  } catch (e) {
    if (e instanceof DeskError) return NextResponse.json({ error: e.message }, { status: 409 });
    throw e;
  }
}
