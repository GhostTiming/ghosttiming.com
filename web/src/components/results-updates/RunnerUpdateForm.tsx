"use client";

import { FormEvent, useEffect, useState } from "react";
import {
  ChangeFields,
  Field,
  LookupFields,
  OutcomeBox,
  changesPayload,
  emptyChanges,
  emptyLookup,
  inputClass,
  lookupPayload,
  type Outcome,
} from "./fields";

type Ev = { event_id: string; name: string };

export function RunnerUpdateForm({ code, onChangeRace }: { code: string; onChangeRace?: () => void }) {
  const [race, setRace] = useState<{ name: string; events: Ev[] } | null>(null);
  const [loadError, setLoadError] = useState("");
  const [lookup, setLookup] = useState(emptyLookup);
  const [changes, setChanges] = useState(emptyChanges);
  const [note, setNote] = useState("");
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  useEffect(() => {
    fetch(`/api/updates/runner/race/${encodeURIComponent(code)}`)
      .then(async (r) => {
        const d = (await r.json()) as { name?: string; events?: Ev[]; error?: string };
        if (!r.ok || !d.name) throw new Error(d.error || "This race isn't taking updates online.");
        setRace({ name: d.name, events: d.events ?? [] });
      })
      .catch((e) => setLoadError(e instanceof Error ? e.message : "Could not load this race."));
  }, [code]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/updates/runner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, lookup: lookupPayload(lookup), changes: changesPayload(changes), note, website }),
      });
      const body = (await res.json().catch(() => ({}))) as { outcome?: Outcome; error?: string };
      if (!res.ok || !body.outcome) throw new Error(body.error || "Could not send.");
      setOutcome(body.outcome);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <p className="text-xs uppercase tracking-[0.18em] text-muted">Ghost Timing</p>
      <h1 className="mt-1 text-2xl font-semibold">Questions about your results?</h1>
      {race ? <p className="mt-1 text-base">{race.name}</p> : null}
      {onChangeRace && !outcome ? (
        <button type="button" onClick={onChangeRace} className="mt-1 text-sm text-muted underline">
          Not your race? Pick another
        </button>
      ) : null}
      {loadError ? <p className="mt-4 text-sm text-red-400">{loadError}</p> : null}
      {race && outcome ? (
        <div className="mt-6">
          <OutcomeBox outcome={outcome} />
        </div>
      ) : null}
      {race && !outcome ? (
        <form onSubmit={(e) => void onSubmit(e)} className="mt-5 space-y-5 rounded-xl border border-border bg-card p-4">
          <p className="text-sm text-muted">
            Registered with the wrong age, name, gender or distance? Tell us what it should be. We&apos;ll email a
            confirmation link to the address on your registration, and nothing changes until you click it.
          </p>
          <LookupFields value={lookup} onChange={setLookup} who="runner" />
          <ChangeFields value={changes} onChange={setChanges} events={race.events} />
          <Field label="Anything else we should know? (optional)">
            <input className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
          </Field>
          <input
            type="text"
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            className="hidden"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
          {error ? <p className="text-sm text-red-400">{error}</p> : null}
          <button
            type="submit"
            disabled={busy}
            className="min-h-12 w-full rounded-md bg-accent px-3 text-lg font-medium text-white disabled:opacity-60"
          >
            {busy ? "Sending…" : "Send"}
          </button>
        </form>
      ) : null}
    </div>
  );
}
