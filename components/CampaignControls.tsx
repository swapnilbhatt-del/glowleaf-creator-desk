"use client";
import { useState } from "react";
import type { Campaign } from "@/lib/types";

/** Pause / resume reminders and close a campaign early. */
export default function CampaignControls({ campaign, open, onDone }: { campaign: Campaign; open: number; onDone: (msg: string) => void }) {
  const [confirming, setConfirming] = useState(false);
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (campaign.status === "closed") return null;

  const run = async (action: "pause" | "resume" | "close") => {
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch(`/api/campaigns/${campaign.id}/control`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, notify }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Couldn’t update the campaign");
      setConfirming(false);
      onDone(action === "pause" ? "Reminders paused" : action === "resume" ? "Reminders resumed" : "Campaign closed, summary sent");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {campaign.status === "running" ? (
        <button className="btn" disabled={busy} onClick={() => run("pause")} title="Stop reminders and no-response closing. Replies are still answered.">
          Pause reminders
        </button>
      ) : (
        <button className="btn forest" disabled={busy} onClick={() => run("resume")} title="Restart reminders; the waiting clock starts again from now.">
          Resume
        </button>
      )}
      <button className="btn" disabled={busy} onClick={() => setConfirming(true)}>Close now</button>
      {confirming && (
        <div className="scrim" style={{ alignItems: "center", justifyContent: "center" }} onClick={() => !busy && setConfirming(false)}>
          <div className="card card-pad" role="dialog" aria-label="Close campaign now" style={{ width: "min(440px, calc(100% - 32px))" }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ fontSize: 20, marginBottom: 8 }}>Close {campaign.name} now?</h3>
            <p className="small" style={{ margin: "0 0 12px" }}>
              {open
                ? `${open} creator${open === 1 ? " is" : "s are"} still in conversation. They’ll be marked “Closed early by you” and CollabFlow stops emailing them.`
                : "Nobody is still in conversation."}{" "}
              Confirmed deals and decisions waiting on you stay as they are. The summary goes to {campaign.manager_email}.
            </p>
            {open > 0 && (
              <label className="row small" style={{ marginBottom: 12, gap: 8 }}>
                <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
                Email {open === 1 ? "that creator" : `those ${open} creators`} that the campaign has closed
              </label>
            )}
            {err && <div className="small" style={{ color: "var(--bad)", marginBottom: 8 }}>{err}</div>}
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <button className="btn ghost" disabled={busy} onClick={() => setConfirming(false)}>Cancel</button>
              <button className="btn primary" disabled={busy} onClick={() => run("close")}>{busy ? "Closing…" : "Close and send summary"}</button>
            </div>
          </div>
        </div>
      )}
      {err && !confirming && <span className="small" style={{ color: "var(--bad)" }}>{err}</span>}
    </>
  );
}
