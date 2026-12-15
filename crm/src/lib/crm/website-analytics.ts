import type { Pool } from "pg";

/**
 * Read side of the ghosttiming.com visit stats (crm.website_events, written by the
 * website's /api/ops/pulse route). A "visit" is one browser tab's session.
 * Only events from the live site count; preview builds are left out.
 */

export const ANALYTICS_TIME_ZONE = "America/New_York";
export const LIVE_SITE_SQL = `site_host = 'ghosttiming.com'`;

export const RANGE_KEYS = ["today", "7d", "30d", "90d"] as const;
export type RangeKey = (typeof RANGE_KEYS)[number];
export const DEFAULT_RANGE: RangeKey = "7d";

const RANGE_LABELS: Record<RangeKey, string> = {
  today: "Today",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
};

const PREVIOUS_LABELS: Record<RangeKey, string> = {
  today: "yesterday at this time",
  "7d": "the 7 days before",
  "30d": "the 30 days before",
  "90d": "the 90 days before",
};

export type ResolvedRange = {
  key: RangeKey;
  label: string;
  previousLabel: string;
  start: Date;
  end: Date;
  previousStart: Date;
  previousEnd: Date;
};

function zoneOffsetMs(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - at.getTime();
}

/** Midnight Eastern on the day of `now`. */
export function startOfEasternDay(now: Date): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: ANALYTICS_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const [y, m, d] = parts.split("-").map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d));
  return new Date(guess.getTime() - zoneOffsetMs(guess, ANALYTICS_TIME_ZONE));
}

export function resolveRange(input: string | undefined, now = new Date()): ResolvedRange {
  const key = (RANGE_KEYS as readonly string[]).includes(input ?? "") ? (input as RangeKey) : DEFAULT_RANGE;
  const day = 24 * 60 * 60 * 1000;
  const start = key === "today" ? startOfEasternDay(now) : new Date(now.getTime() - Number(key.replace("d", "")) * day);
  const length = now.getTime() - start.getTime();
  const previousStart = key === "today" ? new Date(start.getTime() - day) : new Date(start.getTime() - length);
  const previousEnd = key === "today" ? new Date(now.getTime() - day) : start;
  return { key, label: RANGE_LABELS[key], previousLabel: PREVIOUS_LABELS[key], start, end: now, previousStart, previousEnd };
}

/** One row per visit in the window, with what the visit's first page recorded. */
const VISITS_CTE = `
  visits AS (
    SELECT
      e.session_id,
      min(e.created_at) AS started_at,
      count(*) FILTER (WHERE e.event_type = 'page_view') AS page_views,
      COALESCE(sum((e.metadata->>'engagedMs')::bigint) FILTER (WHERE e.event_name = 'page_time'), 0) AS engaged_ms,
      (array_agg(e.path ORDER BY e.created_at) FILTER (WHERE e.event_type = 'page_view'))[1] AS landing_path,
      (array_agg(e.metadata ORDER BY e.created_at) FILTER (WHERE e.event_type = 'page_view'))[1] AS landing_meta,
      (array_agg(e.country ORDER BY e.created_at) FILTER (WHERE e.event_type = 'page_view'))[1] AS country,
      (array_agg(e.region ORDER BY e.created_at) FILTER (WHERE e.event_type = 'page_view'))[1] AS region,
      (array_agg(e.city ORDER BY e.created_at) FILTER (WHERE e.event_type = 'page_view'))[1] AS city,
      bool_or(e.event_type = 'page_view' AND e.path = '/contact') AS saw_contact,
      bool_or(e.event_name = 'form_start') AS started_form,
      bool_or(e.event_name = 'inquiry_sent')
        OR EXISTS (SELECT 1 FROM crm.website_inquiries i WHERE i.session_id = e.session_id) AS sent_inquiry,
      bool_or(e.event_name IN ('outbound_email', 'outbound_phone')) AS reached_out
    FROM crm.website_events e
    WHERE e.${LIVE_SITE_SQL} AND e.created_at >= $1 AND e.created_at < $2
    GROUP BY e.session_id
    HAVING count(*) FILTER (WHERE e.event_type = 'page_view') > 0
  )`;

const CHANNEL_SQL = `COALESCE(NULLIF(landing_meta->>'channel', ''), 'Unknown')`;
const VISIT_NUMBER_SQL = `NULLIF(landing_meta->>'visitNumber', '')::int`;

export type Totals = {
  visits: number;
  newVisits: number;
  returningVisits: number;
  pageViews: number;
  engagedMs: number;
  onePageVisits: number;
  sawContact: number;
  startedForm: number;
  sentInquiry: number;
  reachedOut: number;
};

export async function getTotals(pool: Pool, start: Date, end: Date): Promise<Totals> {
  const result = await pool.query(
    `WITH ${VISITS_CTE}
     SELECT
       count(*)::int AS visits,
       count(*) FILTER (WHERE ${VISIT_NUMBER_SQL} = 1)::int AS "newVisits",
       count(*) FILTER (WHERE ${VISIT_NUMBER_SQL} > 1)::int AS "returningVisits",
       COALESCE(sum(page_views), 0)::int AS "pageViews",
       COALESCE(sum(engaged_ms), 0)::bigint AS "engagedMs",
       count(*) FILTER (WHERE page_views = 1)::int AS "onePageVisits",
       count(*) FILTER (WHERE saw_contact)::int AS "sawContact",
       count(*) FILTER (WHERE started_form)::int AS "startedForm",
       count(*) FILTER (WHERE sent_inquiry)::int AS "sentInquiry",
       count(*) FILTER (WHERE reached_out)::int AS "reachedOut"
     FROM visits`,
    [start, end],
  );
  const row = result.rows[0] ?? {};
  return {
    visits: row.visits ?? 0,
    newVisits: row.newVisits ?? 0,
    returningVisits: row.returningVisits ?? 0,
    pageViews: row.pageViews ?? 0,
    engagedMs: Number(row.engagedMs ?? 0),
    onePageVisits: row.onePageVisits ?? 0,
    sawContact: row.sawContact ?? 0,
    startedForm: row.startedForm ?? 0,
    sentInquiry: row.sentInquiry ?? 0,
    reachedOut: row.reachedOut ?? 0,
  };
}

/** Inquiries received in the window, whether or not the visit was counted (spam left out). */
export async function countInquiries(pool: Pool, start: Date, end: Date): Promise<number> {
  const result = await pool.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM crm.website_inquiries
     WHERE created_at >= $1 AND created_at < $2 AND status <> 'spam' AND email NOT ILIKE '%@example.com'`,
    [start, end],
  );
  return result.rows[0]?.count ?? 0;
}

export type CountRow = { key: string; visits: number; inquiries?: number };

export async function getSources(pool: Pool, start: Date, end: Date): Promise<CountRow[]> {
  const result = await pool.query<CountRow>(
    `WITH ${VISITS_CTE}
     SELECT ${CHANNEL_SQL} AS key, count(*)::int AS visits, count(*) FILTER (WHERE sent_inquiry)::int AS inquiries
     FROM visits GROUP BY 1 ORDER BY visits DESC, key LIMIT 15`,
    [start, end],
  );
  return result.rows;
}

export type PlaceRow = { country: string | null; region: string | null; city: string | null; visits: number };

export async function getPlaces(pool: Pool, start: Date, end: Date) {
  const [regions, cities] = await Promise.all([
    pool.query<PlaceRow>(
      `WITH ${VISITS_CTE}
       SELECT country, CASE WHEN country = 'US' THEN region END AS region, NULL::text AS city, count(*)::int AS visits
       FROM visits GROUP BY 1, 2 ORDER BY visits DESC LIMIT 15`,
      [start, end],
    ),
    pool.query<PlaceRow>(
      `WITH ${VISITS_CTE}
       SELECT country, region, city, count(*)::int AS visits
       FROM visits WHERE city IS NOT NULL GROUP BY 1, 2, 3 ORDER BY visits DESC LIMIT 15`,
      [start, end],
    ),
  ]);
  return { regions: regions.rows, cities: cities.rows };
}

export async function getDevices(pool: Pool, start: Date, end: Date): Promise<CountRow[]> {
  const result = await pool.query<CountRow>(
    `WITH ${VISITS_CTE}
     SELECT COALESCE(landing_meta->>'device', 'Unknown') AS key, count(*)::int AS visits
     FROM visits GROUP BY 1 ORDER BY visits DESC`,
    [start, end],
  );
  return result.rows;
}

export async function getSearchTerms(pool: Pool, start: Date, end: Date): Promise<CountRow[]> {
  const result = await pool.query<CountRow>(
    `WITH ${VISITS_CTE}
     SELECT landing_meta->>'searchTerm' AS key, count(*)::int AS visits
     FROM visits WHERE landing_meta ? 'searchTerm' GROUP BY 1 ORDER BY visits DESC LIMIT 10`,
    [start, end],
  );
  return result.rows;
}

export type DayRow = { day: string; visits: number };

export async function getVisitsByDay(pool: Pool, start: Date, end: Date): Promise<DayRow[]> {
  const result = await pool.query<DayRow>(
    `WITH ${VISITS_CTE}
     SELECT to_char((started_at AT TIME ZONE '${ANALYTICS_TIME_ZONE}')::date, 'YYYY-MM-DD') AS day, count(*)::int AS visits
     FROM visits GROUP BY 1 ORDER BY 1`,
    [start, end],
  );
  return result.rows;
}

export type HourRow = { hour: number; visits: number };

export async function getVisitsByHour(pool: Pool, start: Date, end: Date): Promise<HourRow[]> {
  const result = await pool.query<HourRow>(
    `WITH ${VISITS_CTE}
     SELECT extract(hour FROM started_at AT TIME ZONE '${ANALYTICS_TIME_ZONE}')::int AS hour, count(*)::int AS visits
     FROM visits GROUP BY 1 ORDER BY 1`,
    [start, end],
  );
  return result.rows;
}

export type PageRow = {
  path: string;
  views: number;
  visits: number;
  landings: number;
  exits: number;
  avgSeconds: number;
  avgScroll: number | null;
};

export async function getPages(pool: Pool, start: Date, end: Date): Promise<PageRow[]> {
  const result = await pool.query<PageRow>(
    `WITH live AS (
       SELECT * FROM crm.website_events WHERE ${LIVE_SITE_SQL} AND created_at >= $1 AND created_at < $2
     ),
     views AS (
       SELECT path, count(*)::int AS views, count(DISTINCT session_id)::int AS visits
       FROM live WHERE event_type = 'page_view' GROUP BY path
     ),
     time AS (
       SELECT path, sum((metadata->>'engagedMs')::bigint) AS ms
       FROM live WHERE event_name = 'page_time' GROUP BY path
     ),
     scroll AS (
       SELECT path, avg(best)::int AS avg_scroll FROM (
         SELECT session_id, path, max((metadata->>'scrollPct')::int) AS best
         FROM live WHERE event_name = 'page_time' GROUP BY session_id, path
       ) s GROUP BY path
     ),
     ordered AS (
       SELECT session_id, path,
         row_number() OVER (PARTITION BY session_id ORDER BY created_at) AS first_rank,
         row_number() OVER (PARTITION BY session_id ORDER BY created_at DESC) AS last_rank
       FROM live WHERE event_type = 'page_view'
     ),
     edges AS (
       SELECT path,
         count(*) FILTER (WHERE first_rank = 1)::int AS landings,
         count(*) FILTER (WHERE last_rank = 1)::int AS exits
       FROM ordered GROUP BY path
     )
     SELECT v.path, v.views, v.visits,
       COALESCE(e.landings, 0) AS landings, COALESCE(e.exits, 0) AS exits,
       COALESCE(round(t.ms / 1000.0 / NULLIF(v.views, 0)), 0)::int AS "avgSeconds",
       s.avg_scroll AS "avgScroll"
     FROM views v
     LEFT JOIN time t USING (path)
     LEFT JOIN scroll s USING (path)
     LEFT JOIN edges e USING (path)
     ORDER BY v.views DESC LIMIT 40`,
    [start, end],
  );
  return result.rows;
}

export type ClickRow = { label: string; path: string; kind: string; clicks: number; visits: number; dest: string | null };

export async function getClicks(pool: Pool, start: Date, end: Date): Promise<ClickRow[]> {
  const result = await pool.query<ClickRow>(
    `SELECT COALESCE(label, 'Unnamed') AS label, path, event_name AS kind,
       count(*)::int AS clicks, count(DISTINCT session_id)::int AS visits,
       max(COALESCE(metadata->>'destPath', metadata->>'destHost')) AS dest
     FROM crm.website_events
     WHERE ${LIVE_SITE_SQL} AND created_at >= $1 AND created_at < $2
       AND event_type = 'interaction' AND (event_name = 'click' OR event_name LIKE 'outbound\\_%')
     GROUP BY 1, 2, 3 ORDER BY clicks DESC LIMIT 60`,
    [start, end],
  );
  return result.rows;
}

export type SectionRow = { path: string; label: string; seconds: number; visits: number };

export async function getSections(pool: Pool, start: Date, end: Date): Promise<SectionRow[]> {
  const result = await pool.query<SectionRow>(
    `SELECT e.path, s->>'label' AS label,
       round(sum((s->>'ms')::bigint) / 1000.0)::int AS seconds,
       count(DISTINCT e.session_id)::int AS visits
     FROM crm.website_events e, jsonb_array_elements(e.metadata->'sections') s
     WHERE e.${LIVE_SITE_SQL} AND e.created_at >= $1 AND e.created_at < $2 AND e.event_name = 'page_time'
     GROUP BY 1, 2 ORDER BY seconds DESC LIMIT 60`,
    [start, end],
  );
  return result.rows;
}

export type ProblemRow = { kind: string; label: string; path: string; times: number; visits: number; last: string };

export async function getProblems(pool: Pool, start: Date, end: Date): Promise<ProblemRow[]> {
  const result = await pool.query<ProblemRow>(
    `SELECT event_name AS kind, COALESCE(label, '') AS label, path,
       count(*)::int AS times, count(DISTINCT session_id)::int AS visits, max(created_at) AS last
     FROM crm.website_events
     WHERE ${LIVE_SITE_SQL} AND created_at >= $1 AND created_at < $2 AND event_type = 'ux_issue'
     GROUP BY 1, 2, 3 ORDER BY times DESC LIMIT 30`,
    [start, end],
  );
  return result.rows;
}

export type VisitRow = {
  sessionId: string;
  startedAt: string;
  pageViews: number;
  engagedMs: number;
  landingPath: string | null;
  channel: string;
  referrerHost: string | null;
  searchTerm: string | null;
  visitNumber: number | null;
  device: string | null;
  browser: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  sawContact: boolean;
  startedForm: boolean;
  sentInquiry: boolean;
  reachedOut: boolean;
};

export async function listVisits(
  pool: Pool,
  start: Date,
  end: Date,
  options: { sessionId?: string; limit?: number } = {},
): Promise<VisitRow[]> {
  const params: unknown[] = [start, end];
  let where = "";
  if (options.sessionId) {
    params.push(options.sessionId);
    where = `WHERE session_id = $${params.length}`;
  }
  params.push(options.limit ?? 60);
  const result = await pool.query<VisitRow>(
    `WITH ${VISITS_CTE}
     SELECT session_id AS "sessionId", started_at AS "startedAt", page_views::int AS "pageViews",
       engaged_ms::bigint AS "engagedMs", landing_path AS "landingPath", ${CHANNEL_SQL} AS channel,
       landing_meta->>'referrerHost' AS "referrerHost", landing_meta->>'searchTerm' AS "searchTerm",
       ${VISIT_NUMBER_SQL} AS "visitNumber", landing_meta->>'device' AS device, landing_meta->>'browser' AS browser,
       country, region, city, saw_contact AS "sawContact", started_form AS "startedForm",
       sent_inquiry AS "sentInquiry", reached_out AS "reachedOut"
     FROM visits ${where}
     ORDER BY started_at DESC
     LIMIT $${params.length}`,
    params,
  );
  return result.rows.map((row) => ({ ...row, engagedMs: Number(row.engagedMs) }));
}

export type VisitEvent = {
  sessionId: string;
  createdAt: string;
  eventType: string;
  eventName: string;
  path: string;
  label: string | null;
  metadata: Record<string, unknown> | null;
};

export async function getVisitEvents(pool: Pool, sessionIds: string[]): Promise<Map<string, VisitEvent[]>> {
  const byVisit = new Map<string, VisitEvent[]>();
  if (sessionIds.length === 0) return byVisit;
  const result = await pool.query<VisitEvent>(
    `SELECT session_id AS "sessionId", created_at AS "createdAt", event_type AS "eventType",
       event_name AS "eventName", path, label, metadata
     FROM crm.website_events
     WHERE ${LIVE_SITE_SQL} AND session_id = ANY($1::text[])
     ORDER BY created_at, id`,
    [sessionIds],
  );
  for (const row of result.rows) {
    const list = byVisit.get(row.sessionId) ?? [];
    list.push(row);
    byVisit.set(row.sessionId, list);
  }
  return byVisit;
}

export async function inquiryIdsForVisits(pool: Pool, sessionIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (sessionIds.length === 0) return out;
  const result = await pool.query<{ sessionId: string; id: string }>(
    `SELECT session_id AS "sessionId", id FROM crm.website_inquiries WHERE session_id = ANY($1::text[])`,
    [sessionIds],
  );
  for (const row of result.rows) out.set(row.sessionId, row.id);
  return out;
}
