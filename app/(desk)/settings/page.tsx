"use client";
import { useEffect, useState } from "react";
import type { Settings } from "@/lib/types";
import { useJson, useToast } from "@/components/ui";
import { ago } from "@/lib/format";

type S = Settings & { ai: boolean; resendKey: boolean; gmail: string | null };

const PRESETS = [
  { name: "Demo", r: 2, c: 2, d: "Reminder after 2 min, closed 2 min later. For walkthroughs." },
  { name: "Two-hour window", r: 45, c: 45, d: "Reminder at 45 min, closed by 90 min, summary inside 2 hours." },
  { name: "Realistic", r: 1440, c: 1440, d: "Reminder after a day, closed a day later." },
];

function mins(n: number) {
  if (n % 1440 === 0) return `${n / 1440} day${n === 1440 ? "" : "s"}`;
  if (n % 60 === 0) return `${n / 60} h`;
  return `${n} min`;
}

export default function SettingsPage() {
  const { data, reload } = useJson<S>("/api/settings");
  const [f, setF] = useState<S | null>(null);
  const [saving, setSaving] = useState(false);
  const { toast, node } = useToast();
  useEffect(() => { if (data) setF(data); }, [data]);
  if (!f) return <div className="page"><div className="card empty">Loading…</div></div>;
  const set = (patch: Partial<S>) => setF({ ...f, ...patch });

  const save = async () => {
    setSaving(true);
    const r = await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
    setSaving(false);
    toast(r.ok ? "Settings saved. New campaigns use them." : "Couldn’t save");
    reload();
  };

  return (
    <div className="page" style={{ maxWidth: 900 }}>
      {node}
      <div>
        <h1 style={{ fontSize: 30 }}>Timing and email</h1>
        <p className="muted" style={{ margin: "6px 0 0" }}>How long CollabFlow waits before following up, and how emails leave.</p>
      </div>

      <section className="card card-pad">
        <div className="card-h"><h3>Follow-up timing</h3><span className="muted small">Worst case a silent creator closes {mins(f.reminder_minutes + f.close_minutes)} after their last email</span></div>
        <div className="grid g3" style={{ marginBottom: 16 }}>
          {PRESETS.map((p) => {
            const on = f.reminder_minutes === p.r && f.close_minutes === p.c;
            return (
              <button key={p.name} className="card card-pad" style={{ textAlign: "left", cursor: "pointer", borderColor: on ? "var(--accent)" : undefined, background: on ? "var(--accent-soft)" : undefined }} onClick={() => set({ reminder_minutes: p.r, close_minutes: p.c })}>
                <b>{p.name}</b>
                <div className="muted small">{p.d}</div>
              </button>
            );
          })}
        </div>
        <div className="grid g2">
          <div className="field">
            <label htmlFor="rm">Send one reminder after (minutes)</label>
            <input id="rm" className="input num" type="number" min={1} value={f.reminder_minutes} onChange={(e) => set({ reminder_minutes: Number(e.target.value) })} />
            <span className="hint">{mins(f.reminder_minutes)} of silence</span>
          </div>
          <div className="field">
            <label htmlFor="cm">Then mark as no response after (minutes)</label>
            <input id="cm" className="input num" type="number" min={1} value={f.close_minutes} onChange={(e) => set({ close_minutes: Number(e.target.value) })} />
            <span className="hint">{mins(f.close_minutes)} after the reminder</span>
          </div>
        </div>
      </section>

      <section className="card card-pad">
        <div className="card-h"><h3>Sending</h3><span className="chip">{f.email_mode === "resend" ? "Send through Resend" : f.email_mode === "smtp" ? "Send through Gmail" : "Record only"}</span></div>
        <div className="stack" style={{ gap: 14 }}>
          <div className="field">
            <label>Email mode</label>
            <div className="pills">
              <button className={f.email_mode === "record" ? "on" : ""} onClick={() => set({ email_mode: "record" })}>Record only</button>
              <button className={f.email_mode === "smtp" ? "on" : ""} onClick={() => set({ email_mode: "smtp" })}>Send through Gmail</button>
              <button className={f.email_mode === "resend" ? "on" : ""} onClick={() => set({ email_mode: "resend" })}>Send through Resend</button>
            </div>
            <span className="hint">
              {f.email_mode === "record"
                ? "Record only: nothing leaves, every email shows in the dashboard."
                : f.email_mode === "smtp"
                  ? f.gmail
                    ? `Emails go to every creator on your lists from ${f.gmail}. Creators reply to that inbox. Gmail allows about 500 emails a day.`
                    : "Gmail settings (SMTP_USER, SMTP_PASSWORD) aren't set on the server yet, so sends will be logged as failed."
                : f.resendKey
                  ? "Emails are delivered through Resend and also shown in the dashboard."
                  : "RESEND_API_KEY isn't set on the server yet, so sends will be logged as failed."}
            </span>
          </div>
          <div className="field">
            <label htmlFor="from">From address</label>
            <input id="from" className="input" value={f.from_address} onChange={(e) => set({ from_address: e.target.value })} />
            <span className="hint">{f.email_mode === "smtp" ? "With Gmail only the name before <…> is used; the address is always the Gmail account's." : "Resend test mode allows only onboarding@resend.dev until your domain is verified"}</span>
          </div>
          <div className="field">
            <label htmlFor="demo">Demo: deliver every email to</label>
            <input id="demo" className="input" placeholder="you@example.com" value={f.demo_redirect ?? ""} onChange={(e) => set({ demo_redirect: e.target.value })} />
            <span className="hint">Leave empty in production</span>
          </div>
          <div className="field">
            <label htmlFor="inb">Inbound reply domain</label>
            <input id="inb" className="input" placeholder="replies.yourdomain.com" value={f.inbound_domain ?? ""} onChange={(e) => set({ inbound_domain: e.target.value })} />
            <span className="hint">Creators reply to reply+token@this-domain, so replies match their thread even if the subject changes. Point the domain’s inbound webhook at /api/inbound.</span>
          </div>
          {f.gmail && (
            <div className="field">
              <label>Replies from your Gmail inbox</label>
              <span className="hint">
                Every minute CollabFlow reads creator replies to its emails in {f.gmail.replace(/^.*</, "").replace(">", "")}, and continues each negotiation on its own. Your emails stay unread and untouched.
                {f.inbox_checked_at ? ` Last checked ${ago(f.inbox_checked_at)}: ${f.inbox_status ?? "ok"}.` : " Not checked yet."}
              </span>
            </div>
          )}
          <div className="field">
            <label>Reading replies</label>
            <span className="hint">{f.ai ? "Claude reads each reply (ANTHROPIC_API_KEY is set), with keyword rules as the fallback." : "Keyword rules read each reply. Add ANTHROPIC_API_KEY on the server to have Claude read them."}</span>
          </div>
        </div>
      </section>

      <div><button className="btn primary" disabled={saving} onClick={save}>{saving ? "Saving…" : "Save settings"}</button></div>
    </div>
  );
}
