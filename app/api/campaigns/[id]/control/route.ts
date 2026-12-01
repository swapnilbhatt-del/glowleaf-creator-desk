import { NextResponse } from "next/server";
import { controlCampaign, DeskError, type ControlAction } from "@/lib/desk";

const ACTIONS: ControlAction[] = ["pause", "resume", "close"];

/** Pause reminders, resume them, or close the campaign now. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = (await req.json().catch(() => ({}))) as { action?: string; notify?: boolean };
  if (!ACTIONS.includes(b.action as ControlAction)) return NextResponse.json({ error: "Choose pause, resume or close." }, { status: 400 });
  try {
    return NextResponse.json(await controlCampaign(id, b.action as ControlAction, b.notify !== false));
  } catch (e) {
    if (e instanceof DeskError) return NextResponse.json({ error: e.message }, { status: 409 });
    throw e;
  }
}
