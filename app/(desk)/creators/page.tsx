"use client";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import type { CreatorRow } from "@/lib/data";
import { countShort, feeBand, inr, pct, STATUS_LABEL, toCsv } from "@/lib/format";
import { Avatar, download, NextTime, Status, useJson, useToast } from "@/components/ui";

const SORTS: Record<string, [string, (a: CreatorRow, b: CreatorRow) => number]> = {
  track: ["Best track record first", (a, b) => b.score - a.score],
  followers: ["Most followers", (a, b) => (b.followers ?? 0) - (a.followers ?? 0)],
  er: ["Highest engagement", (a, b) => (b.er ?? 0) - (a.er ?? 0)],
  fee: ["Lowest standard fee", (a, b) => a.standard_fee - b.standard_fee],
  deals: ["Most deals", (a, b) => b.deals - a.deals],
};

export default function CreatorsPage() {
  return (
    <Suspense fallback={<div className="page"><div className="card empty">Loading…</div></div>}>
      <Creators />
    </Suspense>
  );
}

function Creators() {
  const sp = useSearchParams();
  const { data } = useJson<{ rows: CreatorRow[]; hasSample: boolean }>("/api/creators");
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [city, setCity] = useState("");
  const [size, setSize] = useState("");
  const [band, setBand] = useState("");
  const [hist, setHist] = useState("");
  const [niche, setNiche] = useState("");
  const [limit, setLimit] = useState(10);
  const [sort, setSort] = useState("track");
  const [view, setView] = useState<"list" | "gallery">("list");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const { toast, node } = useToast();
  useEffect(() => setQ(sp.get("q") ?? ""), [sp]);

  const rows = data?.rows ?? [];
  const cities = [...new Set(rows.map((r) => r.city).filter(Boolean))].sort() as string[];
  const niches = [...new Set(rows.map((r) => r.niche).filter(Boolean))].sort() as string[];
  const filtered = useMemo(
    () =>
      rows
        .filter((r) => {
          const s = q.trim().toLowerCase().replace(/^@/, "");
          return !s || [r.name, r.handle, r.city, r.email].some((v) => v?.toLowerCase().replace(/^@/, "").includes(s));
        })
        .filter((r) => !city || r.city === city)
        .filter((r) => !size || r.size === size)
        .filter((r) => !band || feeBand(r.standard_fee) === band)
        .filter((r) => !niche || r.niche === niche)
        .filter((r) => (hist === "booked" ? r.deals > 0 : hist === "never" ? r.deals === 0 && !r.do_not_email : hist === "dne" ? r.do_not_email : true))
        .sort(SORTS[sort]![1]),
    [rows, q, city, size, band, niche, hist, sort],
  );
  const shown = filtered.slice(0, limit);
  const emailable = shown.filter((r) => !r.do_not_email);
  const chosen = rows.filter((r) => sel.has(r.id));

  const clear = () => { setQ(""); setCity(""); setSize(""); setBand(""); setHist(""); setNiche(""); };
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const copyEmails = async () => {
    const list = (chosen.length ? chosen : emailable).filter((r) => !r.do_not_email).map((r) => r.email);
    try { await navigator.clipboard.writeText(list.join(", ")); toast(`${list.length} emails copied`); } catch { toast("Couldn’t reach the clipboard"); }
  };
  const roster = () => {
    const list = (chosen.length ? chosen : emailable).filter((r) => !r.do_not_email);
    download("creator_roster.csv", toCsv([
      ["creator_id", "name", "email", "niche", "standard_fee", "max_fee", "handle", "followers", "engagement_rate", "avg_views", "city"],
      ...list.map((r, i) => [r.creator_code ?? `CR-${String(i + 1).padStart(3, "0")}`, r.name, r.email, r.niche, r.standard_fee, r.max_fee, r.handle, r.followers, r.er !== null ? +(r.er * 100).toFixed(1) : "", r.avg_views, r.city]),
    ]));
  };
  const csv = () =>
    download("creators.csv", toCsv([
      ["name", "handle", "email", "followers", "engagement_rate", "avg_views", "niche", "city", "standard_fee", "max_fee", "invites", "deals", "last_result", "next_time"],
      ...filtered.map((r) => [r.name, r.handle, r.email, r.followers, r.er, r.avg_views, r.niche, r.city, r.standard_fee, r.max_fee, r.invites, r.deals, r.lastStatus ? STATUS_LABEL[r.lastStatus] : "", r.nextTime]),
    ]));

  return (
    <div className="page">
      {node}
      {data?.hasSample && (
        <div className="banner"><div><b>Sample data</b><span className="small">Three fictional campaigns and creators are loaded so every report has something to show. Your own uploads appear alongside and replace them over time.</span></div></div>
      )}
      <div>
        <h1 style={{ fontSize: 30 }}>Find creators</h1>
        <p className="muted" style={{ margin: "6px 0 0" }}>Everyone you have worked with or invited, with audience numbers, rates and how each deal went.</p>
      </div>

      <section className="card card-pad">
        <div className="grid g6" style={{ alignItems: "end" }}>
          <div className="field"><label>Platform</label><select className="input" disabled><option>Instagram</option></select></div>
          <div className="field"><label htmlFor="city">City</label><select id="city" className="input" value={city} onChange={(e) => setCity(e.target.value)}><option value="">Anywhere</option>{cities.map((c) => <option key={c}>{c}</option>)}</select></div>
          <div className="field"><label htmlFor="size">Creator size</label><select id="size" className="input" value={size} onChange={(e) => setSize(e.target.value)}><option value="">Any</option><option>Nano</option><option>Micro</option><option>Mid</option></select></div>
          <div className="field"><label htmlFor="band">Standard fee</label><select id="band" className="input" value={band} onChange={(e) => setBand(e.target.value)}><option value="">Any</option><option>Under ₹7.5k</option><option>₹7.5k to ₹12.5k</option><option>₹12.5k and up</option></select></div>
          <div className="field"><label htmlFor="hist">History with you</label><select id="hist" className="input" value={hist} onChange={(e) => setHist(e.target.value)}><option value="">Any</option><option value="booked">Booked before</option><option value="never">Never booked</option><option value="dne">Do not email</option></select></div>
          <div className="field"><label htmlFor="lim">Show</label><select id="lim" className="input" value={limit} onChange={(e) => setLimit(Number(e.target.value))}>{[10, 25, 50, 200].map((n) => <option key={n} value={n}>{n} creators</option>)}</select></div>
        </div>
        <div className="row wrap" style={{ marginTop: 12 }}>
          <div className="pills">
            <button className={!niche ? "on" : ""} onClick={() => setNiche("")}>All niches</button>
            {niches.map((n) => <button key={n} className={niche === n ? "on" : ""} onClick={() => setNiche(n)}>{n}</button>)}
          </div>
          <input className="input" style={{ marginLeft: "auto", minWidth: 200 }} placeholder="Search name, @handle or city" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
          <button className="btn ghost" onClick={clear}>Clear filters</button>
        </div>
      </section>

      <div className="row wrap between">
        <div className="row wrap">
          <div className="pills">
            <button className={view === "gallery" ? "on" : ""} onClick={() => setView("gallery")}>Gallery</button>
            <button className={view === "list" ? "on" : ""} onClick={() => setView("list")}>List</button>
          </div>
          <select className="input" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">{Object.entries(SORTS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
          <span className="muted small">{shown.length} of {filtered.length} creators · {sel.size} of {emailable.length} selected</span>
        </div>
        <div className="row">
          <button className="btn" onClick={copyEmails}>Copy emails</button>
          <button className="btn" onClick={roster}>Download as roster</button>
          <button className="btn" onClick={csv}>CSV</button>
        </div>
      </div>

      {!data && <div className="card empty">Loading creators…</div>}
      {data && view === "list" && (
        <div className="card tbl-wrap">
          <table className="tbl">
            <thead><tr><th></th><th>Account</th><th className="r">Followers</th><th className="r">ER</th><th className="r">Avg views</th><th>Niche</th><th>City</th><th className="r">Standard</th><th className="r">Max</th><th className="r">Deals</th><th>Last result</th><th>Next time</th></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id}>
                  <td><input type="checkbox" aria-label={`Select ${r.name}`} disabled={r.do_not_email} checked={sel.has(r.id)} onChange={() => toggle(r.id)} /></td>
                  <td><div className="who"><Avatar name={r.name} /><div><b>{r.handle ?? r.name}</b><span>{r.handle ? r.name : r.email}</span></div></div></td>
                  <td className="r num">{countShort(r.followers)}</td>
                  <td className="r num">{r.er !== null ? pct(r.er, 1) : "–"}</td>
                  <td className="r num">{countShort(r.avg_views)}</td>
                  <td>{r.niche ?? "–"}</td>
                  <td>{r.city ?? "–"}</td>
                  <td className="r num">{inr(r.standard_fee)}</td>
                  <td className="r num">{inr(r.max_fee)}</td>
                  <td className="r num">{r.deals}/{r.invites}</td>
                  <td>{r.lastStatus ? <Status s={r.lastStatus} /> : "–"}</td>
                  <td><NextTime t={r.nextTime} /></td>
                </tr>
              ))}
              {!shown.length && <tr><td colSpan={12} className="empty">No creators match these filters.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {data && view === "gallery" && (
        <div className="gallery">
          {shown.map((r) => (
            <div className="card gcard" key={r.id} style={{ outline: sel.has(r.id) ? "2px solid var(--accent)" : undefined }}>
              <div className="row between">
                <div className="row"><Avatar name={r.name} /><div><b>{r.name}</b><div className="muted small">{r.handle}</div></div></div>
                <input type="checkbox" aria-label={`Select ${r.name}`} disabled={r.do_not_email} checked={sel.has(r.id)} onChange={() => toggle(r.id)} />
              </div>
              <div className="muted small">{[r.niche, r.city, r.size].filter(Boolean).join(" · ")}</div>
              <div className="gstats">
                <div><b className="num">{countShort(r.followers)}</b><span>followers</span></div>
                <div><b className="num">{r.er !== null ? pct(r.er, 1) : "–"}</b><span>ER</span></div>
                <div><b className="num">{r.deals}/{r.invites}</b><span>deals</span></div>
              </div>
              <div className="row between small"><span>{inr(r.standard_fee)} <span className="muted">to {inr(r.max_fee)}</span></span><NextTime t={r.nextTime} /></div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

