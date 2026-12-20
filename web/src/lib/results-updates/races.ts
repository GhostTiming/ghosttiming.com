import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { CrmScoring } from "./awards";

/**
 * The races that take results updates: every race with a live booking in the
 * CRM. Nothing is entered twice. If a race is booked in the CRM, Michelle is
 * timing it, so it is here.
 *
 * "Live" means the booking is not archived, not Closed Lost and not still
 * Awaiting Decision. A race is open from a few days before race day (crews
 * fix registrations at packet pickup) until a month after. Runners can only
 * ask from race day on, when there are results to look at.
 *
 * This site and the CRM share one database, so this reads the CRM's tables
 * directly (read-only).
 */

export const CREW_OPENS_DAYS_BEFORE = 3;
export const OPEN_DAYS_AFTER = 30;

export type UpdateDistance = { name: string; providerEventId: string | null; scoring: CrmScoring | null };

export type UpdateRace = {
  /** crm.event_occurrences.id */
  occurrenceId: string;
  name: string;
  raceDate: Date | null;
  timezone: string | null;
  provider: "runsignup" | "race_roster" | null;
  /** RunSignup race id when the race is on RunSignup. */
  providerRaceId: string | null;
  stage: string;
  paused: boolean;
  distances: UpdateDistance[];
};

type Row = {
  occurrence_id: string;
  name: string;
  race_date: string | Date | null;
  timezone: string | null;
  provider: string | null;
  provider_race_id: string | null;
  stage: string;
  paused: boolean;
  distances: Array<{ name: string; event_id: string | null; scoring: unknown }> | null;
};

function toRace(r: Row): UpdateRace {
  return {
    occurrenceId: r.occurrence_id,
    name: r.name,
    raceDate: r.race_date ? new Date(r.race_date) : null,
    timezone: r.timezone,
    provider: r.provider === "runsignup" || r.provider === "race_roster" ? r.provider : null,
    providerRaceId: r.provider_race_id,
    stage: r.stage,
    paused: Boolean(r.paused),
    distances: (r.distances ?? []).map((d) => ({
      name: d.name,
      providerEventId: d.event_id ? String(d.event_id) : null,
      scoring: d.scoring && typeof d.scoring === "object" ? (d.scoring as CrmScoring) : null,
    })),
  };
}

const SELECT = sql`
  SELECT
    o.id::text AS occurrence_id,
    e.name,
    o.race_date,
    COALESCE(o.timezone, l.timezone) AS timezone,
    CASE
      WHEN e.source_type = 'runsignup' AND e.external_source_id ~ '^[0-9]+$' THEN 'runsignup'
      WHEN l.source_provider = 'runsignup' AND l.source_race_id::text ~ '^[0-9]+$' THEN 'runsignup'
      WHEN e.source_type = 'race_roster' OR l.source_provider = 'race_roster' OR o.registration_platform = 'race_roster' THEN 'race_roster'
    END AS provider,
    CASE
      WHEN e.source_type = 'runsignup' AND e.external_source_id ~ '^[0-9]+$' THEN e.external_source_id
      WHEN l.source_provider = 'runsignup' AND l.source_race_id::text ~ '^[0-9]+$' THEN l.source_race_id::text
    END AS provider_race_id,
    s.name AS stage,
    COALESCE(st.paused, false) AS paused,
    (
      SELECT COALESCE(
        jsonb_agg(jsonb_build_object('name', r.name, 'event_id', off.source_event_id, 'scoring', r.scoring) ORDER BY r.sort_order, r.name),
        '[]'::jsonb
      )
      FROM crm.occurrence_races r
      LEFT JOIN catalog.race_offerings off ON off.id = r.catalog_race_offering_id AND off.source_provider = 'runsignup'
      WHERE r.occurrence_id = o.id
    ) AS distances
  FROM crm.bookings b
  JOIN crm.event_occurrences o ON o.id = b.occurrence_id
  JOIN crm.events e ON e.id = o.event_id
  JOIN crm.pipeline_stages s ON s.id = b.stage_id
  LEFT JOIN catalog.race_listings l ON l.id = e.catalog_race_listing_id
  LEFT JOIN update_race_settings st ON st.occurrence_id = o.id
  WHERE b.archived_at IS NULL
    AND e.archived_at IS NULL
    AND s.key NOT IN ('closed_lost', 'awaiting_decision')
`;

const WINDOW = sql`
  AND o.race_date IS NOT NULL
  AND o.race_date >= now() - make_interval(days => ${OPEN_DAYS_AFTER})
  AND o.race_date <= now() + make_interval(days => ${CREW_OPENS_DAYS_BEFORE})
`;

function rowsOf(result: { rows: unknown[] }): Row[] {
  return result.rows as Row[];
}

/** Every booked race currently in its update window, soonest race day first relative to today. */
export async function listOpenRaces(): Promise<UpdateRace[]> {
  const result = await db.execute(sql`${SELECT} ${WINDOW} ORDER BY abs(extract(epoch FROM (o.race_date - now()))) ASC LIMIT 200`);
  return rowsOf(result).map(toRace);
}

export async function getOpenRace(occurrenceId: string): Promise<UpdateRace | null> {
  const result = await db.execute(sql`${SELECT} ${WINDOW} AND o.id = ${occurrenceId}::uuid LIMIT 1`);
  const row = rowsOf(result)[0];
  return row ? toRace(row) : null;
}

/** A booked race by id, in or out of its window (for requests already made). */
export async function getRace(occurrenceId: string): Promise<UpdateRace | null> {
  const result = await db.execute(sql`${SELECT} AND o.id = ${occurrenceId}::uuid LIMIT 1`);
  const row = rowsOf(result)[0];
  return row ? toRace(row) : null;
}

/** Can crews send updates for this race right now? */
export function crewCanUpdate(race: UpdateRace): boolean {
  return !race.paused && race.provider === "runsignup" && Boolean(race.providerRaceId);
}

/** Runners can ask from race day on. */
export function runnerCanUpdate(race: UpdateRace, now = new Date()): boolean {
  if (!crewCanUpdate(race) || !race.raceDate) return false;
  return now.getTime() >= race.raceDate.getTime() - 12 * 60 * 60 * 1000;
}

/**
 * Open races for one RunSignup race id (the runner link uses the RunSignup
 * id). Two bookings can share one RunSignup race (a Saturday 5K and a Sunday
 * half), so this can return more than one.
 */
export async function openRacesForRunSignupId(raceId: string): Promise<UpdateRace[]> {
  const all = await listOpenRaces();
  return all.filter((r) => r.provider === "runsignup" && r.providerRaceId === raceId);
}

/** Of several bookings sharing a RunSignup race, the one that holds this distance. */
export function pickRaceForEvent(races: UpdateRace[], providerEventId: string | null): UpdateRace | null {
  if (!races.length) return null;
  if (providerEventId) {
    const hit = races.find((r) => r.distances.some((d) => d.providerEventId === providerEventId));
    if (hit) return hit;
  }
  return races[0];
}

/** The CRM's scoring setup for one distance, when the booking has it. */
export function scoringForEvent(race: UpdateRace, providerEventId: string | null): CrmScoring | null {
  const usable = (s: CrmScoring | null) =>
    Boolean(s && ((s.awards?.length ?? 0) > 0 || (s.ageGroups ?? []).some((b) => !((b.minAge ?? 0) === 0 && b.maxAge === 0))));
  const match = providerEventId ? race.distances.find((d) => d.providerEventId === providerEventId) : undefined;
  if (match && usable(match.scoring)) return match.scoring;
  // Bookings made straight from RunSignup don't link each distance: use the setup if there is only one.
  const withScoring = race.distances.filter((d) => usable(d.scoring));
  return withScoring.length === 1 ? withScoring[0].scoring : null;
}
