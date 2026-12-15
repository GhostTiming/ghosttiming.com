import { PageHeader } from "@/components/page-header";
import { BarList, Card, EmptyNote, RangePicker, WebsiteTabs } from "@/components/website/website-ui";
import { getPool } from "@/db";
import { requireAdminConsole } from "@/lib/auth/server";
import { countNewInquiries } from "@/lib/crm/inquiries";
import { getClicks, getPages, getProblems, getSections, getTotals, resolveRange } from "@/lib/crm/website-analytics";
import { formatSeconds, formatVisitTime, pageName } from "@/lib/crm/website-story";

export const metadata = { title: "Website behavior" };

const OUT_KIND: Record<string, string> = {
  outbound_email: "Email address",
  outbound_phone: "Phone number",
  outbound_external: "Link to another site",
};

export default async function WebsiteBehaviorPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  await requireAdminConsole();
  const range = resolveRange((await searchParams).range);
  const pool = getPool();
  const [totals, clicks, sections, pages, problems, newInquiries] = await Promise.all([
    getTotals(pool, range.start, range.end),
    getClicks(pool, range.start, range.end),
    getSections(pool, range.start, range.end),
    getPages(pool, range.start, range.end),
    getProblems(pool, range.start, range.end),
    countNewInquiries(pool),
  ]);
  const inSite = clicks.filter((c) => c.kind === "click");
  const outbound = clicks.filter((c) => c.kind !== "click");
  const funnel = [
    { key: "visits", label: "Visited the site", value: totals.visits },
    { key: "contact", label: "Opened the contact page", value: totals.sawContact },
    { key: "form", label: "Started the form", value: totals.startedForm },
    { key: "sent", label: "Sent an inquiry", value: totals.sentInquiry },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Website" description="What visitors click, what holds their attention and where they get stuck." />
      <WebsiteTabs active="/website/behavior" newInquiries={newInquiries} />
      <RangePicker range={range} basePath="/website/behavior" />

      {totals.visits === 0 ? (
        <EmptyNote>No visits in this range yet.</EmptyNote>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="From visit to inquiry" note="How many visits reached each step.">
              <BarList
                rows={funnel.map((f) => ({
                  key: f.key,
                  label: f.label,
                  value: f.value,
                  extra: f.key === "visits" || !totals.visits ? undefined : `${Math.round((f.value / totals.visits) * 100)}%`,
                }))}
              />
              {totals.startedForm > totals.sentInquiry ? (
                <p className="mt-3 text-sm text-slate-600">
                  {totals.startedForm - totals.sentInquiry} visit{totals.startedForm - totals.sentInquiry === 1 ? "" : "s"} started the form
                  and didn&apos;t send it.
                </p>
              ) : null}
            </Card>
            <Card title="Links out" note="Clicks on your email, phone or links to other sites.">
              <BarList
                rows={outbound.map((c, i) => ({
                  key: `${c.kind}-${c.label}-${c.path}-${i}`,
                  label: (
                    <>
                      {OUT_KIND[c.kind] ?? c.kind}
                      {c.kind === "outbound_external" && c.dest ? `: ${c.dest}` : ""}
                      <span className="text-slate-500"> on {pageName(c.path)}</span>
                    </>
                  ),
                  value: c.clicks,
                }))}
                empty="No one has clicked out yet."
              />
            </Card>
          </div>

          <Card title="Most clicked" note="Buttons and links on the site, by their wording.">
            <BarList
              rows={inSite.slice(0, 25).map((c, i) => ({
                key: `${c.label}-${c.path}-${i}`,
                label: (
                  <>
                    “{c.label}”<span className="text-slate-500"> on {pageName(c.path)}</span>
                  </>
                ),
                value: c.clicks,
                extra: c.visits !== c.clicks ? `${c.visits} visits` : undefined,
              }))}
              empty="No clicks yet."
            />
          </Card>

          <Card title="What holds attention" note="Sections that were in the middle of the screen longest, added up across visits.">
            <BarList
              rows={sections.slice(0, 25).map((s, i) => ({
                key: `${s.path}-${s.label}-${i}`,
                label: (
                  <>
                    {s.label}
                    <span className="text-slate-500"> on {pageName(s.path)}</span>
                  </>
                ),
                value: s.seconds,
                extra: `sec · ${s.visits} visit${s.visits === 1 ? "" : "s"}`,
              }))}
              empty="Not enough reading time recorded yet."
            />
          </Card>

          <Card title="How far people read" note="Average share of each page seen, and how often it was the last page of a visit.">
            <BarList
              rows={pages
                .filter((p) => p.avgScroll != null)
                .map((p) => ({
                  key: p.path,
                  label: pageName(p.path),
                  value: p.avgScroll ?? 0,
                  extra: `% read · ${formatSeconds(p.avgSeconds)} avg · last page ${p.exits}×`,
                }))}
            />
          </Card>

          <Card title="Problems" note="Repeated clicking on one spot, or a page error a visitor ran into.">
            {problems.length === 0 ? (
              <p className="text-sm text-slate-500">None. 🎉</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {problems.map((p, i) => (
                  <li key={i} className="flex flex-wrap justify-between gap-2 border-b border-slate-100 pb-2 last:border-0">
                    <span>
                      <span className="font-medium text-slate-900">
                        {p.kind === "rage_click" ? `Clicked “${p.label}” over and over` : `Page error: ${p.label}`}
                      </span>
                      <span className="text-slate-500"> on {pageName(p.path)}</span>
                    </span>
                    <span className="text-slate-500">
                      {p.times}× · last {formatVisitTime(p.last)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
