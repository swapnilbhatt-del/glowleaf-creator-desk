"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Icon } from "@/components/ui";

const RULES = [
  ["Creators", "creator_id, name, email, niche", "Every creator must have an email"],
  ["Creators", "standard_fee, max_fee", "Max can't be below standard"],
  ["Creators", "handle, followers, engagement_rate, avg_views, city", "Optional, feeds Find creators"],
  ["Invitations", "invite_id, creator_id", "Creator must be on the Creators sheet"],
  ["Invitations", "campaign, deliverables, post_deadline", "Deadline can't be in the past"],
  ["Invitations", "product", "Optional; shown in every email"],
  ["Invitations", "manager_email", "Where escalations and the summary go"],
];

const HOW = [
  ["Offers the standard fee", "Every creator is invited at their rate on file."],
  ["Agrees up to the approved max", "Above it, one counter at the max, then a polite no."],
  ["Sends you anything outside the brief", "Exclusivity or ad usage is never agreed or refused for you. Approve, offer without it, or decline from the dashboard."],
  ["Reports once", "One summary email when every creator is accounted for."],
];

export default function UploadPage() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[] | null>(null);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setErrors(null);
    if (!/\.xlsx$/i.test(file.name)) {
      setErrors(["Only .xlsx workbooks are accepted. Save the list as Excel (.xlsx) and try again."]);
      return;
    }
    setBusy(file.name);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await fetch("/api/upload", { method: "POST", body: fd });
      const j = await r.json();
      if (!r.ok) {
        setErrors(j.errors ?? [j.error ?? "Upload failed"]);
        return;
      }
      router.push(`/campaigns/${j.campaignIds[0]}`);
    } catch (e) {
      setErrors([(e as Error).message]);
    } finally {
      setBusy(null);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div className="page">
      <div>
        <h1 style={{ fontSize: 30 }}>Start a campaign</h1>
        <p className="muted" style={{ margin: "6px 0 0", maxWidth: 640 }}>
          Upload the creator list. The whole file is checked first; if anything is wrong, nobody is emailed and you get the list of fixes.
        </p>
      </div>

      <div className="steps">
        {[["Choose the file", "Excel workbook, two sheets"], ["Check every row", "Missing data stops the upload"], ["Invites go out", "At each creator's standard fee"]].map(([t, s], i) => (
          <div className="card step" key={t}><span className="n">{i + 1}</span><div><b>{t}</b><div className="muted small">{s}</div></div></div>
        ))}
      </div>

      <div
        className={`drop ${over ? "over" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); upload(e.dataTransfer.files[0]); }}
      >
        <span className="brand-mark" style={{ width: 46, height: 46 }}>{Icon.upload}</span>
        <h2 style={{ fontSize: 20 }}>{busy ? `Checking ${busy}…` : "Drop the creator list here"}</h2>
        <div className="muted">or choose it from your computer (.xlsx)</div>
        <div className="row">
          <button className="btn primary" disabled={!!busy} onClick={() => input.current?.click()}>Choose file</button>
          <a className="btn" href="/api/template">{Icon.download}Download template</a>
        </div>
        <input ref={input} type="file" accept=".xlsx" hidden onChange={(e) => upload(e.target.files?.[0])} />
      </div>

      {errors && (
        <div className="errors" role="alert">
          <b>Nothing was sent. Fix {errors.length === 1 ? "this" : `these ${errors.length} things`} and upload again:</b>
          <ul>{errors.slice(0, 50).map((e) => <li key={e}>{e}</li>)}</ul>
          {errors.length > 50 && <div className="small">…and {errors.length - 50} more.</div>}
        </div>
      )}

      <div className="grid g2">
        <section className="card">
          <div className="card-h card-pad" style={{ marginBottom: 0, paddingBottom: 0 }}><h3>What the file needs</h3><a className="small" style={{ color: "var(--accent)", fontWeight: 600 }} href="/api/template">Template</a></div>
          <div className="tbl-wrap" style={{ padding: "8px 6px 6px" }}>
            <table className="tbl">
              <thead><tr><th>Sheet</th><th>Columns</th><th>Rule</th></tr></thead>
              <tbody>{RULES.map((r) => <tr key={r[1]}><td><b>{r[0]}</b></td><td><code className="small">{r[1]}</code></td><td>{r[2]}</td></tr>)}</tbody>
            </table>
          </div>
        </section>
        <section className="card card-pad">
          <div className="card-h"><h3>How CollabFlow negotiates</h3></div>
          <div className="stack" style={{ gap: 14 }}>
            {HOW.map(([t, s], i) => (
              <div className="row" key={t} style={{ alignItems: "flex-start" }}>
                <span className="chip" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}>{i + 1}</span>
                <div><b>{t}</b><div className="muted small">{s}</div></div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
