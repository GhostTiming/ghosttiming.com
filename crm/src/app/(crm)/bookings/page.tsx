import { Columns3, List, Plus } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BookingBulkBar } from "@/components/booking-bulk-bar";
import { BookingListToolbar } from "@/components/bookings/booking-list-toolbar";
import { SavedViewsBar } from "@/components/bookings/saved-views-bar";
import { CatalogMatchControls } from "@/components/catalog-match-controls";
import { BookingCalendarSyncControl } from "@/components/google/booking-calendar-sync-control";
import {
  DatasetBulkRoot,
  DatasetCheckbox,
  DatasetHeaderCheckbox,
} from "@/components/dataset-bulk";
import { EventLogo } from "@/components/event-logo";
import { ListRowActions, ListRowLink } from "@/components/list-row";
import { RefreshAllGrvButton } from "@/components/refresh-all-grv-button";
import { getPool } from "@/db";
import { ensureUpcomingDecisionBookings } from "@/lib/crm/upcoming-decision";
import { bookingOrgScopeParam } from "@/lib/auth/access";
import { redactBookingFinancials } from "@/lib/auth/financials";
import { requireOperationsAccess } from "@/lib/auth/server";
import {
  asCatalogQuery,
  loadCatalogListingCandidates,
  suggestCatalogMatches,
} from "@/lib/crm/catalog-link";
import {
  bookingListQuery,
  builtInViews,
  easternToday,
  hasNoListParams,
  parseBookingListParams,
  relativeDayLabel,
  resolveDateWindow,
  type RawParams,
} from "@/lib/crm/booking-list";

export const maxDuration = 120;

type BookingRow = {
  id: string;
  event_id: string;
  event_name: string;
  logo_url: string | null;
  race_date: string | null;
  race_day: string | null;
  city: string | null;
  state: string | null;
  location: string;
  direct_client: string;
  direct_client_id: string;
  stage_key: string;
  stage_name: string;
  timer_location: "on_site" | "remote" | null;
  expected_revenue: string | null;
  amount_paid: string | null;
  payment_at: string | null;
  payment_due_at: string | null;
  expenses_total: string | null;
  expenses_owed_back: string | null;
  catalog_race_listing_id: string | null;
  calendar_sync_status: string | null;
};

// A race day before today (Eastern) is past: its calendar invite no longer
// matters, so the list hides the red "Sync now" flag for it.
function isPastRace(raceDay: string | null) {
  if (!raceDay) return false;
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return raceDay.slice(0, 10) < today;
}

const STAGE_STYLES: Record<string, string> = {
  awaiting_decision: "bg-amber-100 text-amber-900",
  confirmed: "bg-sky-100 text-sky-900",
  pre_event_prep: "bg-violet-100 text-violet-900",
  ready: "bg-teal-100 text-teal-900",
  completed: "bg-slate-200 text-slate-800",
  paid: "bg-emerald-100 text-emerald-900",
  closed_lost: "bg-rose-100 text-rose-900",
};

function StagePill({ stageKey, name }: { stageKey: string; name: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${STAGE_STYLES[stageKey] ?? "bg-slate-100 text-slate-700"}`}>
      {name}
    </span>
  );
}

/** Paid amount once money has come in, otherwise the expected amount. */
function bookingAmount(booking: { expected_revenue: string | null; amount_paid: string | null }) {
  return Number(booking.amount_paid ?? 0) > 0 ? booking.amount_paid : booking.expected_revenue;
}

function money(value: string | number | null, cents = false) {
  if (value === null || value === "") return "—";
  const amount = Number(value);
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: cents || amount % 1 ? 2 : 0,
  }).format(amount);
}

function shortDate(value: string) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" })
    .format(new Date(value));
}

function dayParts(isoDay: string) {
  const date = new Date(`${isoDay}T12:00:00Z`);
  return {
    weekday: new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }).format(date),
    day: date.getUTCDate(),
    month: new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(date),
  };
}

function monthLabel(monthKey: string) {
  return new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${monthKey}-15T12:00:00Z`));
}

function paymentStatus(booking: BookingRow, today: string) {
  if (booking.payment_at) return { label: `Paid ${shortDate(booking.payment_at)}`, tone: "text-emerald-700" };
  if (booking.payment_due_at) {
    const overdue = booking.payment_due_at.slice(0, 10) < today;
    return {
      label: `${overdue ? "Overdue" : "Due"} ${shortDate(booking.payment_due_at)}`,
      tone: overdue ? "text-rose-700 font-semibold" : "text-slate-500",
    };
  }
  if (booking.race_day && booking.race_day < today) return { label: "Unpaid", tone: "text-amber-700" };
  return { label: "Not invoiced", tone: "text-slate-400" };
}

export default async function BookingsPage({
  searchParams,
}: {
  searchParams: Promise<RawParams>;
}) {
  const access = await requireOperationsAccess();
  const orgScope = bookingOrgScopeParam(access);
  const params = await searchParams;
  const today = easternToday();

  const savedViews = await getPool().query<{
    id: string;
    name: string;
    query: string;
    is_default: boolean;
  }>(
    `SELECT id::text, name, query, is_default FROM crm.saved_views
     WHERE user_id = $1::uuid AND page = 'bookings'
     ORDER BY lower(name)`,
    [access.user.id],
  );
  const defaultView = savedViews.rows.find((view) => view.is_default);
  if (hasNoListParams(params) && defaultView) {
    redirect(`/bookings?${defaultView.query}`);
  }

  const decisionClient = await getPool().connect();
  try {
    await decisionClient.query("BEGIN");
    await ensureUpcomingDecisionBookings(decisionClient, {
      actor: { id: access.user.id, name: access.user.name },
      organizationIds: orgScope,
    });
    await decisionClient.query("COMMIT");
  } catch (error) {
    await decisionClient.query("ROLLBACK");
    throw error;
  } finally {
    decisionClient.release();
  }

  const filters = parseBookingListParams(params, today);
  const currentQuery = bookingListQuery(filters);
  const dateWindow = resolveDateWindow(filters, today);
  const sortExpressions: Record<string, string> = {
    event: "lower(event.name)",
    date: "occurrence.race_date",
    client: "lower(client.name)",
    stage: "stage.sort_order",
    expected: "COALESCE(NULLIF(b.amount_paid, 0), b.expected_revenue)",
  };
  const direction = filters.direction === "desc" ? "DESC" : "ASC";
  const localDay =
    "(occurrence.race_date AT TIME ZONE COALESCE(occurrence.timezone, 'America/New_York'))::date";

  const result = await getPool().query<BookingRow>(
    `
      SELECT
        b.id::text,
        event.id::text AS event_id,
        event.name AS event_name,
        COALESCE(listing.logo_url, source_listing.logo_url) AS logo_url,
        occurrence.race_date::text,
        to_char(${localDay}, 'YYYY-MM-DD') AS race_day,
        COALESCE(NULLIF(occurrence.city_override, ''), listing.city, source_listing.city) AS city,
        COALESCE(NULLIF(occurrence.state_override, ''), listing.state, source_listing.state) AS state,
        concat_ws(', ',
          NULLIF(COALESCE(NULLIF(occurrence.city_override, ''), listing.city, source_listing.city), ''),
          NULLIF(COALESCE(NULLIF(occurrence.state_override, ''), listing.state, source_listing.state), '')
        ) AS location,
        client.name AS direct_client,
        client.id::text AS direct_client_id,
        stage.key AS stage_key,
        stage.name AS stage_name,
        occurrence.timer_location,
        b.expected_revenue::text,
        b.amount_paid::text,
        b.payment_at::text,
        b.payment_due_at::text,
        expenses.total::text AS expenses_total,
        expenses.owed_back::text AS expenses_owed_back,
        event.catalog_race_listing_id,
        calendar_link.sync_status::text AS calendar_sync_status
      FROM crm.bookings b
      JOIN crm.event_occurrences occurrence ON occurrence.id = b.occurrence_id
      JOIN crm.events event ON event.id = occurrence.event_id
      LEFT JOIN crm.google_calendar_links calendar_link ON calendar_link.booking_id = b.id
      LEFT JOIN catalog.race_listings listing
        ON listing.id = event.catalog_race_listing_id
      LEFT JOIN crm.prospects source_prospect
        ON source_prospect.converted_booking_id = b.id
      LEFT JOIN catalog.race_listings source_listing
        ON source_listing.id = source_prospect.race_listing_id
      LEFT JOIN LATERAL (
        SELECT
          sum(expense.amount) FILTER (WHERE NOT expense.reimbursable) AS total,
          sum(expense.amount) FILTER (WHERE expense.reimbursable AND expense.reimbursed_on IS NULL) AS owed_back
        FROM crm.booking_expenses expense
        WHERE expense.booking_id = b.id
      ) expenses ON true
      JOIN crm.organizations client ON client.id = b.direct_client_organization_id
      JOIN crm.pipeline_stages stage ON stage.id = b.stage_id
      WHERE (
        ($1::text = 'archived' AND b.archived_at IS NOT NULL)
        OR ($1::text = 'needs_listing' AND b.archived_at IS NULL
          AND event.catalog_race_listing_id IS NULL
          AND event.catalog_match_dismissed_at IS NULL)
        OR (b.archived_at IS NULL AND $1::text NOT IN ('needs_listing', 'archived') AND (
          $1::text = 'all'
          OR ($1::text = 'active' AND stage.key NOT IN ('paid', 'closed_lost'))
          OR stage.key = $1::text
        ))
      )
        AND ($2::text IS NULL OR event.name ILIKE '%' || $2::text || '%')
        AND ($3::uuid IS NULL OR b.direct_client_organization_id = $3::uuid)
        AND ($4::text IS NULL OR client.name ILIKE '%' || $4::text || '%')
        AND (
          (occurrence.race_date IS NULL AND $7::boolean)
          OR (
            occurrence.race_date IS NOT NULL
            AND ($5::date IS NULL OR ${localDay} >= $5::date)
            AND ($6::date IS NULL OR ${localDay} <= $6::date)
          )
        )
        AND (
          $8::text = 'all'
          OR ($8::text = 'paid' AND b.payment_at IS NOT NULL)
          OR ($8::text = 'unpaid' AND b.payment_at IS NULL)
          OR ($8::text = 'overdue' AND b.payment_at IS NULL AND b.payment_due_at < now())
        )
        AND ($9::uuid[] IS NULL OR b.direct_client_organization_id = ANY($9::uuid[]))
      ORDER BY ${sortExpressions[filters.sort]} ${direction} NULLS LAST, occurrence.race_date, event.name
      LIMIT 500
    `,
    [
      filters.stage,
      filters.q,
      filters.clientId,
      filters.clientId ? null : filters.client,
      dateWindow.from,
      dateWindow.to,
      dateWindow.includeUndated,
      filters.payment,
      orgScope,
    ],
  );

  const [catalogContext, stages, users, clients, years] = await Promise.all([
    filters.stage === "needs_listing"
      ? loadCatalogListingCandidates(
          asCatalogQuery((sql, values) => getPool().query(sql, values)),
          { names: result.rows.map((row) => row.event_name) },
        )
      : Promise.resolve(null),
    getPool().query<{ key: string; name: string }>(
      `SELECT key, name FROM crm.pipeline_stages
       WHERE pipeline = 'booking' AND is_active = true
       ORDER BY sort_order`,
    ),
    getPool().query<{ id: string; name: string }>(
      `SELECT id::text, name FROM crm.users WHERE is_active ORDER BY name`,
    ),
    getPool().query<{ id: string; name: string }>(
      `SELECT DISTINCT client.id::text, client.name
       FROM crm.bookings b
       JOIN crm.organizations client ON client.id = b.direct_client_organization_id
       WHERE ($1::uuid[] IS NULL OR b.direct_client_organization_id = ANY($1::uuid[]))
       ORDER BY client.name`,
      [orgScope],
    ),
    getPool().query<{ year: number }>(
      `SELECT DISTINCT extract(year FROM occurrence.race_date)::int AS year
       FROM crm.bookings b
       JOIN crm.event_occurrences occurrence ON occurrence.id = b.occurrence_id
       WHERE occurrence.race_date IS NOT NULL
         AND ($1::uuid[] IS NULL OR b.direct_client_organization_id = ANY($1::uuid[]))
       ORDER BY year DESC`,
      [orgScope],
    ),
  ]);

  const showFinancials = access.canViewAnyFinancials;
  const rows = result.rows.map((booking) =>
    redactBookingFinancials(booking, access.canViewFinancials(booking.direct_client_id)),
  );
  const builtIns = builtInViews(today);
  const currentYear = Number(today.slice(0, 4));

  const weekAhead = new Date(Date.parse(`${today}T12:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10);
  const totals = {
    booked: rows.reduce((sum, row) => sum + Number(bookingAmount(row) ?? 0), 0),
    paid: rows.reduce((sum, row) => sum + (row.payment_at ? Number(row.amount_paid ?? 0) : 0), 0),
    expenses: rows.reduce((sum, row) => sum + Number(row.expenses_total ?? 0), 0),
    unpaid: rows.filter((row) => !row.payment_at && row.race_day && row.race_day < today && row.stage_key !== "closed_lost").length,
    nextWeek: rows.filter((row) => row.race_day && row.race_day >= today && row.race_day <= weekAhead).length,
  };

  const groupByMonth = filters.sort === "date" && filters.view === "list" && filters.stage !== "needs_listing";
  const groups: { key: string; label: string; rows: typeof rows }[] = [];
  if (groupByMonth) {
    for (const row of rows) {
      const key = row.race_day ? row.race_day.slice(0, 7) : "tbd";
      let group = groups.at(-1);
      if (!group || group.key !== key) {
        group = { key, label: key === "tbd" ? "Date TBD" : monthLabel(key), rows: [] };
        groups.push(group);
      }
      group.rows.push(row);
    }
  } else {
    groups.push({ key: "all", label: "", rows });
  }

  const viewHref = (view: "list" | "kanban") => `/bookings?${bookingListQuery({ ...filters, view })}`;

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[2rem] font-semibold leading-tight text-slate-900 sm:text-[2.5rem]">Bookings</h1>
          <p className="mt-0.5 text-sm text-slate-600">
            {rows.length === 500 ? "First 500" : rows.length} {rows.length === 1 ? "booking" : "bookings"}
            {totals.nextWeek ? ` · ${totals.nextWeek} racing in the next 7 days` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-slate-300 bg-white p-0.5">
            <Link
              href={viewHref("list")}
              aria-current={filters.view === "list" ? "page" : undefined}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-semibold ${filters.view === "list" ? "bg-slate-900 text-white" : "text-slate-600"}`}
            >
              <List className="size-4" /> List
            </Link>
            <Link
              href={viewHref("kanban")}
              aria-current={filters.view === "kanban" ? "page" : undefined}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-semibold ${filters.view === "kanban" ? "bg-slate-900 text-white" : "text-slate-600"}`}
            >
              <Columns3 className="size-4" /> Board
            </Link>
          </div>
          <RefreshAllGrvButton />
          <Link
            href="/bookings/new"
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800"
          >
            <Plus className="size-4" /> Add booking
          </Link>
        </div>
      </header>

      <SavedViewsBar
        builtIns={builtIns}
        saved={savedViews.rows.map((view) => ({
          id: view.id,
          name: view.name,
          query: view.query,
          isDefault: view.is_default,
        }))}
        currentQuery={currentQuery}
      />

      <BookingListToolbar
        filters={filters}
        years={years.rows.map((row) => row.year)}
        currentYear={currentYear}
        clients={clients.rows}
        stages={stages.rows}
        showFinancials={showFinancials}
      />

      {showFinancials && rows.length && filters.stage !== "needs_listing" ? (
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 text-sm sm:grid-cols-4">
          <div className="bg-white px-4 py-2.5">
            <dt className="text-xs font-semibold text-slate-500">Booked</dt>
            <dd className="text-lg font-bold tabular-nums text-slate-950">{money(totals.booked)}</dd>
          </div>
          <div className="bg-white px-4 py-2.5">
            <dt className="text-xs font-semibold text-slate-500">Paid</dt>
            <dd className="text-lg font-bold tabular-nums text-emerald-700">{money(totals.paid)}</dd>
          </div>
          <div className="bg-white px-4 py-2.5">
            <dt className="text-xs font-semibold text-slate-500">Expenses</dt>
            <dd className="text-lg font-bold tabular-nums text-slate-950">{money(totals.expenses, true)}</dd>
          </div>
          <div className="bg-white px-4 py-2.5">
            <dt className="text-xs font-semibold text-slate-500">Raced, unpaid</dt>
            <dd className={`text-lg font-bold tabular-nums ${totals.unpaid ? "text-amber-700" : "text-slate-950"}`}>{totals.unpaid}</dd>
          </div>
        </dl>
      ) : null}

      <DatasetBulkRoot>
        <div className="space-y-3">
          <BookingBulkBar stages={stages.rows} users={users.rows} />

          {filters.view === "kanban" && filters.stage !== "needs_listing" ? (
            <div className="space-y-3">
              <label className="inline-flex items-center gap-2 text-sm text-slate-600">
                <DatasetHeaderCheckbox ids={rows.map((row) => row.id)} />
                Select all
              </label>
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                {stages.rows
                  .filter((stage) =>
                    filters.stage === "active"
                      ? !["paid", "closed_lost"].includes(stage.key)
                      : ["all", "archived"].includes(filters.stage) || stage.key === filters.stage,
                  )
                  .map((stage) => {
                    const stageRows = rows.filter((row) => row.stage_key === stage.key);
                    return (
                      <section key={stage.key} className="rounded-xl bg-slate-200/70 p-3">
                        <h2 className="mb-3 flex items-center justify-between font-semibold text-slate-800">
                          <StagePill stageKey={stage.key} name={stage.name} />
                          <span className="text-sm">{stageRows.length}</span>
                        </h2>
                        <div className="space-y-2">
                          {stageRows.map((booking) => (
                            <div key={booking.id} className="relative flex items-start gap-2 rounded-lg bg-white p-3 hover:ring-2 hover:ring-brand-500">
                              <DatasetCheckbox id={booking.id} />
                              <ListRowLink href={`/bookings/${booking.id}`} className="min-w-0 flex-1">
                                <EventLogo url={booking.logo_url} name={booking.event_name} size="list" />
                                <span className="min-w-0">
                                  <span className="block font-semibold text-slate-950">{booking.event_name}</span>
                                  <span className="block text-sm text-slate-500">
                                    {booking.race_day ? shortDate(`${booking.race_day}T12:00:00Z`) : "TBD"} · {booking.direct_client}
                                  </span>
                                  {showFinancials ? (
                                    <span className="mt-1 block text-sm font-medium tabular-nums">{money(bookingAmount(booking))}</span>
                                  ) : null}
                                </span>
                              </ListRowLink>
                            </div>
                          ))}
                        </div>
                      </section>
                    );
                  })}
              </div>
            </div>
          ) : (
            <>
              {rows.length ? (
                <label className="flex items-center gap-2 px-1 text-xs font-semibold text-slate-500">
                  <DatasetHeaderCheckbox ids={rows.map((row) => row.id)} />
                  Select all {rows.length}
                </label>
              ) : null}
              {groups.map((group) => (
                <section key={group.key} className="space-y-1.5">
                  {group.label ? (
                    <div className="flex items-baseline justify-between px-1 pt-2">
                      <h2 className="text-xs font-bold text-slate-500">{group.label}</h2>
                      <span className="text-xs text-slate-500">
                        {group.rows.length} {group.rows.length === 1 ? "booking" : "bookings"}
                        {showFinancials
                          ? ` · ${money(group.rows.reduce((sum, row) => sum + Number(bookingAmount(row) ?? 0), 0))}`
                          : ""}
                      </span>
                    </div>
                  ) : null}
                  <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
                    {group.rows.map((booking) => {
                      const parts = booking.race_day ? dayParts(booking.race_day) : null;
                      const relative = booking.race_day ? relativeDayLabel(booking.race_day, today) : null;
                      const status = paymentStatus(booking, today);
                      const suggestions =
                        filters.stage === "needs_listing" && catalogContext
                          ? suggestCatalogMatches(
                              { name: booking.event_name, city: booking.city, state: booking.state },
                              catalogContext.listings,
                              { takenIds: catalogContext.takenIds },
                            )
                          : null;
                      return (
                        <li key={booking.id} className="relative flex items-center gap-3 px-3 py-2.5 hover:bg-slate-50 sm:gap-4 sm:px-4">
                          <DatasetCheckbox id={booking.id} />
                          <div className="w-12 shrink-0 text-center leading-tight" aria-hidden={!parts}>
                            {parts ? (
                              <>
                                <span className="block text-[11px] font-semibold uppercase text-slate-500">{groupByMonth ? parts.weekday : parts.month}</span>
                                <span className="block text-xl font-bold tabular-nums text-slate-950">{parts.day}</span>
                                {!groupByMonth && booking.race_day ? (
                                  <span className="block text-[11px] text-slate-400">{booking.race_day.slice(0, 4)}</span>
                                ) : null}
                              </>
                            ) : (
                              <span className="block text-xs font-semibold text-slate-400">TBD</span>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <ListRowLink href={`/bookings/${booking.id}`} className="flex min-w-0 font-semibold text-slate-950 hover:text-brand-700">
                              <EventLogo url={booking.logo_url} name={booking.event_name} size="list" />
                              <span className="min-w-0">
                                <span className="block truncate">{booking.event_name}</span>
                                <span className="block truncate text-sm font-normal text-slate-500">
                                  {[
                                    booking.direct_client,
                                    booking.timer_location === "remote" ? "Remote" : booking.location || null,
                                  ].filter(Boolean).join(" · ")}
                                  {relative ? (
                                    <span className={`ml-1.5 hidden font-semibold sm:inline ${relative === "Today" || relative === "Tomorrow" ? "text-brand-700" : "text-slate-600"}`}>
                                      · {relative}
                                    </span>
                                  ) : null}
                                </span>
                              </span>
                            </ListRowLink>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 sm:hidden">
                              <StagePill stageKey={booking.stage_key} name={booking.stage_name} />
                              {relative ? (
                                <span className={`text-xs font-semibold ${relative === "Today" || relative === "Tomorrow" ? "text-brand-700" : "text-slate-600"}`}>
                                  {relative}
                                </span>
                              ) : null}
                              {showFinancials ? (
                                <span className="text-sm tabular-nums text-slate-700">
                                  {money(bookingAmount(booking))}
                                  {status.label !== "Not invoiced" ? <span className={`ml-1 text-xs ${status.tone}`}>{status.label}</span> : null}
                                </span>
                              ) : null}
                            </div>
                            {suggestions ? (
                              <ListRowActions className="mt-2">
                                <CatalogMatchControls
                                  bookingId={booking.id}
                                  suggestions={suggestions}
                                  returnTo={`/bookings?${currentQuery}`}
                                  compact
                                />
                              </ListRowActions>
                            ) : null}
                          </div>
                          <ListRowActions className="hidden shrink-0 sm:block">
                            {booking.calendar_sync_status === "synced" || !isPastRace(booking.race_day) ? (
                              <BookingCalendarSyncControl bookingId={booking.id} syncStatus={booking.calendar_sync_status} />
                            ) : null}
                          </ListRowActions>
                          <span className="hidden shrink-0 sm:block">
                            <StagePill stageKey={booking.stage_key} name={booking.stage_name} />
                          </span>
                          {showFinancials ? (
                            <div className="hidden w-32 shrink-0 text-right sm:block">
                              <p className="font-semibold tabular-nums text-slate-950">{money(bookingAmount(booking))}</p>
                              <p className={`text-xs ${status.tone}`}>{status.label}</p>
                              {Number(booking.expenses_total ?? 0) > 0 ? (
                                <p className="text-xs text-slate-400">−{money(booking.expenses_total, true)} costs</p>
                              ) : null}
                              {Number(booking.expenses_owed_back ?? 0) > 0 ? (
                                <p className="text-xs text-amber-700">{money(booking.expenses_owed_back, true)} owed back</p>
                              ) : null}
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
              {!rows.length ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
                  <p className="font-semibold text-slate-800">No bookings match these filters.</p>
                  <p className="mt-1 text-sm text-slate-500">
                    Try another date range, or{" "}
                    <Link href="/bookings?when=all&stage=all" className="font-semibold text-brand-700 hover:underline">show every booking</Link>.
                  </p>
                </div>
              ) : null}
            </>
          )}
        </div>
      </DatasetBulkRoot>
    </div>
  );
}
