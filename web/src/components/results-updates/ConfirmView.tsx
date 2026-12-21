"use client";

import { useState } from "react";
import { BrandShell, primaryButtonClass } from "./BrandShell";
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
    <BrandShell title="Confirm your update" narrow>
      {outcome ? (
        <OutcomeBox outcome={outcome} />
      ) : (
        <>
          <p className="text-sm text-muted">Press confirm to send your results update to the timer.</p>
          {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
          <button
            type="button"
            onClick={() => void confirm()}
            disabled={busy || !token}
            className={`mt-6 ${primaryButtonClass}`}
          >
            {busy ? "Confirming…" : "Confirm"}
          </button>
        </>
      )}
    </BrandShell>
  );
}
