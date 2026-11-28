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

export type AwardRule = {
  title: string;
  genders: RaceGender[];
  minAge: number | null;
  maxAge: number | null;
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
    const key = `${title.toLowerCase()}:${award.minAge ?? ""}:${openEndedMaxKey(award.maxAge) ?? ""}`;
    const existing = indexByKey.get(key);
    if (existing == null) {
      indexByKey.set(key, merged.length);
      merged.push({ ...award, title, genders: [...award.genders] });
      continue;
    }
    merged[existing] = {
      ...merged[existing],
      genders: uniqueGenders([...merged[existing].genders, ...award.genders]),
    };
  }
  return merged;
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
  const title = award.title.trim();
  const range = formatAgeRange(award.minAge, award.maxAge);
  const headed = range ? `${title} (${range})` : title;
  const labels = formatGenderList(award.genders);
  if (!labels) return headed;
  return headed ? `${headed} · ${labels}` : labels;
}

export function formatAgeBandListLine(band: AgeBand) {
  if (isContactTimerBand(band)) return "";
  const detail = [formatAgeRange(band.minAge, band.maxAge), formatAwardDepth(band.awardDepth)]
    .filter(Boolean)
    .join(" · ");
  return withListGenders(band.genders, detail);
}

export function formatAwardListLine(award: AwardRule) {
  const title = award.title.trim();
  const range = formatAgeRange(award.minAge, award.maxAge);
  const headed = range ? `${title} (${range})` : title;
  const labels = formatListGenderCodes(award.genders);
  if (!labels) return headed;
  return headed ? `${headed} · ${labels}` : labels;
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
  return { title, genders, minAge, maxAge };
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
    ...new Set(scoring.awards.map((award) => award.title.trim()).filter(Boolean)),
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
