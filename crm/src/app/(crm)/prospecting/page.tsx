import { ArrowLeft, ArrowRight, Ban, Plus } from "lucide-react";
import Link from "next/link";
import {
  DatasetBulkRoot,
  DatasetCheckbox,
  DatasetHeaderCheckbox,
} from "@/components/dataset-bulk";
import { ProspectBulkBar } from "@/components/prospect-bulk-bar";
import { MailtoLink } from "@/components/crm-links";
import { FilterChipNav } from "@/components/filter-chip-nav";
import { ListRowActions, ListRowLink } from "@/components/list-row";
import { listRowClassName } from "@/components/list-row-class";
import { MobileColumnFilters } from "@/components/mobile-column-filters";
import { ContactExtractionButton } from "@/components/prospecting/contact-extraction-button";
import { ProspectListStageBubbles } from "@/components/prospecting/list-stage-bubbles";
import { ProspectingLocationFilter } from "@/components/prospecting-location-filter";
import { TableColumnHeader } from "@/components/table-column-header";
import type { TableFilterField } from "@/components/table-column-filter";
import { getPool } from "@/db";
import { requireProspectingUser } from "@/lib/auth/server";
import { formatNextStep } from "@/lib/crm/domain";
import { filePastProspectsWithPool, listProspects } from "@/lib/crm/queries";
import { MOBILE_LIST, TABLE_SCROLL } from "@/lib/crm/layout";
import { easternToday, relativeDayLabel } from "@/lib/crm/booking-list";
import { ui } from "@/lib/ui";
import { PageHeader } from "@/components/page-header";
import { buildSearchHref, firstParam, parseOptionalInteger } from "@/lib/crm/search-params";

export const metadata = { title: "Prospecting" };
export const maxDuration = 30;

type ProspectingParams = {
  page?: string | string[];
  view?: string | string[];
  phone?: string | string[];
  email?: string | string[];
  touches?: string | string[];
  q?: string | string[];
  eventFrom?: string | string[];
  eventTo?: string | string[];
  state?: string | string[];
  city?: string | string[];
  zip?: string | string[];
  miles?: string | string[];
  sort?: string | string[];
  direction?: string | string[];
  hasPerk?: string | string[];
  missingPerk?: string | string[];
};

const presenceOptions = [
  { value: "all", label: "Any" },
  { value: "has", label: "Has value" },
  { value: "missing", label: "Missing" },
];

function formatDate(value: string | null) {
  if (!value) return "Unknown";
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? value.slice(0, 10)
    : new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "America/New_York",
      }).format(date);
}

export default async function ProspectingPage({
  searchParams,
}: {
  searchParams: Promise<ProspectingParams>;
}) {
  await requireProspectingUser();
  await filePastProspectsWithPool();
  const params = await searchParams;
  const current = {
    view: firstParam(params.view) || "active",
    phone: firstParam(params.phone) || "all",
    email: firstParam(params.email) || "all",
    touches: firstParam(params.touches),
    q: firstParam(params.q),
    eventFrom: firstParam(params.eventFrom),
    eventTo: firstParam(params.eventTo),
    state: firstParam(params.state),
    city: firstParam(params.city),
    zip: firstParam(params.zip),
    miles: firstParam(params.miles),
    sort: firstParam(params.sort),
    direction: firstParam(params.direction) || "asc",
    hasPerk: firstParam(params.hasPerk),
    missingPerk: firstParam(params.missingPerk),
  };
  const requestedPage = Number(firstParam(params.page) ?? 1);
  const result = await listProspects({
    page: Number.isFinite(requestedPage) ? requestedPage : 1,
    view: current.view,
    phone: current.phone === "has" || current.phone === "missing"
      ? current.phone
      : "all",
    email: current.email === "has" || current.email === "missing"
      ? current.email
      : "all",
    touches: parseOptionalInteger(current.touches),
    search: current.q,
    eventFrom: current.eventFrom,
    eventTo: current.eventTo,
    state: current.state,
    city: current.city,
    zip: current.zip,
    miles: parseOptionalInteger(current.miles, 1),
    hasPerk: current.hasPerk,
    missingPerk: current.missingPerk,
    sort: current.sort,
    direction: current.direction === "desc" ? "desc" : "asc",
  });
  const users = await getPool().query<{ id: string; name: string }>(
    `SELECT id::text, name FROM crm.users WHERE is_active ORDER BY name`,
  );
  const lastPage = Math.max(1, Math.ceil(result.total / result.pageSize));
  const candidateView = current.view === "candidate";
  const bulkIds = result.rows
    .map((row) => (candidateView ? row.race_listing_id : row.prospect_id))
    .filter((id): id is string => Boolean(id));
  const rowHref = (row: (typeof result.rows)[number]) =>
    row.prospect_id
      ? `/prospecting/${row.prospect_id}`
      : row.race_listing_id
        ? `/prospecting/listing/${encodeURIComponent(row.race_listing_id)}`
        : null;
  const rowBulkId = (row: (typeof result.rows)[number]) =>
    candidateView ? row.race_listing_id : row.prospect_id;
  const viewOptions = [
    { key: "active", label: "Active" },
    { key: "candidate", label: "Candidates" },
    { key: "cold", label: "Contacting" },
    { key: "scoping", label: "Scoping" },
    { key: "confirmed", label: "Confirmed" },
    { key: "closed_lost", label: "Closed lost" },
    { key: "disqualified", label: "Disqualified" },
    { key: "unqualified", label: "Unqualified" },
    { key: "past_event", label: "Past events" },
    { key: "all", label: "All" },
    { key: "archived", label: "Archived" },
  ];
  const raceFilter: TableFilterField[] = [
    { type: "text", name: "q", label: "Race name", placeholder: "Filter race…" },
  ];
  const eventDateFilter: TableFilterField[] = [
    { type: "date-range", fromName: "eventFrom", toName: "eventTo" },
  ];
  const phoneFilter: TableFilterField[] = [
    { type: "select", name: "phone", label: "Phone", options: presenceOptions },
  ];
  const emailFilter: TableFilterField[] = [
    { type: "select", name: "email", label: "Email", options: presenceOptions },
  ];
  const touchesFilter: TableFilterField[] = [
    { type: "number", name: "touches", label: "Exact touches", placeholder: "0", min: 0 },
  ];
  const mobileFilters = [
    ...raceFilter,
    ...phoneFilter,
    ...emailFilter,
    ...touchesFilter,
  ];
  const column = (
    label: string,
    sortKey: string,
    filters?: Parameters<typeof TableColumnHeader>[0]["filters"],
    align?: "left" | "right",
  ) => (
    <TableColumnHeader
      label={label}
      pathname="/prospecting"
      params={current}
      sortKey={sortKey}
      currentSort={current.sort}
      currentDirection={current.direction === "desc" ? "desc" : "asc"}
      filters={filters}
      align={align}
    />
  );

  const today = easternToday();
  const raceDay = (value: string | null) => {
    if (!value) return null;
    const day = value.slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
  };
  const viewLabel = viewOptions.find((option) => option.key === current.view)?.label ?? "Active";

  return (
    <div className="space-y-5">
      <PageHeader
        title="Prospecting"
        description={`${result.total.toLocaleString()} ${result.total === 1 ? "lead" : "leads"} in ${viewLabel.toLowerCase()}`}
        actions={
          <>
            <Link href="/prospecting/blacklist" className={`${ui.buttonQuiet} hidden sm:inline-flex`}>
              <Ban aria-hidden className="size-4" /> Blacklist
            </Link>
            <div className="hidden sm:block">
              <ContactExtractionButton />
            </div>
            <Link href="/prospecting/new" className={ui.buttonPrimary}>
              <Plus aria-hidden className="size-4" /> Add lead
            </Link>
          </>
        }
      />

      <FilterChipNav
        ariaLabel="Prospect stage filters"
        value={current.view}
        options={viewOptions.map(({ key, label }) => ({
          value: key,
          label,
          href: buildSearchHref("/prospecting", current, { view: key, page: null }),
        }))}
      >
        <ProspectingLocationFilter params={current} />
      </FilterChipNav>
      <MobileColumnFilters pathname="/prospecting" params={current} filters={mobileFilters} />

      <DatasetBulkRoot>
      <div className="space-y-3">
      <ProspectBulkBar
        users={users.rows}
        mode={current.view === "candidate" ? "candidates" : "prospects"}
      />
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className={MOBILE_LIST}>
          <label className="flex items-center gap-2 px-4 py-2.5 text-sm text-slate-600">
            <DatasetHeaderCheckbox ids={bulkIds} />
            Select all
          </label>
          {result.rows.map((row) => {
            const href = rowHref(row);
            const bulkId = rowBulkId(row);
            const day = raceDay(row.event_date);
            return (
              <article key={row.prospect_id ?? row.race_listing_id} className="relative px-4 py-3">
                <div className="flex items-start gap-3">
                  {bulkId ? <DatasetCheckbox id={bulkId} /> : null}
                  <div className="min-w-0 flex-1">
                    {href ? (
                      <ListRowLink href={href} className="font-semibold text-slate-900">
                        <span className="min-w-0">
                          <span className="block">{row.race_name}</span>
                          <span className="block text-sm font-normal text-slate-500">{row.location || "Location unknown"}</span>
                        </span>
                      </ListRowLink>
                    ) : (
                      <div>
                        <p className="font-semibold text-slate-900">{row.race_name}</p>
                        <p className="text-sm text-slate-500">{row.location || "Location unknown"}</p>
                      </div>
                    )}
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
                      <span className="font-display text-base font-semibold text-slate-800">{formatDate(row.event_date)}</span>
                      {day && relativeDayLabel(day, today) ? <span>{relativeDayLabel(day, today)}</span> : null}
                      <StagePill stageKey={row.stage_key} name={row.stage_name} />
                    </div>
                    {row.primary_email || row.primary_phone ? (
                      <p className="mt-1 truncate text-sm text-slate-500">
                        {row.primary_email ? (
                          <MailtoLink email={row.primary_email} className="text-brand-700 hover:underline" />
                        ) : (
                          row.primary_phone
                        )}
                      </p>
                    ) : null}
                    {row.prospect_id ? (
                      <ListRowActions>
                        <div className="mt-2">
                          <ProspectListStageBubbles prospectId={row.prospect_id} currentStageKey={row.stage_key} />
                        </div>
                      </ListRowActions>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
        <div className="hidden md:block">
          <div className={TABLE_SCROLL}>
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead className="border-b border-slate-200 text-[13px] text-slate-500">
              <tr>
                <th className="w-10 py-2.5 pl-4 pr-2 font-medium">
                  <DatasetHeaderCheckbox ids={bulkIds} />
                </th>
                <th className="px-3 py-2.5 font-medium">{column("Race", "race", raceFilter)}</th>
                <th className="px-3 py-2.5 font-medium">{column("Race day", "event_date", eventDateFilter)}</th>
                <th className="px-3 py-2.5 font-medium">{column("Stage", "stage")}</th>
                <th className="px-3 py-2.5 font-medium">{column("Contact", "email", emailFilter)}</th>
                <th className="px-3 py-2.5 font-medium">{column("Outreach", "last_touch", touchesFilter)}</th>
                <th className="px-3 py-2.5 font-medium">{column("Next step", "next_step")}</th>
                <th className="py-2.5 pl-3 pr-4 font-medium"><span className="sr-only">Quick stage change</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {result.rows.map((row) => {
                const href = rowHref(row);
                const bulkId = rowBulkId(row);
                const day = raceDay(row.event_date);
                const relative = day ? relativeDayLabel(day, today) : null;
                return (
                <tr
                  key={row.prospect_id ?? row.race_listing_id}
                  className={href ? listRowClassName() : "hover:bg-slate-50"}
                >
                  <td className="py-3 pl-4 pr-2 align-top">
                    {bulkId ? <DatasetCheckbox id={bulkId} /> : null}
                  </td>
                  <td className="max-w-[22rem] px-3 py-3 align-top">
                    {href ? (
                      <ListRowLink href={href} className="font-semibold text-slate-900 hover:text-brand-700">
                        <span className="min-w-0">
                          <span className="block">{row.race_name}</span>
                          <span className="block text-[13px] font-normal text-slate-500">{row.location || "Location unknown"}</span>
                        </span>
                      </ListRowLink>
                    ) : (
                      <div>
                        <p className="font-semibold text-slate-900">{row.race_name}</p>
                        <p className="text-[13px] text-slate-500">{row.location || "Location unknown"}</p>
                      </div>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 align-top">
                    <span className="block font-display text-[17px] font-semibold leading-tight text-slate-900">{formatDate(row.event_date)}</span>
                    {relative ? <span className="block text-[13px] text-slate-500">{relative}</span> : null}
                  </td>
                  <td className="px-3 py-3 align-top">
                    <StagePill stageKey={row.stage_key} name={row.stage_name} />
                  </td>
                  <td className="max-w-[15rem] px-3 py-3 align-top">
                    {row.primary_email ? (
                      <MailtoLink email={row.primary_email} className="block truncate text-brand-700 hover:underline" />
                    ) : null}
                    {row.primary_phone ? <span className="block text-[13px] text-slate-500">{row.primary_phone}</span> : null}
                    {!row.primary_email && !row.primary_phone ? (
                      <span className="text-slate-400">{row.contact_processed ? "None found" : "Not scanned yet"}</span>
                    ) : null}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 align-top">
                    {row.touch_count ? (
                      <>
                        <span className="block text-slate-800">{row.touch_count} {row.touch_count === 1 ? "touch" : "touches"}</span>
                        <span className="block text-[13px] text-slate-500">Last {formatDate(row.last_touch_at)}</span>
                      </>
                    ) : (
                      <span className="text-slate-400">Not contacted</span>
                    )}
                  </td>
                  <td className="max-w-[14rem] px-3 py-3 align-top">
                    {formatNextStep(row.next_step) ? (
                      <>
                        <span className="block text-slate-800">{formatNextStep(row.next_step)}</span>
                        {row.next_step_at ? <span className="block text-[13px] text-slate-500">{formatDate(row.next_step_at)}</span> : null}
                      </>
                    ) : (
                      <span className="text-slate-400">None</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap py-3 pl-3 pr-4 align-top">
                    {row.prospect_id ? (
                      <ListRowActions>
                        <ProspectListStageBubbles prospectId={row.prospect_id} currentStageKey={row.stage_key} />
                      </ListRowActions>
                    ) : null}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </div>
        {result.rows.length === 0 ? (
          <p className="px-6 py-12 text-center text-slate-500">
            No leads match this view. Try another stage or clear the filters.
          </p>
        ) : null}
        <div className="flex flex-col gap-3 border-t border-slate-200 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="text-slate-500">
            Page {result.page} of {lastPage}, {result.total.toLocaleString()} leads
          </p>
          <div className="flex gap-2">
            <Link
              href={buildSearchHref("/prospecting", current, {
                page: String(Math.max(1, result.page - 1)),
              })}
              aria-disabled={result.page <= 1}
              className={`${ui.buttonSecondary} aria-disabled:pointer-events-none aria-disabled:opacity-40`}
            >
              <ArrowLeft aria-hidden className="size-4" />
              Previous
            </Link>
            <Link
              href={buildSearchHref("/prospecting", current, {
                page: String(Math.min(lastPage, result.page + 1)),
              })}
              aria-disabled={result.page >= lastPage}
              className={`${ui.buttonSecondary} aria-disabled:pointer-events-none aria-disabled:opacity-40`}
            >
              Next
              <ArrowRight aria-hidden className="size-4" />
            </Link>
          </div>
        </div>
      </section>
      </div>
      </DatasetBulkRoot>
    </div>
  );
}

const STAGE_TONES: Record<string, string> = {
  candidate: "bg-slate-100 text-slate-700",
  cold: "bg-brand-50 text-brand-800",
  scoping: "bg-amber-50 text-amber-800",
  confirmed: "bg-emerald-50 text-emerald-800",
  closed_lost: "bg-slate-100 text-slate-500",
  disqualified: "bg-slate-100 text-slate-500",
  unqualified: "bg-slate-100 text-slate-500",
  past_event: "bg-slate-100 text-slate-500",
};

function StagePill({ stageKey, name }: { stageKey: string; name: string }) {
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-[13px] font-medium ${STAGE_TONES[stageKey] ?? "bg-slate-100 text-slate-700"}`}>
      {name}
    </span>
  );
}
