"use client";
import { useState } from "react";
import { firstName, inr } from "@/lib/format";
import type { InvitationWithCreator } from "@/lib/types";

type Action = "approve" | "offer" | "decline";

/** Settle a "Needs you" item without leaving the desk. Each choice emails the creator. */
export default function DecisionForm({ inv, onDone }: { inv: InvitationWithCreator; onDone: () => void }) {
  const [fee, setFee] = useState(String(inv.pending_fee ?? inv.offer));
  const [note, setNote] = useState("");
  const [pick, setPick] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const name = firstName(inv.creator.name);
  const terms = !inv.escalation_terms || inv.escalation_terms === "question" ? "what they asked" : inv.escalation_terms;
  const n = Number(fee);
  const above = Number.isFinite(n) && n > inv.max_fee;

  const preview: Record<Action, string> = {
    approve: `Emails ${name} that ${terms} is approved and confirms the deal at ${inr(n)}.`,
    offer: `Emails ${name} that ${terms} isn't possible, and offers ${inr(n)} on the brief as it stands. CollabFlow takes it from there.`,
    decline: `Emails ${name} a polite no and closes this invite.`,
  };

  const send = async () => {
    if (!pick) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch(`/api/invitations/${inv.id}/decide`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: pick, fee: pick === "decline" ? null : n, note }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Couldn’t send");
      setPick(null);
      onDone();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="row wrap" style={{ gap: 8 }}>
        <label className="small" htmlFor={`fee-${inv.id}`} style={{ fontWeight: 600 }}>Fee</label>
        <input
          id={`fee-${inv.id}`}
          className="input num"
          style={{ width: 110 }}
          type="number"
          min={1}
          step={500}
          value={fee}
          onChange={(e) => setFee(e.target.value)}
        />
        <span className="small muted">max {inr(inv.max_fee)}</span>
      </div>
      {above && <div className="small" style={{ color: "var(--warn)" }}>Above the approved max. It will count against “Above approved max”.</div>}
      <div className="row wrap" style={{ gap: 6 }}>
        <button className={`btn ${pick === "approve" ? "forest" : ""}`} onClick={() => setPick("approve")}>Approve terms</button>
        <button className={`btn ${pick === "offer" ? "forest" : ""}`} onClick={() => setPick("offer")}>Offer without them</button>
        <button className={`btn ${pick === "decline" ? "forest" : ""}`} onClick={() => setPick("decline")}>Decline</button>
      </div>
      {pick && (
        <div className="stack" style={{ gap: 8, borderTop: "1px dashed var(--line-2)", paddingTop: 8 }}>
          <div className="small">{preview[pick]}</div>
          <textarea
            className="input"
            style={{ minHeight: 54 }}
            placeholder={`Optional note added to the email to ${name}`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            aria-label={`Note to ${name}`}
          />
          {err && <div className="small" style={{ color: "var(--bad)" }}>{err}</div>}
          <div className="row" style={{ gap: 6 }}>
            <button className="btn primary" disabled={busy || (pick !== "decline" && !(n > 0))} onClick={send}>
              {busy ? "Sending…" : `Send to ${name}`}
            </button>
            <button className="btn ghost" onClick={() => setPick(null)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
