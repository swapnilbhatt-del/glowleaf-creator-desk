"use client";
import Link from "next/link";
import { useState } from "react";
import type { CohortRow, Period, ReportData } from "@/lib/data";
import { dateLong, duration, inr, inrShort, monthYear, pct, signedPct, STATUS_LABEL, toCsv } from "@/lib/format";
import { Avatar, BUCKETS, download, Icon, NextTime, Status, STATUS_COLOR, useJson } from "./ui";

const TARGET = 0.6;
const PERIODS: [Period, string, string][] = [
  ["30d", "Last 30 days", "The 30 days up to today"],
  ["quarter", "This quarter", "Since the start of this quarter"],
  ["last_quarter", "Last quarter", "The previous calendar quarter"],
  ["fy", "This financial year", "Since 1 April"],
  ["all", "All time", "Everything since you started"],
];
type Tab = "overview" | "campaigns" | "creators" | "cohorts";

export default function Reports({ tab }: { tab: Tab }) {
  const [period, setPeriod] = useState<Period>("all");
  const { data } = useJson<ReportData>(`/api/reports?period=${period}`);
  const tabs: [Tab, string, string][] = [
    ["overview", "Overview", "/reports"],
    ["campaigns", "Campaigns", "/reports/campaigns"],
    ["creators", "Creators", "/reports/creators"],
    ["cohorts", "Cohorts", "/reports/cohorts"],
  ];

  const exportCsv = () => {
    if (!data) return;
    if (tab === "creators") {
      download("creator_leaderboard.csv", toCsv([
        ["creator", "handle", "size", "niche", "invites", "deals", "fees_paid", "avg_fee", "vs_standard", "reply_rate", "first_reply_min", "last_result", "next_time"],
        ...data.creators.map((r) => [r.name, r.handle, r.size, r.niche, r.invites, r.deals, r.feesPaid, r.avgFee, r.vsStandard, r.replyRate, r.firstReplyMs ? Math.round(r.firstReplyMs / 60000) : "", r.lastStatus, r.nextTime]),
      ]));
    } else if (tab === "cohorts") {
      const rows = (Object.entries(data.cohorts) as [string, CohortRow[]][]).flatMap(([g, list]) => list.map((r) => [g, r.key, r.invites, r.creators, r.deals, r.conversion, r.spend, r.avgFee, r.vsStandard, r.replyRate]));
      download("cohorts.csv", toCsv([["group_by", "group", "invites", "creators", "deals", "conversion", "spend", "avg_fee", "vs_standard", "reply_rate"], ...rows]));
    } else {
      download("campaigns_report.csv", toCsv([
        ["campaign", "created", "status", "invites", "locked", "conversion", "spend", "ceiling", "vs_standard", "reply_rate", "needs_you", "time_to_close_min"],
        ...data.campaigns.map((r) => [r.campaign.name, r.campaign.created_at, r.campaign.status, r.invites, r.locked, r.conversion, r.spend, r.ceiling, r.vsStandard, r.replyRate, r.needsYou, r.timeToCloseMs ? Math.round(r.timeToCloseMs / 60000) : ""]),
      ]));
    }
  };

  return (
    <div className="page">
      {data?.hasSample && (
        <div className="banner"><div><b>Sample data</b><span className="small">Three fictional campaigns and creators are loaded so every report has something to show. Your own uploads appear alongside and replace them over time.</span></div></div>
      )}
      <div>
        <h1 style={{ fontSize: 30 }}>Reports</h1>
        <p className="muted" style={{ margin: "6px 0 0", maxWidth: 700 }}>What every campaign cost, how many creators said yes, how close fees came to your approved ceilings, and who to book again.</p>
      </div>
      <div className="tabs no-print">
        {tabs.map(([k, l, href]) => <Link key={k} href={href} className={tab === k ? "on" : ""}>{l}</Link>)}
      </div>
      <div className="row wrap between no-print">
        <div className="row wrap">
          <div className="pills" role="tablist" aria-label="Period">
            {PERIODS.map(([k, l]) => <button key={k} role="tab" className={period === k ? "on" : ""} onClick={() => setPeriod(k)}>{l}</button>)}
          </div>
          <span className="muted small">{PERIODS.find((p) => p[0] === period)![2]}</span>
        </div>
        <div className="row">
          <button className="btn" onClick={exportCsv}>{Icon.download}CSV</button>
          <button className="btn" onClick={() => window.print()}>PDF</button>
        </div>
      </div>
      {!data ? <div className="card empty">Loading report…</div> : data.campaigns.length === 0 ? <div className="card empty">No campaigns in this period.</div> : (
        <>
          {tab === "overview" && <Overview d={data} />}
          {tab === "campaigns" && <Campaigns d={data} />}
          {tab === "creators" && <CreatorsTab d={data} />}
          {tab === "cohorts" && <Cohorts d={data} />}
        </>
      )}
    </div>
  );
}

function Overview({ d }: { d: ReportData }) {
  const k = d.kpis;
  const best = [...d.cohorts.size].filter((r) => r.key !== "Unknown").sort((a, b) => b.conversion - a.conversion)[0];
  const maxV = Math.max(1, ...d.campaigns.map((c) => Math.max(c.spend, c.ceiling)));
  const totalOut = BUCKETS.reduce((a, b) => a + (d.outcomes[b] ?? 0), 0);
  return (
    <>
      <section className="grid g6">
        <Kpi k="Creator spend" v={inr(k.spend)} s={`${k.deals} deals, ${k.dealCreators} creators`} />
        <Kpi k="Deals locked" v={<>{k.deals} <small>of {k.invites}</small></>} s={`${pct(k.conversion)} conversion, target ${pct(TARGET)}`} tone={k.conversion >= TARGET ? "good" : undefined} />
        <Kpi k="Paid vs standard fee" v={signedPct(k.vsStandard)} s="Average premium on closed deals" />
        <Kpi k="Kept under approved max" v={inr(k.keptUnderMax)} s={`${k.aboveMax} deals above max, ever`} tone="good" />
        <Kpi k="Reply rate" v={pct(k.replyRate)} s={`First reply in ${duration(k.firstReplyMs)} on average`} />
        <Kpi k="Waiting on you" v={String(k.waiting)} s="Terms outside the brief" tone={k.waiting ? "warn" : undefined} />
      </section>
      {best && (
        <div className="insight">{Icon.spark}<span>{best.key} creators said yes {pct(best.conversion)} of the time across {best.invites} invite{best.invites === 1 ? "" : "s"}, the best of any size. Lean on them for the next shortlist.</span></div>
      )}
      <div className="grid g2">
        <section className="card card-pad">
          <div className="card-h"><h3>Spend against approved ceiling</h3><span className="muted small">Ceiling = sum of approved max fees for everyone invited</span></div>
          <div className="legend" style={{ marginBottom: 12 }}><span><i style={{ background: "var(--accent)" }} />Spend</span><span><i style={{ background: "var(--line-2)" }} />Approved ceiling</span></div>
          <div className="stack" style={{ gap: 14 }}>
            {d.campaigns.map((c) => (
              <div className="hbar" key={c.campaign.id}>
                <span><Link href={`/campaigns/${c.campaign.id}`}><b>{c.campaign.name}</b></Link><div className="muted small">{monthYear(c.campaign.created_at)}{c.campaign.is_sample ? ", sample" : ""}</div></span>
                <div className="track" style={{ height: 22 }}>
                  <span style={{ width: `${(c.ceiling / maxV) * 100}%`, background: "var(--line-2)" }} />
                  <span style={{ width: `${(c.spend / maxV) * 100}%`, background: "var(--accent)", top: 5, bottom: 5 }} />
                </div>
                <span className="num small r"><b>{inrShort(c.spend)}</b><div className="muted">{inrShort(c.ceiling)}</div></span>
              </div>
            ))}
          </div>
        </section>
        <div className="stack">
          <section className="card card-pad">
            <div className="card-h"><h3>Where every invite ended</h3><span className="muted small">{totalOut} invites</span></div>
            <div className="stackbar">
              {BUCKETS.map((b) => (d.outcomes[b] ? <span key={b} style={{ flex: d.outcomes[b], background: STATUS_COLOR[b] }} title={`${STATUS_LABEL[b]} ${d.outcomes[b]}`}>{d.outcomes[b]}</span> : null))}
            </div>
            <div className="legend" style={{ marginTop: 10 }}>{BUCKETS.map((b) => <span key={b}><i style={{ background: STATUS_COLOR[b] }} />{STATUS_LABEL[b]} {d.outcomes[b]}</span>)}</div>
          </section>
          <section className="card card-pad">
            <div className="card-h"><h3>Conversion by campaign</h3><span className="muted small">Dashed line is your {pct(TARGET)} target</span></div>
            <ConversionBars rows={d.campaigns.map((c) => ({ id: c.campaign.id, label: c.campaign.name, sub: dateLong(c.campaign.created_at), v: c.conversion }))} />
          </section>
        </div>
      </div>
    </>
  );
}

function Kpi({ k, v, s, tone }: { k: string; v: React.ReactNode; s: string; tone?: "good" | "warn" }) {
  return (
    <div className={`card kpi ${tone ?? ""}`}>
      <div className="k">{k}</div>
      <div className="v num" style={{ fontSize: 24 }}>{v}</div>
      <div className="s">{s}</div>
    </div>
  );
}

function ConversionBars({ rows }: { rows: { id: string; label: string; sub?: string; v: number }[] }) {
  return (
    <div className="stack" style={{ gap: 12 }}>
      {rows.map((r) => (
        <div className="hbar" key={r.id}>
          <span><b>{r.label}</b>{r.sub && <div className="muted small">{r.sub}</div>}</span>
          <div className="track">
            <span style={{ width: `${r.v * 100}%`, background: r.v >= TARGET ? "var(--ok)" : "var(--forest-2)" }} />
            <i className="target" style={{ left: `${TARGET * 100}%` }} />
          </div>
          <b className="num r">{pct(r.v)}</b>
        </div>
      ))}
    </div>
  );
}

function Campaigns({ d }: { d: ReportData }) {
  return (
    <>
      <section className="card card-pad">
        <div className="card-h"><h3>Conversion by campaign</h3><span className="muted small">Deals ÷ invites. Dashed line is your {pct(TARGET)} target</span></div>
        <ConversionBars rows={d.campaigns.map((c) => ({ id: c.campaign.id, label: c.campaign.name, sub: dateLong(c.campaign.created_at), v: c.conversion }))} />
      </section>
      <section className="card">
        <div className="card-h card-pad" style={{ marginBottom: 0 }}><h3>Every campaign</h3><span className="muted small">Open one for its live dashboard</span></div>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>Campaign</th><th>Status</th><th className="r">Invites</th><th className="r">Locked</th><th className="r">Conversion</th><th className="r">Spend</th><th className="r">Ceiling</th><th className="r">vs standard</th><th className="r">Reply rate</th><th className="r">Needs you</th><th className="r">Time to close</th></tr></thead>
            <tbody>
              {d.campaigns.map((r) => (
                <tr key={r.campaign.id} className="click" onClick={() => (location.href = `/campaigns/${r.campaign.id}`)}>
                  <td><b>{r.campaign.name}</b><div className="muted small">{dateLong(r.campaign.created_at)}{r.campaign.is_sample ? " · Sample" : ""}</div></td>
                  <td><span className={`chip ${r.campaign.status === "closed" ? "" : r.campaign.status === "paused" ? "st-needs_you" : "st-in_conversation"}`}>{r.campaign.status === "closed" ? "Closed" : r.campaign.status === "paused" ? "Paused" : "Running"}</span></td>
                  <td className="r num">{r.invites}</td>
                  <td className="r num">{r.locked}</td>
                  <td className="r num">{pct(r.conversion)}</td>
                  <td className="r num">{inr(r.spend)}</td>
                  <td className="r num">{inr(r.ceiling)}</td>
                  <td className="r num">{signedPct(r.vsStandard)}</td>
                  <td className="r num">{pct(r.replyRate)}</td>
                  <td className="r num">{r.needsYou || "–"}</td>
                  <td className="r num">{duration(r.timeToCloseMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function CreatorsTab({ d }: { d: ReportData }) {
  const c = d.creators;
  const n = (f: (t: string) => boolean) => c.filter((r) => f(r.nextTime)).length;
  return (
    <>
      <section className="grid g4">
        <Kpi k="Rebook" v={String(n((t) => t === "Rebook"))} s="Closed at standard fee" tone="good" />
        <Kpi k="Keep" v={String(n((t) => t === "Keep"))} s="Closed above standard, within max" tone="good" />
        <Kpi k="Renegotiate or review" v={String(n((t) => t === "Renegotiate" || t === "Review terms"))} s="Above max, or terms outside the brief" tone="warn" />
        <Kpi k="Try later or drop" v={String(n((t) => t === "Try later" || t === "Don't contact"))} s="No reply, or asked not to be emailed" />
      </section>
      <section className="card">
        <div className="card-h card-pad" style={{ marginBottom: 0 }}><h3>Creator leaderboard</h3><span className="muted small">Ranked on deals closed, then fee discipline, then reply rate</span></div>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>Creator</th><th className="r">Invites</th><th className="r">Deals</th><th className="r">Fees paid</th><th className="r">Avg fee</th><th className="r">vs standard</th><th className="r">Reply rate</th><th className="r">First reply</th><th>Last result</th><th>Next time</th></tr></thead>
            <tbody>
              {c.map((r) => (
                <tr key={r.id}>
                  <td><div className="who"><Avatar name={r.name} /><div><b>{r.name}</b><span>{[r.handle, r.size, r.niche].filter(Boolean).join(" · ")}</span></div></div></td>
                  <td className="r num">{r.invites}</td>
                  <td className="r num">{r.deals}</td>
                  <td className="r num">{inr(r.feesPaid)}</td>
                  <td className="r num">{inr(r.avgFee)}</td>
                  <td className="r num">{signedPct(r.vsStandard)}</td>
                  <td className="r num">{pct(r.replyRate)}</td>
                  <td className="r num">{duration(r.firstReplyMs)}</td>
                  <td>{r.lastStatus ? <Status s={r.lastStatus} /> : "–"}</td>
                  <td><NextTime t={r.nextTime} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

const GROUPS: [keyof ReportData["cohorts"], string][] = [["size", "Creator size"], ["niche", "Niche"], ["city", "City"], ["fee", "Fee band"]];

function Cohorts({ d }: { d: ReportData }) {
  const [g, setG] = useState<keyof ReportData["cohorts"]>("size");
  const rows = d.cohorts[g];
  const label = GROUPS.find((x) => x[0] === g)![1];
  const sorted = [...rows].sort((a, b) => b.conversion - a.conversion);
  const best = sorted[0];
  const worst = sorted[sorted.length - 1];
  return (
    <>
      <div className="row wrap">
        <span className="small muted">Group by</span>
        <div className="pills">{GROUPS.map(([k, l]) => <button key={k} className={g === k ? "on" : ""} onClick={() => setG(k)}>{l}</button>)}</div>
      </div>
      {best && worst && best !== worst && (
        <div className="insight">{Icon.spark}<span>{best.key} converted {pct(best.conversion)} of invites against {pct(worst.conversion)} for {worst.key}. Use it to shape the next shortlist; every fee is still negotiated on its own.</span></div>
      )}
      <section className="card card-pad">
        <div className="card-h"><h3>Conversion by {label.toLowerCase()}</h3><span className="muted small">Dashed line is your {pct(TARGET)} target</span></div>
        <ConversionBars rows={rows.map((r) => ({ id: r.key, label: r.key, sub: `${r.invites} invites`, v: r.conversion }))} />
      </section>
      <section className="card">
        <div className="card-h card-pad" style={{ marginBottom: 0 }}><h3>{label}</h3><span className="muted small">{rows.length} groups in this period</span></div>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>{label}</th><th className="r">Invites</th><th className="r">Creators</th><th className="r">Deals</th><th className="r">Conversion</th><th className="r">Spend</th><th className="r">Avg fee</th><th className="r">vs standard</th><th className="r">Reply rate</th><th className="r">First reply</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <td><b>{r.key}</b></td>
                  <td className="r num">{r.invites}</td><td className="r num">{r.creators}</td><td className="r num">{r.deals}</td>
                  <td className="r num">{pct(r.conversion)}</td><td className="r num">{inr(r.spend)}</td><td className="r num">{inr(r.avgFee)}</td>
                  <td className="r num">{signedPct(r.vsStandard)}</td><td className="r num">{pct(r.replyRate)}</td><td className="r num">{duration(r.firstReplyMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
