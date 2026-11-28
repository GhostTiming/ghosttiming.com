import { ArrowDownRight, ArrowRight, ArrowUpRight, CalendarClock, CircleDollarSign, Target } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { YearCharts } from "@/components/dashboard/year-charts";
import { getPool } from "@/db";
import { bookingOrgScopeParam, financialOrgScopeParam, type AccessContext } from "@/lib/auth/access";
import { easternToday } from "@/lib/crm/booking-list";
import {
  compareYear,
  monthlyComparison,
  outstanding,
  percentChange,
  topClients,
  yearHistory,
  type DashboardBooking,
} from "@/lib/crm/business-dashboard";

type Row = {
  id: string;
  event_name: string;
  race_day: string | null;
  stage_key: string;
  value: string | null;
  amount_paid: string | null;
  payment_at: string | null;
  client_id: string;
  client_name: string;
  expenses: string | null;
  show_money: boolean;
  pending_prep: number;
};

function money(value: number, cents = false) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: cents ? 2 : 0,
  }).format(value);
}

function pct(value: number) {
  return `${Math.round(value * 100)}%`;
}

function shortDay(isoDay: string) {
  return new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })
    .format(new Date(`${isoDay}T12:00:00Z`));
}

function Delta({ current, previous, label }: { current: number; previous: number; label: string }) {
  const change = percentChange(current, previous);
  if (change == null) {
    return <span className="text-xs text-slate-500">new vs {label}</span>;
  }
  const up = change > 0.005;
  const down = change < -0.005;
  const Icon = up ? ArrowUpRight : down ? ArrowDownRight : ArrowRight;
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-xs font-semibold ${
        up ? "bg-emerald-50 text-emerald-800" : down ? "bg-rose-50 text-rose-800" : "bg-slate-100 text-slate-600"
      }`}
    >
      <Icon aria-hidden className="size-3.5" />
      {up ? "+" : ""}{pct(change)}
      <span className="font-normal text-slate-500">&nbsp;vs {label}</span>
    </span>
  );
}

function Tile({
  label,
  value,
  delta,
  footnote,
  href,
}: {
  label: string;
  value: ReactNode;
  delta?: ReactNode;
  footnote?: ReactNode;
  href?: string;
}) {
  const body = (
    <>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums tracking-tight text-slate-950 sm:text-3xl">{value}</p>
      <div className="mt-1.5 min-h-5">{delta}</div>
      {footnote ? <p className="mt-1 text-xs text-slate-500">{footnote}</p> : null}
    </>
  );
  return href ? (
    <Link href={href} className="block rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-cyan-600">
      {body}
    </Link>
  ) : (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">{body}</div>
  );
}

export async function BusinessDashboard({
  access,
  requestedYear,
}: {
  access: AccessContext;
  requestedYear: number | null;
}) {
  const today = easternToday();
  const thisYear = Number(today.slice(0, 4));
  const orgScope = bookingOrgScopeParam(access);
  const financialScope = financialOrgScopeParam(access);
  const showMoney = access.canViewAnyFinancials;

  const [result, prospects] = await Promise.all([
    getPool().query<Row>(
      `
        SELECT
          b.id::text,
          event.name AS event_name,
          to_char((occurrence.race_date AT TIME ZONE COALESCE(occurrence.timezone, 'America/New_York'))::date, 'YYYY-MM-DD') AS race_day,
          stage.key AS stage_key,
          COALESCE(NULLIF(b.amount_paid, 0), b.expected_revenue, 0)::text AS value,
          b.amount_paid::text,
          b.payment_at::text,
          client.id::text AS client_id,
          client.name AS client_name,
          expenses.total::text AS expenses,
          ($2::uuid[] IS NULL OR b.direct_client_organization_id = ANY($2::uuid[])) AS show_money,
          (SELECT count(*)::int FROM crm.booking_prep_items prep
            WHERE prep.booking_id = b.id AND prep.status = 'pending') AS pending_prep
        FROM crm.bookings b
        JOIN crm.event_occurrences occurrence ON occurrence.id = b.occurrence_id
        JOIN crm.events event ON event.id = occurrence.event_id
        JOIN crm.pipeline_stages stage ON stage.id = b.stage_id
        JOIN crm.organizations client ON client.id = b.direct_client_organization_id
        LEFT JOIN LATERAL (
          SELECT sum(expense.amount) AS total FROM crm.booking_expenses expense WHERE expense.booking_id = b.id
        ) expenses ON true
        WHERE b.archived_at IS NULL
          AND ($1::uuid[] IS NULL OR b.direct_client_organization_id = ANY($1::uuid[]))
      `,
      [orgScope, showMoney ? financialScope : []],
    ),
    access.canAccessProspecting
      ? getPool().query<{ active: number; untouched: number; scoping: number; converted_this_year: number }>(
          `
            SELECT
              COUNT(*) FILTER (WHERE queue.closed_at IS NULL)::int AS active,
              COUNT(*) FILTER (WHERE queue.closed_at IS NULL AND queue.touch_count = 0)::int AS untouched,
              COUNT(*) FILTER (WHERE queue.stage_key = 'scoping')::int AS scoping,
              COUNT(*) FILTER (
                WHERE queue.converted_booking_id IS NOT NULL
                  AND date_part('year', COALESCE(queue.closed_at, prospect.updated_at) AT TIME ZONE 'America/New_York') = $1
              )::int AS converted_this_year
            FROM crm.prospect_work_queue queue
            JOIN crm.prospects prospect ON prospect.id = queue.prospect_id
            WHERE prospect.archived_at IS NULL
          `,
          [thisYear],
        )
      : Promise.resolve(null),
  ]);

  const all = result.rows;
  const lost = all.filter((row) => row.stage_key === "closed_lost");
  const bookings: DashboardBooking[] = all
    .filter((row) => row.stage_key !== "closed_lost")
    .map((row) => ({
      id: row.id,
      raceDay: row.race_day,
      stageKey: row.stage_key,
      value: row.show_money ? Number(row.value ?? 0) : 0,
      paid: row.show_money ? Number(row.amount_paid ?? 0) : 0,
      paidAt: row.payment_at,
      clientId: row.client_id,
      clientName: row.client_name,
      expenses: row.show_money ? Number(row.expenses ?? 0) : 0,
    }));
  const rowById = new Map(all.map((row) => [row.id, row]));

  const years = yearHistory(bookings, today);
  const yearOptions = [...new Set([...years.map((row) => row.year), thisYear])].sort((a, b) => a - b);
  const year = requestedYear && yearOptions.includes(requestedYear) ? requestedYear : thisYear;
  const comparison = compareYear(bookings, year, today);
  const months = monthlyComparison(bookings, year, today);
  const clients = topClients(bookings, year);
  const { current, previous } = comparison;
  const prevLabel = comparison.mode === "to_date" ? `${year - 1} to date` : String(year - 1);

  const weekAhead = new Date(Date.parse(`${today}T12:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10);
  const racingSoon = bookings
    .filter((b) => b.raceDay && b.raceDay >= today && b.raceDay <= weekAhead)
    .sort((a, b) => (a.raceDay ?? "").localeCompare(b.raceDay ?? ""));
  const unpaid = outstanding(bookings, today);
  const unpaidTotal = unpaid.reduce((sum, b) => sum + b.value, 0);
  const future = bookings.filter((b) => b.raceDay && b.raceDay > today);
  const futureValue = future.reduce((sum, b) => sum + b.value, 0);
  const nextYearBooked = bookings.filter((b) => b.raceDay?.startsWith(String(thisYear + 1)));
  const awaitingDecision = bookings.filter((b) => b.stageKey === "awaiting_decision").length;
  const lostThisYear = lost.filter((row) => row.race_day?.startsWith(String(year))).length;
  const avg = (totals: { races: number; revenue: number }) => (totals.races ? totals.revenue / totals.races : 0);
  const prospect = prospects?.rows[0] ?? null;

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-cyan-700">Welcome back, {access.user.name.split(" ")[0]}</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">Business snapshot</h1>
          <p className="mt-0.5 text-sm text-slate-600">
            {comparison.mode === "to_date"
              ? `${year} so far (${comparison.periodLabel}) compared with the same days in ${year - 1}`
              : comparison.mode === "future"
                ? `${year} as booked today, compared with all of ${year - 1}`
                : `${year} compared with ${year - 1}`}
          </p>
        </div>
        <nav aria-label="Year" className="flex rounded-lg border border-slate-200 bg-white p-1 shadow-sm">
          {yearOptions.map((option) => (
            <Link
              key={option}
              href={`/dashboard?year=${option}`}
              aria-current={option === year ? "page" : undefined}
              className={`rounded-md px-3 py-1.5 text-sm font-semibold ${
                option === year ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100 hover:text-slate-950"
              }`}
            >
              {option}
            </Link>
          ))}
        </nav>
      </header>

      <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        {showMoney ? (
          <Tile
            label={comparison.mode === "to_date" ? "Revenue so far" : comparison.mode === "future" ? "Revenue booked" : "Revenue"}
            value={money(current.revenue)}
            delta={<Delta current={current.revenue} previous={previous.revenue} label={prevLabel} />}
            footnote={
              comparison.mode === "to_date" && comparison.bookedAhead.revenue > 0
                ? `${money(comparison.fullYear.revenue)} with the rest of ${year} booked`
                : `${year - 1}: ${money(previous.revenue)}`
            }
          />
        ) : null}
        <Tile
          label={comparison.mode === "future" ? "Races booked" : "Races timed"}
          value={current.races}
          delta={<Delta current={current.races} previous={previous.races} label={prevLabel} />}
          footnote={
            comparison.mode === "to_date" && comparison.bookedAhead.races > 0
              ? `+${comparison.bookedAhead.races} more booked this year`
              : `${year - 1}: ${previous.races}`
          }
        />
        {showMoney ? (
          <Tile
            label="Average per race"
            value={money(avg(current))}
            delta={<Delta current={avg(current)} previous={avg(previous)} label={prevLabel} />}
            footnote={`${year - 1}: ${money(avg(previous))}`}
          />
        ) : null}
        {showMoney ? (
          <Tile
            label="Collected"
            value={money(current.collected)}
            delta={<Delta current={current.collected} previous={previous.collected} label={prevLabel} />}
            footnote={unpaid.length ? `${unpaid.length} raced & unpaid · ${money(unpaidTotal)}` : "Nothing outstanding"}
            href={unpaid.length ? "/bookings?when=past&stage=active" : undefined}
          />
        ) : null}
        {showMoney ? (
          <Tile
            label="Net after expenses"
            value={money(current.revenue - current.expenses)}
            footnote={current.expenses > 0 ? `${money(current.expenses, true)} in expenses` : "No expenses logged yet"}
          />
        ) : null}
        <Tile
          label="Booked ahead"
          value={showMoney ? money(futureValue) : future.length}
          footnote={`${future.length} upcoming ${future.length === 1 ? "race" : "races"} · ${nextYearBooked.length} in ${thisYear + 1}`}
          href="/bookings?when=upcoming&stage=active"
        />
      </section>

      <YearCharts months={months} year={year} today={today} showMoney={showMoney} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="text-base font-bold text-slate-950">Clients in {year}</h2>
            <p className="text-sm text-slate-500">Who the work comes from{showMoney ? ", by revenue" : ""}</p>
          </div>
          <ul className="divide-y divide-slate-100">
            {clients.map((client) => (
              <li key={client.id} className="px-5 py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <Link href={`/bookings?when=year&year=${year}&stage=all&clientId=${client.id}`} className="min-w-0 truncate font-semibold text-slate-950 hover:text-cyan-700">
                    {client.name}
                  </Link>
                  <span className="shrink-0 text-sm tabular-nums text-slate-700">
                    {client.races} {client.races === 1 ? "race" : "races"}
                    {showMoney ? <> · <span className="font-semibold text-slate-950">{money(client.revenue)}</span></> : null}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center gap-3">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100" aria-hidden>
                    <div className="h-full rounded-full" style={{ width: `${Math.max(2, client.share * 100)}%`, background: "#257de0" }} />
                  </div>
                  <span className="w-28 shrink-0 text-right text-xs text-slate-500">
                    {showMoney ? `${pct(client.share)} of revenue` : ""}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {client.previousRaces
                    ? `${year - 1}: ${client.previousRaces} ${client.previousRaces === 1 ? "race" : "races"}${showMoney ? ` · ${money(client.previousRevenue)}` : ""}`
                    : `New in ${year}`}
                  {client.growth != null && showMoney ? (
                    <span className={client.growth >= 0 ? "ml-1.5 font-semibold text-emerald-700" : "ml-1.5 font-semibold text-rose-700"}>
                      {client.growth >= 0 ? "▲" : "▼"} {client.growth >= 0 ? "+" : ""}{pct(client.growth)}
                    </span>
                  ) : null}
                </p>
              </li>
            ))}
            {!clients.length ? <li className="px-5 py-6 text-sm text-slate-500">No races in {year}.</li> : null}
          </ul>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="text-base font-bold text-slate-950">Year by year</h2>
            <p className="text-sm text-slate-500">Full years by race date{showMoney ? "; growth is revenue vs the year before" : ""}</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-2 text-left">Year</th>
                  <th className="px-3 py-2 text-right">Races</th>
                  {showMoney ? <th className="px-3 py-2 text-right">Revenue</th> : null}
                  {showMoney ? <th className="px-3 py-2 text-right">Per race</th> : null}
                  <th className="px-3 py-2 text-right">Clients</th>
                  {showMoney ? <th className="px-5 py-2 text-right">Growth</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[...years].reverse().map((row) => (
                  <tr key={row.year} className={row.year === year ? "bg-cyan-50/50" : undefined}>
                    <td className="px-5 py-2.5 text-left">
                      <Link href={`/dashboard?year=${row.year}`} className="font-semibold text-slate-950 hover:text-cyan-700">{row.year}</Link>
                      <span className="ml-1.5 text-xs text-slate-500">
                        {row.status === "current" ? "in progress" : row.status === "future" ? "booked so far" : ""}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right">{row.races}</td>
                    {showMoney ? <td className="px-3 py-2.5 text-right font-semibold text-slate-950">{money(row.revenue)}</td> : null}
                    {showMoney ? <td className="px-3 py-2.5 text-right">{money(row.averagePerRace)}</td> : null}
                    <td className="px-3 py-2.5 text-right">{row.clients}</td>
                    {showMoney ? (
                      <td className="px-5 py-2.5 text-right">
                        {row.growth == null ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <span className={row.growth >= 0 ? "font-semibold text-emerald-700" : "font-semibold text-rose-700"}>
                            {row.growth >= 0 ? "▲ +" : "▼ "}{pct(row.growth)}
                          </span>
                        )}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {lostThisYear ? (
            <p className="border-t border-slate-100 px-5 py-2.5 text-xs text-slate-500">
              {lostThisYear} {lostThisYear === 1 ? "booking" : "bookings"} closed lost in {year} (not counted above).
            </p>
          ) : null}
        </section>
      </div>

      <section aria-label="Needs attention" className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <h2 className="flex items-center gap-2 border-b border-slate-100 px-5 py-3 text-sm font-bold text-slate-950">
            <CalendarClock className="size-4 text-cyan-700" /> Racing in the next 7 days
          </h2>
          <ul className="divide-y divide-slate-100 text-sm">
            {racingSoon.map((b) => {
              const row = rowById.get(b.id);
              return (
                <li key={b.id}>
                  <Link href={`/bookings/${b.id}`} className="flex items-center justify-between gap-3 px-5 py-2.5 hover:bg-slate-50">
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-slate-950">{row?.event_name}</span>
                      <span className="block text-xs text-slate-500">{b.raceDay ? shortDay(b.raceDay) : ""} · {b.clientName}</span>
                    </span>
                    {row && row.pending_prep > 0 ? (
                      <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">
                        {row.pending_prep} prep left
                      </span>
                    ) : (
                      <span className="shrink-0 text-xs font-semibold text-emerald-700">Prepped</span>
                    )}
                  </Link>
                </li>
              );
            })}
            {!racingSoon.length ? <li className="px-5 py-4 text-slate-500">Nothing this week.</li> : null}
          </ul>
        </div>

        {showMoney ? (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <h2 className="flex items-center gap-2 border-b border-slate-100 px-5 py-3 text-sm font-bold text-slate-950">
              <CircleDollarSign className="size-4 text-cyan-700" /> Raced, waiting on payment
            </h2>
            <ul className="divide-y divide-slate-100 text-sm">
              {unpaid.slice(0, 6).map((b) => (
                <li key={b.id}>
                  <Link href={`/bookings/${b.id}`} className="flex items-center justify-between gap-3 px-5 py-2.5 hover:bg-slate-50">
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-slate-950">{rowById.get(b.id)?.event_name}</span>
                      <span className="block text-xs text-slate-500">Raced {b.raceDay ? shortDay(b.raceDay) : ""} · {b.clientName}</span>
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums text-slate-950">{money(b.value)}</span>
                  </Link>
                </li>
              ))}
              {unpaid.length > 6 ? (
                <li>
                  <Link href="/bookings?when=past&stage=active" className="block px-5 py-2.5 text-xs font-semibold text-cyan-700 hover:bg-slate-50">
                    See all {unpaid.length}
                  </Link>
                </li>
              ) : null}
              {!unpaid.length ? <li className="px-5 py-4 text-slate-500">Everything raced is paid.</li> : null}
            </ul>
          </div>
        ) : null}

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <h2 className="flex items-center gap-2 border-b border-slate-100 px-5 py-3 text-sm font-bold text-slate-950">
            <Target className="size-4 text-cyan-700" /> Pipeline
          </h2>
          <dl className="divide-y divide-slate-100 text-sm">
            <Link href="/bookings?when=all&stage=awaiting_decision" className="flex justify-between px-5 py-2.5 hover:bg-slate-50">
              <dt className="text-slate-600">Bookings awaiting a decision</dt>
              <dd className="font-semibold tabular-nums text-slate-950">{awaitingDecision}</dd>
            </Link>
            {prospect ? (
              <>
                <Link href="/prospecting" className="flex justify-between px-5 py-2.5 hover:bg-slate-50">
                  <dt className="text-slate-600">Open leads</dt>
                  <dd className="font-semibold tabular-nums text-slate-950">{prospect.active}</dd>
                </Link>
                <div className="flex justify-between px-5 py-2.5">
                  <dt className="text-slate-600">Leads not contacted yet</dt>
                  <dd className="font-semibold tabular-nums text-slate-950">{prospect.untouched}</dd>
                </div>
                <div className="flex justify-between px-5 py-2.5">
                  <dt className="text-slate-600">Leads in scoping</dt>
                  <dd className="font-semibold tabular-nums text-slate-950">{prospect.scoping}</dd>
                </div>
                <div className="flex justify-between px-5 py-2.5">
                  <dt className="text-slate-600">Leads won in {thisYear}</dt>
                  <dd className="font-semibold tabular-nums text-slate-950">{prospect.converted_this_year}</dd>
                </div>
              </>
            ) : null}
          </dl>
        </div>
      </section>
    </div>
  );
}
