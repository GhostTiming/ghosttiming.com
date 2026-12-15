import { describe, expect, it } from "vitest";
import { resolveRange, startOfEasternDay } from "./website-analytics";
import { formatSeconds, pageName, placeName, sourceLine, visitSteps } from "./website-story";

describe("placeName", () => {
  it("reads like an address in the US and names the country elsewhere", () => {
    expect(placeName({ country: "US", region: "FL", city: "Orlando" })).toBe("Orlando, FL");
    expect(placeName({ country: "US", region: "NC", city: null })).toBe("NC, United States");
    expect(placeName({ country: "CA", region: "ON", city: "Toronto" })).toBe("Toronto, Canada");
    expect(placeName({ country: null, region: null, city: null })).toBe("Unknown");
  });
});

describe("formatSeconds", () => {
  it("keeps short and long times readable", () => {
    expect(formatSeconds(0)).toBe("0s");
    expect(formatSeconds(42)).toBe("42s");
    expect(formatSeconds(125)).toBe("2m 5s");
    expect(formatSeconds(3720)).toBe("1h 2m");
  });
});

describe("resolveRange", () => {
  it("defaults to the last 7 days and compares with the 7 before", () => {
    const now = new Date("2026-12-15T20:00:00Z");
    const range = resolveRange(undefined, now);
    expect(range.key).toBe("7d");
    expect(range.end.getTime() - range.start.getTime()).toBe(7 * 86_400_000);
    expect(range.previousEnd.getTime()).toBe(range.start.getTime());
  });

  it("starts today at midnight Eastern", () => {
    expect(startOfEasternDay(new Date("2026-12-15T20:00:00Z")).toISOString()).toBe("2026-12-15T05:00:00.000Z");
    expect(startOfEasternDay(new Date("2026-07-04T03:30:00Z")).toISOString()).toBe("2026-07-03T04:00:00.000Z");
  });
});

describe("visitSteps", () => {
  const base = { sessionId: "s", createdAt: "2026-12-15T20:00:00Z", label: null, metadata: null };
  it("turns events into plain steps with reading time on each page", () => {
    const steps = visitSteps([
      { ...base, eventType: "page_view", eventName: "route_view", path: "/" },
      { ...base, eventType: "interaction", eventName: "click", path: "/", label: "Tell me about your race", metadata: { destPath: "/contact" } },
      { ...base, eventType: "page_leave", eventName: "page_time", path: "/", metadata: { engagedMs: 65000, scrollPct: 80, sections: [{ label: "How can I help?", ms: 20000 }] } },
      { ...base, eventType: "page_view", eventName: "route_view", path: "/contact" },
      { ...base, eventType: "interaction", eventName: "form_start", path: "/contact", label: "Timing for my race" },
      { ...base, eventType: "interaction", eventName: "inquiry_sent", path: "/contact", label: "Timing for my race" },
    ]);
    expect(steps.map((s) => s.text)).toEqual([
      "Opened Home",
      'Clicked "Tell me about your race"',
      "Opened Contact",
      "Started the contact form",
      "Sent an inquiry",
    ]);
    expect(steps[0].detail).toBe('read for 1m 5s, scrolled 80% of the page, spent the most time on "How can I help?"');
    expect(steps[2].detail).toBe("left quickly");
  });
});

describe("labels", () => {
  it("names known pages and describes sources plainly", () => {
    expect(pageName("/race-timing/cost")).toBe("How timing is priced");
    expect(pageName("/something-new")).toBe("/something-new");
    expect(sourceLine({ channel: "Direct", referrerHost: null, searchTerm: null })).toBe("Typed the address or used a bookmark");
    expect(sourceLine({ channel: "Bing", referrerHost: "bing.com", searchTerm: "race timing orlando" })).toBe(
      'From Bing, searched "race timing orlando"',
    );
    expect(sourceLine({ channel: "Run Vibes", referrerHost: "getrunvibes.com", searchTerm: null })).toBe("From Run Vibes");
    expect(sourceLine({ channel: "Email", referrerHost: "mail.google.com", searchTerm: null })).toBe(
      "From Email (mail.google.com)",
    );
  });
});
