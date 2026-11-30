const TZ = "Asia/Kolkata";

export function inr(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "–";
  return "₹" + Math.round(n).toLocaleString("en-IN");
}

/** ₹10k, ₹10.5k, ₹1.2L */
export function inrShort(n: number | null | undefined): string {
  if (n === null || n === undefined) return "–";
  if (n >= 100000) return "₹" + trim(n / 100000) + "L";
  if (n >= 1000) return "₹" + trim(n / 1000) + "k";
  return "₹" + Math.round(n);
}

export function countShort(n: number | null | undefined): string {
  if (n === null || n === undefined) return "–";
  if (n >= 100000) return trim(n / 100000) + "L";
  if (n >= 1000) return trim(n / 1000) + "K";
  return String(n);
}

function trim(x: number): string {
  const r = Math.round(x * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

export function pct(n: number | null | undefined, digits = 0): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "–";
  return (n * 100).toFixed(digits) + "%";
}

export function signedPct(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "–";
  const v = Math.round(n * 100);
  return (v >= 0 ? "+" : "") + v + "%";
}

function parts(d: Date) {
  const f = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(d);
  const get = (t: string) => f.find((p) => p.type === t)?.value ?? "";
  return {
    day: get("day"),
    month: get("month"),
    year: get("year"),
    hour: get("hour"),
    minute: get("minute"),
    ampm: get("dayPeriod").toLowerCase(),
  };
}

/** 30 Nov, 08:33 pm */
export function dateTime(iso: string | null | undefined): string {
  if (!iso) return "–";
  const p = parts(new Date(iso));
  return `${p.day} ${p.month}, ${p.hour}:${p.minute} ${p.ampm}`;
}

/** 08:33 pm */
export function timeOnly(iso: string | null | undefined): string {
  if (!iso) return "–";
  const p = parts(new Date(iso));
  return `${p.hour}:${p.minute} ${p.ampm}`;
}

/** 15 Dec 2026 */
export function dateLong(iso: string | null | undefined): string {
  if (!iso) return "–";
  const d = iso.length === 10 ? new Date(iso + "T00:00:00+05:30") : new Date(iso);
  const p = parts(d);
  return `${p.day} ${p.month} ${p.year}`;
}

/** 15 December 2026, for emails */
export function dateFull(iso: string): string {
  const d = iso.length === 10 ? new Date(iso + "T00:00:00+05:30") : new Date(iso);
  return new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "numeric", month: "long", year: "numeric" }).format(d);
}

/** 15 Dec */
export function dateShort(iso: string | null | undefined): string {
  if (!iso) return "–";
  const d = iso.length === 10 ? new Date(iso + "T00:00:00+05:30") : new Date(iso);
  const p = parts(d);
  return `${p.day} ${p.month}`;
}

export function monthYear(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: TZ, month: "short", year: "numeric" }).format(new Date(iso));
}

export function duration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return "–";
  const mins = Math.max(0, Math.round(ms / 60000));
  if (mins < 1) return "under 1 min";
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h < 24) return m ? `${h} h ${m} min` : `${h} h`;
  const d = Math.floor(h / 24);
  const rh = h % 24;
  return rh ? `${d} d ${rh} h` : `${d} d`;
}

export function ago(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "–";
  const ms = now - new Date(iso).getTime();
  if (ms < 60000) return "just now";
  return duration(ms) + " ago";
}

export function daysLeft(dateIso: string, now = Date.now()): string {
  const end = new Date(dateIso + "T23:59:59+05:30").getTime();
  const days = Math.ceil((end - now) / 86400000) - 1;
  if (days < 0) return "deadline passed";
  if (days === 0) return "due today";
  return `${days} day${days === 1 ? "" : "s"} left`;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

export function firstName(name: string): string {
  return name.split(/\s+/)[0] ?? name;
}

export const STATUS_LABEL: Record<string, string> = {
  invited: "In conversation",
  in_conversation: "In conversation",
  confirmed: "Confirmed",
  needs_you: "Needs you",
  declined: "Declined",
  no_response: "No response",
};

/** Groups invited + in_conversation into one bucket, as the dashboard does. */
export function bucket(status: string): "in_conversation" | "confirmed" | "needs_you" | "declined" | "no_response" {
  if (status === "invited" || status === "in_conversation") return "in_conversation";
  return status as "confirmed" | "needs_you" | "declined" | "no_response";
}

export function sizeTier(followers: number | null | undefined): "Nano" | "Micro" | "Mid" | "Unknown" {
  if (!followers) return "Unknown";
  if (followers < 10000) return "Nano";
  if (followers < 100000) return "Micro";
  return "Mid";
}

export function feeBand(fee: number): string {
  if (fee < 7500) return "Under ₹7.5k";
  if (fee < 12500) return "₹7.5k to ₹12.5k";
  return "₹12.5k and up";
}

export function csvEscape(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: (string | number | null | undefined)[][]): string {
  return rows.map((r) => r.map(csvEscape).join(",")).join("\n");
}
