"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { initials, STATUS_LABEL } from "@/lib/format";

export const STATUS_COLOR: Record<string, string> = {
  confirmed: "var(--ok)",
  needs_you: "var(--warn)",
  in_conversation: "var(--talk)",
  invited: "var(--talk)",
  declined: "var(--bad)",
  no_response: "var(--idle)",
};
export const BUCKETS = ["confirmed", "needs_you", "in_conversation", "declined", "no_response"] as const;

export function Status({ s }: { s: string }) {
  const k = s === "invited" ? "in_conversation" : s;
  return (
    <span className={`chip st-${k}`}>
      <i />
      {STATUS_LABEL[s] ?? s}
    </span>
  );
}

export function Avatar({ name, size }: { name: string; size?: "lg" }) {
  return <span className={`av ${size ?? ""}`}>{initials(name)}</span>;
}

/** Donut made of arcs, one per bucket. */
export function Ring({ counts, size = 132, label, sub, dark }: { counts: Record<string, number>; size?: number; label: string; sub: string; dark?: boolean }) {
  const total = BUCKETS.reduce((a, k) => a + (counts[k] ?? 0), 0);
  const r = size / 2 - 9;
  const C = 2 * Math.PI * r;
  let off = 0;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={BUCKETS.map((k) => `${STATUS_LABEL[k]} ${counts[k] ?? 0}`).join(", ")}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={dark ? "rgba(255,255,255,.14)" : "var(--surface-2)"} strokeWidth={12} />
      {total > 0 &&
        BUCKETS.map((k) => {
          const v = counts[k] ?? 0;
          if (!v) return null;
          const len = (v / total) * C;
          const el = (
            <circle
              key={k}
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={STATUS_COLOR[k]}
              strokeWidth={12}
              strokeDasharray={`${Math.max(0, len - 2)} ${C}`}
              strokeDashoffset={-off}
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
            />
          );
          off += len;
          return el;
        })}
      <text x="50%" y="47%" textAnchor="middle" fontFamily="var(--serif)" fontSize={size / 5} fontWeight={600} fill={dark ? "var(--forest-ink)" : "var(--ink)"}>
        {label}
      </text>
      <text x="50%" y="63%" textAnchor="middle" fontSize={11} fill={dark ? "var(--forest-ink)" : "var(--muted)"} opacity={0.75}>
        {sub}
      </text>
    </svg>
  );
}

export function useJson<T>(url: string | null, intervalMs?: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const urlRef = useRef(url);
  urlRef.current = url;
  const load = useCallback(async () => {
    if (!urlRef.current) return;
    try {
      const r = await fetch(urlRef.current, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || r.statusText);
      setData(j);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    setData(null);
    load();
    if (!intervalMs) return;
    const t = setInterval(load, intervalMs);
    return () => clearInterval(t);
  }, [url, intervalMs, load]);
  return { data, error, reload: load };
}

export function useToast() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 2200);
    return () => clearTimeout(t);
  }, [msg]);
  return { toast: setMsg, node: msg ? <div className="toast">{msg}</div> : null };
}

export function download(name: string, content: string, type = "text/csv") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const P = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
export const Icon = {
  leaf: (
    <svg viewBox="0 0 24 24" width="18" height="18" {...P}><path d="M5 19c0-9 6-14 15-14 0 9-5 15-14 15" /><path d="M5 19l8-8" /></svg>
  ),
  campaigns: <svg viewBox="0 0 24 24" {...P}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18M8 4v5" /></svg>,
  creators: <svg viewBox="0 0 24 24" {...P}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5" /><path d="M16 4.5a3.5 3.5 0 010 7M18 14.8c1.9.8 3.1 2.6 3.5 5.2" /></svg>,
  reports: <svg viewBox="0 0 24 24" {...P}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>,
  upload: <svg viewBox="0 0 24 24" {...P}><path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3" /></svg>,
  settings: <svg viewBox="0 0 24 24" {...P}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>,
  search: <svg viewBox="0 0 24 24" {...P}><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>,
  copy: <svg viewBox="0 0 24 24" {...P}><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 00-1-1H5a1 1 0 00-1 1v10a1 1 0 001 1h3" /></svg>,
  download: <svg viewBox="0 0 24 24" {...P}><path d="M12 4v12M7 11l5 5 5-5M4 20h16" /></svg>,
  plus: <svg viewBox="0 0 24 24" {...P}><path d="M12 5v14M5 12h14" /></svg>,
  spark: <svg viewBox="0 0 24 24" {...P}><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6" /></svg>,
};

export function NextTime({ t }: { t: string }) {
  const cls = t === "Rebook" || t === "Keep" ? "st-confirmed" : t === "Renegotiate" || t === "Review terms" ? "st-needs_you" : t === "Don't contact" ? "st-declined" : "st-no_response";
  return <span className={`chip ${cls}`}>{t}</span>;
}
