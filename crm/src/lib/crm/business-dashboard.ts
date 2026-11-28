/**
 * Business numbers for the dashboard, computed from one row per booking.
 *
 * Definitions (closed-lost and archived bookings are excluded before this):
 * - Revenue: what a booking is worth — the amount paid once money is in,
 *   otherwise the expected amount. Counted in the month the race happens.
 * - Raced: race day is today or earlier. Booked ahead: race day after today.
 * - Collected: paid amounts with a payment date. Outstanding: raced, not paid.
 */

export type DashboardBooking = {
  id: string;
  /** Race day (YYYY-MM-DD, event's local time), or null when not set. */
  raceDay: string | null;
  stageKey: string;
  /** Paid amount if any, otherwise expected. */
  value: number;
  paid: number;
  paidAt: string | null;
  clientId: string;
  clientName: string;
  expenses: number;
};

export type Totals = {
  races: number;
  revenue: number;
  collected: number;
  expenses: number;
};

export const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function emptyTotals(): Totals {
  return { races: 0, revenue: 0, collected: 0, expenses: 0 };
}

function add(totals: Totals, booking: DashboardBooking) {
  totals.races += 1;
  totals.revenue += booking.value;
  totals.collected += booking.paidAt ? booking.paid : 0;
  totals.expenses += booking.expenses;
}

/** Sum bookings whose race day falls in [from, to] (inclusive, YYYY-MM-DD). */
export function totalsBetween(bookings: readonly DashboardBooking[], from: string, to: string): Totals {
  const totals = emptyTotals();
  for (const booking of bookings) {
    if (booking.raceDay && booking.raceDay >= from && booking.raceDay <= to) add(totals, booking);
  }
  return totals;
}

/** Same calendar day one year earlier; Feb 29 becomes Feb 28. */
export function sameDayLastYear(isoDay: string) {
  const year = Number(isoDay.slice(0, 4)) - 1;
  const monthDay = isoDay.slice(5) === "02-29" ? "02-28" : isoDay.slice(5);
  return `${year}-${monthDay}`;
}

export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return (current - previous) / previous;
}

export type YearComparison = {
  year: number;
  /** "Jan 1 – Nov 28" for the current year, "Full year" otherwise. */
  periodLabel: string;
  /** "so far" (current year), "full year" (past), "booked" (future year). */
  mode: "to_date" | "full_year" | "future";
  current: Totals;
  previous: Totals;
  /** Whole selected year including races still ahead. */
  fullYear: Totals;
  /** Races later this year that are already booked (current year only). */
  bookedAhead: Totals;
};

function shortDay(isoDay: string) {
  return `${MONTH_LABELS[Number(isoDay.slice(5, 7)) - 1]} ${Number(isoDay.slice(8, 10))}`;
}

/**
 * Compare a year with the one before it. The current year is compared
 * like-for-like up to today; past and future years compare full years.
 */
export function compareYear(
  bookings: readonly DashboardBooking[],
  year: number,
  today: string,
): YearComparison {
  const thisYear = Number(today.slice(0, 4));
  const start = `${year}-01-01`;
  const end = `${year}-12-31`;
  const previousStart = `${year - 1}-01-01`;
  const fullYear = totalsBetween(bookings, start, end);
  if (year === thisYear) {
    const tomorrow = new Date(Date.parse(`${today}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    return {
      year,
      periodLabel: `Jan 1 – ${shortDay(today)}`,
      mode: "to_date",
      current: totalsBetween(bookings, start, today),
      previous: totalsBetween(bookings, previousStart, sameDayLastYear(today)),
      fullYear,
      bookedAhead: tomorrow <= end ? totalsBetween(bookings, tomorrow, end) : emptyTotals(),
    };
  }
  return {
    year,
    periodLabel: "Full year",
    mode: year > thisYear ? "future" : "full_year",
    current: fullYear,
    previous: totalsBetween(bookings, previousStart, `${year - 1}-12-31`),
    fullYear,
    bookedAhead: year > thisYear ? fullYear : emptyTotals(),
  };
}

export type MonthPoint = {
  month: number;
  label: string;
  /** Selected year: races already run (or the whole month when it's past). */
  current: { races: number; revenue: number };
  /** Selected year: races later this month or beyond, already booked. */
  booked: { races: number; revenue: number };
  previous: { races: number; revenue: number };
};

/** Twelve months of the selected year next to the same months last year. */
export function monthlyComparison(
  bookings: readonly DashboardBooking[],
  year: number,
  today: string,
): MonthPoint[] {
  const months: MonthPoint[] = MONTH_LABELS.map((label, index) => ({
    month: index + 1,
    label,
    current: { races: 0, revenue: 0 },
    booked: { races: 0, revenue: 0 },
    previous: { races: 0, revenue: 0 },
  }));
  for (const booking of bookings) {
    if (!booking.raceDay) continue;
    const bookingYear = Number(booking.raceDay.slice(0, 4));
    const point = months[Number(booking.raceDay.slice(5, 7)) - 1];
    if (!point) continue;
    if (bookingYear === year) {
      const bucket = booking.raceDay > today ? point.booked : point.current;
      bucket.races += 1;
      bucket.revenue += booking.value;
    } else if (bookingYear === year - 1) {
      point.previous.races += 1;
      point.previous.revenue += booking.value;
    }
  }
  return months;
}

export type RunningPoint = { month: number; label: string; current: number; previous: number; currentIsBooked: boolean };

/** Month-end running totals for the selected year and the year before. */
export function runningTotals(
  months: readonly MonthPoint[],
  metric: "revenue" | "races",
  year: number,
  today: string,
): RunningPoint[] {
  let current = 0;
  let previous = 0;
  const todayMonth = Number(today.slice(0, 4)) === year ? Number(today.slice(5, 7)) : year < Number(today.slice(0, 4)) ? 12 : 0;
  return months.map((point) => {
    current += point.current[metric] + point.booked[metric];
    previous += point.previous[metric];
    return {
      month: point.month,
      label: point.label,
      current,
      previous,
      currentIsBooked: point.month > todayMonth,
    };
  });
}

export type YearRow = Totals & {
  year: number;
  clients: number;
  averagePerRace: number;
  growth: number | null;
  status: "past" | "current" | "future";
};

/** One row per year with bookings, oldest first, with growth vs the year before. */
export function yearHistory(bookings: readonly DashboardBooking[], today: string): YearRow[] {
  const thisYear = Number(today.slice(0, 4));
  const byYear = new Map<number, { totals: Totals; clients: Set<string> }>();
  for (const booking of bookings) {
    if (!booking.raceDay) continue;
    const year = Number(booking.raceDay.slice(0, 4));
    const entry = byYear.get(year) ?? { totals: emptyTotals(), clients: new Set<string>() };
    add(entry.totals, booking);
    entry.clients.add(booking.clientId);
    byYear.set(year, entry);
  }
  const years = [...byYear.keys()].sort((a, b) => a - b);
  return years.map((year) => {
    const { totals, clients } = byYear.get(year)!;
    const previous = byYear.get(year - 1)?.totals;
    const status: YearRow["status"] = year < thisYear ? "past" : year === thisYear ? "current" : "future";
    return {
      ...totals,
      year,
      clients: clients.size,
      averagePerRace: totals.races ? totals.revenue / totals.races : 0,
      // A future year is only partly booked, so a growth % would mislead.
      growth: previous && status !== "future" ? percentChange(totals.revenue, previous.revenue) : null,
      status,
    };
  });
}

export type ClientRow = {
  id: string;
  name: string;
  races: number;
  revenue: number;
  share: number;
  previousRevenue: number;
  previousRaces: number;
  growth: number | null;
};

/** Clients ranked by revenue in the selected year, with last year beside them. */
export function topClients(
  bookings: readonly DashboardBooking[],
  year: number,
  limit = 6,
): ClientRow[] {
  const rows = new Map<string, ClientRow>();
  let total = 0;
  for (const booking of bookings) {
    if (!booking.raceDay) continue;
    const bookingYear = Number(booking.raceDay.slice(0, 4));
    if (bookingYear !== year && bookingYear !== year - 1) continue;
    const row = rows.get(booking.clientId) ?? {
      id: booking.clientId,
      name: booking.clientName,
      races: 0,
      revenue: 0,
      share: 0,
      previousRevenue: 0,
      previousRaces: 0,
      growth: null,
    };
    if (bookingYear === year) {
      row.races += 1;
      row.revenue += booking.value;
      total += booking.value;
    } else {
      row.previousRaces += 1;
      row.previousRevenue += booking.value;
    }
    rows.set(booking.clientId, row);
  }
  return [...rows.values()]
    .filter((row) => row.races > 0)
    .map((row) => ({
      ...row,
      share: total ? row.revenue / total : 0,
      growth: row.previousRaces ? percentChange(row.revenue, row.previousRevenue) : null,
    }))
    .sort((a, b) => b.revenue - a.revenue || b.races - a.races)
    .slice(0, limit);
}

/** Raced bookings with no payment recorded, oldest race first. */
export function outstanding(bookings: readonly DashboardBooking[], today: string) {
  return bookings
    .filter((booking) => booking.raceDay && booking.raceDay <= today && !booking.paidAt)
    .sort((a, b) => (a.raceDay ?? "").localeCompare(b.raceDay ?? ""));
}
