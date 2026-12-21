"use client";

import { useEffect, useState } from "react";
import { detectRace } from "@/lib/results-updates/referrer";
import { RunnerUpdateForm } from "./RunnerUpdateForm";

export type RunnerRaceChoice = { code: string; name: string; day: string };

/** One link for every race: use the race we worked out, or let the runner pick. */
export function RunnerUpdateStart({ choices, detected }: { choices: RunnerRaceChoice[]; detected: string | null }) {
  const [code, setCode] = useState<string | null>(detected);
  const [picked, setPicked] = useState(false);

  // The server sees where the runner came from on most browsers; this covers the rest.
  useEffect(() => {
    if (code || picked) return;
    const found = detectRace(
      choices.map((c) => c.code),
      document.referrer,
    );
    if (found) setCode(found);
  }, [code, picked, choices]);

  if (code) {
    return (
      <RunnerUpdateForm
        code={code}
        onChangeRace={
          choices.length > 1
            ? () => {
                setPicked(true);
                setCode(null);
              }
            : undefined
        }
      />
    );
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <p className="text-xs uppercase tracking-[0.18em] text-muted">Ghost Timing</p>
      <h1 className="mt-1 text-2xl font-semibold">Questions about your results?</h1>
      {choices.length === 0 ? (
        <p className="mt-4 text-sm text-muted">No races are taking updates online right now. Please contact your race director.</p>
      ) : (
        <>
          <p className="mt-2 text-sm text-muted">Which race did you run?</p>
          <ul className="mt-4 space-y-2">
            {choices.map((race) => (
              <li key={race.code}>
                <button
                  type="button"
                  onClick={() => {
                    setPicked(true);
                    setCode(race.code);
                  }}
                  className="flex min-h-14 w-full flex-col items-start rounded-xl border border-border bg-card px-4 py-3 text-left hover:border-accent"
                >
                  <span className="text-base font-medium">{race.name}</span>
                  {race.day ? <span className="text-sm text-muted">{race.day}</span> : null}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
