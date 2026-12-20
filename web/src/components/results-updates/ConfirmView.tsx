"use client";

import { useState } from "react";
import { OutcomeBox, type Outcome } from "./fields";

/** A button, not an automatic confirm, so email link scanners can't confirm for the runner. */
export function ConfirmView({ token }: { token: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  async function confirm() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/updates/runner/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const body = (await res.json().catch(() => ({}))) as { outcome?: Outcome; error?: string };
      if (!res.ok || !body.outcome) throw new Error(body.error || "Could not confirm.");
      setOutcome(body.outcome);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not confirm.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <p className="text-xs uppercase tracking-[0.18em] text-muted">Ghost Timing</p>
      <h1 className="mt-1 text-2xl font-semibold">Confirm your update</h1>
      {outcome ? (
        <div className="mt-6">
          <OutcomeBox outcome={outcome} />
        </div>
      ) : (
        <>
          <p className="mt-3 text-sm text-muted">Press confirm to send your results update to the timer.</p>
          {error ? <p className="mt-3 text-sm text-red-400">{error}</p> : null}
          <button
            type="button"
            onClick={() => void confirm()}
            disabled={busy || !token}
            className="mt-6 min-h-12 w-full rounded-md bg-accent px-3 text-lg font-medium text-white disabled:opacity-60"
          >
            {busy ? "Confirming…" : "Confirm"}
          </button>
        </>
      )}
    </div>
  );
}
