"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { dateTime } from "@/lib/format";
import { BUCKETS, Icon, STATUS_COLOR, useJson } from "./ui";

interface CampaignItem {
  id: string;
  name: string;
  status: string;
  created_at: string;
  is_sample: boolean;
  counts: Record<string, number>;
}

const CRUMBS: [RegExp, string, string][] = [
  [/^\/creators/, "Creators", "Find creators"],
  [/^\/reports\/campaigns/, "Reports", "Campaigns"],
  [/^\/reports\/creators/, "Reports", "Creators"],
  [/^\/reports\/cohorts/, "Reports", "Cohorts"],
  [/^\/reports/, "Reports", "Overview"],
  [/^\/upload/, "Campaigns", "New campaign"],
  [/^\/settings/, "Desk", "Timing and email"],
];

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { data: campaigns } = useJson<CampaignItem[]>("/api/campaigns", 15000);
  const [theme, setTheme] = useState<"light" | "dark" | null>(null);
  const [alive, setAlive] = useState<boolean | null>(null);

  useEffect(() => {
    const t = document.documentElement.dataset.theme as "light" | "dark" | undefined;
    setTheme(t ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  }, []);
  const pickTheme = (t: "light" | "dark") => {
    setTheme(t);
    document.documentElement.dataset.theme = t;
    try {
      localStorage.setItem("glowleaf-desk-theme", t);
    } catch {}
  };

  // The desk also runs from Supabase every minute; an open dashboard nudges it too.
  useEffect(() => {
    const run = () =>
      fetch("/api/tick", { method: "POST" })
        .then((r) => setAlive(r.ok))
        .catch(() => setAlive(false));
    run();
    const t = setInterval(run, 60000);
    return () => clearInterval(t);
  }, []);

  const latest = campaigns?.[0];
  const campaignsHref = latest ? `/campaigns/${latest.id}` : "/upload";
  const nav = [
    { href: campaignsHref, label: "Campaigns", icon: Icon.campaigns, on: path.startsWith("/campaigns") },
    { href: "/creators", label: "Find creators", icon: Icon.creators, on: path.startsWith("/creators") },
    { href: "/reports", label: "Reports", icon: Icon.reports, on: path.startsWith("/reports") },
    { href: "/upload", label: "Upload list", icon: Icon.upload, on: path.startsWith("/upload") },
    { href: "/settings", label: "Timing and email", icon: Icon.settings, on: path.startsWith("/settings") },
  ];

  let crumb: [string, string] = ["Campaigns", ""];
  const m = CRUMBS.find(([re]) => re.test(path));
  if (m) crumb = [m[1], m[2]];
  else if (path.startsWith("/campaigns/")) crumb = ["Campaigns", campaigns?.find((c) => path.endsWith(c.id))?.name ?? ""];

  return (
    <div className="shell">
      <aside className="side">
        <Link href="/" className="brand">
          <span className="brand-mark">{Icon.leaf}</span>
          <span>
            <div className="brand-name">Creator Desk</div>
            <div className="brand-sub">Glowleaf Skincare</div>
          </span>
        </Link>
        <nav className="nav" aria-label="Main">
          {nav.map((n) => (
            <Link key={n.label} href={n.href} className={n.on ? "on" : ""}>
              {n.icon}
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="recent-wrap">
          <h2 className="side-h">Recent campaigns</h2>
          <div className="recent">
            {!campaigns && <div className="muted small" style={{ padding: "0 8px" }}>Loading…</div>}
            {campaigns?.length === 0 && <div className="muted small" style={{ padding: "0 8px" }}>None yet.</div>}
            {campaigns?.slice(0, 8).map((c) => {
              const total = BUCKETS.reduce((a, k) => a + (c.counts[k] ?? 0), 0);
              return (
                <Link key={c.id} href={`/campaigns/${c.id}`} className={path === `/campaigns/${c.id}` ? "on" : ""}>
                  <div className="t">
                    <span>{c.name}</span>
                    <span className="muted num">{total}</span>
                  </div>
                  <div className="s">
                    {dateTime(c.created_at)}, {c.status === "closed" ? "closed" : "running"}
                    {c.is_sample ? ", sample" : ""}
                  </div>
                  <div className="seg">
                    {BUCKETS.map((k) =>
                      c.counts[k] ? <span key={k} style={{ flex: c.counts[k], background: STATUS_COLOR[k] }} /> : null,
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
        <div className="side-foot">
          <div className="theme" role="group" aria-label="Theme">
            <button className={theme === "light" ? "on" : ""} onClick={() => pickTheme("light")}>
              Light
            </button>
            <button className={theme === "dark" ? "on" : ""} onClick={() => pickTheme("dark")}>
              Dark
            </button>
          </div>
          <div className="pulse">
            <i className={alive === false ? "off" : ""} />
            {alive === false ? "Desk check failed, retrying" : "Desk running, checks every minute"}
          </div>
        </div>
      </aside>
      <div className="main">
        <header className="top">
          <div className="crumb">
            {crumb[0]} / <b>{crumb[1]}</b>
          </div>
          <CreatorSearch />
          <Link href="/upload" className="btn primary">
            {Icon.plus}New campaign
          </Link>
        </header>
        {children}
      </div>
    </div>
  );
}

function CreatorSearch() {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { data } = useJson<{ id: string; name: string; handle: string | null; city: string | null; niche: string | null }[]>(
    q.trim().length >= 2 ? `/api/search?q=${encodeURIComponent(q.trim())}` : null,
  );
  return (
    <form
      className="search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        setOpen(false);
        router.push(`/creators?q=${encodeURIComponent(q.trim())}`);
      }}
    >
      {Icon.search}
      <input
        aria-label="Search creators"
        placeholder="Search creators by name, @handle or city"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      />
      {open && q.trim().length >= 2 && data && (
        <div className="search-pop">
          {data.length === 0 && <div className="muted small" style={{ padding: 8 }}>No creators match “{q}”.</div>}
          {data.map((c) => (
            <Link key={c.id} href={`/creators?q=${encodeURIComponent(c.name)}`} onClick={() => setOpen(false)}>
              <span className="av">{c.name.split(" ").map((w) => w[0]).join("").slice(0, 2)}</span>
              <span>
                <b>{c.name}</b>
                <div className="muted small">{[c.handle, c.niche, c.city].filter(Boolean).join(" · ")}</div>
              </span>
            </Link>
          ))}
        </div>
      )}
    </form>
  );
}
