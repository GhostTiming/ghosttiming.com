import { neon } from "@neondatabase/serverless";
import { NextResponse } from "next/server";
import { BOT_USER_AGENT, EVENT_TYPES, scrubLabel } from "@/lib/analytics/shared";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** One event is a few short fields; anything bigger isn't from these pages. */
const MAX_BODY_BYTES = 4000;
/** A tab left open counts for at most half an hour per send. */
const MAX_ENGAGED_MS = 30 * 60 * 1000;
/** Best-effort limits per server instance. */
const MAX_PER_VISIT_PER_MINUTE = 120;
const MAX_PER_INSTANCE_PER_MINUTE = 3000;
/** After a failed write, stop trying for a few minutes instead of hammering the database. */
const STORE_COOLDOWN_MS = 5 * 60 * 1000;

let storeUnavailableUntil = 0;
let windowStart = 0;
let instanceCount = 0;
const perVisit = new Map<string, number>();

function overLimit(visitId: string): boolean {
  const now = Date.now();
  if (now - windowStart > 60_000) {
    windowStart = now;
    instanceCount = 0;
    perVisit.clear();
  }
  instanceCount += 1;
  const count = (perVisit.get(visitId) ?? 0) + 1;
  perVisit.set(visitId, count);
  return count > MAX_PER_VISIT_PER_MINUTE || instanceCount > MAX_PER_INSTANCE_PER_MINUTE;
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function sitePath(value: unknown): string | null {
  const raw = text(value, 300);
  if (!raw || !raw.startsWith("/")) return null;
  return (raw.split("#")[0]?.split("?")[0] ?? raw).slice(0, 200);
}

function host(value: unknown): string | null {
  const raw = text(value, 120)?.toLowerCase() ?? null;
  return raw && /^[a-z0-9.-]+$/.test(raw) ? raw : null;
}

function token(value: unknown, max = 60): string | null {
  const raw = text(value, max);
  return raw ? raw.replace(/[^\w .+·_-]/g, "") || null : null;
}

function wholeNumber(value: unknown, max: number): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  return Math.min(Math.round(value), max);
}

type Stored = Record<string, string | number | boolean | { label: string; ms: number }[]>;

function cleanMetadata(value: unknown): Stored | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const out: Stored = {};
  for (const key of ["device", "browser", "channel", "utmSource", "utmMedium", "utmCampaign", "need"] as const) {
    const v = token(raw[key]);
    if (v) out[key] = v;
  }
  for (const key of ["referrerHost", "destHost"] as const) {
    const v = host(raw[key]);
    if (v) out[key] = v;
  }
  if (raw.landing === true) out.landing = true;
  const searchTerm = scrubLabel(typeof raw.searchTerm === "string" ? raw.searchTerm : null);
  if (searchTerm) out.searchTerm = searchTerm;
  const visitNumber = wholeNumber(raw.visitNumber, 99);
  if (visitNumber) out.visitNumber = visitNumber;
  const destPath = sitePath(raw.destPath);
  if (destPath) out.destPath = destPath;
  const engagedMs = wholeNumber(raw.engagedMs, MAX_ENGAGED_MS);
  if (engagedMs != null) out.engagedMs = engagedMs;
  const scrollPct = wholeNumber(raw.scrollPct, 100);
  if (scrollPct != null) out.scrollPct = scrollPct;
  if (Array.isArray(raw.sections)) {
    const sections: { label: string; ms: number }[] = [];
    for (const entry of raw.sections.slice(0, 8)) {
      if (!entry || typeof entry !== "object") continue;
      const item = entry as Record<string, unknown>;
      const label = scrubLabel(typeof item.label === "string" ? item.label : null, 60);
      const ms = wholeNumber(item.ms, MAX_ENGAGED_MS);
      if (label && ms) sections.push({ label, ms });
    }
    if (sections.length) out.sections = sections;
  }
  return Object.keys(out).length ? out : null;
}

/** Approximate place from Vercel's network lookup. The address itself is never read or kept. */
function place(request: Request) {
  const country = request.headers.get("x-vercel-ip-country")?.trim().toUpperCase() || null;
  const region = request.headers.get("x-vercel-ip-country-region")?.trim().toUpperCase() || null;
  let city: string | null = request.headers.get("x-vercel-ip-city");
  if (city) {
    try {
      city = decodeURIComponent(city);
    } catch {
      // Keep it as sent.
    }
  }
  return {
    country: country && /^[A-Z]{2}$/.test(country) ? country : null,
    region: region && /^[A-Z0-9]{1,3}$/.test(region) ? region : null,
    city: city?.trim().slice(0, 80) || null,
  };
}

/** Which site sent it, so preview builds never mix into the real numbers. */
function siteHost(request: Request): string | null {
  const raw = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "";
  const value = raw.split(",")[0]?.trim().toLowerCase().replace(/:\d+$/, "").replace(/^www\./, "") ?? "";
  return /^[a-z0-9.-]{1,120}$/.test(value) ? value : null;
}

const ok = () => new NextResponse(null, { status: 204 });

export async function POST(request: Request) {
  if (Date.now() < storeUnavailableUntil) return ok();
  if (request.headers.get("sec-fetch-site")?.toLowerCase() === "cross-site") {
    return NextResponse.json({ ok: false }, { status: 403 });
  }
  if (BOT_USER_AGENT.test(request.headers.get("user-agent") ?? "")) return ok();

  let body: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return NextResponse.json({ ok: false }, { status: 413 });
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const eventType = text(body.eventType, 20);
  const eventName = text(body.eventName, 40);
  const visitId = text(body.visitId, 64);
  const path = sitePath(body.path);
  if (
    !eventType ||
    !(EVENT_TYPES as readonly string[]).includes(eventType) ||
    !eventName ||
    !/^[a-z_]+$/.test(eventName) ||
    !visitId ||
    !/^[0-9a-f-]{36}$/i.test(visitId) ||
    !path ||
    /^\/(api|crew|live|e|timing)(\/|$)/.test(path)
  ) {
    return ok();
  }
  if (overLimit(visitId)) return NextResponse.json({ ok: false }, { status: 429 });

  const databaseUrl = process.env.INQUIRIES_DATABASE_URL || process.env.DATABASE_URL;
  if (!databaseUrl) return ok();

  const metadata = cleanMetadata(body.metadata);
  const zone = text(body.zone, 40);
  const where = place(request);
  try {
    const sql = neon(databaseUrl);
    await sql`
      INSERT INTO crm.website_events
        (session_id, site_host, event_type, event_name, path, ref_path, zone, label, country, region, city, metadata)
      VALUES
        (${visitId}, ${siteHost(request)}, ${eventType}, ${eventName}, ${path}, ${sitePath(body.refPath)},
         ${zone && /^[\w -]+$/.test(zone) ? zone : null}, ${scrubLabel(text(body.label, 200), 120)},
         ${where.country}, ${where.region}, ${where.city},
         ${metadata ? JSON.stringify(metadata) : null}::jsonb)
    `;
  } catch (error) {
    storeUnavailableUntil = Date.now() + STORE_COOLDOWN_MS;
    console.warn("[ops/pulse] write failed", error instanceof Error ? error.message : String(error));
  }
  return ok();
}
