"use client";

import { useEffect, useState } from "react";
import { BrandShell, primaryButtonClass } from "./BrandShell";
import { OutcomeBox, type Outcome } from "./fields";

type Preview = { race: string; asked: Array<[string, string]>; open: boolean };

/**
 * The page a confirmation email opens. It shows exactly what was asked for
 * (the words typed on the form, nothing from the registration) so the person
 * knows what they are agreeing to, then offers Confirm and This wasn't me.
 * Loading the page changes nothing, so an email link scanner can't confirm
 * for the runner.
 */
export function ConfirmView({ token }: { token: string }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState<"" | "confirm" | "cancel">("");
  const [error, setError] = useState("");
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  async function call(action?: "preview" | "cancel") {
    const res = await fetch("/api/updates/runner/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(action ? { token, action } : { token }),
    });
    const body = (await res.json().catch(() => ({}))) as { outcome?: Outcome; preview?: Preview; error?: string };
    if (!res.ok) throw new Error(body.error || "Something went wrong. Try again in a minute.");
    return body;
  }

  useEffect(() => {
    if (!token) {
      setLoadError("This link isn\u2019t complete. Open it again from the email.");
      return;
    }
    call("preview")
      .then((body) => {
        if (!body.preview) throw new Error("This link has expired or isn\u2019t valid.");
        setPreview(body.preview);
      })
      .catch((err) => setLoadError(err instanceof TypeError ? "Could not load this. Check your connection and open the link again." : err instanceof Error ? err.message : "Could not load this."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  async function press(kind: "confirm" | "cancel") {
    setBusy(kind);
    setError("");
    try {
      const body = await call(kind === "cancel" ? "cancel" : undefined);
      if (!body.outcome) throw new Error("Something went wrong. Try again in a minute.");
      setOutcome(body.outcome);
    } catch (err) {
      setError(err instanceof TypeError ? "Could not send. Check your connection and try again." : err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy("");
    }
  }

  return (
    <BrandShell title="Is this your update?" subtitle={preview ? <p>{preview.race}</p> : undefined} narrow>
      {outcome ? (
        <OutcomeBox outcome={outcome} />
      ) : loadError ? (
        <p role="alert" className="rounded-xl border border-border bg-card p-4 text-sm">
          {loadError}
        </p>
      ) : !preview ? (
        <p role="status" className="rounded-xl border border-border bg-card p-4 text-sm text-muted">
          Loading…
        </p>
      ) : !preview.open ? (
        <p role="status" className="rounded-xl border border-border bg-card p-4 text-sm">
          This request was already handled, so there is nothing to confirm. Nothing more is needed.
        </p>
      ) : (
        <div className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-sm">
          <p className="text-sm text-muted">
            Someone asked for this change to your race details. Nothing changes unless you confirm.
          </p>
          <dl className="divide-y divide-border rounded-lg border border-border">
            {preview.asked.map(([label, value]) => (
              <div key={label} className="px-3 py-2">
                <dt className="text-sm text-muted">{label}</dt>
                <dd className="break-words text-base font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          <button type="button" onClick={() => void press("confirm")} disabled={Boolean(busy)} className={primaryButtonClass}>
            {busy === "confirm" ? "Confirming…" : "Yes, this is right. Confirm"}
          </button>
          <button
            type="button"
            onClick={() => void press("cancel")}
            disabled={Boolean(busy)}
            className="min-h-12 w-full rounded-xl border border-border bg-card px-3 text-base font-semibold disabled:opacity-60"
          >
            {busy === "cancel" ? "Cancelling…" : "This wasn\u2019t me"}
          </button>
        </div>
      )}
    </BrandShell>
  );
}
