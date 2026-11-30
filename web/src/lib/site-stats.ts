import { neon } from "@neondatabase/serverless";

/**
 * Public track-record stats for the homepage.
 *
 * Reads ONLY the `public_site` views in the CRM database, through a read-only
 * role that cannot see client, event or contact names. The views expose:
 *   - summary:     headline totals
 *   - feed:        one row per supported race, month + generic race type
 *   - city_counts: race counts per city (rounded coordinates), no dates
 * Never add names, exact dates or client details here.
 */

export type TypeCount = { type: string; count: number };
export type YearCount = { year: number; count: number };
export type MonthEntry = { month: string; total: number; types: TypeCount[] };
export type CityPoint = { lat: number; lng: number; label: string; events: number };

export type SiteStats = {
  events: number;
  firstMonth: string;
  states: number;
  cities: number;
  types: TypeCount[];
  years: YearCount[];
  months: MonthEntry[];
  points: CityPoint[];
};

export async function getSiteStats(): Promise<SiteStats | null> {
  const url = process.env.SITE_STATS_DATABASE_URL;
  if (!url) return null;

  try {
    const sql = neon(url);
    const [summary, types, years, monthRows, points] = await Promise.all([
      sql`SELECT events, to_char(first_day, 'YYYY-MM') AS first_month, states, cities FROM public_site.summary`,
      sql`SELECT event_type AS type, count(*)::int AS count FROM public_site.feed GROUP BY 1 ORDER BY 2 DESC, 1`,
      sql`SELECT extract(year FROM race_month)::int AS year, count(*)::int AS count FROM public_site.feed GROUP BY 1 ORDER BY 1`,
      sql`SELECT to_char(race_month, 'YYYY-MM') AS month, event_type AS type, count(*)::int AS count
          FROM public_site.feed GROUP BY 1, 2 ORDER BY 1 DESC, 3 DESC, 2`,
      sql`SELECT lat, lng, city, st, events FROM public_site.city_counts ORDER BY events DESC`,
    ]);

    const head = summary[0];
    if (!head) return null;

    const months: MonthEntry[] = [];
    for (const row of monthRows) {
      const month = String(row.month);
      let entry = months[months.length - 1];
      if (!entry || entry.month !== month) {
        entry = { month, total: 0, types: [] };
        months.push(entry);
      }
      entry.total += Number(row.count);
      entry.types.push({ type: String(row.type), count: Number(row.count) });
    }

    return {
      events: Number(head.events),
      firstMonth: String(head.first_month),
      states: Number(head.states),
      cities: Number(head.cities),
      types: types.map((row) => ({ type: String(row.type), count: Number(row.count) })),
      years: years.map((row) => ({ year: Number(row.year), count: Number(row.count) })),
      months,
      points: points.map((row) => ({
        lat: Number(row.lat),
        lng: Number(row.lng),
        label: [row.city, row.st].filter(Boolean).join(", "),
        events: Number(row.events),
      })),
    };
  } catch (error) {
    console.error("site stats unavailable", error);
    return null;
  }
}
