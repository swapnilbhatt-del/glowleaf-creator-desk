"use client";
import { use, useMemo, useState } from "react";
import type { CampaignDetail } from "@/lib/data";
import {
  ago, bucket, dateLong, dateShort, dateTime, daysLeft, duration, firstName, inr, inrShort, pct, STATUS_LABEL, timeOnly, toCsv,
} from "@/lib/format";
import type { InvitationWithCreator } from "@/lib/types";
import { Avatar, BUCKETS, download, Icon, Ring, Status, STATUS_COLOR, useJson, useToast } from "@/components/ui";
import CreatorDrawer from "@/components/CreatorDrawer";
import DecisionForm from "@/components/DecisionForm";
import CampaignControls from "@/components/CampaignControls";

const ORDER: Record<string, number> = { needs_you: 0, in_conversation: 1, invited: 1, confirmed: 2, declined: 3, no_response: 4 };

export default function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, error, reload } = useJson<CampaignDetail>(`/api/campaigns/${id}`, 5000);
  const [openId, setOpenId] = useState<string | null>(null);
  const { toast, node } = useToast();

  if (error) return <div className="page"><div className="card empty">Couldn’t load this campaign: {error}</div></div>;
  if (!data) return <div className="page"><div className="card empty">Loading campaign…</div></div>;

  const { campaign: c, invitations: invs, messages, events } = data;
  const counts: Record<string, number> = { confirmed: 0, needs_you: 0, in_conversation: 0, declined: 0, no_response: 0 };
  for (const i of invs) counts[bucket(i.status)]!++;
  const total = invs.length;
  const accounted = total - counts.in_conversation!;
  const deals = invs.filter((i) => i.status === "confirmed");
  const spend = deals.reduce((a, i) => a + (i.agreed_fee ?? 0), 0);
  const ceiling = invs.reduce((a, i) => a + i.max_fee, 0);
  const kept = deals.reduce((a, i) => a + (i.max_fee - (i.agreed_fee ?? 0)), 0);
  const above = deals.filter((i) => (i.agreed_fee ?? 0) > i.max_fee).length;
  const replied = invs.filter((i) => i.reply_count > 0);
  const firsts = invs.filter((i) => i.first_reply_at).map((i) => new Date(i.first_reply_at!).getTime() - new Date(i.created_at).getTime());
  const avgFirst = firsts.length ? firsts.reduce((a, b) => a + b, 0) / firsts.length : null;
  const waiting = invs.filter((i) => i.status === "needs_you");
  const sent = messages.filter((m) => m.direction === "out").length;
  const open = invs.find((i) => i.id === openId) ?? null;

  const copySummary = async () => {
    const lines = [
      `${c.name}: ${accounted}/${total} accounted for`,
      `Deals locked: ${deals.length} of ${total} (${pct(total ? deals.length / total : 0)})`,
      `Committed spend: ${inr(spend)} of ${inr(ceiling)} approved`,
      `Needs your decision: ${waiting.length}`,
      "",
      ...invs.map((i) => `${i.invite_code} ${i.creator.name}: ${STATUS_LABEL[i.status]}${i.agreed_fee ? ` at ${inr(i.agreed_fee)}` : ""}. ${i.reason ?? ""}`),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      toast("Summary copied");
    } catch {
      toast("Couldn’t reach the clipboard");
    }
  };
  const exportCsv = () => {
    const rows = [
      ["invite_id", "creator", "email", "niche", "status", "standard_fee", "max_fee", "asked_fee", "last_offer", "agreed_fee", "replies", "where_it_stands"],
      ...invs.map((i) => [i.invite_code, i.creator.name, i.creator.email, i.creator.niche, STATUS_LABEL[i.status], i.standard_fee, i.max_fee, i.asked_fee, i.offer, i.agreed_fee, i.reply_count, i.reason]),
    ];
    download(`${c.name.replace(/\W+/g, "_")}_${c.id.slice(0, 6)}.csv`, toCsv(rows));
  };

  return (
    <div className="page">
      {node}
      <div className="row between wrap no-print">
        <div className="muted small">
          {c.is_sample ? "Sample campaign · " : ""}Uploaded {dateTime(c.created_at)} from {c.source_file ?? "a list"}
        </div>
        <div className="row wrap">
          <CampaignControls campaign={c} open={counts.in_conversation!} onDone={(m) => { reload(); toast(m); }} />
          <button className="btn" onClick={copySummary}>{Icon.copy}Copy summary</button>
          <button className="btn" onClick={exportCsv}>{Icon.download}Export CSV</button>
        </div>
      </div>

      <section className="hero" aria-label="Campaign overview">
        <div>
          <div className="tag">
            <span className="chip">{c.status === "closed" ? "Closed" : c.status === "paused" ? "Paused" : "Running"}</span>
            <span style={{ opacity: 0.8 }}>
              {c.status === "closed" && c.closed_at
                ? `Every creator accounted for in ${duration(new Date(c.closed_at).getTime() - new Date(c.created_at).getTime())}`
                : c.status === "paused"
                  ? `Reminders paused ${ago(c.paused_at)}; replies are still answered`
                  : `${total - accounted} still in conversation`}
            </span>
          </div>
          <h1>{c.name}</h1>
          <div className="facts">
            <div><span>Deliverables</span><b>{c.deliverables}</b></div>
            <div><span>Post by</span><b>{dateLong(c.post_deadline)}, {daysLeft(c.post_deadline)}</b></div>
            <div><span>Approved budget</span><b className="num">{inr(ceiling)}</b></div>
            <div><span>Reporting to</span><b>{c.manager_email}</b></div>
          </div>
        </div>
        <div className="ring-box">
          <Ring counts={counts} label={`${accounted}/${total}`} sub="accounted for" dark />
          <div>
            <div className="ring-legend">
              <span><i style={{ background: STATUS_COLOR.confirmed }} />{counts.confirmed} confirmed</span>
              <span><i style={{ background: STATUS_COLOR.needs_you }} />{counts.needs_you} need you</span>
              <span><i style={{ background: STATUS_COLOR.in_conversation }} />{counts.in_conversation} in conversation</span>
              <span><i style={{ background: STATUS_COLOR.declined }} />{counts.declined! + counts.no_response!} closed without a deal</span>
            </div>
            <div className="faces">
              {invs.slice(0, 6).map((i) => <Avatar key={i.id} name={i.creator.name} />)}
              {invs.length > 6 && <span className="av">+{invs.length - 6}</span>}
            </div>
          </div>
        </div>
      </section>

      <section className="grid g6" aria-label="Key numbers" style={{ gridTemplateColumns: "repeat(5, minmax(0,1fr))" }}>
        <div className="card kpi">
          <div className="k">Deals locked</div>
          <div className="v num">{deals.length} <small>/ {total}</small></div>
          <div className="s">{pct(total ? deals.length / total : 0)} conversion</div>
        </div>
        <div className="card kpi">
          <div className="k">Committed spend</div>
          <div className="v num">{inr(spend)}</div>
          <div className="bar" title="Committed vs approved budget"><span style={{ width: `${ceiling ? Math.min(100, (spend / ceiling) * 100) : 0}%` }} /></div>
          <div className="s">of {inrShort(ceiling)} approved across all invites</div>
        </div>
        <div className={`card kpi ${above ? "warn" : "good"}`}>
          <div className="k">Above approved max</div>
          <div className="v num">{above}</div>
          <div className="s"><b className="num">{inr(kept)}</b> kept under ceilings</div>
        </div>
        <div className="card kpi">
          <div className="k">Reply rate</div>
          <div className="v num">{pct(total ? replied.length / total : 0)}</div>
          <div className="s">Avg first reply in <b>{duration(avgFirst)}</b></div>
        </div>
        <div className={`card kpi ${waiting.length ? "warn" : ""}`}>
          <div className="k">Needs your decision</div>
          <div className="v num">{waiting.length}</div>
          <div className="s">{waiting.length ? "Terms outside the brief" : "Nothing waiting on you"}</div>
        </div>
      </section>

      <section className="grid g3">
        <div className="card card-pad">
          <div className="card-h"><h3>Outreach funnel</h3><span className="muted small">{sent} emails sent</span></div>
          <div className="funnel">
            {[
              ["Invited", total],
              ["Replied", replied.length],
              ["Discussed fee", invs.filter((i) => i.fee_discussed).length],
              ["Confirmed", deals.length],
            ].map(([k, v]) => (
              <div className="f" key={k}>
                <span>{k}</span>
                <div className="track"><span style={{ width: `${total ? ((v as number) / total) * 100 : 0}%` }} /></div>
                <b className="num">{v}</b>
              </div>
            ))}
          </div>
        </div>
        <div className="card card-pad">
          <div className="card-h"><h3>Outcomes</h3><span className="muted small">{accounted} of {total} closed</span></div>
          <div className="row" style={{ gap: 20 }}>
            <Ring counts={counts} size={120} label={String(total)} sub="creators" />
            <div className="ring-legend">
              {BUCKETS.map((k) => (
                <span key={k}><i style={{ background: STATUS_COLOR[k] }} />{STATUS_LABEL[k]} <b className="num" style={{ marginLeft: "auto", paddingLeft: 12 }}>{counts[k]}</b></span>
              ))}
            </div>
          </div>
        </div>
        <div className="card card-pad">
          <div className="card-h"><h3>Fee position by creator</h3><span className="muted small">Bar to approved max, solid = deal</span></div>
          <FeePositions invs={invs} />
        </div>
      </section>

      <div className="split">
        <CreatorsAndLog invs={invs} messages={data.messages} onOpen={setOpenId} />
        <div className="stack">
          <section className="card card-pad" aria-label="Your decisions">
            <div className="card-h"><h3>Your decisions</h3><span className="muted small">{waiting.length ? `${waiting.length} waiting` : "All clear"}</span></div>
            {!waiting.length && <p className="muted small" style={{ margin: 0 }}>Exclusivity, ad usage and other terms outside the brief land here and in your inbox.</p>}
            <div className="stack" style={{ gap: 10 }}>
              {waiting.map((i) => (
                <article className="decision" key={i.id}>
                  <div className="row">
                    <Avatar name={i.creator.name} />
                    <div><b>{i.creator.name}</b> <span className="muted small">{i.invite_code}</span></div>
                  </div>
                  <div className="small">{i.reason}</div>
                  <div className="row small"><span>On table <b className="num">{inr(i.offer)}</b></span><span className="muted">·</span><span>Max <b className="num">{inr(i.max_fee)}</b></span></div>
                  {i.last_reply && <div className="quote small">{i.last_reply}</div>}
                  <DecisionForm inv={i} onDone={() => { reload(); toast(`Sent to ${firstName(i.creator.name)}`); }} />
                  <div className="row small" style={{ gap: 12 }}>
                    <button className="btn ghost" style={{ padding: 0 }} onClick={() => setOpenId(i.id)}>Open conversation</button>
                    <a className="muted" href={`mailto:${i.creator.email}?subject=${encodeURIComponent(`[${i.invite_code}] Re: ${c.name}`)}`}>or write to {firstName(i.creator.name)} yourself</a>
                  </div>
                </article>
              ))}
            </div>
          </section>
          <section className="card card-pad">
            <div className="card-h"><h3>Campaign brief</h3></div>
            <dl className="kv">
              <dt>Product</dt><dd>{c.name}</dd>
              <dt>Creators invited</dt><dd className="num">{total}</dd>
              <dt>Deliverables</dt><dd>{c.deliverables}</dd>
              <dt>Post by</dt><dd>{dateShort(c.post_deadline)}</dd>
              <dt>Source file</dt><dd style={{ wordBreak: "break-all" }}>{c.source_file ?? "–"}</dd>
              <dt>Uploaded</dt><dd>{dateTime(c.created_at)}</dd>
              <dt>Reminder after</dt><dd>{duration(c.reminder_minutes * 60000)}</dd>
              <dt>Email mode</dt><dd>{c.email_mode === "resend" ? "Send through Resend" : c.email_mode === "smtp" ? "Send through Gmail" : "Record only"}</dd>
            </dl>
          </section>
          <section className="card card-pad" aria-label="Live activity">
            <div className="card-h"><h3>Live activity</h3><span className="muted small">{events.length} events</span></div>
            <div className="feed">
              {events.map((e) => (
                <div key={e.id}><i /><span>{e.text}<small>{ago(e.created_at)}</small></span></div>
              ))}
            </div>
          </section>
        </div>
      </div>

      {open && <CreatorDrawer inv={open} campaign={c} messages={messages.filter((m) => m.invitation_id === open.id)} events={events.filter((e) => e.invitation_id === open.id)} onClose={() => setOpenId(null)} onSent={reload} />}
    </div>
  );
}

function FeePositions({ invs }: { invs: InvitationWithCreator[] }) {
  const sorted = [...invs].sort((a, b) => b.max_fee - a.max_fee);
  const top = Math.max(1, ...invs.map((i) => Math.max(i.max_fee, i.asked_fee ?? 0, i.agreed_fee ?? 0)));
  return (
    <div className="stack" style={{ gap: 10 }}>
      {sorted.map((i) => {
        const deal = i.status === "confirmed";
        const val = deal ? i.agreed_fee ?? 0 : i.max_fee;
        return (
          <div className="feebar" key={i.id} title={`Standard ${inr(i.standard_fee)}, max ${inr(i.max_fee)}`}>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{i.creator.name}</span>
            <div className="track">
              <div className={`fill ${deal ? "deal" : ""}`} style={{ width: `${(val / top) * 100}%` }} />
              <div className="std" style={{ left: `${(i.standard_fee / top) * 100}%` }} />
            </div>
            <b className="num r">{inrShort(val)}</b>
          </div>
        );
      })}
    </div>
  );
}

function CreatorsAndLog({ invs, messages, onOpen }: { invs: InvitationWithCreator[]; messages: CampaignDetail["messages"]; onOpen: (id: string) => void }) {
  const [tab, setTab] = useState<"creators" | "log">("creators");
  const [q, setQ] = useState("");
  const [niche, setNiche] = useState("");
  const [sort, setSort] = useState("attention");
  const [st, setSt] = useState("all");
  const [openMsg, setOpenMsg] = useState<string | null>(null);
  const niches = [...new Set(invs.map((i) => i.creator.niche).filter(Boolean))] as string[];
  const byInv = useMemo(() => {
    const m = new Map<string, { n: number; last: string | null }>();
    for (const msg of messages) {
      if (!msg.invitation_id) continue;
      const cur = m.get(msg.invitation_id) ?? { n: 0, last: null };
      cur.n++;
      if (!cur.last || msg.created_at > cur.last) cur.last = msg.created_at;
      m.set(msg.invitation_id, cur);
    }
    return m;
  }, [messages]);

  const rows = invs
    .filter((i) => st === "all" || bucket(i.status) === st)
    .filter((i) => !niche || i.creator.niche === niche)
    .filter((i) => {
      const s = q.trim().toLowerCase();
      return !s || [i.creator.name, i.creator.handle, i.creator.city, i.invite_code].some((v) => v?.toLowerCase().includes(s));
    })
    .sort((a, b) => {
      if (sort === "id") return a.invite_code.localeCompare(b.invite_code);
      if (sort === "fee") return (b.agreed_fee ?? b.offer) - (a.agreed_fee ?? a.offer);
      if (sort === "recent") return (byInv.get(b.id)?.last ?? "").localeCompare(byInv.get(a.id)?.last ?? "");
      return ORDER[a.status]! - ORDER[b.status]! || a.invite_code.localeCompare(b.invite_code);
    });

  return (
    <section className="card" aria-label="Creators">
      <div className="tabs" role="tablist" style={{ padding: "0 12px" }}>
        <button role="tab" className={tab === "creators" ? "on" : ""} onClick={() => setTab("creators")}>Creators <span className="count">{invs.length}</span></button>
        <button role="tab" className={tab === "log" ? "on" : ""} onClick={() => setTab("log")}>Email log <span className="count">{messages.length}</span></button>
      </div>
      {tab === "creators" ? (
        <>
          <div className="row wrap" style={{ padding: 14, gap: 8 }}>
            <input className="input" style={{ flex: 1, minWidth: 160 }} placeholder="Search creators" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search creators in this campaign" />
            <select className="input" value={niche} onChange={(e) => setNiche(e.target.value)} aria-label="Niche">
              <option value="">All niches</option>
              {niches.map((n) => <option key={n}>{n}</option>)}
            </select>
            <select className="input" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">
              <option value="attention">Sort: needs attention first</option>
              <option value="id">Sort: invite ID</option>
              <option value="fee">Sort: fee, high to low</option>
              <option value="recent">Sort: latest activity</option>
            </select>
          </div>
          <div className="pills" style={{ padding: "0 14px 12px" }}>
            {["all", ...BUCKETS].map((k) => (
              <button key={k} className={st === k ? "on" : ""} onClick={() => setSt(k)}>
                {k === "all" ? "All" : STATUS_LABEL[k]} {k === "all" ? invs.length : invs.filter((i) => bucket(i.status) === k).length}
              </button>
            ))}
          </div>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>Creator</th><th>Status</th><th>Fee range</th><th>Fee</th><th>Where it stands</th></tr></thead>
              <tbody>
                {rows.map((i) => {
                  const stats = byInv.get(i.id);
                  return (
                    <tr key={i.id} className="click" onClick={() => onOpen(i.id)}>
                      <td><div className="who"><Avatar name={i.creator.name} /><div><b>{i.creator.name}</b><span>{i.invite_code} · {i.creator.niche ?? "–"}</span></div></div></td>
                      <td><Status s={i.status} /></td>
                      <td className="num"><b>{inrShort(i.standard_fee)}</b><div className="muted small">max {inrShort(i.max_fee)}</div></td>
                      <td className="num"><b>{inr(i.agreed_fee ?? i.offer)}</b><div className="muted small">{i.status === "confirmed" ? "agreed" : "last offer"}</div></td>
                      <td style={{ minWidth: 220 }}>{i.reason ?? "Invitation sent, waiting for a reply"}<div className="muted small">{stats?.n ?? 0} emails, last {ago(stats?.last)}</div></td>
                    </tr>
                  );
                })}
                {!rows.length && <tr><td colSpan={5} className="empty">No creators match.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="log">
          {messages.map((m) => (
            <div key={m.id}>
              <div className={`log-row ${m.direction}`} onClick={() => setOpenMsg(openMsg === m.id ? null : m.id)}>
                <span className="muted small num">{timeOnly(m.created_at)}</span>
                <span className="kind">{m.direction === "in" ? "Received" : m.kind}</span>
                <span style={{ minWidth: 0 }}>
                  <b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.direction === "in" ? `Reply from ${m.from_email}` : m.subject}</b>
                  <span className="muted small">{m.direction === "in" ? (m.parsed?.source === "ai" ? "Read by Claude" : "Read by keyword rules") + (m.parsed?.note ? ` (${m.parsed.note})` : "") : `To ${m.to_email}`}</span>
                </span>
                <span className={`chip ${m.status.startsWith("failed") ? "st-declined" : m.status === "sent" ? "st-confirmed" : ""}`}>{m.status.startsWith("failed") ? "failed" : m.status}</span>
              </div>
              {openMsg === m.id && <div className="log-body">{m.body}{m.status.startsWith("failed") ? `\n\n(${m.status})` : ""}</div>}
            </div>
          ))}
          {!messages.length && <div className="empty">No emails yet.</div>}
        </div>
      )}
    </section>
  );
}
