import type { Metadata } from "next";
import { headers } from "next/headers";
import { RunnerUpdateStart } from "@/components/results-updates/RunnerUpdateStart";
import { listOpenRaces, runnerCanUpdate } from "@/lib/results-updates/races";
import { detectRace } from "@/lib/results-updates/referrer";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Questions about your results · Run 4 a Cause",
  robots: { index: false },
  // Don't pass this page's address (it can hold a race id) on to other sites.
  referrer: "same-origin",
};

/**
 * The one runner link for every race. The race comes from ?race=, or from the
 * results page the runner tapped the link on; otherwise they write to the
 * timing team directly (races are never listed here).
 */
export default async function RunnerUpdateStartPage({ searchParams }: { searchParams: { race?: string } }) {
  // Race ids only (they are public on RunSignup). Race names are never sent to this page:
  // which races are being timed is not public.
  let codes: string[] = [];
  try {
    const open = (await listOpenRaces()).filter((r) => runnerCanUpdate(r) && r.providerRaceId);
    codes = [...new Set(open.map((r) => r.providerRaceId as string))];
  } catch (err) {
    console.error("[results-updates] could not list races", err instanceof Error ? err.message : err);
  }
  // A link that names its race (the results pages on getrunvibes.com do) opens that race's form directly,
  // even when the race list above could not be read; the form has its own catch-all if the race can't be loaded.
  const asked = typeof searchParams.race === "string" && /^\d{1,9}$/.test(searchParams.race) ? searchParams.race : null;
  const detected = asked ?? detectRace(codes, headers().get("referer"));
  return <RunnerUpdateStart codes={codes} detected={detected} />;
}
