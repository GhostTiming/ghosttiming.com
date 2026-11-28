export const RACE_GENDERS = ["male", "female", "non_binary", "combined"] as const;

export type RaceGender = (typeof RACE_GENDERS)[number];

export const RACE_GENDER_LABELS: Record<RaceGender, string> = {
  male: "Male",
  female: "Female",
  non_binary: "Non-binary",
  combined: "Combined",
};

export type AgeBand = {
  genders: RaceGender[];
  minAge: number | null;
  maxAge: number | null;
  awardDepth: number | null;
};

/** How many winners each gender gets, e.g. { male: 1, female: 3 }. */
export type AwardWinners = Partial<Record<RaceGender, number>>;

/** Which clock decides the award. Michelle's default: overall awards by gun time. */
export type AwardBasis = "gun" | "chip";

export type AwardRule = {
  title: string;
  genders: RaceGender[];
  minAge: number | null;
  maxAge: number | null;
  /** Optional per-gender winner counts. Older awards keep "Top N" in the title instead. */
  winners?: AwardWinners;
  basis?: AwardBasis | null;
};

export type RaceScoring = {
  ageGroups: AgeBand[];
  awards: AwardRule[];
  notes: string | null;
};

const GENDER_ORDER: RaceGender[] = [
  "male",
  "female",
  "non_binary",
  "combined",
];

function isRaceGender(value: unknown): value is RaceGender {
  return RACE_GENDERS.includes(value as RaceGender);
}

function uniqueGenders(genders: RaceGender[]) {
  const unique = [...new Set(genders)];
  if (unique.includes("combined")) return ["combined"] as RaceGender[];
  return GENDER_ORDER.filter((gender) => unique.includes(gender));
}

export const CONTACT_TIMER_AGE_BAND: AgeBand = {
  genders: ["combined"],
  minAge: 0,
  maxAge: 0,
  awardDepth: null,
};

export function isOpenEndedMax(maxAge: number | null | undefined) {
  return maxAge == null || maxAge === 99;
}

export function isContactTimerBand(band: AgeBand) {
  return (
    band.genders.includes("combined") &&
    (band.minAge == null || band.minAge === 0) &&
    band.maxAge === 0 &&
    (band.awardDepth == null || band.awardDepth < 1)
  );
}

export function withContactTimerAgeGroup(bands: readonly AgeBand[]): AgeBand[] {
  return [
    ...bands.filter((band) => !isContactTimerBand(band)),
    CONTACT_TIMER_AGE_BAND,
  ];
}

export function emptyRaceScoring(): RaceScoring {
  return { ageGroups: withContactTimerAgeGroup([]), awards: [], notes: null };
}

export function hasStructuredScoring(scoring: RaceScoring) {
  return (
    scoring.ageGroups.some((band) => !isContactTimerBand(band)) ||
    scoring.awards.length > 0
  );
}

export function toggleRaceGender(current: RaceGender[], gender: RaceGender): RaceGender[] {
  if (gender === "combined") {
    return current.length === 1 && current[0] === "combined" ? [] : ["combined"];
  }
  const withoutCombined = current.filter((item) => item !== "combined");
  if (withoutCombined.includes(gender)) {
    return uniqueGenders(withoutCombined.filter((item) => item !== gender));
  }
  return uniqueGenders([...withoutCombined, gender]);
}

export function formatAgeRange(minAge: number | null, maxAge: number | null) {
  if (isOpenEndedMax(maxAge) && minAge != null && minAge > 0) {
    return `${minAge} and over`;
  }
  if (
    maxAge != null &&
    !isOpenEndedMax(maxAge) &&
    (minAge == null || minAge === 0 || minAge === 1) &&
    minAge !== maxAge
  ) {
    return `${maxAge} and under`;
  }
  if (minAge != null && maxAge != null) {
    return minAge === maxAge ? `${minAge}` : `${minAge}–${maxAge}`;
  }
  return "";
}

export function formatGenderList(genders: RaceGender[]) {
  return uniqueGenders(genders)
    .map((gender) => RACE_GENDER_LABELS[gender])
    .join(", ");
}

const LIST_GENDER_CODES: Record<Exclude<RaceGender, "combined">, string> = {
  female: "F",
  male: "M",
  non_binary: "X",
};

export function formatListGenderCodes(genders: RaceGender[]) {
  const unique = uniqueGenders(genders);
  if (!unique.length) return "";
  if (unique.includes("combined")) return "F/M/X";
  const codes = (["female", "male", "non_binary"] as const)
    .filter((gender) => unique.includes(gender))
    .map((gender) => LIST_GENDER_CODES[gender]);
  return codes.length === 3 ? "F/M/X" : codes.join("/");
}

function withGenders(genders: RaceGender[], detail: string) {
  const labels = formatGenderList(genders);
  if (!labels) return detail;
  return detail ? `${labels} · ${detail}` : labels;
}

function withListGenders(genders: RaceGender[], detail: string) {
  const labels = formatListGenderCodes(genders);
  if (!labels) return detail;
  return detail ? `${labels} · ${detail}` : labels;
}

function openEndedMaxKey(maxAge: number | null | undefined) {
  return isOpenEndedMax(maxAge) ? 99 : maxAge;
}

function collapseMatchingAgeBands(bands: readonly AgeBand[]) {
  const merged: AgeBand[] = [];
  const indexByKey = new Map<string, number>();
  for (const band of bands) {
    if (isContactTimerBand(band)) continue;
    const key = `${band.minAge ?? ""}:${openEndedMaxKey(band.maxAge) ?? ""}:${band.awardDepth ?? ""}`;
    const existing = indexByKey.get(key);
    if (existing == null) {
      indexByKey.set(key, merged.length);
      merged.push({ ...band, genders: [...band.genders] });
      continue;
    }
    merged[existing] = {
      ...merged[existing],
      genders: uniqueGenders([...merged[existing].genders, ...band.genders]),
    };
  }
  return merged;
}

function collapseMatchingAwards(awards: readonly AwardRule[]) {
  const merged: AwardRule[] = [];
  const indexByKey = new Map<string, number>();
  for (const award of awards) {
    const title = award.title.trim();
    if (!title) continue;
    const key = `${title.toLowerCase()}:${award.minAge ?? ""}:${openEndedMaxKey(award.maxAge) ?? ""}:${award.basis ?? ""}`;
    const existing = indexByKey.get(key);
    if (existing == null) {
      indexByKey.set(key, merged.length);
      merged.push({ ...award, title, genders: [...award.genders] });
      continue;
    }
    const winners = { ...merged[existing].winners, ...award.winners };
    merged[existing] = {
      ...merged[existing],
      genders: uniqueGenders([...merged[existing].genders, ...award.genders]),
      ...(Object.keys(winners).length ? { winners } : {}),
    };
  }
  return merged;
}

const WINNER_GENDER_CODES: Record<RaceGender, string> = {
  male: "M",
  female: "F",
  non_binary: "X",
  combined: "All",
};

/** The one winner count every listed gender shares, or null when they differ or are missing. */
function sharedWinnerCount(award: AwardRule): number | null {
  const counts = uniqueGenders(award.genders).map((gender) => award.winners?.[gender]);
  if (!counts.length || counts.some((count) => count == null)) return null;
  return counts.every((count) => count === counts[0]) ? (counts[0] as number) : null;
}

/** "M 1 / F 3" when genders get different counts; "" when one count covers all. */
function splitWinnerCounts(award: AwardRule) {
  if (!award.winners || sharedWinnerCount(award) != null) return "";
  return uniqueGenders(award.genders)
    .map((gender) => {
      const count = award.winners?.[gender];
      return count != null ? `${WINNER_GENDER_CODES[gender]} ${count}` : WINNER_GENDER_CODES[gender];
    })
    .join(" / ");
}

function formatAwardBasis(basis: AwardBasis | null | undefined) {
  return basis === "gun" ? "gun time" : basis === "chip" ? "chip time" : "";
}

/** Award name with its shared depth, e.g. "Overall Top 3" or "Masters". */
function awardHeadline(award: AwardRule) {
  const title = award.title.trim();
  const shared = sharedWinnerCount(award);
  return shared != null ? `${title} Top ${shared}` : title;
}

/** Short label for summaries: "Overall Top 3", "Masters (M 1 / F 3)". */
export function formatAwardShort(award: AwardRule) {
  const split = splitWinnerCounts(award);
  return split ? `${awardHeadline(award)} (${split})` : awardHeadline(award);
}

export function formatAwardDepth(depth: number | null | undefined) {
  if (depth == null || depth < 1) return "";
  return `Top ${depth}`;
}

export function formatAgeBand(band: AgeBand) {
  if (isContactTimerBand(band)) return "All · Contact Timer";
  const detail = [formatAgeRange(band.minAge, band.maxAge), formatAwardDepth(band.awardDepth)]
    .filter(Boolean)
    .join(" · ");
  return withGenders(band.genders, detail);
}

export function formatAwardRule(award: AwardRule) {
  const title = awardHeadline(award);
  const range = formatAgeRange(award.minAge, award.maxAge);
  const headed = range ? `${title} (${range})` : title;
  const split = splitWinnerCounts(award);
  const labels = split || formatGenderList(award.genders);
  const parts = [headed, labels, formatAwardBasis(award.basis)].filter(Boolean);
  return parts.join(" · ");
}

export function formatAgeBandListLine(band: AgeBand) {
  if (isContactTimerBand(band)) return "";
  const detail = [formatAgeRange(band.minAge, band.maxAge), formatAwardDepth(band.awardDepth)]
    .filter(Boolean)
    .join(" · ");
  return withListGenders(band.genders, detail);
}

export function formatAwardListLine(award: AwardRule) {
  const title = awardHeadline(award);
  const range = formatAgeRange(award.minAge, award.maxAge);
  const headed = range ? `${title} (${range})` : title;
  const labels = splitWinnerCounts(award) || formatListGenderCodes(award.genders);
  const parts = [headed, labels, formatAwardBasis(award.basis)].filter(Boolean);
  return parts.join(" · ");
}

export function formatAgeGroupsField(bands: AgeBand[]) {
  const lines = collapseMatchingAgeBands(bands)
    .map(formatAgeBandListLine)
    .filter(Boolean);
  return lines.length ? lines.join("\n") : null;
}

export function formatAwardsField(awards: AwardRule[]) {
  const lines = collapseMatchingAwards(awards)
    .map(formatAwardListLine)
    .filter(Boolean);
  return lines.length ? lines.join("\n") : null;
}

export function buildAgeBandSeries(input: {
  genders: RaceGender[];
  start: number;
  span: number;
  lastHigh: number;
  awardDepth?: number | null;
}): AgeBand[] {
  const genders = uniqueGenders(input.genders);
  if (!genders.length) throw new Error("Pick at least one gender.");
  if (!Number.isInteger(input.start) || input.start < 0) {
    throw new Error("Start age must be 0 or higher.");
  }
  if (!Number.isInteger(input.span) || input.span < 1) {
    throw new Error("Span must be at least 1 year.");
  }
  if (!Number.isInteger(input.lastHigh) || input.lastHigh < input.start) {
    throw new Error("Last age must be at or above the start age.");
  }
  const awardDepth = asPositiveIntOrNull(input.awardDepth);
  const bands: AgeBand[] = [];
  let minAge = input.start;
  while (minAge <= input.lastHigh) {
    const maxAge = Math.min(minAge + input.span - 1, input.lastHigh);
    bands.push({ genders, minAge, maxAge, awardDepth });
    minAge = maxAge + 1;
  }
  return bands;
}

export function copyAwardDepthToOtherBands(bands: AgeBand[], fromIndex: number): AgeBand[] {
  const source = bands[fromIndex];
  if (!source || isContactTimerBand(source)) return bands;
  return bands.map((band, index) =>
    index === fromIndex || isContactTimerBand(band)
      ? band
      : { ...band, awardDepth: source.awardDepth },
  );
}

function asIntOrNull(value: unknown): number | null {
  if (value == null || value === "") return null;
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(number) || number < 0) return null;
  return number;
}

function asPositiveIntOrNull(value: unknown): number | null {
  const number = asIntOrNull(value);
  return number != null && number >= 1 ? number : null;
}

function parseGenders(value: unknown): RaceGender[] {
  if (!Array.isArray(value)) return [];
  return uniqueGenders(value.filter(isRaceGender));
}

function parseAgeBand(value: unknown): AgeBand | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const genders = parseGenders(row.genders);
  if (!genders.length) return null;
  const minAge = asIntOrNull(row.minAge);
  const maxAge = asIntOrNull(row.maxAge);
  if (minAge != null && maxAge != null && minAge > maxAge) return null;
  return {
    genders,
    minAge,
    maxAge:
      maxAge != null ? maxAge : minAge != null && minAge > 0 ? 99 : null,
    awardDepth: asPositiveIntOrNull(row.awardDepth),
  };
}

function parseAwardWinners(value: unknown, genders: RaceGender[]): AwardWinners | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const winners: AwardWinners = {};
  for (const gender of genders) {
    const count = asPositiveIntOrNull(row[gender]);
    if (count != null) winners[gender] = count;
  }
  return Object.keys(winners).length ? winners : null;
}

function parseAwardRule(value: unknown): AwardRule | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const title = typeof row.title === "string" ? row.title.trim() : "";
  if (!title) return null;
  const genders = parseGenders(row.genders);
  if (!genders.length) return null;
  const minAge = asIntOrNull(row.minAge);
  const maxAge = asIntOrNull(row.maxAge);
  if (minAge != null && maxAge != null && minAge > maxAge) return null;
  const award: AwardRule = { title, genders, minAge, maxAge };
  const winners = parseAwardWinners(row.winners, genders);
  if (winners) award.winners = winners;
  if (row.basis === "gun" || row.basis === "chip") award.basis = row.basis;
  return award;
}

export function parseRaceScoring(value: unknown): RaceScoring {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return emptyRaceScoring();
  }
  const row = value as Record<string, unknown>;
  const notes =
    typeof row.notes === "string" && row.notes.trim() ? row.notes.trim() : null;
  return {
    ageGroups: withContactTimerAgeGroup(
      Array.isArray(row.ageGroups)
        ? row.ageGroups.flatMap((item) => {
            const band = parseAgeBand(item);
            return band ? [band] : [];
          })
        : [],
    ),
    awards: Array.isArray(row.awards)
      ? row.awards.flatMap((item) => {
          const award = parseAwardRule(item);
          return award ? [award] : [];
        })
      : [],
    notes,
  };
}

export function scoringFromLegacyText(input: {
  scoring?: unknown;
  ageGroups?: string | null;
  awards?: string | null;
}): RaceScoring {
  const scoring = parseRaceScoring(input.scoring);
  if (hasStructuredScoring(scoring) || scoring.notes) {
    return {
      ...scoring,
      ageGroups: withContactTimerAgeGroup(scoring.ageGroups),
    };
  }
  const leftover = [input.ageGroups, input.awards]
    .map((value) => (value ?? "").trim())
    .filter(Boolean)
    .join("\n\n");
  return {
    ...scoring,
    ageGroups: withContactTimerAgeGroup(scoring.ageGroups),
    notes: leftover || null,
  };
}

export function serializeRaceScoring(scoring: RaceScoring): RaceScoring {
  const notes = scoring.notes?.trim() || null;
  return {
    ageGroups: withContactTimerAgeGroup(
      scoring.ageGroups
        .map((band) => parseAgeBand(band))
        .filter((band): band is AgeBand => Boolean(band)),
    ),
    awards: scoring.awards
      .map((award) => parseAwardRule(award))
      .filter((award): award is AwardRule => Boolean(award)),
    notes,
  };
}

/**
 * One-line summary for a collapsed race row, e.g.
 * "Overall, Masters · 13 age groups · top 3". Empty string when nothing is set.
 */
export function summarizeRaceScoring(scoring: RaceScoring): string {
  const titles = [
    ...new Set(
      scoring.awards
        .filter((award) => award.title.trim())
        .map((award) => formatAwardShort(award)),
    ),
  ];
  const bands = scoring.ageGroups.filter((band) => !isContactTimerBand(band));
  const ranges = new Set(bands.map((band) => `${band.minAge ?? ""}-${band.maxAge ?? ""}`));
  const depths = [
    ...new Set(
      bands
        .map((band) => band.awardDepth)
        .filter((depth): depth is number => depth != null && depth > 0),
    ),
  ];
  const parts: string[] = [];
  if (titles.length) parts.push(titles.join(", "));
  if (ranges.size) {
    parts.push(`${ranges.size} age ${ranges.size === 1 ? "group" : "groups"}`);
    if (depths.length === 1) parts.push(`top ${depths[0]}`);
  }
  return parts.join(" · ");
}

/**
 * Fold age groups that differ only by gender into one row: Female 1–10 Top 3 and
 * Male 1–10 Top 3 become one "Male, Female · 1–10 · Top 3" band. Order follows the
 * first band of each pair. Contact Timer and Combined bands are left alone. The
 * AgeGroups.json export still writes one row per gender.
 */
export function mergeAgeBandsAcrossGenders(bands: readonly AgeBand[]): AgeBand[] {
  const merged: AgeBand[] = [];
  const indexByKey = new Map<string, number>();
  for (const band of bands) {
    if (isContactTimerBand(band) || band.genders.includes("combined")) {
      merged.push(band);
      continue;
    }
    const key = `${band.minAge ?? ""}:${openEndedMaxKey(band.maxAge) ?? ""}:${band.awardDepth ?? ""}`;
    const existing = indexByKey.get(key);
    if (existing == null) {
      indexByKey.set(key, merged.length);
      merged.push({ ...band, genders: [...band.genders] });
      continue;
    }
    merged[existing] = {
      ...merged[existing],
      genders: uniqueGenders([...merged[existing].genders, ...band.genders]),
    };
  }
  return merged;
}

/**
 * Turn an older free-text award ("Overall Top 10 (12 and Over, by Gun Time)")
 * into the structured form: title "Overall", 10 winners per listed gender,
 * gun time. Awards that already have winner counts are returned unchanged;
 * titles without "Top N" keep their text and genders.
 */
export function upgradeLegacyAward(award: AwardRule): AwardRule {
  if (award.winners && Object.keys(award.winners).length) return award;
  let title = award.title;
  let winners: AwardWinners | undefined;
  let basis = award.basis ?? null;

  const top = title.match(/\btop\s*(\d{1,3})\b/i);
  if (top) {
    const count = Number(top[1]);
    if (count >= 1) {
      winners = Object.fromEntries(
        uniqueGenders(award.genders).map((gender) => [gender, count]),
      ) as AwardWinners;
      title = title.replace(top[0], " ");
    }
  }
  const clock = title.match(/\b(?:by\s+)?(gun|chip)[\s-]*time\b/i);
  if (clock) {
    basis = basis ?? (clock[1].toLowerCase() as AwardBasis);
    title = title.replace(clock[0], " ");
  }
  const range = formatAgeRange(award.minAge, award.maxAge).toLowerCase();
  title = title
    .replace(/\(([^)]*)\)/g, (_whole, inner: string) => {
      const cleaned = inner
        .replace(/\s*,[\s,]*/g, ", ")
        .replace(/^[\s,;]+|[\s,;]+$/g, "")
        .replace(/\s+/g, " ")
        .trim();
      if (!cleaned) return " ";
      if (range && cleaned.toLowerCase() === range) return " ";
      return `(${cleaned})`;
    })
    .replace(/\s+/g, " ")
    .replace(/^[\s,;:–-]+|[\s,;:–-]+$/g, "")
    .trim();
  if (!winners && basis === (award.basis ?? null) && title === award.title.trim()) {
    return award;
  }
  const upgraded: AwardRule = { ...award, title: title || "Overall" };
  if (winners) upgraded.winners = winners;
  if (basis) upgraded.basis = basis;
  return upgraded;
}

/**
 * Plain-language warnings for age groups that overlap or skip ages within a
 * gender, e.g. "Female: 10 and under overlaps 10–14". Contact Timer is ignored.
 */
export function ageBandWarnings(bands: readonly AgeBand[]): string[] {
  const warnings: string[] = [];
  const byGender = new Map<RaceGender, { min: number; max: number }[]>();
  for (const band of bands) {
    if (isContactTimerBand(band)) continue;
    const min = band.minAge ?? 0;
    const max = isOpenEndedMax(band.maxAge) ? 99 : (band.maxAge as number);
    for (const gender of uniqueGenders(band.genders)) {
      const list = byGender.get(gender) ?? [];
      list.push({ min, max });
      byGender.set(gender, list);
    }
  }
  const label = (range: { min: number; max: number }) =>
    formatAgeRange(range.min, range.max === 99 ? null : range.max) || `${range.min}`;
  for (const [gender, ranges] of byGender) {
    ranges.sort((a, b) => a.min - b.min || a.max - b.max);
    for (let index = 1; index < ranges.length; index += 1) {
      const previous = ranges[index - 1];
      const current = ranges[index];
      if (current.min <= previous.max) {
        warnings.push(`${RACE_GENDER_LABELS[gender]}: ${label(previous)} overlaps ${label(current)}`);
      } else if (current.min > previous.max + 1) {
        const gapEnd = current.min - 1;
        const gap = previous.max + 1 === gapEnd ? `${gapEnd}` : `${previous.max + 1}–${gapEnd}`;
        warnings.push(`${RACE_GENDER_LABELS[gender]}: no age group for ${gap}`);
      }
    }
  }
  return warnings;
}
