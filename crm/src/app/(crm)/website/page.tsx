import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { BarList, Card, Columns, EmptyNote, RangePicker, StatTile, WebsiteTabs } from "@/components/website/website-ui";
import { getPool } from "@/db";
import { requireAdminConsole } from "@/lib/auth/server";
import { countNewInquiries } from "@/lib/crm/inquiries";
import {
  countInquiries,
  getDevices,
  getPages,
  getPlaces,
  getSearchTerms,
  getSources,
  getTotals,
  getVisitsByDay,
  getVisitsByHour,
  resolveRange,
} from "@/lib/crm/website-analytics";
import { formatSeconds, pageName, percentChange, placeName, regionName, SITE_ORIGIN } from "@/lib/crm/website-story";

export const metadata = { title: "Website" };

const DAY_LABEL = new Intl.DateTimeFormat("en-US", { month: "numeric", day: "numeric", timeZone: "UTC" });

function daySeries(start: Date, end: Date, rows: { day: string; visits: number }[]) {
  const counts = new Map(rows.map((r) => [r.day, r.visits]));
  const points: { key: string; label: string; value: number }[] = [];
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
  const seen = new Set<string>();
  for (let t = start.getTime(); t <= end.getTime() + 1; t += 6 * 60 * 60 * 1000) {
    const key = fmt.format(new Date(t));
    if (seen.has(key)) continue;
    seen.add(key);
    points.push({ key, label: DAY_LABEL.format(new Date(`${key}T00:00:00Z`)), value: counts.get(key) ?? 0 });
  }
  return points;
}

function hourSeries(rows: { hour: number; visits: number }[]) {
  const counts = new Map(rows.map((r) => [r.hour, r.visits]));
  return Array.from({ length: 24 }, (_, hour) => ({
    key: String(hour),
    label: hour === 0 ? "12a" : hour < 12 ? `${hour}a` : hour === 12 ? "12p" : `${hour - 12}p`,
    value: counts.get(hour) ?? 0,
  }));
}

export default async function WebsiteOverviewPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  await requireAdminConsole();
  const range = resolveRange((await searchParams).range);
  const pool = getPool();
  const [totals, previous, inquiries, previousInquiries, sources, places, devices, terms, pages, byDay, byHour, newInquiries] =
    await Promise.all([
      getTotals(pool, range.start, range.end),
      getTotals(pool, range.previousStart, range.previousEnd),
      countInquiries(pool, range.start, range.end),
      countInquiries(pool, range.previousStart, range.previousEnd),
      getSources(pool, range.start, range.end),
      getPlaces(pool, range.start, range.end),
      getDevices(pool, range.start, range.end),
      getSearchTerms(pool, range.start, range.end),
      getPages(pool, range.start, range.end),
      range.key === "today" ? Promise.resolve([]) : getVisitsByDay(pool, range.start, range.end),
      range.key === "today" ? getVisitsByHour(pool, range.start, range.end) : Promise.resolve([]),
      countNewInquiries(pool),
    ]);

  const vs = `vs ${range.previousLabel}`;
  const avgSeconds = totals.visits ? totals.engagedMs / 1000 / totals.visits : 0;
  const pagesPerVisit = totals.visits ? (totals.pageViews / totals.visits).toFixed(1) : "0";

  return (
    <div className="space-y-6">
      <PageHeader title="Website" description="Who visits ghosttiming.com, where they come from and what they do there." />
      <WebsiteTabs active="/website" newInquiries={newInquiries} />
      <RangePicker range={range} basePath="/website" />

      {totals.visits === 0 ? (
        <EmptyNote>
          No visits counted {range.key === "today" ? "yet today" : `in the ${range.label.toLowerCase()}`}. Visit stats
          started on December 15, 2026.
        </EmptyNote>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <StatTile label="Visits" value={String(totals.visits)} change={percentChange(totals.visits, previous.visits)} sub={vs} />
            <StatTile
              label="First-time visitors"
              value={String(totals.newVisits)}
              sub={`${totals.returningVisits} came back`}
            />
            <StatTile label="Time per visit" value={formatSeconds(avgSeconds)} sub={`${pagesPerVisit} pages a visit`} />
            <StatTile
              label="Left after one page"
              value={`${Math.round((totals.onePageVisits / totals.visits) * 100)}%`}
              sub={`${totals.onePageVisits} of ${totals.visits} visits`}
            />
            <StatTile label="Inquiries" value={String(inquiries)} change={percentChange(inquiries, previousInquiries)} sub={vs} />
          </div>

          <Card title={range.key === "today" ? "Visits by hour (Eastern)" : "Visits by day"}>
            {range.key === "today" ? (
              <Columns points={hourSeries(byHour)} empty="No visits yet today." />
            ) : (
              <Columns points={daySeries(range.start, range.end, byDay)} empty="No visits in this range." />
            )}
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Where visits come from" note="By the first page of each visit. Inquiries are visits that sent one.">
              <BarList
                rows={sources.map((s) => ({
                  key: s.key,
                  label: s.key === "Direct" ? "Direct (typed it or a bookmark)" : s.key,
                  value: s.visits,
                  extra: s.inquiries ? `${s.inquiries} inquir${s.inquiries === 1 ? "y" : "ies"}` : undefined,
                }))}
              />
            </Card>
            <Card title="Where visitors are" note="Approximate, from each visitor's network. VPNs and some phone networks can show the wrong city.">
              <BarList rows={places.regions.map((p, i) => ({ key: `${p.country}-${p.region}-${i}`, label: regionName(p), value: p.visits }))} />
              {places.cities.length ? (
                <>
                  <h3 className="mt-5 text-sm font-semibold text-slate-950">Top cities</h3>
                  <ul className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                    {places.cities.map((c, i) => (
                      <li key={`${c.city}-${i}`} className="flex justify-between gap-3">
                        <span className="truncate text-slate-700">{placeName(c)}</span>
                        <span className="tabular-nums font-semibold">{c.visits}</span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </Card>
          </div>

          <Card title="Pages" note="Time is how long the page was on screen. Read is how far down people got, on average.">
            <div className="-mx-5 overflow-x-auto">
              <table className="w-full min-w-[40rem] text-left text-sm">
                <thead className="text-xs text-slate-500">
                  <tr className="border-b border-slate-200">
                    <th className="px-5 py-2 font-medium">Page</th>
                    <th className="px-3 py-2 text-right font-medium">Views</th>
                    <th className="px-3 py-2 text-right font-medium">Avg time</th>
                    <th className="px-3 py-2 text-right font-medium">Read</th>
                    <th className="px-3 py-2 text-right font-medium">Landed here</th>
                    <th className="px-5 py-2 text-right font-medium">Left from here</th>
                  </tr>
                </thead>
                <tbody>
                  {pages.map((p) => (
                    <tr key={p.path} className="border-b border-slate-100 last:border-0">
                      <td className="px-5 py-2">
                        <a href={`${SITE_ORIGIN}${p.path}`} target="_blank" rel="noreferrer" className="font-medium text-slate-900 hover:underline">
                          {pageName(p.path)}
                        </a>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{p.views}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatSeconds(p.avgSeconds)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{p.avgScroll == null ? "–" : `${p.avgScroll}%`}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{p.landings}</td>
                      <td className="px-5 py-2 text-right tabular-nums">{p.exits}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Devices">
              <BarList rows={devices.map((d) => ({ key: d.key, label: d.key, value: d.visits }))} />
            </Card>
            <Card title="Searched words" note="Only Bing, DuckDuckGo and a few others pass these along. Google hides them.">
              <BarList rows={terms.map((t) => ({ key: t.key, label: t.key, value: t.visits }))} empty="None passed along yet." />
            </Card>
          </div>

          <p className="text-sm text-slate-500">
            Want the story behind the numbers? <Link href={`/website/visits?range=${range.key}`} className="font-semibold text-brand-700 hover:underline">See each visit</Link>{" "}
            or <Link href={`/website/behavior?range=${range.key}`} className="font-semibold text-brand-700 hover:underline">what people click and read</Link>.
          </p>
        </>
      )}
    </div>
  );
}
