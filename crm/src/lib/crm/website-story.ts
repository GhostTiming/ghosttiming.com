import type { VisitEvent, VisitRow } from "./website-analytics";

export const SITE_ORIGIN = "https://ghosttiming.com";

const PAGE_NAMES: Record<string, string> = {
  "/": "Home",
  "/race-timing": "Race timing",
  "/race-timing/florida": "Florida race timing",
  "/race-timing/remote": "Remote timing",
  "/race-timing/cost": "How timing is priced",
  "/for-timing-companies": "Timing companies",
  "/consulting": "Consulting",
  "/race-studies": "Race studies",
  "/track-record": "Track record",
  "/guides": "Guides",
  "/guides/gun-time-vs-chip-time": "Guide: gun time vs chip time",
  "/guides/what-your-race-timer-needs": "Guide: what your timer needs",
  "/guides/race-awards-and-age-groups": "Guide: awards and age groups",
  "/contact": "Contact",
  "/privacy": "Privacy",
};

export function pageName(path: string | null | undefined): string {
  if (!path) return "Unknown page";
  return PAGE_NAMES[path] ?? path;
}

const REGION_NAMES = new Intl.DisplayNames(["en"], { type: "region" });

export function countryName(code: string | null | undefined): string | null {
  if (!code) return null;
  try {
    return REGION_NAMES.of(code) ?? code;
  } catch {
    return code;
  }
}

/** "Orlando, FL" in the US, "Toronto, Canada" elsewhere, "Unknown" when Vercel had nothing. */
export function placeName(place: { country: string | null; region: string | null; city: string | null }): string {
  if (place.country === "US") {
    if (place.city && place.region) return `${place.city}, ${place.region}`;
    return place.region ? `${place.region}, United States` : "United States";
  }
  const country = countryName(place.country);
  if (place.city && country) return `${place.city}, ${country}`;
  return country ?? "Unknown";
}

/** A state or country line for the "Where visitors are" list. */
export function regionName(place: { country: string | null; region: string | null }): string {
  if (place.country === "US") return place.region ? `${place.region}, United States` : "United States (state unknown)";
  return countryName(place.country) ?? "Unknown";
}

export function formatSeconds(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 1) return "0s";
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.round(totalSeconds % 60);
  if (minutes === 0) return `${seconds}s`;
  if (minutes >= 60) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  return seconds ? `${minutes}m ${seconds}s` : `${minutes}m`;
}

const VISIT_TIME = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  month: "numeric",
  day: "numeric",
  year: "2-digit",
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
});

export function formatVisitTime(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return Number.isNaN(date.valueOf()) ? String(value) : VISIT_TIME.format(date);
}

export function percentChange(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

export function sourceLine(visit: Pick<VisitRow, "channel" | "referrerHost" | "searchTerm">): string {
  const base =
    visit.channel === "Direct"
      ? "Typed the address or used a bookmark"
      : visit.channel === "Unknown"
        ? "Source unknown"
        : `From ${visit.channel}`;
  const compact = visit.channel.toLowerCase().replace(/\s+/g, "");
  const host = visit.referrerHost && !visit.referrerHost.toLowerCase().includes(compact) ? ` (${visit.referrerHost})` : "";
  return `${base}${host}${visit.searchTerm ? `, searched "${visit.searchTerm}"` : ""}`;
}

export type VisitStep = {
  kind: "page" | "click" | "out" | "form" | "inquiry" | "problem";
  text: string;
  detail?: string;
  path?: string;
};

type Section = { label: string; ms: number };

function asSections(value: unknown): Section[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (s): s is Section => Boolean(s) && typeof s === "object" && typeof (s as Section).label === "string" && typeof (s as Section).ms === "number",
  );
}

/** A visit in plain steps: pages with how long they were read, clicks, the form. */
export function visitSteps(events: VisitEvent[]): VisitStep[] {
  const steps: VisitStep[] = [];
  let current: { step: VisitStep; ms: number; scroll: number; sections: Map<string, number> } | null = null;

  const closePage = () => {
    if (!current) return;
    const parts: string[] = [];
    if (current.ms >= 1000) parts.push(`read for ${formatSeconds(current.ms / 1000)}`);
    if (current.scroll > 0) parts.push(`scrolled ${current.scroll}% of the page`);
    const top = [...current.sections.entries()].sort((a, b) => b[1] - a[1])[0];
    if (top && top[1] >= 3000) parts.push(`spent the most time on "${top[0]}"`);
    current.step.detail = parts.length ? parts.join(", ") : "left quickly";
    current = null;
  };

  for (const event of events) {
    const meta = event.metadata ?? {};
    if (event.eventType === "page_view") {
      closePage();
      const step: VisitStep = { kind: "page", text: `Opened ${pageName(event.path)}`, path: event.path };
      steps.push(step);
      current = { step, ms: 0, scroll: 0, sections: new Map() };
      continue;
    }
    if (event.eventName === "page_time") {
      if (current && current.step.path === event.path) {
        current.ms += Number(meta.engagedMs ?? 0);
        current.scroll = Math.max(current.scroll, Number(meta.scrollPct ?? 0));
        for (const s of asSections(meta.sections)) current.sections.set(s.label, (current.sections.get(s.label) ?? 0) + s.ms);
      }
      continue;
    }
    const label = event.label ? `"${event.label}"` : "a button";
    if (event.eventName === "click") {
      const dest = typeof meta.destPath === "string" ? meta.destPath : null;
      steps.push({ kind: "click", text: `Clicked ${label}`, detail: dest && dest !== event.path ? `to ${pageName(dest)}` : undefined });
    } else if (event.eventName === "outbound_email") {
      steps.push({ kind: "out", text: "Clicked your email address", detail: `on ${pageName(event.path)}` });
    } else if (event.eventName === "outbound_phone") {
      steps.push({ kind: "out", text: "Clicked your phone number", detail: `on ${pageName(event.path)}` });
    } else if (event.eventName === "outbound_external") {
      const host = typeof meta.destHost === "string" ? meta.destHost : "another site";
      steps.push({ kind: "out", text: `Left for ${host}`, detail: `by ${label}` });
    } else if (event.eventName === "form_start") {
      steps.push({ kind: "form", text: "Started the contact form", detail: event.label ?? undefined });
    } else if (event.eventName === "inquiry_sent") {
      steps.push({ kind: "inquiry", text: "Sent an inquiry", detail: event.label ?? undefined });
    } else if (event.eventName === "rage_click") {
      steps.push({ kind: "problem", text: `Clicked ${label} over and over`, detail: "it may not have done what they expected" });
    } else if (event.eventName === "client_error") {
      steps.push({ kind: "problem", text: "Hit a page error", detail: event.label ?? undefined });
    }
  }
  closePage();
  return steps;
}

/** One plain sentence for the top of an opened visit. */
export function visitSummary(visit: VisitRow): string {
  const who =
    visit.visitNumber === 1 ? "A first-time visitor" : visit.visitNumber && visit.visitNumber > 1 ? `A returning visitor (visit ${visit.visitNumber})` : "A visitor";
  const where = placeName(visit);
  const device = visit.device ? ` on a ${visit.device.toLowerCase()}` : "";
  const pages = `${visit.pageViews} page${visit.pageViews === 1 ? "" : "s"}`;
  const time = visit.engagedMs >= 1000 ? ` over ${formatSeconds(visit.engagedMs / 1000)}` : "";
  const end = visit.sentInquiry
    ? " and sent you an inquiry."
    : visit.startedForm
      ? " and started the contact form but didn't send it."
      : visit.reachedOut
        ? " and clicked your email or phone."
        : ".";
  return `${who} from ${where}${device} looked at ${pages}${time}${end}`;
}
