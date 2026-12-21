"use client";

import { useEffect, useState } from "react";
import { detectRace } from "@/lib/results-updates/referrer";
import { BrandShell } from "./BrandShell";
import { ManualRequestForm } from "./ManualRequestForm";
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
    <BrandShell title="Questions about your results?" subtitle={choices.length ? "Which race did you run?" : undefined}>
      {choices.length === 0 ? (
        <ManualRequestForm reason="No race could be worked out, and no races were listed as taking updates." />
      ) : (
        <>
          <ul className="space-y-2">
            {choices.map((race) => (
              <li key={race.code}>
                <button
                  type="button"
                  onClick={() => {
                    setPicked(true);
                    setCode(race.code);
                  }}
                  className="flex min-h-14 w-full flex-col items-start rounded-xl border border-border bg-card px-4 py-3 text-left shadow-sm hover:border-accent"
                >
                  <span className="text-base font-semibold">{race.name}</span>
                  {race.day ? <span className="text-sm text-muted">{race.day}</span> : null}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </BrandShell>
  );
}
