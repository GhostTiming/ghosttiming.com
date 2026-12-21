import type { AwardSource, Division, Impact, RequestedChanges, ResultRow } from "./types";

/**
 * "Does this change an award?"
 *
 * The award categories are not configured anywhere in this feature. They are
 * read from the race itself:
 *
 * 1. Posted results. RaceDay Scoring posts every finisher's place in each
 *    division (age groups, overall, masters...). Those divisions ARE the award
 *    categories, with the real age ranges the race used.
 * 2. If the results carry no divisions, the age groups and awards entered on
 *    the booking in the CRM (Race scoring) are used instead.
 * 3. If neither exists, a change to a finisher's age or gender goes to review.
 *
 * How many places win in each category comes from the CRM's scoring setup when
 * it has it, otherwise 3. Anything uncertain is sent to review, never guessed.
 *
 * Pure functions: no network, no database.
 */

const DEFAULT_DEPTH = 3;
/** A division this small that doesn't hold everyone eligible is a winners-only list (e.g. "Top 3 Female"). */
const WINNERS_ONLY_MAX = 10;

/** The slice of the CRM's race scoring (crm.occurrence_races.scoring) the check uses. */
export type CrmScoring = {
  ageGroups?: Array<{ genders?: string[]; minAge?: number | null; maxAge?: number | null; awardDepth?: number | null }>;
  awards?: Array<{
    title?: string;
    genders?: string[];
    minAge?: number | null;
    maxAge?: number | null;
    winners?: Record<string, number>;
    basis?: string | null;
  }>;
};

type Gender = "M" | "F" | "X";

const CRM_GENDER: Record<string, Gender> = { male: "M", female: "F", non_binary: "X" };
const CRM_GENDER_KEY: Record<Gender, string> = { M: "male", F: "female", X: "non_binary" };
const GENDER_LABEL: Record<Gender, string> = { M: "Male", F: "Female", X: "Non-binary" };

export function normGender(value: string | null | undefined): Gender | null {
  const v = (value ?? "").trim().toUpperCase();
  if (v === "M" || v === "MALE") return "M";
  if (v === "F" || v === "FEMALE") return "F";
  if (v === "X" || v === "NB" || v === "NON-BINARY" || v === "NONBINARY") return "X";
  return null;
}

export type ParsedDivisionName = {
  kind: "age" | "open";
  gender: Gender | null;
  minAge: number | null;
  maxAge: number | null;
  masters: boolean;
};

/**
 * Read a division name the way timers write them: "M1419", "F 30-39",
 * "Male 70+", "F 12 & Under", "Masters Female", "All Male", "Top 3 Female".
 */
export function parseDivisionName(name: string): ParsedDivisionName {
  const lower = name.trim().toLowerCase();

  let gender: Gender | null = null;
  if (/\b(non[- ]?binary|nonbinary|nb)\b/.test(lower)) gender = "X";
  else if (/\b(female|females|women|womens|woman|girls?|ladies)\b/.test(lower)) gender = "F";
  else if (/\b(male|males|men|mens|man|boys?)\b/.test(lower)) gender = "M";
  else {
    const lead = /^([mfx])(?=[\s\d_-]|$)/.exec(lower) ?? /(?:\d\s*|\s)([mfx])$/.exec(lower);
    if (lead) gender = lead[1].toUpperCase() as Gender;
  }

  let minAge: number | null = null;
  let maxAge: number | null = null;
  let found = false;
  const range = /(\d{1,3})\s*(?:-|–|—|to|thru|through)\s*(\d{1,3})/.exec(lower);
  const over = /(\d{1,3})\s*(?:\+|plus\b|(?:&|and)\s*(?:over|up|older|above)\b|\s+(?:over|older)\b)/.exec(lower);
  const under = /(\d{1,3})\s*(?:&|and)\s*(?:under|younger|below)\b/.exec(lower) ?? /\b(?:under|u)\s*(\d{1,3})\b/.exec(lower);
  // "M1419", "F0107", "7099": a bare four-digit code, nothing else (so a year in a name isn't read as ages).
  const compact = /^[mfx]?[\s_-]*(\d{2})(\d{2})[\s_-]*[mfx]?$/.exec(lower);
  if (range) {
    minAge = Number(range[1]);
    maxAge = Number(range[2]);
    found = true;
  } else if (over) {
    minAge = Number(over[1]);
    found = true;
  } else if (under) {
    minAge = 0;
    maxAge = Number(under[1]);
    found = true;
  } else if (compact) {
    minAge = Number(compact[1]);
    maxAge = Number(compact[2]);
    found = true;
  }
  if (found && minAge !== null && maxAge !== null && minAge > maxAge) found = false;
  if (maxAge !== null && maxAge >= 99) maxAge = null;

  const masters = /master/.test(lower);
  if (masters) {
    const floor = found && minAge !== null ? minAge : /senior/.test(lower) ? 60 : /grand/.test(lower) ? 50 : 40;
    return { kind: "open", gender, minAge: floor, maxAge: found ? maxAge : null, masters: true };
  }
  if (!found) return { kind: "open", gender, minAge: null, maxAge: null, masters: false };
  return { kind: "age", gender, minAge, maxAge, masters: false };
}

function crmGenders(list: string[] | undefined): Array<Gender | null> {
  const out = (list ?? []).map((g) => (g === "combined" ? null : (CRM_GENDER[g] ?? undefined))).filter((g) => g !== undefined);
  return (out.length ? out : [null]) as Array<Gender | null>;
}

function isContactTimerBand(b: { minAge?: number | null; maxAge?: number | null }) {
  return (b.minAge ?? 0) === 0 && b.maxAge === 0;
}

/** Award places for an age group, from the CRM's bands when one starts at the same age. */
function crmBandDepth(crm: CrmScoring | null | undefined, gender: Gender | null, minAge: number | null): number | null {
  for (const band of crm?.ageGroups ?? []) {
    if (isContactTimerBand(band)) continue;
    const genders = crmGenders(band.genders);
    if (gender && !genders.includes(gender) && !genders.includes(null)) continue;
    // CRM bands start at 1 where results start at 0.
    const same = (band.minAge ?? 0) === (minAge ?? 0) || ((band.minAge ?? 0) <= 1 && (minAge ?? 0) <= 1);
    if (same && typeof band.awardDepth === "number" && band.awardDepth >= 0) return band.awardDepth;
  }
  return null;
}

function crmAwardDepth(crm: CrmScoring | null | undefined, gender: Gender | null, masters: boolean): number | null {
  for (const award of crm?.awards ?? []) {
    if ((award.minAge != null) !== masters) continue;
    const genders = crmGenders(award.genders);
    if (gender && !genders.includes(gender) && !genders.includes(null)) continue;
    const n = gender ? award.winners?.[CRM_GENDER_KEY[gender]] : undefined;
    if (typeof n === "number" && n >= 0) return n;
    const top = /top\s*(\d{1,2})/i.exec(award.title ?? "");
    if (top) return Number(top[1]);
  }
  return null;
}

function eligible(row: ResultRow, d: { gender: Gender | null; minAge: number | null; maxAge: number | null }): boolean {
  return belongs(d, normGender(row.gender), row.age);
}

/** Would someone with this gender and age be in this division? */
export function belongs(
  d: { gender: Gender | null; minAge: number | null; maxAge: number | null; kind?: "age" | "open" },
  gender: Gender | null,
  age: number | null,
): boolean {
  if (d.gender && d.gender !== gender) return false;
  if (d.minAge === null && d.maxAge === null) return d.kind !== "age";
  if (age === null) return false;
  if (d.minAge !== null && age < d.minAge) return false;
  if (d.maxAge !== null && age > d.maxAge) return false;
  return true;
}

/**
 * The award categories as posted with the results. `defs` are the division
 * columns of the result set; only divisions that actually hold finishers count
 * (old, unused divisions stay attached to a race for years).
 */
export function divisionsFromResults(
  defs: Array<{ id: string; name: string }>,
  rows: ResultRow[],
  crm?: CrmScoring | null,
): Division[] {
  const out: Division[] = [];
  for (const def of defs) {
    const members = rows.filter((r) => r.placements[def.id] !== undefined);
    if (!members.length) continue;
    const parsed = parseDivisionName(def.name);
    let gender = parsed.gender;
    if (!gender) {
      const seen = new Set(members.map((m) => normGender(m.gender)));
      if (seen.size === 1) gender = [...seen][0] ?? null;
    }
    const base = { gender, minAge: parsed.minAge, maxAge: parsed.maxAge };
    let depth: number;
    if (parsed.kind === "age") {
      depth = crmBandDepth(crm, gender, parsed.minAge) ?? DEFAULT_DEPTH;
    } else {
      const pool = rows.filter((r) => eligible(r, base)).length;
      const winnersOnly = members.length <= WINNERS_ONLY_MAX && members.length < pool;
      depth = winnersOnly ? members.length : (crmAwardDepth(crm, gender, parsed.masters) ?? DEFAULT_DEPTH);
    }
    out.push({ id: def.id, name: def.name.trim(), kind: parsed.kind, ...base, depth, finishers: members.length });
  }
  return out;
}

function seconds(row: ResultRow, basis: "chip" | "clock"): number {
  const primary = basis === "chip" ? row.chip_seconds : row.clock_seconds;
  const fallback = basis === "chip" ? row.clock_seconds : row.chip_seconds;
  return Number.isFinite(primary) ? primary : fallback;
}

/**
 * Award categories built from the CRM's scoring setup, for results posted
 * without divisions. Standard rules: overall winners, then masters, come out
 * of the age groups. Returns new rows with each finisher's places filled in.
 */
export function divisionsFromCrm(rows: ResultRow[], crm: CrmScoring): { divisions: Division[]; rows: ResultRow[] } {
  const out = rows.map((r) => ({ ...r, placements: {} as Record<string, number> }));
  const divisions: Division[] = [];
  const taken = new Set<ResultRow>();
  const rank = (pool: ResultRow[], basis: "chip" | "clock") =>
    pool.filter((r) => Number.isFinite(seconds(r, basis))).sort((a, b) => seconds(a, basis) - seconds(b, basis));

  const awards = [...(crm.awards ?? [])].sort((a, b) => Number(a.minAge != null) - Number(b.minAge != null));
  awards.forEach((award, i) => {
    const masters = award.minAge != null;
    const basis = award.basis === "chip" ? "chip" : "clock";
    for (const gender of crmGenders(award.genders)) {
      const depth = crmAwardDepth({ awards: [award] }, gender, masters) ?? DEFAULT_DEPTH;
      const d: Division = {
        id: `crm:award:${i}:${gender ?? "all"}`,
        name: `${(award.title ?? (masters ? "Masters" : "Overall")).trim()}${gender ? ` ${GENDER_LABEL[gender]}` : ""}`,
        kind: "open",
        gender,
        minAge: award.minAge ?? null,
        maxAge: award.maxAge ?? null,
        depth,
        finishers: 0,
      };
      const winners = rank(out.filter((r) => eligible(r, d) && !taken.has(r)), basis).slice(0, depth);
      winners.forEach((r, idx) => {
        r.placements[d.id] = idx + 1;
        taken.add(r);
      });
      d.finishers = winners.length;
      divisions.push(d);
    }
  });

  (crm.ageGroups ?? []).forEach((band, i) => {
    if (isContactTimerBand(band)) return;
    for (const gender of crmGenders(band.genders)) {
      const minAge = band.minAge ?? 0;
      const maxAge = band.maxAge == null || band.maxAge >= 99 ? null : band.maxAge;
      const d: Division = {
        id: `crm:age:${i}:${gender ?? "all"}`,
        name: `${gender ?? "All"} ${maxAge === null ? `${minAge}+` : minAge <= 1 ? `${maxAge} & under` : `${minAge}-${maxAge}`}`,
        kind: "age",
        gender,
        minAge: minAge <= 1 ? 0 : minAge,
        maxAge,
        depth: typeof band.awardDepth === "number" ? band.awardDepth : DEFAULT_DEPTH,
        finishers: 0,
      };
      const members = rank(out.filter((r) => eligible(r, d) && !taken.has(r)), "chip");
      members.forEach((r, idx) => {
        r.placements[d.id] = idx + 1;
      });
      d.finishers = members.length;
      divisions.push(d);
    }
  });
  return { divisions, rows: out };
}

/** Which clock a division was ranked by, judged from its own finish order. */
function basisOf(members: ResultRow[], d: Division): "chip" | "clock" {
  const ordered = [...members].sort((a, b) => a.placements[d.id] - b.placements[d.id]);
  const inOrder = (pick: (r: ResultRow) => number) => {
    let last = -Infinity;
    for (const r of ordered) {
      const t = pick(r);
      if (!Number.isFinite(t)) return false;
      if (t < last) return false;
      last = t;
    }
    return ordered.length > 0;
  };
  if (inOrder((r) => r.chip_seconds)) return "chip";
  if (inOrder((r) => r.clock_seconds)) return "clock";
  return "chip";
}

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

/**
 * Decide whether a change needs Michelle.
 *
 * - Distance, division or a typed "something else": always.
 * - Name only: never.
 * - Age or gender: only when the person is a finisher and the change would
 *   take them out of a place that wins an award, or put them into one.
 */
export function assessImpact(input: {
  rows: ResultRow[];
  divisions: Division[];
  source: AwardSource;
  bib: string | null;
  changes: RequestedChanges;
  resultsPosted: boolean;
}): Impact {
  const { rows, divisions, changes } = input;
  const reasons: string[] = [];
  const me = input.bib ? rows.find((r) => r.bib === input.bib) : undefined;
  const impact = (affects: boolean): Impact => ({
    affects_awards: affects,
    reasons,
    results_posted: input.resultsPosted,
    award_source: input.source,
    categories: divisions.map((d) => d.name),
    finisher: Boolean(me),
  });

  if (changes.bib !== undefined) reasons.push(`Gives them bib ${changes.bib}, which attaches that bib's finish time to this person.`);
  if (changes.event_id !== undefined) reasons.push("Changing distance moves them into a different race.");
  if (changes.division !== undefined) reasons.push("Division changes are always reviewed.");
  if (changes.other !== undefined) reasons.push("Typed in their own words, so it needs a person to read it.");
  if (changes.age === undefined && changes.gender === undefined) return impact(reasons.length > 0);

  if (!me) {
    // Not a finisher (or no results yet): fixing their details can't move an award.
    return impact(reasons.length > 0);
  }

  const oldGender = normGender(me.gender);
  const newGender = changes.gender !== undefined ? normGender(changes.gender) : oldGender;
  const newAge = changes.age !== undefined ? changes.age : me.age;

  if (input.source === "none" || !divisions.length) {
    reasons.push("They have a posted result, and this race's award categories couldn't be read from the results or the CRM.");
    return impact(true);
  }

  const mine = divisions.filter((d) => me.placements[d.id] !== undefined);
  const stays = (d: Division) => belongs(d, newGender, newAge);

  // 1. Award places they hold now and would leave.
  for (const d of mine) {
    const place = me.placements[d.id];
    if (place <= d.depth && !stays(d)) {
      reasons.push(`They are ${ordinal(place)} in ${d.name} now. That award would go to someone else.`);
    }
  }

  // Overall and masters winners are normally kept out of the age groups.
  const keepsOpenAward = mine.some((d) => d.kind === "open" && me.placements[d.id] <= d.depth && stays(d));
  const inAnAgeGroup = mine.some((d) => d.kind === "age");
  const skipAgeGroups = keepsOpenAward && !inAnAgeGroup;

  // 2. Divisions they would newly enter.
  let joinedAgeGroup = false;
  for (const d of divisions) {
    if (me.placements[d.id] !== undefined || !stays(d)) continue;
    if (d.kind === "age" && skipAgeGroups) continue;
    if (d.kind === "age") joinedAgeGroup = true;
    if (d.depth < 1) continue;
    const members = rows.filter((r) => r !== me && r.placements[d.id] !== undefined);
    const basis = basisOf(members, d);
    const myTime = seconds(me, basis);
    if (!Number.isFinite(myTime)) {
      reasons.push(`They would move into ${d.name}, and their time couldn't be compared.`);
      continue;
    }
    const place = 1 + members.filter((r) => seconds(r, basis) < myTime).length;
    if (place <= d.depth) reasons.push(`They would place ${ordinal(place)} in ${d.name}.`);
  }

  // 3. Leaving an age group for one nobody has finished in yet: they would win it.
  const leavesAgeGroup = mine.some((d) => d.kind === "age" && !stays(d));
  if (leavesAgeGroup && !joinedAgeGroup) {
    reasons.push("Nobody else has finished in their new age group, so they would win it.");
  }

  return impact(reasons.length > 0);
}

/**
 * For someone with no posted result yet: would this age or gender change put
 * them in a different award category once they finish? Judged from the
 * booking's scoring setup (age groups, and awards with an age floor such as
 * masters).
 *
 * true = yes, false = no, null = can't tell (no scoring setup, or no age on
 * file to compare with). Callers treat null like true: anything uncertain goes
 * to a person.
 */
export function changesAwardCategory(
  before: { age?: number | null; gender?: string | null },
  changes: RequestedChanges,
  crm: CrmScoring | null | undefined,
): boolean | null {
  if (changes.age === undefined && changes.gender === undefined) return false;
  const oldGender = normGender(before.gender);
  const newGender = changes.gender !== undefined ? normGender(changes.gender) : oldGender;
  if (changes.gender !== undefined && newGender !== oldGender) return true;
  if (changes.age === undefined) return false;
  const oldAge = before.age ?? null;
  const newAge = changes.age;
  if (oldAge === null) return null;
  if (oldAge === newAge) return false;
  const bands = (crm?.ageGroups ?? []).filter((b) => !isContactTimerBand(b));
  const floors = (crm?.awards ?? []).filter((a) => a.minAge != null);
  if (!bands.length && !floors.length) return null;
  const bandOf = (age: number) =>
    bands.findIndex((b) => {
      const genders = crmGenders(b.genders);
      if (newGender && !genders.includes(newGender) && !genders.includes(null)) return false;
      const min = (b.minAge ?? 0) <= 1 ? 0 : (b.minAge ?? 0);
      const max = b.maxAge == null || b.maxAge >= 99 ? Infinity : b.maxAge;
      return age >= min && age <= max;
    });
  if (bands.length && bandOf(oldAge) !== bandOf(newAge)) return true;
  for (const award of floors) {
    const inside = (age: number) => age >= (award.minAge ?? 0) && (award.maxAge == null || award.maxAge >= 99 || age <= award.maxAge);
    if (inside(oldAge) !== inside(newAge)) return true;
  }
  return false;
}
