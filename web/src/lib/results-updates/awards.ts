import type { AwardConfig, AwardSlot, Finisher, Impact, RequestedChanges } from "./types";

/**
 * Pure award logic: no network, no database. Given one distance's finishers and
 * the race's award settings, work out every award slot. Then check whether a
 * requested change would move any of them.
 */

function genderLabel(g: string): string {
  const v = g.trim().toUpperCase();
  if (v === "M" || v === "F" || v === "X") return v;
  return v || "?";
}

export function computeAwards(finishers: Finisher[], config: AwardConfig): AwardSlot[] {
  const slots: AwardSlot[] = [];
  const byGender = new Map<string, Finisher[]>();
  for (const f of finishers) {
    if (!Number.isFinite(f.seconds) || f.seconds <= 0) continue;
    const g = genderLabel(f.gender);
    const list = byGender.get(g) ?? [];
    list.push(f);
    byGender.set(g, list);
  }

  for (const g of [...byGender.keys()].sort()) {
    // Stable sort: ties keep the order the results came in (their posted place).
    const ranked = byGender
      .get(g)!
      .map((f, i) => ({ f, i }))
      .sort((a, b) => a.f.seconds - b.f.seconds || a.i - b.i)
      .map((x) => x.f);
    const taken = new Set<string>();

    const overall = ranked.slice(0, Math.max(0, config.overall_depth));
    overall.forEach((f, i) => slots.push({ category: `Overall ${g}`, place: i + 1, id: f.id }));
    if (!config.overall_in_age_groups) overall.forEach((f) => taken.add(f.id));

    if (config.masters_depth > 0) {
      const masters = ranked
        .filter((f) => !taken.has(f.id) && f.age !== null && f.age >= config.masters_min_age)
        .slice(0, config.masters_depth);
      masters.forEach((f, i) => slots.push({ category: `Masters ${g}`, place: i + 1, id: f.id }));
      if (!config.overall_in_age_groups) masters.forEach((f) => taken.add(f.id));
    }

    if (config.age_group_depth > 0) {
      for (const [lo, hi] of config.age_brackets) {
        const group = ranked
          .filter((f) => !taken.has(f.id) && f.age !== null && f.age >= lo && f.age <= hi)
          .slice(0, config.age_group_depth);
        const label = hi >= 99 ? `${lo}+` : `${lo}-${hi}`;
        group.forEach((f, i) => slots.push({ category: `${g} ${label}`, place: i + 1, id: f.id }));
      }
    }
  }
  return slots;
}

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/**
 * Does applying `changes` to finisher `targetId` change any award?
 *
 * Rules (Michelle's):
 * - Distance and division changes always go to her.
 * - Name changes never affect awards.
 * - Age and gender changes are checked against the posted results: if any
 *   award slot in that distance would change hands, it goes to her.
 * - Before results are posted there is nothing to compare: an age fix goes
 *   through, a gender fix goes to her.
 */
export function assessImpact(params: {
  finishers: Finisher[];
  config: AwardConfig;
  targetId: string | null;
  changes: RequestedChanges;
  resultsPosted: boolean;
}): Impact {
  const { finishers, config, targetId, changes, resultsPosted } = params;
  const reasons: string[] = [];
  const changed_slots: Impact["changed_slots"] = [];

  if (changes.event_id !== undefined) reasons.push("Distance change: always reviewed.");
  if (changes.division !== undefined) reasons.push("Division change: always reviewed.");

  const touchesPlacing = changes.age !== undefined || changes.gender !== undefined;
  if (touchesPlacing) {
    const target = targetId ? finishers.find((f) => f.id === targetId) : undefined;
    if (!resultsPosted) {
      if (changes.gender !== undefined) reasons.push("Gender change before results are posted: reviewed to be safe.");
    } else if (target) {
      const before = computeAwards(finishers, config);
      const after = computeAwards(
        finishers.map((f) =>
          f.id === target.id
            ? {
                ...f,
                age: changes.age !== undefined ? changes.age : f.age,
                gender: changes.gender !== undefined ? changes.gender : f.gender,
              }
            : f,
        ),
        config,
      );
      const key = (s: AwardSlot) => `${s.category}#${s.place}`;
      const beforeMap = new Map(before.map((s) => [key(s), s]));
      const afterMap = new Map(after.map((s) => [key(s), s]));
      for (const k of new Set([...beforeMap.keys(), ...afterMap.keys()])) {
        const b = beforeMap.get(k)?.id ?? null;
        const a = afterMap.get(k)?.id ?? null;
        if (b !== a) {
          const slot = (beforeMap.get(k) ?? afterMap.get(k))!;
          changed_slots.push({ category: slot.category, place: slot.place, before: b, after: a });
        }
      }
      changed_slots.sort((x, y) => x.category.localeCompare(y.category) || x.place - y.place);
      for (const s of changed_slots) reasons.push(`Changes ${s.category} ${ordinal(s.place)} place.`);
    }
    // Results posted but this person is not a finisher: no award can move.
  }

  return { affects_awards: reasons.length > 0, reasons, changed_slots, results_posted: resultsPosted };
}

/** "0-14, 15-19, 70+" → [[0,14],[15,19],[70,120]]. Returns null if any part is unreadable. */
export function parseBrackets(text: string): Array<[number, number]> | null {
  const out: Array<[number, number]> = [];
  for (const raw of text.split(/[,\n;]+/)) {
    const part = raw.trim();
    if (!part) continue;
    let m = part.match(/^(\d{1,3})\s*[-–]\s*(\d{1,3})$/);
    if (m) {
      const lo = Number(m[1]);
      const hi = Number(m[2]);
      if (hi < lo) return null;
      out.push([lo, hi]);
      continue;
    }
    m = part.match(/^(\d{1,3})\s*\+$/);
    if (m) {
      out.push([Number(m[1]), 120]);
      continue;
    }
    return null;
  }
  return out.length ? out : null;
}

export function formatBrackets(brackets: Array<[number, number]>): string {
  return brackets.map(([lo, hi]) => (hi >= 99 ? `${lo}+` : `${lo}-${hi}`)).join(", ");
}
