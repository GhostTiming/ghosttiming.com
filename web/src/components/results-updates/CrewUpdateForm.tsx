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
  canSend,
  inputClass,
  lookupPayload,
  type Outcome,
} from "./fields";
import { BrandShell, primaryButtonClass } from "./BrandShell";

type Race = { id: string; name: string; day?: string };
type Ev = { event_id: string; name: string };

const NAME_KEY = "gt-crew-name";

export function CrewUpdateForm() {
  const [races, setRaces] = useState<Race[] | null>(null);
  const [raceId, setRaceId] = useState("");
  const [events, setEvents] = useState<Ev[]>([]);
  const [crewName, setCrewName] = useState("");
  const [lookup, setLookup] = useState(emptyLookup);
  const [changes, setChanges] = useState(emptyChanges);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  useEffect(() => {
    setCrewName(window.localStorage.getItem(NAME_KEY) ?? "");
    fetch("/api/updates/crew/races", { credentials: "include" })
      .then((r) => r.json())
      .then((d: { races?: Race[]; error?: string }) => {
        setRaces(d.races ?? []);
        if (d.races?.length === 1) setRaceId(d.races[0].id);
        if (d.error) setError(d.error);
      })
      .catch(() => setError("Could not load races."));
  }, []);

  useEffect(() => {
    setEvents([]);
    if (!raceId) return;
    fetch(`/api/updates/races/${raceId}/events`, { credentials: "include" })
      .then((r) => r.json())
      .then((d: { events?: Ev[] }) => setEvents(d.events ?? []))
      .catch(() => undefined);
  }, [raceId]);

  async function send(sendAnyway: boolean) {
    setBusy(true);
    setError("");
    setOutcome(null);
    window.localStorage.setItem(NAME_KEY, crewName.trim());
    try {
      const res = await fetch("/api/updates/crew", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          race_id: raceId,
          submitted_by: crewName.trim(),
          lookup: lookupPayload(lookup),
          send_anyway: sendAnyway,
          changes: changesPayload(changes),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { outcome?: Outcome; error?: string };
      if (!res.ok || !body.outcome) throw new Error(body.error || "Could not send.");
      setOutcome(body.outcome);
      if (!["not_found", "ambiguous"].includes(body.outcome.kind)) {
        setLookup(emptyLookup);
        setChanges(emptyChanges);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <BrandShell
      eyebrow="Timing crew"
      title="Participant update"
      subtitle="Fixes that don't change any awards go straight in. Anything that could change an award goes to Michelle first."
    >
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void send(false);
        }}
        className="space-y-5 rounded-xl border border-border bg-card p-4 shadow-sm">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Race">
            <select className={inputClass} value={raceId} onChange={(e) => setRaceId(e.target.value)} required>
              <option value="">{races === null ? "Loading…" : races.length ? "Pick a race" : "No races open"}</option>
              {(races ?? []).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.day ? `${r.name} (${r.day})` : r.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Your name">
            <input className={inputClass} value={crewName} onChange={(e) => setCrewName(e.target.value)} maxLength={60} />
          </Field>
        </div>
        <LookupFields value={lookup} onChange={setLookup} who="crew" />
        <ChangeFields value={changes} onChange={setChanges} events={events} who="crew" />
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
        {outcome ? <OutcomeBox outcome={outcome} /> : null}
        {outcome && ["not_found", "ambiguous"].includes(outcome.kind) ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void send(true)}
            className="min-h-11 w-full rounded-xl border border-border px-3 text-base font-medium disabled:opacity-60"
          >
            Not a typo? Send it to Michelle anyway
          </button>
        ) : null}
        <button
          type="submit"
          disabled={busy || !raceId || !canSend(lookup, changes)}
          className={primaryButtonClass}
        >
          {busy ? "Sending…" : "Send update"}
        </button>
      </form>
    </BrandShell>
  );
}
