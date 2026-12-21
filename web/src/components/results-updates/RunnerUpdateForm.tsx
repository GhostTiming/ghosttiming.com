"use client";

import { FormEvent, useEffect, useState } from "react";
import {
  ChangeFields,
  Field,
  LookupFields,
  OutcomeBox,
  ProofFields,
  emptyProof,
  changesPayload,
  emptyChanges,
  emptyLookup,
  canSend,
  inputClass,
  lookupPayload,
  type Outcome,
} from "./fields";
import { BrandShell, primaryButtonClass } from "./BrandShell";
import { ManualRequestForm } from "./ManualRequestForm";

type Ev = { event_id: string; name: string };

export function RunnerUpdateForm({ code }: { code: string }) {
  const [race, setRace] = useState<{ name: string; events: Ev[] } | null>(null);
  const [loadError, setLoadError] = useState("");
  const [lookup, setLookup] = useState(emptyLookup);
  const [changes, setChanges] = useState(emptyChanges);
  const [email, setEmail] = useState("");
  const [proof, setProof] = useState(emptyProof);
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  /** The normal send failed (not a typo in the form): offer the catch-all so nothing is lost. */
  const [sendFailed, setSendFailed] = useState(false);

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
        body: JSON.stringify({
          code,
          lookup: lookupPayload(lookup),
          email: email.trim(),
          changes: changesPayload(changes),
          proof_url: proof.url.trim(),
          attachment: proof.picture ? { type: proof.picture.type, data: proof.picture.data } : undefined,
          website,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { outcome?: Outcome; error?: string };
      if (!res.ok || !body.outcome) {
        // 400 means the form needs a fix. Anything else is our problem, not theirs.
        if (res.status !== 400) setSendFailed(true);
        throw new Error(body.error || "Could not send.");
      }
      setOutcome(body.outcome);
    } catch (err) {
      if (err instanceof TypeError) setSendFailed(true);
      setError(err instanceof Error && !(err instanceof TypeError) ? err.message : "Could not send.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <BrandShell
      title="Questions about your results?"
      subtitle={race ? <p>{race.name}</p> : undefined}
    >
      {loadError || sendFailed ? (
        <ManualRequestForm
          code={code}
          raceName={race?.name}
          reason={sendFailed ? `The update form failed to send (${error || "no reply from the site"}).` : `The race could not be loaded (${loadError}).`}
          start={{
            name: [lookup.first_name, lookup.last_name].filter(Boolean).join(" ").trim(),
            bib: lookup.bib,
            email,
            message: Object.entries(changesPayload(changes))
              .map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`)
              .join("; "),
          }}
        />
      ) : null}
      {!race && !loadError && !sendFailed ? (
        <p role="status" className="rounded-xl border border-border bg-card p-4 text-sm text-muted shadow-sm">
          Loading your race…
        </p>
      ) : null}
      {race && outcome ? (
        <OutcomeBox outcome={outcome} />
      ) : null}
      {race && !outcome && !sendFailed ? (
        <form onSubmit={(e) => void onSubmit(e)} className="space-y-5 rounded-xl border border-border bg-card p-4 shadow-sm">
          <p className="text-sm text-muted">
            Something wrong or missing in the results? Tell us who you are and what it should be. If we find your
            registration, we&apos;ll email you a confirmation link. If we can&apos;t, the timing team will follow up.
          </p>
          <LookupFields value={lookup} onChange={setLookup} who="runner" />
          <Field label="Your email" hint="Use the email you registered with if you can. That is where the confirmation link goes.">
            <input
              className={inputClass}
              type="email"
              inputMode="email"
              autoComplete="email"
              required
              maxLength={120}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <ChangeFields value={changes} onChange={setChanges} events={race.events} who="runner" />
          <ProofFields value={proof} onChange={setProof} onError={setError} />
          <input
            type="text"
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            className="hidden"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          {!busy && !canSend(lookup, changes) ? (
            <p id="send-hint" className="text-sm text-muted">
              To send, add your name and at least one thing to fix under &ldquo;What needs fixing?&rdquo;.
            </p>
          ) : null}
          <button
            type="submit"
            disabled={busy || !canSend(lookup, changes)}
            aria-describedby={!busy && !canSend(lookup, changes) ? "send-hint" : undefined}
            className={primaryButtonClass}
          >
            {busy ? "Sending…" : "Send"}
          </button>
        </form>
      ) : null}
    </BrandShell>
  );
}
