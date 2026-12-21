import type { Metadata } from "next";
import { headers } from "next/headers";
import { RunnerUpdateStart, type RunnerRaceChoice } from "@/components/results-updates/RunnerUpdateStart";
import { listOpenRaces, runnerCanUpdate } from "@/lib/results-updates/races";
import { detectRace } from "@/lib/results-updates/referrer";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Questions about your results · Run 4 a Cause",
  robots: { index: false },
  // Don't pass this page's address (it can hold a race id) on to other sites.
  referrer: "same-origin",
};

function dayLabel(date: Date | null, timezone: string | null): string {
  if (!date) return "";
  try {
    return new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: timezone || "America/New_York" }).format(date);
  } catch {
    return "";
  }
}

/**
 * The one runner link for every race. The race comes from ?race=, or from the
 * results page the runner tapped the link on; otherwise they pick from the
 * races currently taking updates.
 */
export default async function RunnerUpdateStartPage({ searchParams }: { searchParams: { race?: string } }) {
  let choices: RunnerRaceChoice[] = [];
  try {
    const open = (await listOpenRaces()).filter((r) => runnerCanUpdate(r) && r.providerRaceId);
    // Two bookings can share one RunSignup race (a Saturday 5K and a Sunday half): one choice.
    const byCode = new Map<string, RunnerRaceChoice>();
    for (const race of open) {
      const code = race.providerRaceId as string;
      const day = dayLabel(race.raceDate, race.timezone);
      const existing = byCode.get(code);
      if (existing) {
        existing.name = `${existing.name} / ${race.name}`;
        if (day && !existing.day.includes(day)) existing.day = existing.day ? `${existing.day}, ${day}` : day;
      } else {
        byCode.set(code, { code, name: race.name, day });
      }
    }
    choices = [...byCode.values()];
  } catch (err) {
    console.error("[results-updates] could not list races", err instanceof Error ? err.message : err);
  }
  const codes = choices.map((c) => c.code);
  // A link that names its race (the results pages on getrunvibes.com do) opens that race's form directly,
  // even when the race list above could not be read; the form has its own catch-all if the race can't be loaded.
  const asked = typeof searchParams.race === "string" && /^\d{1,9}$/.test(searchParams.race) ? searchParams.race : null;
  const detected = asked ?? detectRace(codes, headers().get("referer"));
  return <RunnerUpdateStart choices={choices} detected={detected} />;
}
