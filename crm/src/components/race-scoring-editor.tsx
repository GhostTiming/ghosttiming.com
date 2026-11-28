"use client";

import { Plus, TriangleAlert, X } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { CollapsibleCard } from "@/components/collapsible-card";
import {
  ageBandWarnings,
  buildAgeBandSeries,
  formatAwardRule,
  isContactTimerBand,
  mergeAgeBandsAcrossGenders,
  RACE_GENDERS,
  scoringFromLegacyText,
  serializeRaceScoring,
  toggleRaceGender,
  upgradeLegacyAward,
  withContactTimerAgeGroup,
  type AgeBand,
  type AwardBasis,
  type AwardRule,
  type RaceGender,
  type RaceScoring,
} from "@/lib/crm/race-scoring";

const SHORT_LABEL: Record<RaceGender, string> = {
  male: "M",
  female: "F",
  non_binary: "X",
  combined: "All",
};

const LONG_LABEL: Record<RaceGender, string> = {
  male: "Male",
  female: "Female",
  non_binary: "Non-binary",
  combined: "Combined",
};

const defaultGenders: RaceGender[] = ["male", "female"];

const AWARD_PRESETS: { label: string; title: string; minAge: number | null }[] = [
  { label: "Overall", title: "Overall", minAge: null },
  { label: "Masters 40+", title: "Masters", minAge: 40 },
  { label: "Grand Masters 50+", title: "Grand Masters", minAge: 50 },
  { label: "Senior Grand Masters 60+", title: "Senior Grand Masters", minAge: 60 },
];

function newAward(title = "", minAge: number | null = null): AwardRule {
  return {
    title,
    genders: [...defaultGenders],
    minAge,
    maxAge: null,
    winners: { male: 3, female: 3 },
    basis: "gun",
  };
}

function emptyAgeBand(): AgeBand {
  return { genders: [...defaultGenders], minAge: null, maxAge: null, awardDepth: 3 };
}

function toAge(raw: string, min = 0): number | null {
  if (raw === "") return null;
  const next = Number(raw);
  return Number.isInteger(next) && next >= min ? next : null;
}

const smallInput =
  "w-14 rounded-md border border-slate-300 bg-white px-2 py-1 text-sm tabular-nums";

/** Gender toggles. `compact` shows M / F / X / All. */
function GenderChips({
  value,
  onChange,
  compact = false,
}: {
  value: RaceGender[];
  onChange: (next: RaceGender[]) => void;
  compact?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {RACE_GENDERS.map((gender) => {
        const selected = value.includes(gender);
        return (
          <button
            key={gender}
            type="button"
            title={LONG_LABEL[gender]}
            aria-pressed={selected}
            onClick={() => onChange(toggleRaceGender(value, gender))}
            className={`rounded-md font-semibold ${compact ? "min-w-8 px-1.5 py-1 text-xs" : "px-2.5 py-1 text-xs"} ${
              selected
                ? "bg-cyan-700 text-white"
                : "border border-slate-300 bg-white text-slate-600 hover:border-cyan-600"
            }`}
          >
            {compact ? SHORT_LABEL[gender] : LONG_LABEL[gender]}
          </button>
        );
      })}
    </div>
  );
}

/** One pill per gender: tap to include it, then type how many winners. */
function WinnerCounts({
  award,
  onChange,
}: {
  award: AwardRule;
  onChange: (patch: Partial<AwardRule>) => void;
}) {
  function toggle(gender: RaceGender) {
    const genders = toggleRaceGender(award.genders, gender);
    const shared = Object.values(award.winners ?? {}).find((count) => count != null) ?? 3;
    const winners = Object.fromEntries(
      genders.map((item) => [item, award.winners?.[item] ?? shared]),
    );
    onChange({ genders, winners });
  }
  function setCount(gender: RaceGender, raw: string) {
    const winners = { ...award.winners };
    const count = toAge(raw, 1);
    if (count == null) delete winners[gender];
    else winners[gender] = count;
    onChange({ winners });
  }
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Winners</span>
      {RACE_GENDERS.map((gender) => {
        const selected = award.genders.includes(gender);
        return (
          <span
            key={gender}
            className={`inline-flex items-center overflow-hidden rounded-md border ${
              selected ? "border-cyan-600 bg-cyan-50" : "border-slate-300 bg-white"
            }`}
          >
            <button
              type="button"
              aria-pressed={selected}
              onClick={() => toggle(gender)}
              className={`px-2 py-1 text-xs font-semibold ${selected ? "text-cyan-900" : "text-slate-500 hover:text-slate-900"}`}
            >
              {LONG_LABEL[gender]}
            </button>
            {selected ? (
              <input
                type="number"
                min={1}
                inputMode="numeric"
                aria-label={`${LONG_LABEL[gender]} winners`}
                placeholder="#"
                value={award.winners?.[gender] ?? ""}
                onChange={(event) => setCount(gender, event.target.value)}
                className="w-11 border-l border-cyan-200 bg-white px-1.5 py-1 text-sm tabular-nums"
              />
            ) : null}
          </span>
        );
      })}
    </div>
  );
}

function BasisToggle({
  value,
  onChange,
}: {
  value: AwardBasis | null | undefined;
  onChange: (next: AwardBasis | null) => void;
}) {
  return (
    <div className="inline-flex rounded-md bg-slate-100 p-0.5 text-xs font-semibold" role="group" aria-label="Scored by">
      {(["gun", "chip"] as const).map((basis) => (
        <button
          key={basis}
          type="button"
          aria-pressed={value === basis}
          onClick={() => onChange(value === basis ? null : basis)}
          className={`rounded px-2 py-1 ${value === basis ? "bg-white text-slate-950 shadow-sm" : "text-slate-500 hover:text-slate-900"}`}
        >
          {basis === "gun" ? "Gun time" : "Chip time"}
        </button>
      ))}
    </div>
  );
}

function initialScoring(input: {
  scoring?: unknown;
  ageGroups?: string | null;
  awards?: string | null;
}): RaceScoring {
  const base = scoringFromLegacyText(input);
  return {
    ...base,
    awards: base.awards.map(upgradeLegacyAward),
    ageGroups: withContactTimerAgeGroup(mergeAgeBandsAcrossGenders(base.ageGroups)),
  };
}

export function RaceScoringEditor({
  scoring,
  legacyAgeGroups,
  legacyAwards,
  flat = false,
}: {
  scoring?: unknown;
  legacyAgeGroups?: string | null;
  legacyAwards?: string | null;
  /** Show the editor directly (no extra collapsible) when it already sits inside a race row. */
  flat?: boolean;
}) {
  const initial = useMemo(
    () => initialScoring({ scoring, ageGroups: legacyAgeGroups, awards: legacyAwards }),
    [scoring, legacyAgeGroups, legacyAwards],
  );
  const incomingKey = JSON.stringify(initial);
  const [state, setState] = useState<RaceScoring>(initial);
  const [appliedKey, setAppliedKey] = useState(incomingKey);
  if (appliedKey !== incomingKey) {
    setAppliedKey(incomingKey);
    setState(initial);
  }
  const [series, setSeries] = useState({
    genders: defaultGenders,
    start: "1",
    span: "5",
    lastHigh: "79",
    firstHigh: "14",
  });
  const [seriesError, setSeriesError] = useState<string | null>(null);
  const [allDepth, setAllDepth] = useState("");

  function update(patch: Partial<RaceScoring>) {
    setState((current) => ({ ...current, ...patch }));
  }

  function patchAward(index: number, patch: Partial<AwardRule>) {
    update({
      awards: state.awards.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item,
      ),
    });
  }

  function patchAgeGroup(index: number, patch: Partial<AgeBand>) {
    update({
      ageGroups: state.ageGroups.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item,
      ),
    });
  }

  const payload = serializeRaceScoring(state);
  const hasContent =
    initial.ageGroups.some((band) => !isContactTimerBand(band)) ||
    initial.awards.length > 0 ||
    Boolean(initial.notes);
  const realBands = state.ageGroups.filter((band) => !isContactTimerBand(band));
  const warnings = ageBandWarnings(state.ageGroups);

  return (
    <div className="sm:col-span-2">
      <input type="hidden" name="ageGroupRules" value={JSON.stringify(payload.ageGroups)} />
      <input type="hidden" name="awardRules" value={JSON.stringify(payload.awards)} />
      <input type="hidden" name="scoringNotes" value={payload.notes ?? ""} />

      <ScoringFrame flat={flat} defaultOpen={hasContent}>
        <div className="space-y-6">
          <section className="space-y-3">
            <div>
              <h4 className="text-sm font-bold text-slate-950">Awards</h4>
              <p className="text-xs text-slate-500">
                Overall, Masters and other awards outside the age groups.
              </p>
            </div>
            {state.awards.map((award, index) => (
              <article
                key={`award-${index}`}
                className="space-y-3 rounded-xl border border-slate-200 bg-white p-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={award.title}
                    onChange={(event) => patchAward(index, { title: event.target.value })}
                    placeholder="Award name, e.g. Overall"
                    aria-label="Award name"
                    className="min-w-[10rem] flex-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm font-semibold"
                  />
                  <BasisToggle
                    value={award.basis}
                    onChange={(basis) => patchAward(index, { basis })}
                  />
                  <button
                    type="button"
                    aria-label="Remove award"
                    onClick={() => update({ awards: state.awards.filter((_, item) => item !== index) })}
                    className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                  >
                    <X className="size-4" />
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                  <WinnerCounts award={award} onChange={(patch) => patchAward(index, patch)} />
                  <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Ages
                    <input
                      type="number"
                      min={0}
                      inputMode="numeric"
                      placeholder="any"
                      aria-label="Youngest age"
                      value={award.minAge ?? ""}
                      onChange={(event) => patchAward(index, { minAge: toAge(event.target.value) })}
                      className={smallInput}
                    />
                    <span className="normal-case text-slate-400">to</span>
                    <input
                      type="number"
                      min={0}
                      inputMode="numeric"
                      placeholder="any"
                      aria-label="Oldest age"
                      value={award.maxAge ?? ""}
                      onChange={(event) => patchAward(index, { maxAge: toAge(event.target.value) })}
                      className={smallInput}
                    />
                  </label>
                </div>
                <p className="text-xs text-slate-500">
                  {award.title.trim() && award.genders.length
                    ? formatAwardRule(award)
                    : "Name the award and pick who wins it."}
                </p>
              </article>
            ))}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-semibold text-slate-500">Add</span>
              {AWARD_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => update({ awards: [...state.awards, newAward(preset.title, preset.minAge)] })}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-cyan-600 hover:text-cyan-800"
                >
                  <Plus aria-hidden className="size-3" /> {preset.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => update({ awards: [...state.awards, newAward()] })}
                className="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:border-cyan-600 hover:text-cyan-800"
              >
                <Plus aria-hidden className="size-3" /> Other award
              </button>
            </div>
          </section>

          <section className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-slate-950">
                  Age groups{realBands.length ? ` · ${realBands.length}` : ""}
                </h4>
                <p className="text-xs text-slate-500">
                  Male and female with the same ages share one row.
                </p>
              </div>
              {realBands.length > 1 ? (
                <div className="flex items-center gap-1.5 text-xs text-slate-600">
                  Winners for all
                  <input
                    type="number"
                    min={1}
                    inputMode="numeric"
                    value={allDepth}
                    onChange={(event) => setAllDepth(event.target.value)}
                    aria-label="Winners for every age group"
                    className={smallInput}
                  />
                  <button
                    type="button"
                    disabled={toAge(allDepth, 1) == null}
                    onClick={() => {
                      const depth = toAge(allDepth, 1);
                      update({
                        ageGroups: state.ageGroups.map((band) =>
                          isContactTimerBand(band) ? band : { ...band, awardDepth: depth },
                        ),
                      });
                    }}
                    className="rounded-md bg-slate-900 px-2 py-1 font-semibold text-white disabled:opacity-40"
                  >
                    Apply
                  </button>
                </div>
              ) : null}
            </div>

            {realBands.length ? (
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="hidden grid-cols-[minmax(0,1fr)_9.5rem_4.5rem_2rem] gap-3 border-b border-slate-100 bg-slate-50 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 sm:grid">
                  <span>Who</span>
                  <span>Ages</span>
                  <span>Winners</span>
                  <span />
                </div>
                <ul className="divide-y divide-slate-100">
                  {state.ageGroups.map((band, index) =>
                    isContactTimerBand(band) ? null : (
                      <li
                        key={`age-${index}`}
                        className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-3 py-2 sm:grid-cols-[minmax(0,1fr)_9.5rem_4.5rem_2rem]"
                      >
                        <GenderChips
                          compact
                          value={band.genders}
                          onChange={(genders) => patchAgeGroup(index, { genders })}
                        />
                        <span className="col-start-1 row-start-2 flex items-center gap-1 sm:col-start-auto sm:row-start-auto">
                          <input
                            type="number"
                            min={0}
                            inputMode="numeric"
                            aria-label="Youngest age"
                            placeholder="1"
                            value={band.minAge ?? ""}
                            onChange={(event) => patchAgeGroup(index, { minAge: toAge(event.target.value) })}
                            className={smallInput}
                          />
                          <span className="text-slate-400">–</span>
                          <input
                            type="number"
                            min={0}
                            inputMode="numeric"
                            aria-label="Oldest age"
                            placeholder="up"
                            value={band.maxAge == null || band.maxAge >= 99 ? "" : band.maxAge}
                            onChange={(event) => patchAgeGroup(index, { maxAge: toAge(event.target.value) })}
                            className={smallInput}
                          />
                        </span>
                        <span className="row-start-2 flex items-center gap-1 sm:row-start-auto">
                          <span className="text-xs text-slate-400 sm:hidden">Top</span>
                          <input
                            type="number"
                            min={1}
                            inputMode="numeric"
                            aria-label="Winners"
                            value={band.awardDepth ?? ""}
                            onChange={(event) => patchAgeGroup(index, { awardDepth: toAge(event.target.value, 1) })}
                            className={smallInput}
                          />
                        </span>
                        <button
                          type="button"
                          aria-label="Remove age group"
                          onClick={() =>
                            update({
                              ageGroups: withContactTimerAgeGroup(
                                state.ageGroups.filter((_, item) => item !== index),
                              ),
                            })
                          }
                          className="col-start-2 row-start-1 justify-self-end rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700 sm:col-start-auto sm:row-start-auto"
                        >
                          <X className="size-4" />
                        </button>
                      </li>
                    ),
                  )}
                </ul>
                <p className="border-t border-slate-100 bg-slate-50 px-3 py-1.5 text-xs text-slate-500">
                  Contact Timer (all, 0 awards) is added automatically.
                </p>
              </div>
            ) : (
              <p className="text-sm text-slate-500">No age groups yet.</p>
            )}

            {warnings.length ? (
              <ul className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                {warnings.map((warning) => (
                  <li key={warning} className="flex items-start gap-1.5">
                    <TriangleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" /> {warning}
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="flex flex-wrap items-start gap-2">
              <button
                type="button"
                onClick={() =>
                  update({
                    ageGroups: withContactTimerAgeGroup([...realBands, emptyAgeBand()]),
                  })
                }
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Plus aria-hidden className="size-3" /> Age group
              </button>
              <details className="min-w-0 flex-1 rounded-lg bg-slate-50 px-3 py-1.5">
                <summary className="cursor-pointer text-xs font-semibold text-slate-700">
                  Build a set (e.g. 14 and under, then every 5 years to 79+)
                </summary>
                <div className="mt-3 space-y-3 pb-2">
                  <GenderChips
                    value={series.genders}
                    onChange={(genders) => setSeries((current) => ({ ...current, genders }))}
                  />
                  <div className="flex flex-wrap items-end gap-3 text-xs text-slate-600">
                    <label>First group: up to
                      <input type="number" min={1} value={series.firstHigh}
                        onChange={(event) => setSeries((current) => ({ ...current, firstHigh: event.target.value }))}
                        className={`${smallInput} ml-1`} />
                    </label>
                    <label>then every
                      <input type="number" min={1} value={series.span}
                        onChange={(event) => setSeries((current) => ({ ...current, span: event.target.value }))}
                        className={`${smallInput} ml-1`} />
                      <span className="ml-1">years</span>
                    </label>
                    <label>to
                      <input type="number" min={1} value={series.lastHigh}
                        onChange={(event) => setSeries((current) => ({ ...current, lastHigh: event.target.value }))}
                        className={`${smallInput} ml-1`} />
                      <span className="ml-1">then &ldquo;and over&rdquo;</span>
                    </label>
                  </div>
                  {seriesError ? <p className="text-xs text-red-700">{seriesError}</p> : null}
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        const depth =
                          realBands.find((band) => band.awardDepth != null)?.awardDepth ?? 3;
                        const firstHigh = Number(series.firstHigh);
                        const lastHigh = Number(series.lastHigh);
                        if (!Number.isInteger(firstHigh) || firstHigh < 1) {
                          throw new Error("First group needs an age of 1 or more.");
                        }
                        const middle =
                          lastHigh > firstHigh
                            ? buildAgeBandSeries({
                                genders: series.genders,
                                start: firstHigh + 1,
                                span: Number(series.span),
                                lastHigh,
                                awardDepth: depth,
                              })
                            : [];
                        const genders = middle[0]?.genders ?? series.genders;
                        const top = (middle.at(-1)?.maxAge ?? firstHigh) + 1;
                        const added: AgeBand[] = [
                          { genders, minAge: 1, maxAge: firstHigh, awardDepth: depth },
                          ...middle,
                          { genders, minAge: top, maxAge: null, awardDepth: depth },
                        ];
                        update({ ageGroups: withContactTimerAgeGroup([...realBands, ...added]) });
                        setSeriesError(null);
                      } catch (error) {
                        setSeriesError(error instanceof Error ? error.message : "Could not build that set.");
                      }
                    }}
                    className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Add these age groups
                  </button>
                </div>
              </details>
            </div>
          </section>

          <label className="block text-xs font-semibold text-slate-600">
            Notes for odd exceptions
            <textarea
              value={state.notes ?? ""}
              onChange={(event) => update({ notes: event.target.value || null })}
              rows={2}
              placeholder="Left blank, nothing extra goes on the calendar invite."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
            />
          </label>
        </div>
      </ScoringFrame>
    </div>
  );
}

function ScoringFrame({
  flat,
  defaultOpen,
  children,
}: {
  flat: boolean;
  defaultOpen: boolean;
  children: ReactNode;
}) {
  if (!flat) {
    return (
      <CollapsibleCard nested title="Awards and age groups" defaultOpen={defaultOpen}>
        {children}
      </CollapsibleCard>
    );
  }
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
      <h4 className="mb-4 text-sm font-bold text-slate-950">Awards and age groups</h4>
      {children}
    </div>
  );
}
