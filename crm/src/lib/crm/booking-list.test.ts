import { describe, expect, it } from "vitest";
import {
  BUILT_IN_DEFAULT_QUERY,
  bookingListQuery,
  builtInViews,
  easternToday,
  hasNoListParams,
  normalizeBookingListQuery,
  parseBookingListParams,
  relativeDayLabel,
  resolveDateWindow,
} from "./booking-list";

const today = "2026-11-28";

describe("parseBookingListParams", () => {
  it("defaults to upcoming open bookings", () => {
    const filters = parseBookingListParams({}, today);
    expect(filters).toMatchObject({ when: "upcoming", stage: "active", payment: "all", sort: "date", view: "list" });
    expect(bookingListQuery(filters)).toBe(BUILT_IN_DEFAULT_QUERY);
  });

  it("reads older dateFrom/dateTo links as a custom range", () => {
    const filters = parseBookingListParams({ dateFrom: "2026-01-01", dateTo: "2026-03-31" }, today);
    expect(filters.when).toBe("custom");
    expect(resolveDateWindow(filters, today)).toEqual({ from: "2026-01-01", to: "2026-03-31", includeUndated: false });
  });

  it("treats an old stage-only link as all dates, and rejects junk", () => {
    expect(parseBookingListParams({ stage: "paid" }, today).when).toBe("all");
    const junk = parseBookingListParams({ stage: "x; drop", clientId: "nope", payment: "free", sort: "evil" }, today);
    expect(junk).toMatchObject({ stage: "active", clientId: null, payment: "all", sort: "date" });
  });

  it("knows when the URL has no filters", () => {
    expect(hasNoListParams({})).toBe(true);
    expect(hasNoListParams({ q: "  " })).toBe(true);
    expect(hasNoListParams({ when: "all" })).toBe(false);
  });
});

describe("resolveDateWindow", () => {
  const window = (when: string, extra: Record<string, string> = {}) =>
    resolveDateWindow(parseBookingListParams({ when, ...extra }, today), today);

  it("turns quick ranges into Eastern dates", () => {
    expect(window("upcoming")).toEqual({ from: "2026-11-28", to: null, includeUndated: true });
    expect(window("next30")).toEqual({ from: "2026-11-28", to: "2026-12-28", includeUndated: false });
    expect(window("month")).toEqual({ from: "2026-11-01", to: "2026-11-30", includeUndated: false });
    expect(window("past")).toEqual({ from: null, to: "2026-11-27", includeUndated: false });
    expect(window("all")).toEqual({ from: null, to: null, includeUndated: true });
  });

  it("uses the chosen year, or this year", () => {
    expect(window("year", { year: "2025" })).toMatchObject({ from: "2025-01-01", to: "2025-12-31" });
    expect(window("year")).toMatchObject({ from: "2026-01-01", to: "2026-12-31" });
  });

  it("handles February in a leap year", () => {
    expect(resolveDateWindow(parseBookingListParams({ when: "month" }, "2028-02-10"), "2028-02-10").to).toBe("2028-02-29");
  });
});

describe("saved view queries", () => {
  it("normalizes key order and drops defaults so equal filters match", () => {
    expect(normalizeBookingListQuery("stage=active&payment=all&when=upcoming&sort=date", today)).toBe(
      "when=upcoming&stage=active",
    );
    expect(normalizeBookingListQuery("view=kanban&year=2025&when=year&stage=all&clientId=AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA", today)).toBe(
      "when=year&year=2025&stage=all&clientId=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa&view=kanban",
    );
  });

  it("pins 'this year' to the current year in built-in views", () => {
    expect(builtInViews(today).find((view) => view.key === "year")?.query).toBe("when=year&year=2026&stage=all");
  });
});

describe("helpers", () => {
  it("gets today in Eastern time", () => {
    expect(easternToday(new Date("2026-11-29T03:30:00Z"))).toBe("2026-11-28");
  });

  it("labels nearby race days", () => {
    expect(relativeDayLabel("2026-11-28", today)).toBe("Today");
    expect(relativeDayLabel("2026-11-29", today)).toBe("Tomorrow");
    expect(relativeDayLabel("2026-12-05", today)).toBe("in 7 days");
    expect(relativeDayLabel("2027-03-01", today)).toBeNull();
  });
});
