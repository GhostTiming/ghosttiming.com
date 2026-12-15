import Link from "next/link";
import { Monitor, Smartphone, Tablet } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { EmptyNote, RangePicker, WebsiteTabs } from "@/components/website/website-ui";
import { getPool } from "@/db";
import { requireAdminConsole } from "@/lib/auth/server";
import { countNewInquiries } from "@/lib/crm/inquiries";
import { getVisitEvents, inquiryIdsForVisits, listVisits, resolveRange, type VisitRow } from "@/lib/crm/website-analytics";
import {
  formatSeconds,
  formatVisitTime,
  placeName,
  SITE_ORIGIN,
  sourceLine,
  visitSteps,
  visitSummary,
  type VisitStep,
} from "@/lib/crm/website-story";

export const metadata = { title: "Website visits" };

const FLAG = "rounded-full px-2 py-0.5 text-xs font-semibold";

function DeviceIcon({ device }: { device: string | null }) {
  const Icon = device === "Phone" ? Smartphone : device === "Tablet" ? Tablet : Monitor;
  return <Icon aria-label={device ?? "Device"} className="size-5 shrink-0 text-slate-500" />;
}

const STEP_DOT: Record<VisitStep["kind"], string> = {
  page: "bg-brand-500",
  click: "bg-slate-400",
  out: "bg-emerald-500",
  form: "bg-amber-500",
  inquiry: "bg-signal-500",
  problem: "bg-red-500",
};

function VisitCard({ visit, steps, inquiryId, open }: { visit: VisitRow; steps: VisitStep[]; inquiryId?: string; open: boolean }) {
  return (
    <details open={open} className="group rounded-2xl border border-slate-200 bg-white">
      <summary className="flex cursor-pointer list-none items-start gap-3 p-4 [&::-webkit-details-marker]:hidden">
        <DeviceIcon device={visit.device} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <p className="font-semibold text-slate-950">{placeName(visit)}</p>
            <p className="text-xs text-slate-500">{formatVisitTime(visit.startedAt)}</p>
          </div>
          <p className="truncate text-sm text-slate-600">{sourceLine(visit)}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <span className={`${FLAG} bg-slate-100 text-slate-700`}>
              {visit.pageViews} page{visit.pageViews === 1 ? "" : "s"}
              {visit.engagedMs >= 1000 ? ` · ${formatSeconds(visit.engagedMs / 1000)}` : ""}
            </span>
            {visit.visitNumber === 1 ? <span className={`${FLAG} bg-sky-50 text-sky-800`}>First visit</span> : null}
            {visit.visitNumber && visit.visitNumber > 1 ? <span className={`${FLAG} bg-violet-50 text-violet-800`}>Came back</span> : null}
            {visit.sentInquiry ? <span className={`${FLAG} bg-signal-50 text-signal-700`}>Sent an inquiry</span> : null}
            {!visit.sentInquiry && visit.startedForm ? <span className={`${FLAG} bg-amber-50 text-amber-800`}>Started the form</span> : null}
            {visit.reachedOut ? <span className={`${FLAG} bg-emerald-50 text-emerald-800`}>Clicked email or phone</span> : null}
          </div>
        </div>
      </summary>
      <div className="border-t border-slate-100 px-4 pb-4 pt-3">
        <p className="text-sm text-slate-800">{visitSummary(visit)}</p>
        <ol className="mt-3 space-y-2">
          {steps.map((step, i) => (
            <li key={i} className="flex gap-3 text-sm">
              <span className={`mt-1.5 size-2 shrink-0 rounded-full ${STEP_DOT[step.kind]}`} aria-hidden />
              <div className="min-w-0">
                <span className="font-medium text-slate-900">{step.text}</span>
                {step.detail ? <span className="text-slate-600">, {step.detail}</span> : null}
                {step.kind === "page" && step.path ? (
                  <a href={`${SITE_ORIGIN}${step.path}`} target="_blank" rel="noreferrer" className="ml-2 text-xs font-semibold text-brand-700 hover:underline">
                    Open this page
                  </a>
                ) : null}
                {step.kind === "inquiry" && inquiryId ? (
                  <Link href={`/website/inquiries?show=all#inquiry-${inquiryId}`} className="ml-2 text-xs font-semibold text-brand-700 hover:underline">
                    See the inquiry
                  </Link>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
        {visit.browser ? <p className="mt-3 text-xs text-slate-500">{visit.browser}{visit.device ? ` on a ${visit.device.toLowerCase()}` : ""}</p> : null}
      </div>
    </details>
  );
}

export default async function WebsiteVisitsPage({ searchParams }: { searchParams: Promise<{ range?: string; visit?: string }> }) {
  await requireAdminConsole();
  const params = await searchParams;
  const single = params.visit && /^[0-9a-f-]{36}$/i.test(params.visit) ? params.visit : undefined;
  const range = resolveRange(single ? "90d" : params.range);
  const pool = getPool();
  const [visits, newInquiries] = await Promise.all([
    listVisits(pool, single ? new Date(range.end.getTime() - 365 * 86_400_000) : range.start, range.end, { sessionId: single, limit: 60 }),
    countNewInquiries(pool),
  ]);
  const ids = visits.map((v) => v.sessionId);
  const [events, inquiries] = await Promise.all([getVisitEvents(pool, ids), inquiryIdsForVisits(pool, ids)]);

  return (
    <div className="space-y-6">
      <PageHeader title="Website" description="Each visit to ghosttiming.com, newest first. Open one to see what they did." />
      <WebsiteTabs active="/website/visits" newInquiries={newInquiries} />
      {single ? (
        <Link href="/website/visits" className="text-sm font-semibold text-brand-700 hover:underline">
          ← All visits
        </Link>
      ) : (
        <RangePicker range={range} basePath="/website/visits" />
      )}
      {visits.length === 0 ? (
        <EmptyNote>{single ? "That visit wasn't found." : "No visits in this range yet."}</EmptyNote>
      ) : (
        <div className="space-y-3">
          {visits.map((visit) => (
            <VisitCard
              key={visit.sessionId}
              visit={visit}
              steps={visitSteps(events.get(visit.sessionId) ?? [])}
              inquiryId={inquiries.get(visit.sessionId)}
              open={Boolean(single)}
            />
          ))}
          {visits.length === 60 && !single ? <p className="text-center text-sm text-slate-500">Showing the latest 60 visits.</p> : null}
        </div>
      )}
    </div>
  );
}
