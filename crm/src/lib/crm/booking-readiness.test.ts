import { describe, expect, it } from "vitest";
import { bookingReadiness, type ReadinessInput } from "./booking-readiness";

const ready: ReadinessInput = {
  raceDateLocal: "2026-11-26T07:30",
  location: "8225 N Wickham Rd, Melbourne, FL",
  timerLocation: "on_site",
  races: [{ startTime: "2026-11-26 07:30:00", scoringSummary: "Overall Top 3" }],
  crewCount: 2,
  hardwareEventName: "WTT3K",
  coursePointCount: 2,
  prepItems: [
    { key: "race_built", label: "Race built", status: "complete" },
    { key: "crew_email_sent", label: "Crew email sent", status: "not_applicable" },
  ],
  calendarStatus: "synced",
};

describe("bookingReadiness", () => {
  it("marks a fully set-up booking done, with prep items in a fixed order", () => {
    const items = bookingReadiness(ready);
    expect(items.every((item) => item.done)).toBe(true);
    expect(items.map((item) => item.key)).toEqual([
      "event",
      "races",
      "awards",
      "timer_location",
      "crew",
      "hardware",
      "course_points",
      "prep:crew_email_sent",
      "prep:race_built",
      "calendar",
    ]);
  });

  it("flags a midnight placeholder time, races without awards, and missing crew", () => {
    const items = bookingReadiness({
      ...ready,
      raceDateLocal: "2026-11-26T00:00",
      races: [
        { startTime: "2026-11-26 07:30:00", scoringSummary: "" },
        { startTime: null, scoringSummary: "" },
      ],
      crewCount: 0,
      calendarStatus: null,
    });
    const byKey = Object.fromEntries(items.map((item) => [item.key, item]));
    expect(byKey.event.done).toBe(false);
    expect(byKey.event.hint).toBe("No start time");
    expect(byKey.races.hint).toBe("1 missing a start time");
    expect(byKey.awards.hint).toBe("2 races without awards");
    expect(byKey.crew.done).toBe(false);
    expect(byKey.calendar.hint).toBe("Not created");
  });

  it("does not need an address for a remote timer", () => {
    const items = bookingReadiness({ ...ready, location: "", timerLocation: "remote" });
    expect(items.find((item) => item.key === "event")?.done).toBe(true);
  });
});
