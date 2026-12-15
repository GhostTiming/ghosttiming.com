/** Browser side of the site's own visit stats. See shared.ts for what is and isn't kept. */
import { BOT_USER_AGENT, type EventType } from "./shared";

export const PULSE_PATH = "/api/ops/pulse";

export type PulseEvent = {
  eventType: EventType;
  eventName: string;
  path: string;
  refPath?: string | null;
  zone?: string | null;
  label?: string | null;
  metadata?: Record<string, unknown>;
};

const SESSION_KEY = "gt_visit";
const VISIT_COUNT_KEY = "gt_visit_count";
const STATS_OFF_KEY = "gt_stats_off";

/** One random id per browser tab. It ends when the tab closes. */
export function visitId(): string {
  try {
    const existing = window.sessionStorage.getItem(SESSION_KEY);
    if (existing) return existing;
    const next = crypto.randomUUID();
    window.sessionStorage.setItem(SESSION_KEY, next);
    return next;
  } catch {
    return "no-storage";
  }
}

/** Which visit this is on this device (1 = first). Only the number leaves the device. */
export function claimVisitNumber(): number | null {
  try {
    const seen = Number(window.localStorage.getItem(VISIT_COUNT_KEY) ?? "0");
    const next = (Number.isInteger(seen) && seen > 0 ? Math.min(seen, 98) : 0) + 1;
    window.localStorage.setItem(VISIT_COUNT_KEY, String(next));
    return next;
  } catch {
    return null;
  }
}

/** ?stats=off on any page stops counting this browser for good; ?stats=on turns it back on. */
export function applyStatsSwitch(search: string): "off" | "on" | null {
  try {
    const choice = new URLSearchParams(search).get("stats")?.trim().toLowerCase();
    if (choice === "off") {
      window.localStorage.setItem(STATS_OFF_KEY, "1");
      return "off";
    }
    if (choice === "on") {
      window.localStorage.removeItem(STATS_OFF_KEY);
      return "on";
    }
  } catch {
    // Private browsing without storage.
  }
  return null;
}

function statsAreOff(): boolean {
  try {
    return window.localStorage.getItem(STATS_OFF_KEY) === "1";
  } catch {
    return false;
  }
}

export function shouldTrack(): boolean {
  if (typeof window === "undefined") return false;
  if (statsAreOff()) return false;
  return !(navigator.webdriver || BOT_USER_AGENT.test(navigator.userAgent));
}

export function sendPulse(event: PulseEvent): void {
  try {
    if (!shouldTrack()) return;
    const body = JSON.stringify({ ...event, visitId: visitId() });
    if (navigator.sendBeacon) {
      navigator.sendBeacon(PULSE_PATH, new Blob([body], { type: "application/json" }));
      return;
    }
    void fetch(PULSE_PATH, { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(
      () => null,
    );
  } catch {
    // Stats never get in the visitor's way.
  }
}
