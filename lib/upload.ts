import ExcelJS from "exceljs";
import type { UploadCampaign, UploadCreator } from "./desk";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object") {
    if ("text" in v && typeof v.text === "string") return v.text; // hyperlink
    if ("result" in v) return cellText(v.result as ExcelJS.CellValue); // formula
    if ("richText" in v) return v.richText.map((r) => r.text).join("");
    return String(v);
  }
  return String(v).trim();
}

function toNumber(v: ExcelJS.CellValue): number | null {
  if (typeof v === "number") return v;
  const s = cellText(v).replace(/[₹,\s]|rs\.?|inr/gi, "");
  if (!s) return null;
  const m = s.match(/^(\d+(?:\.\d+)?)(k|l|lakh)?$/i);
  if (!m) return null;
  let n = parseFloat(m[1]!);
  const u = (m[2] || "").toLowerCase();
  if (u === "k") n *= 1000;
  if (u.startsWith("l")) n *= 100000;
  return n;
}

function toDate(v: ExcelJS.CellValue): string | null {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "number") {
    const d = new Date(Math.round((v - 25569) * 86400000));
    return d.toISOString().slice(0, 10);
  }
  const s = cellText(v);
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2]!.padStart(2, "0")}-${m[3]!.padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

/** Column headings people actually use, mapped to the desk's names. */
const ALIASES: Record<string, string[]> = {
  creator_id: ["creator_id", "creatorid", "creator_code", "creator_no", "creator_number", "creator_ref", "creator"],
  name: ["name", "creator_name", "full_name", "influencer_name", "influencer"],
  email: ["email", "email_id", "email_address", "creator_email", "mail", "e_mail"],
  niche: ["niche", "category", "vertical", "content_niche"],
  standard_fee: ["standard_fee", "std_fee", "standard_rate", "base_fee", "standard_fees", "fee", "standard_price"],
  max_fee: ["max_fee", "maximum_fee", "max_approved_fee", "approved_max", "approved_max_fee", "maximum_approved_fee", "max_rate", "fee_ceiling", "ceiling"],
  handle: ["handle", "instagram", "instagram_handle", "ig_handle"],
  followers: ["followers", "follower_count", "followers_count"],
  engagement_rate: ["engagement_rate", "er", "engagement"],
  avg_views: ["avg_views", "average_views", "views"],
  city: ["city", "location"],
  invite_id: ["invite_id", "invitation_id", "inviteid", "invite", "invite_no", "invite_code"],
  campaign: ["campaign", "campaign_name", "campaign_title"],
  product: ["product", "product_name", "sku"],
  deliverables: ["deliverables", "deliverable", "deliverables_expected", "expected_deliverables", "what_to_deliver"],
  post_deadline: ["post_deadline", "posting_deadline", "deadline", "post_by", "post_date", "due_date", "posting_date"],
  manager_email: ["manager_email", "brand_manager_email", "manager", "report_to", "report_to_email", "reporting_email", "manager_email_id", "brand_manager"],
};
const LOOKUP = new Map<string, string>();
for (const [canon, list] of Object.entries(ALIASES)) for (const a of list) LOOKUP.set(a, canon);

function normHeader(raw: string): string {
  const k = raw
    .toLowerCase()
    .replace(/\(.*?\)/g, " ") // "Standard Fee (INR)"
    .replace(/[₹#]/g, " ")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/_(inr|rs|rupees)$/, "");
  return LOOKUP.get(k) ?? k;
}

function readSheet(ws: ExcelJS.Worksheet, expected: string[]) {
  // The heading row is usually row 1, but allow a title line or two above it.
  let headerRow = 1;
  let header: string[] = [];
  for (let n = 1; n <= Math.min(6, ws.rowCount || 1); n++) {
    const h: string[] = [];
    ws.getRow(n).eachCell({ includeEmpty: true }, (cell, col) => {
      const t = cellText(cell.value);
      if (t) h[col] = normHeader(t);
    });
    const hits = h.filter((x) => x && expected.includes(x)).length;
    if (hits >= Math.min(3, expected.length)) {
      headerRow = n;
      header = h;
      break;
    }
    if (n === 1) header = h;
  }
  const rows: { row: number; get: (k: string) => ExcelJS.CellValue }[] = [];
  ws.eachRow({ includeEmpty: false }, (r, n) => {
    if (n <= headerRow) return;
    const vals: Record<string, ExcelJS.CellValue> = {};
    r.eachCell({ includeEmpty: true }, (cell, col) => {
      if (header[col] && vals[header[col]!] === undefined) vals[header[col]!] = cell.value;
    });
    if (Object.values(vals).every((v) => cellText(v) === "")) return;
    rows.push({ row: n, get: (k) => vals[k] ?? null });
  });
  return { header: header.filter(Boolean), rows };
}

const CREATOR_COLS = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"];
const INVITE_COLS = ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"];

export interface ParseResult {
  errors: string[];
  creators: UploadCreator[];
  campaigns: UploadCampaign[];
}

export async function parseWorkbook(buf: ArrayBuffer): Promise<ParseResult> {
  const errors: string[] = [];
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf);
  } catch {
    return { errors: ["This isn't a readable .xlsx workbook. Save it as Excel (.xlsx) and try again."], creators: [], campaigns: [] };
  }
  // Sheet names vary ("Creators", "Creator roster", "Invites", "Campaign invitations"...).
  const named = (re: RegExp) => wb.worksheets.find((w) => re.test(w.name.trim().toLowerCase()));
  let cs = named(/^creators?$/) ?? named(/creator|roster|influencer/);
  let is = named(/^invitations?$/) ?? named(/invit|invite/);
  // Two unnamed sheets: assume the order the brief gives (creators, then invitations).
  if ((!cs || !is) && wb.worksheets.length === 2) {
    cs ??= wb.worksheets.find((w) => w !== is);
    is ??= wb.worksheets.find((w) => w !== cs);
  }
  if (!cs) errors.push('Missing the creators sheet (expected a sheet named "Creators").');
  if (!is) errors.push('Missing the invitations sheet (expected a sheet named "Invitations").');
  if (!cs || !is) return { errors, creators: [], campaigns: [] };

  const c = readSheet(cs, CREATOR_COLS);
  const i = readSheet(is, INVITE_COLS);
  const missC = CREATOR_COLS.filter((k) => !c.header.includes(k));
  const missI = INVITE_COLS.filter((k) => !i.header.includes(k));
  if (missC.length) errors.push(`Creators sheet is missing column${missC.length > 1 ? "s" : ""}: ${missC.join(", ")}.`);
  if (missI.length) errors.push(`Invitations sheet is missing column${missI.length > 1 ? "s" : ""}: ${missI.join(", ")}.`);
  if (errors.length) return { errors, creators: [], campaigns: [] };
  if (!c.rows.length) errors.push("Creators sheet has no rows.");
  if (!i.rows.length) errors.push("Invitations sheet has no rows.");

  const creators: UploadCreator[] = [];
  const codes = new Set<string>();
  const emails = new Set<string>();
  for (const r of c.rows) {
    const at = `Creators row ${r.row}`;
    const code = cellText(r.get("creator_id"));
    const name = cellText(r.get("name"));
    const email = cellText(r.get("email")).toLowerCase();
    const std = toNumber(r.get("standard_fee"));
    const max = toNumber(r.get("max_fee"));
    if (!code) errors.push(`${at}: creator_id is empty.`);
    else if (codes.has(code)) errors.push(`${at}: creator_id ${code} appears twice.`);
    if (!name) errors.push(`${at}: name is empty.`);
    if (!email) errors.push(`${at}: ${name || code || "this creator"} has no email.`);
    else if (!EMAIL.test(email)) errors.push(`${at}: "${email}" isn't a valid email.`);
    else if (emails.has(email)) errors.push(`${at}: ${email} appears twice.`);
    if (std === null || std <= 0) errors.push(`${at}: standard_fee must be a number above 0.`);
    if (max === null || max <= 0) errors.push(`${at}: max_fee must be a number above 0.`);
    if (std !== null && max !== null && max < std) errors.push(`${at}: max_fee ${max} is below standard_fee ${std}.`);
    codes.add(code);
    emails.add(email);
    const followers = toNumber(r.get("followers"));
    const erRaw = toNumber(r.get("engagement_rate"));
    creators.push({
      creator_code: code,
      name,
      email,
      niche: cellText(r.get("niche")) || null,
      standard_fee: Math.round(std ?? 0),
      max_fee: Math.round(max ?? 0),
      handle: cellText(r.get("handle")).replace(/^@?/, "@").replace(/^@$/, "") || null,
      followers: followers !== null ? Math.round(followers) : null,
      er: erRaw !== null ? (erRaw > 1 ? erRaw / 100 : erRaw) : null,
      avg_views: toNumber(r.get("avg_views")) !== null ? Math.round(toNumber(r.get("avg_views"))!) : null,
      city: cellText(r.get("city")) || null,
    });
  }

  const today = new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
  const groups = new Map<string, UploadCampaign>();
  // An invitation may point at a creator by ID, email or name.
  const byRef = new Map<string, string>();
  for (const c of creators) {
    if (c.email) byRef.set(c.email.toLowerCase(), c.creator_code);
    if (c.name) byRef.set(c.name.trim().toLowerCase(), c.creator_code);
  }
  for (const c of creators) if (c.creator_code) byRef.set(c.creator_code.toLowerCase(), c.creator_code);
  const inviteIds = new Set<string>();
  for (const r of i.rows) {
    const at = `Invitations row ${r.row}`;
    const id = cellText(r.get("invite_id"));
    const ref = cellText(r.get("creator_id"));
    const code = byRef.get(ref.toLowerCase()) ?? ref;
    const camp = cellText(r.get("campaign"));
    const deliv = cellText(r.get("deliverables"));
    const product = cellText(r.get("product")) || null;
    const deadline = toDate(r.get("post_deadline"));
    const mgr = cellText(r.get("manager_email")).toLowerCase();
    if (!id) errors.push(`${at}: invite_id is empty.`);
    else if (inviteIds.has(id)) errors.push(`${at}: invite_id ${id} appears twice.`);
    inviteIds.add(id);
    if (!code) errors.push(`${at}: creator_id is empty.`);
    else if (!codes.has(code)) errors.push(`${at}: creator ${ref} isn't on the Creators sheet.`);
    if (!camp) errors.push(`${at}: campaign is empty.`);
    if (!deliv) errors.push(`${at}: deliverables is empty.`);
    if (!deadline) errors.push(`${at}: post_deadline isn't a date.`);
    else if (deadline < today) errors.push(`${at}: post_deadline ${deadline} is in the past.`);
    if (!mgr || !EMAIL.test(mgr)) errors.push(`${at}: manager_email is missing or invalid.`);
    if (!camp) continue;
    const g = groups.get(camp);
    if (!g) {
      groups.set(camp, { name: camp, product, deliverables: deliv, post_deadline: deadline ?? today, manager_email: mgr, invites: [{ invite_code: id, creator_code: code }] });
    } else {
      if (g.product !== product) errors.push(`${at}: product differs from earlier rows of ${camp}.`);
      if (g.deliverables !== deliv) errors.push(`${at}: deliverables differ from earlier rows of ${camp}.`);
      if (g.post_deadline !== deadline) errors.push(`${at}: post_deadline differs from earlier rows of ${camp}.`);
      if (g.manager_email !== mgr) errors.push(`${at}: manager_email differs from earlier rows of ${camp}.`);
      if (g.invites.some((x) => x.creator_code === code)) errors.push(`${at}: ${code} is invited twice to ${camp}.`);
      g.invites.push({ invite_code: id, creator_code: code });
    }
  }
  return { errors, creators, campaigns: [...groups.values()] };
}

export async function templateWorkbook(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const c = wb.addWorksheet("Creators");
  c.addRow(["creator_id", "name", "email", "niche", "standard_fee", "max_fee", "handle", "followers", "engagement_rate", "avg_views", "city"]);
  c.addRow(["CR-001", "Riya Kapoor", "riya@example.com", "Skincare", 10000, 14000, "@riyaglowdiary", 64000, 2.6, 30000, "Bengaluru"]);
  c.addRow(["CR-002", "Arjun Mehta", "arjun@example.com", "Grooming", 8000, 11000, "@arjungrooms", 41000, 3.1, 18000, "Mumbai"]);
  const i = wb.addWorksheet("Invitations");
  i.addRow(["invite_id", "creator_id", "campaign", "product", "deliverables", "post_deadline", "manager_email"]);
  const d = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  i.addRow(["INV-001", "CR-001", "Glow Serum Launch", "Vitamin C Glow Serum", "1 Reel and 2 Stories", d, "manager@example.com"]);
  i.addRow(["INV-002", "CR-002", "Glow Serum Launch", "Vitamin C Glow Serum", "1 Reel and 2 Stories", d, "manager@example.com"]);
  for (const ws of [c, i]) {
    ws.getRow(1).font = { bold: true };
    ws.columns.forEach((col) => (col.width = 18));
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
