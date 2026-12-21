import { sendRunnerEmail, siteUrl, type RunnerEmail } from "./notify";
import type { RequestedChanges, StoredLookup } from "./types";

/**
 * What the runner is told once their request is settled: confirmed, declined,
 * or "we need a little more from you".
 *
 * Privacy rule: only what was typed for this request is repeated back (and
 * what Michelle approved or wrote). Never the registration's earlier values.
 */

/** Things Michelle can ask a runner for with one tick. */
export const INFO_ASKS: Record<string, string> = {
  app_screenshot: "A screenshot of your time from your watch or running app",
  workout_link: "A link to your public workout (Strava, Garmin Connect or similar)",
  finish_photo: "A photo of you crossing the finish line",
  bib_photo: "A photo of your bib showing the number",
};

type Row = {
  source: string;
  raceName: string;
  providerRaceId: string;
  lookupKey: unknown;
  before: unknown;
};

const GENDER: Record<string, string> = { F: "Female", M: "Male", X: "Non-binary" };

/** The email the runner typed on the form. Crew requests have none. */
export function runnerContact(row: Pick<Row, "source" | "lookupKey">): string | null {
  if (row.source !== "runner") return null;
  const email = (row.lookupKey as StoredLookup | null)?.contact_email;
  return typeof email === "string" && email.includes("@") ? email : null;
}

/** The new details only, as label and value pairs. */
export function confirmedRows(changes: RequestedChanges, toEventName?: string | null): Array<[string, string]> {
  const rows: Array<[string, string]> = [];
  if (changes.first_name !== undefined && changes.last_name !== undefined) rows.push(["Name", `${changes.first_name} ${changes.last_name}`]);
  else if (changes.first_name !== undefined) rows.push(["First name", changes.first_name]);
  else if (changes.last_name !== undefined) rows.push(["Last name", changes.last_name]);
  if (changes.bib !== undefined) rows.push(["Bib number", changes.bib]);
  if (changes.age !== undefined) rows.push(["Age", String(changes.age)]);
  if (changes.gender !== undefined) rows.push(["Gender", GENDER[changes.gender] ?? changes.gender]);
  if (changes.event_id !== undefined) rows.push(["Results", toEventName || "Moved to the results you picked"]);
  if (changes.division !== undefined) rows.push(["Division", changes.division]);
  if (changes.finish_time !== undefined) rows.push(["Finish time", changes.finish_time]);
  if (changes.other !== undefined) rows.push(["Your request", changes.other]);
  return rows;
}

export function appliedEmail(row: Row, changes: RequestedChanges, note?: string | null): RunnerEmail {
  const to = (row.before as { to_event_name?: string } | null)?.to_event_name;
  return {
    subject: `Your results update is confirmed: ${row.raceName}`,
    heading: "Your update is confirmed",
    intro: [`Your results update for ${row.raceName} has been made. Here is what we now have from your request:`],
    rows: confirmedRows(changes, to),
    note,
    outro: ["Results pages can take a few minutes to refresh. If anything here is not right, just reply to this email."],
  };
}

export function declinedEmail(row: Row, note?: string | null): RunnerEmail {
  return {
    subject: `About your results update: ${row.raceName}`,
    heading: "We couldn't make this update",
    intro: [`We looked at your results update for ${row.raceName} and were not able to make it. Nothing was changed.`],
    note,
    outro: ["If you think we got this wrong, reply to this email with anything that helps, like a screenshot of your time or a photo from the finish."],
    button: { label: "Send a new update", url: `${siteUrl()}/results/update?race=${encodeURIComponent(row.providerRaceId)}` },
  };
}

export function moreInfoEmail(row: Row, asks: string[], note?: string | null): RunnerEmail {
  return {
    subject: `More information needed for your results update: ${row.raceName}`,
    heading: "We need a little more information",
    intro: [
      asks.length
        ? `Thanks for your results update for ${row.raceName}. Before we can make it, please send us:`
        : `Thanks for your results update for ${row.raceName}. Before we can make it, we need a little more from you.`,
    ],
    bullets: asks,
    note,
    outro: ["Just reply to this email and attach it. Nothing has been changed yet."],
  };
}

export async function emailRunnerApplied(row: Row, changes: RequestedChanges, note?: string | null): Promise<boolean> {
  const to = runnerContact(row);
  return to ? sendRunnerEmail(to, appliedEmail(row, changes, note)) : false;
}

export async function emailRunnerDeclined(row: Row, note?: string | null): Promise<boolean> {
  const to = runnerContact(row);
  return to ? sendRunnerEmail(to, declinedEmail(row, note)) : false;
}

export async function emailRunnerMoreInfo(row: Row, askKeys: string[], note?: string | null): Promise<boolean> {
  const to = runnerContact(row);
  return to ? sendRunnerEmail(to, moreInfoEmail(row, askKeys.map((k) => INFO_ASKS[k]).filter(Boolean), note)) : false;
}
