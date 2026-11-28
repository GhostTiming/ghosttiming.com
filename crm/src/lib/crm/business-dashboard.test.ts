import { describe, expect, it } from "vitest";
import {
  compareYear,
  monthlyComparison,
  outstanding,
  percentChange,
  runningTotals,
  sameDayLastYear,
  topClients,
  yearHistory,
  type DashboardBooking,
} from "./business-dashboard";

let counter = 0;
function booking(raceDay: string | null, value: number, extra: Partial<DashboardBooking> = {}): DashboardBooking {
  counter += 1;
  return {
    id: `b${counter}`,
    raceDay,
    stageKey: "paid",
    value,
    paid: value,
    paidAt: raceDay ? `${raceDay}T12:00:00Z` : null,
    clientId: "r4ac",
    clientName: "Run4aCause",
    expenses: 0,
    ...extra,
  };
}

const today = "2026-11-28";
const bookings: DashboardBooking[] = [
  booking("2025-03-01", 300),
  booking("2025-11-27", 300),
  booking("2025-12-06", 400, { clientId: "idaph", clientName: "iDaph" }),
  booking("2026-03-07", 350),
  booking("2026-11-26", 450, { clientId: "idaph", clientName: "iDaph", expenses: 36.23 }),
  booking("2026-12-05", 300, { stageKey: "confirmed", paid: 0, paidAt: null }),
  booking("2027-02-14", 300, { stageKey: "confirmed", paid: 0, paidAt: null }),
  booking(null, 300, { stageKey: "awaiting_decision", paid: 0, paidAt: null }),
];

describe("helpers", () => {
  it("handles leap days and empty bases", () => {
    expect(sameDayLastYear("2028-02-29")).toBe("2027-02-28");
    expect(sameDayLastYear("2026-11-28")).toBe("2025-11-28");
    expect(percentChange(150, 100)).toBeCloseTo(0.5);
    expect(percentChange(5, 0)).toBeNull();
    expect(percentChange(0, 0)).toBe(0);
  });
});

describe("compareYear", () => {
  it("compares the current year like-for-like up to today", () => {
    const result = compareYear(bookings, 2026, today);
    expect(result.mode).toBe("to_date");
    expect(result.periodLabel).toBe("Jan 1 – Nov 28");
    expect(result.current).toEqual({ races: 2, revenue: 800, collected: 800, expenses: 36.23 });
    // Last year through Nov 28 only: the Dec 6 race is excluded.
    expect(result.previous).toMatchObject({ races: 2, revenue: 600 });
    expect(result.bookedAhead).toMatchObject({ races: 1, revenue: 300 });
    expect(result.fullYear).toMatchObject({ races: 3, revenue: 1100 });
  });

  it("compares full years for past and future years", () => {
    expect(compareYear(bookings, 2025, today)).toMatchObject({
      mode: "full_year",
      current: { races: 3, revenue: 1000 },
      previous: { races: 0, revenue: 0 },
    });
    expect(compareYear(bookings, 2027, today)).toMatchObject({
      mode: "future",
      current: { races: 1, revenue: 300 },
      previous: { races: 3, revenue: 1100 },
    });
  });
});

describe("monthlyComparison and runningTotals", () => {
  const months = monthlyComparison(bookings, 2026, today);

  it("splits this year into raced and booked, beside last year", () => {
    expect(months).toHaveLength(12);
    expect(months[2]).toMatchObject({ label: "Mar", current: { races: 1, revenue: 350 }, previous: { races: 1, revenue: 300 } });
    expect(months[10]).toMatchObject({ current: { races: 1, revenue: 450 }, previous: { races: 1, revenue: 300 } });
    expect(months[11]).toMatchObject({ current: { races: 0 }, booked: { races: 1, revenue: 300 }, previous: { races: 1, revenue: 400 } });
  });

  it("builds month-end running totals and marks booked months", () => {
    const running = runningTotals(months, "revenue", 2026, today);
    expect(running[1]).toMatchObject({ current: 0, previous: 0 });
    expect(running[10]).toMatchObject({ current: 800, previous: 600, currentIsBooked: false });
    expect(running[11]).toMatchObject({ current: 1100, previous: 1000, currentIsBooked: true });
  });
});

describe("yearHistory, topClients, outstanding", () => {
  it("lists each year with growth and client counts", () => {
    const years = yearHistory(bookings, today);
    expect(years.map((row) => [row.year, row.races, row.revenue, row.clients, row.status])).toEqual([
      [2025, 3, 1000, 2, "past"],
      [2026, 3, 1100, 2, "current"],
      [2027, 1, 300, 1, "future"],
    ]);
    expect(years[1].growth).toBeCloseTo(0.1);
    expect(years[0].growth).toBeNull();
    expect(years[2].growth).toBeNull();
  });

  it("ranks clients with share and last year's numbers", () => {
    const clients = topClients(bookings, 2026);
    expect(clients.map((row) => row.name)).toEqual(["Run4aCause", "iDaph"]);
    expect(clients[0]).toMatchObject({ races: 2, revenue: 650, previousRevenue: 600 });
    expect(clients[0].share).toBeCloseTo(650 / 1100);
    expect(clients[1].growth).toBeCloseTo(450 / 400 - 1);
  });

  it("finds raced bookings with no payment", () => {
    const unpaid = [booking("2026-11-20", 300, { paid: 0, paidAt: null }), ...bookings];
    expect(outstanding(unpaid, today).map((row) => row.raceDay)).toEqual(["2026-11-20"]);
  });
});
