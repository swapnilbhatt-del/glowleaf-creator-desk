"use client";
import { useEffect, useState } from "react";
import { countShort, dateTime, firstName, inr, inrShort, pct } from "@/lib/format";
import type { Campaign, DeskEvent, InvitationWithCreator, Message } from "@/lib/types";
import { TERMINAL } from "@/lib/types";
import DecisionForm from "./DecisionForm";
import { Avatar, Status } from "./ui";

const KIND_LABEL: Record<string, string> = {
  invite: "Invitation",
  reminder: "Reminder",
  agree: "Fee agreed, asks for yes",
  counter: "Counter-offer",
  decline: "Polite no",
  confirm: "Confirmation",
  clarify: "Clarification",
  holding: "Holding reply",
  offer: "Your offer without the extra terms",
  closed: "Campaign closed notice",
  escalation: "Escalation to manager",
  reply: "Creator reply",
};

export default function CreatorDrawer({
  inv, campaign, messages, events, onClose, onSent,
}: {
  inv: InvitationWithCreator;
  campaign: Campaign;
  messages: Message[];
  events: DeskEvent[];
  onClose: () => void;
  onSent: () => void;
}) {
  const [tab, setTab] = useState<"conv" | "time" | "details">("conv");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const cr = inv.creator;
  const closed = TERMINAL.includes(inv.status);
  const convo = [...messages].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const top = Math.max(inv.max_fee, inv.asked_fee ?? 0) * 1.08;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const send = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch(`/api/invitations/${inv.id}/reply`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Couldn’t send");
      setText("");
      onSent();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="scrim" onClick={onClose}>
      <div className="drawer" role="dialog" aria-label={`${cr.name}, ${inv.invite_code}`} onClick={(e) => e.stopPropagation()}>
        <div className="drawer-h">
          <div className="row between" style={{ alignItems: "flex-start" }}>
            <div className="row" style={{ gap: 14 }}>
              <Avatar name={cr.name} size="lg" />
              <div>
                <h2 style={{ fontSize: 22 }}>{cr.name}</h2>
                <div className="row wrap small muted" style={{ gap: 8 }}>
                  {cr.niche && <span className="chip">{cr.niche}</span>}
                  <span>{inv.invite_code}</span>
                  <span>{cr.email}</span>
                </div>
              </div>
            </div>
            <button className="x" aria-label="Close" onClick={onClose}>×</button>
          </div>
          <div className="row wrap" style={{ gap: 10 }}>
            <Status s={inv.status} />
            <span className="small">{inv.reason ?? "Invitation sent, waiting for a reply"}</span>
          </div>
          <div className="mini">
            <div><span>Standard</span><b className="num">{inr(inv.standard_fee)}</b></div>
            <div><span>Approved max</span><b className="num">{inr(inv.max_fee)}</b></div>
            <div><span>They asked</span><b className="num">{inr(inv.asked_fee)}</b></div>
            <div><span>{inv.status === "confirmed" ? "Agreed" : "Last offer"}</span><b className="num">{inr(inv.agreed_fee ?? inv.offer)}</b></div>
            <div><span>Replies</span><b className="num">{inv.reply_count}</b></div>
          </div>
          <div className="feebar" style={{ gridTemplateColumns: "48px 1fr 70px" }} role="img" aria-label={`Standard ${inr(inv.standard_fee)}, approved max ${inr(inv.max_fee)}, on the table ${inr(inv.agreed_fee ?? inv.offer)}`}>
            <span className="small muted">{inrShort(inv.standard_fee)}</span>
            <div className="track">
              <div className="fill" style={{ width: `${(inv.max_fee / top) * 100}%` }} />
              <div className="fill deal" style={{ width: `${((inv.agreed_fee ?? inv.offer) / top) * 100}%`, opacity: inv.status === "confirmed" ? 1 : 0.45 }} />
              {inv.asked_fee && <div className="std" style={{ left: `${(inv.asked_fee / top) * 100}%`, background: "var(--accent)" }} title={`Asked ${inr(inv.asked_fee)}`} />}
            </div>
            <span className="small muted r">max {inrShort(inv.max_fee)}</span>
          </div>
          <div className="tabs" role="tablist">
            <button role="tab" className={tab === "conv" ? "on" : ""} onClick={() => setTab("conv")}>Conversation <span className="count">{messages.length}</span></button>
            <button role="tab" className={tab === "time" ? "on" : ""} onClick={() => setTab("time")}>Timeline</button>
            <button role="tab" className={tab === "details" ? "on" : ""} onClick={() => setTab("details")}>Details</button>
          </div>
        </div>

        <div className="drawer-b">
          {tab === "conv" &&
            convo.map((m) => (
              <div key={m.id} className={`msg ${m.direction === "in" ? "in" : ""} ${m.kind === "escalation" ? "esc" : ""}`}>
                <div className="mh">
                  <b>{KIND_LABEL[m.kind] ?? m.kind}</b>
                  <span>{dateTime(m.created_at)} · {m.status.startsWith("failed") ? "failed" : m.status}</span>
                </div>
                {m.direction === "out" && <div className="small" style={{ fontWeight: 600 }}>{m.subject}</div>}
                <pre>{m.body}</pre>
                {m.direction === "in" && m.parsed && (
                  <div className="row wrap small" style={{ gap: 6 }}>
                    <span className="chip">Intent: {m.parsed.intent}</span>
                    {m.parsed.fee !== null && <span className="chip">Fee named {inr(m.parsed.fee)}</span>}
                    {m.parsed.terms.map((t) => <span key={t} className="chip st-needs_you">{t}</span>)}
                    <span className="muted">{m.parsed.source === "ai" ? "Read by Claude" : "Read by keyword rules"}{m.parsed.note ? ` · ${m.parsed.note}` : ""}</span>
                  </div>
                )}
              </div>
            ))}
          {tab === "time" && (
            <div className="feed" style={{ maxHeight: "none" }}>
              {[...events].reverse().map((e) => (
                <div key={e.id}><i /><span>{e.text}<small>{dateTime(e.created_at)}</small></span></div>
              ))}
            </div>
          )}
          {tab === "details" && (
            <dl className="kv card card-pad">
              <dt>Handle</dt><dd>{cr.handle ?? "–"}</dd>
              <dt>City</dt><dd>{cr.city ?? "–"}</dd>
              <dt>Followers</dt><dd className="num">{countShort(cr.followers)}</dd>
              <dt>Engagement rate</dt><dd className="num">{cr.er !== null ? pct(cr.er, 1) : "–"}</dd>
              <dt>Avg views</dt><dd className="num">{countShort(cr.avg_views)}</dd>
              <dt>Creator ID</dt><dd>{cr.creator_code ?? "–"}</dd>
              <dt>Campaign</dt><dd>{campaign.name}</dd>
              <dt>Counter used</dt><dd>{inv.counter_used ? "Yes" : "No"}</dd>
              <dt>Clarification used</dt><dd>{inv.clarify_used ? "Yes" : "No"}</dd>
              <dt>Reminder sent</dt><dd>{inv.reminder_sent_at ? dateTime(inv.reminder_sent_at) : "No"}</dd>
              <dt>Do not email</dt><dd>{cr.do_not_email ? "Yes" : "No"}</dd>
            </dl>
          )}
        </div>

        <div className="drawer-f">
          {inv.status === "needs_you" && (
            <div className="decision" style={{ marginBottom: 6 }}>
              <b className="small">Your decision: {inv.reason}</b>
              <DecisionForm inv={inv} onDone={onSent} />
            </div>
          )}
          <label className="small" htmlFor="sim"><b>Reply as {firstName(cr.name)}</b> <span className="muted">to test CollabFlow without real email</span></label>
          {closed && <div className="muted small">This invitation is closed. Later replies are logged and nothing more is sent.</div>}
          <textarea id="sim" className="input" placeholder="Type what the creator writes back…" value={text} onChange={(e) => setText(e.target.value)} />
          {err && <div className="small" style={{ color: "var(--bad)" }}>{err}</div>}
          <div className="row between">
            <div className="pills">
              {["Yes, happy to do it!", "I usually charge 25k for a reel", "Sounds good but I'd need 3 months exclusivity", "hmm let me think"].map((s) => (
                <button key={s} onClick={() => setText(s)}>{s.length > 22 ? s.slice(0, 22) + "…" : s}</button>
              ))}
            </div>
            <button className="btn primary" disabled={busy || !text.trim()} onClick={send}>{busy ? "Sending…" : "Send as creator"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
