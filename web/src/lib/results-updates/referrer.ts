/**
 * The runner link is one address for every race: /results/update. When a
 * runner taps it from a results page, the browser may tell us which page they
 * came from, and the race is worked out from that.
 *
 * Browsers often send only the site (not the full page) when a link crosses
 * sites, so this is a best effort. When it finds nothing, the page shows the
 * short list of races currently taking updates.
 */

const RSU_HOST = /(^|\.)runsignup\.com$/i;
const ID = /^\d{1,9}$/;

/** RunSignup race ids that a page address could be pointing at, most likely first. */
export function raceIdsFromUrl(value: string | null | undefined): string[] {
  if (!value) return [];
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return [];
  }
  const found: string[] = [];
  const add = (id: string | null | undefined) => {
    if (id && ID.test(id) && !found.includes(id)) found.push(id);
  };
  // Any site: an explicit race id in the query string (?race=123, ?raceId=123, ?race_id=123).
  for (const key of ["race", "raceId", "race_id", "raceid"]) add(url.searchParams.get(key));
  if (RSU_HOST.test(url.hostname)) {
    const parts = url.pathname.split("/").filter(Boolean);
    const at = parts.findIndex((p) => p.toLowerCase() === "race");
    if (at >= 0) {
      // /Race/Results/123, /Race/123/..., /Race/Events/123, /Race/Register/RaceGroupRegistration/123
      for (const part of parts.slice(at + 1)) add(part);
    }
  }
  return found;
}

/** The first candidate that is one of the races taking updates. */
export function detectRace(codes: string[], ...addresses: Array<string | null | undefined>): string | null {
  for (const address of addresses) {
    for (const id of raceIdsFromUrl(address)) {
      if (codes.includes(id)) return id;
    }
  }
  return null;
}
