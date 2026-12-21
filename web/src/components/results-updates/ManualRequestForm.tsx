"use client";

import { FormEvent, useState } from "react";
import { primaryButtonClass } from "./BrandShell";
import { Field, inputClass } from "./fields";

/**
 * The catch-all. Shown whenever the normal update form can't be used (the
 * race couldn't be worked out or loaded, or a send failed). Whatever the
 * runner writes is emailed straight to the timing team to handle by hand, so
 * nobody is left with nowhere to go.
 */
export function ManualRequestForm({
  code,
  raceName,
  reason,
  start,
}: {
  code?: string;
  raceName?: string;
  /** Why the normal form wasn't used. Sent along for the timing team; not shown. */
  reason: string;
  /** Anything the runner already typed, so they don't type it twice. */
  start?: { name?: string; bib?: string; email?: string; message?: string };
}) {
  const [race, setRace] = useState(raceName ?? "");
  const [name, setName] = useState(start?.name ?? "");
  const [bib, setBib] = useState(start?.bib ?? "");
  const [email, setEmail] = useState(start?.email ?? "");
  const [message, setMessage] = useState(start?.message ?? "");
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/updates/runner/fallback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, race_name: race.trim(), name: name.trim(), bib: bib.trim(), email: email.trim(), message: message.trim(), reason, website }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !body.ok) throw new Error(body.error || "Could not send. Please try again in a few minutes.");
      setDone(true);
    } catch (err) {
      setError(err instanceof TypeError ? "Could not send. Check your connection and try again." : err instanceof Error ? err.message : "Could not send.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div role="status" className="rounded-xl border border-ok-border bg-ok-bg p-3 text-sm">
        Thanks, we have it. Someone on the timing team will read it and reach you at the email you gave.
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-sm">
      <p className="text-sm text-muted">
        Tell us what is wrong or missing in your results. This goes straight to the timing team, and a person will get
        back to you.
      </p>
      <Field label="Which race?">
        <input className={inputClass} required maxLength={160} value={race} onChange={(e) => setRace(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Your name">
          <input className={inputClass} required maxLength={120} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Bib number">
          <input className={inputClass} inputMode="numeric" maxLength={12} autoComplete="off" value={bib} onChange={(e) => setBib(e.target.value)} />
        </Field>
      </div>
      <Field label="Your email">
        <input className={inputClass} type="email" inputMode="email" autoComplete="email" required maxLength={120} value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Field label="What needs fixing?">
        <textarea className={`${inputClass} min-h-28`} rows={4} required maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} />
      </Field>
      <input type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" value={website} onChange={(e) => setWebsite(e.target.value)} />
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={busy} className={primaryButtonClass}>
        {busy ? "Sending…" : "Send to the timing team"}
      </button>
    </form>
  );
}
