import Link from "next/link";
import type { ReactNode } from "react";
import { FilterChipNav } from "@/components/filter-chip-nav";
import { RANGE_KEYS, type ResolvedRange } from "@/lib/crm/website-analytics";

const TABS = [
  { href: "/website", label: "Overview" },
  { href: "/website/visits", label: "Visits" },
  { href: "/website/behavior", label: "Behavior" },
  { href: "/website/inquiries", label: "Inquiries" },
] as const;

const RANGE_LABEL: Record<(typeof RANGE_KEYS)[number], string> = {
  today: "Today",
  "7d": "7 days",
  "30d": "30 days",
  "90d": "90 days",
};

export function WebsiteTabs({ active, newInquiries }: { active: (typeof TABS)[number]["href"]; newInquiries?: number }) {
  return (
    <nav aria-label="Website" className="flex gap-1 overflow-x-auto border-b border-slate-200">
      {TABS.map((tab) => {
        const isActive = tab.href === active;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={isActive ? "page" : undefined}
            className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold ${
              isActive ? "border-slate-950 text-slate-950" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {tab.label}
            {tab.href === "/website/inquiries" && newInquiries ? (
              <span className="ml-1.5 rounded-full bg-signal-500 px-1.5 py-px text-[11px] font-semibold text-white">
                {newInquiries}
                <span className="sr-only"> new</span>
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

export function RangePicker({ range, basePath }: { range: ResolvedRange; basePath: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <FilterChipNav
        ariaLabel="Date range"
        value={range.key}
        options={RANGE_KEYS.map((key) => ({ value: key, label: RANGE_LABEL[key], href: `${basePath}?range=${key}` }))}
      />
      <a
        href="https://ghosttiming.com/?stats=off"
        target="_blank"
        rel="noreferrer"
        className="text-xs font-medium text-slate-500 underline-offset-2 hover:text-slate-800 hover:underline"
      >
        Stop counting my own visits on this device
      </a>
    </div>
  );
}

export function Card({ title, note, children, className = "" }: { title: string; note?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-slate-200 bg-white p-5 ${className}`}>
      <h2 className="text-base font-semibold text-slate-950">{title}</h2>
      {note ? <p className="mt-0.5 text-sm text-slate-500">{note}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function StatTile({ label, value, sub, change }: { label: string; value: string; sub?: string; change?: number | null }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums text-slate-950">{value}</p>
      {change !== undefined && change !== null ? (
        <p className={`mt-1 text-xs font-semibold ${change > 0 ? "text-emerald-700" : change < 0 ? "text-red-700" : "text-slate-500"}`}>
          {change > 0 ? "▲" : change < 0 ? "▼" : "■"} {Math.abs(change)}%{sub ? <span className="font-normal text-slate-500"> {sub}</span> : null}
        </p>
      ) : sub ? (
        <p className="mt-1 text-xs text-slate-500">{sub}</p>
      ) : null}
    </div>
  );
}

export type Bar = { label: ReactNode; value: number; extra?: ReactNode; key: string };

export function BarList({ rows, empty = "Nothing yet." }: { rows: Bar[]; empty?: string }) {
  if (rows.length === 0) return <p className="text-sm text-slate-500">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className="space-y-2">
      {rows.map((row) => (
        <li key={row.key} className="text-sm">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate text-slate-800">{row.label}</span>
            <span className="shrink-0 tabular-nums font-semibold text-slate-950">
              {row.value}
              {row.extra ? <span className="ml-2 font-normal text-slate-500">{row.extra}</span> : null}
            </span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-slate-100">
            <div className="h-1.5 rounded-full bg-brand-500" style={{ width: `${Math.max(2, (row.value / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Simple vertical bars for visits over time. */
export function Columns({ points, empty }: { points: { key: string; label: string; value: number }[]; empty: string }) {
  if (points.every((p) => p.value === 0)) return <p className="text-sm text-slate-500">{empty}</p>;
  const max = Math.max(...points.map((p) => p.value), 1);
  const showEvery = points.length > 31 ? 7 : points.length > 14 ? 2 : 1;
  return (
    <div>
      <div className="flex h-36 items-end gap-1" role="img" aria-label={points.map((p) => `${p.label}: ${p.value}`).join(", ")}>
        {points.map((p) => (
          <div key={p.key} className="group relative flex h-full flex-1 items-end">
            <div
              className="w-full rounded-t bg-brand-500 group-hover:bg-brand-700"
              style={{ height: `${p.value ? Math.max(4, (p.value / max) * 100) : 0}%` }}
              title={`${p.label}: ${p.value}`}
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-1 text-[10px] text-slate-500">
        {points.map((p, i) => (
          <span key={p.key} className="flex-1 truncate text-center">
            {i % showEvery === 0 ? p.label : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-500">{children}</p>;
}
