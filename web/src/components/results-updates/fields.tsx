"use client";

import type { ReactNode } from "react";

/** Shared form pieces for the crew and runner update pages. */

export type LookupState = { mode: "bib" | "name"; bib: string; first_name: string; last_name: string };
export type ChangeState = {
  first_name: string;
  last_name: string;
  age: string;
  gender: "" | "M" | "F" | "X";
  event_id: string;
  other: string;
};

export const emptyLookup: LookupState = { mode: "bib", bib: "", first_name: "", last_name: "" };
export const emptyChanges: ChangeState = { first_name: "", last_name: "", age: "", gender: "", event_id: "", other: "" };

export function lookupPayload(l: LookupState) {
  return l.mode === "bib" ? { bib: l.bib.trim() } : { first_name: l.first_name.trim(), last_name: l.last_name.trim() };
}

export function changesPayload(c: ChangeState) {
  const out: Record<string, string | number> = {};
  if (c.first_name.trim()) out.first_name = c.first_name.trim();
  if (c.last_name.trim()) out.last_name = c.last_name.trim();
  if (c.age.trim()) out.age = Number(c.age.trim());
  if (c.gender) out.gender = c.gender;
  if (c.event_id) out.event_id = c.event_id;
  if (c.other.trim()) out.other = c.other.trim();
  return out;
}

export const inputClass =
  "mt-1 min-h-11 w-full rounded-md border border-border bg-background px-3 py-2 text-base text-foreground";

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block text-sm text-muted">
      {label}
      {children}
      {hint ? <span className="mt-1 block text-xs text-muted">{hint}</span> : null}
    </label>
  );
}

export function LookupFields({
  value,
  onChange,
  who,
}: {
  value: LookupState;
  onChange: (v: LookupState) => void;
  who: "crew" | "runner";
}) {
  return (
    <fieldset className="space-y-3">
      <legend className="text-base font-semibold">{who === "crew" ? "Who is it?" : "Find your registration"}</legend>
      <div className="flex gap-2">
        {(["bib", "name"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => onChange({ ...value, mode: m })}
            className={`min-h-10 rounded-md border px-3 text-sm ${value.mode === m ? "border-accent bg-accent text-white" : "border-border"}`}
          >
            {m === "bib" ? "Bib number" : "First + last name"}
          </button>
        ))}
      </div>
      {value.mode === "bib" ? (
        <Field label="Bib">
          <input
            className={inputClass}
            inputMode="numeric"
            maxLength={12}
            value={value.bib}
            onChange={(e) => onChange({ ...value, bib: e.target.value })}
            autoComplete="off"
          />
        </Field>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <Field label="First name (as registered)">
            <input className={inputClass} value={value.first_name} onChange={(e) => onChange({ ...value, first_name: e.target.value })} />
          </Field>
          <Field label="Last name (as registered)">
            <input className={inputClass} value={value.last_name} onChange={(e) => onChange({ ...value, last_name: e.target.value })} />
          </Field>
        </div>
      )}
    </fieldset>
  );
}

export function ChangeFields({
  value,
  onChange,
  events,
  who,
}: {
  value: ChangeState;
  onChange: (v: ChangeState) => void;
  events: Array<{ event_id: string; name: string }>;
  who: "crew" | "runner";
}) {
  const yours = who === "runner";
  return (
    <fieldset className="space-y-3">
      <legend className="text-base font-semibold">What needs fixing?</legend>
      <p className="text-xs text-muted">Fill in only what is wrong. Leave everything else blank.</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Correct first name">
          <input
            className={inputClass}
            value={value.first_name}
            autoComplete={yours ? "given-name" : "off"}
            maxLength={60}
            onChange={(e) => onChange({ ...value, first_name: e.target.value })}
          />
        </Field>
        <Field label="Correct last name">
          <input
            className={inputClass}
            value={value.last_name}
            autoComplete={yours ? "family-name" : "off"}
            maxLength={60}
            onChange={(e) => onChange({ ...value, last_name: e.target.value })}
          />
        </Field>
        <Field label="Correct age">
          <input
            className={inputClass}
            inputMode="numeric"
            autoComplete="off"
            value={value.age}
            onChange={(e) => onChange({ ...value, age: e.target.value.replace(/[^0-9]/g, "").slice(0, 3) })}
          />
        </Field>
        <Field label="Correct gender">
          <select
            className={inputClass}
            value={value.gender}
            onChange={(e) => onChange({ ...value, gender: e.target.value as ChangeState["gender"] })}
          >
            <option value="">No change</option>
            <option value="F">Female</option>
            <option value="M">Male</option>
            <option value="X">Non-binary</option>
          </select>
        </Field>
      </div>
      {/* Only races with more than one results list can have someone in the wrong one. */}
      {events.length > 1 ? (
        <Field label={yours ? "Which results should you be in?" : "Which results should they be in?"}>
          <select className={inputClass} value={value.event_id} onChange={(e) => onChange({ ...value, event_id: e.target.value })}>
            <option value="">No change</option>
            {events.map((e) => (
              <option key={e.event_id} value={e.event_id}>
                {e.name}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      <Field label="Something else? (optional)" hint={yours ? "Tell us in your own words. Someone on the timing team will read it." : "In your own words. This goes to Michelle to handle by hand."}>
        <textarea
          className={`${inputClass} min-h-24`}
          rows={3}
          maxLength={1000}
          value={value.other}
          onChange={(e) => onChange({ ...value, other: e.target.value })}
        />
      </Field>
    </fieldset>
  );
}

/** Has the submitter asked for anything yet? */
export function hasChanges(c: ChangeState): boolean {
  return Object.keys(changesPayload(c)).length > 0;
}

export type Outcome = { kind: string; message: string };

export function OutcomeBox({ outcome }: { outcome: Outcome }) {
  const good = outcome.kind === "applied" || outcome.kind === "approved" || outcome.kind === "awaiting_email";
  const review = outcome.kind === "needs_review";
  return (
    <div
      className={`rounded-xl border p-3 text-sm ${
        good ? "border-ok-border bg-ok-bg" : review ? "border-warn-border bg-warn-bg" : "border-border bg-card"
      }`}
    >
      {outcome.message}
    </div>
  );
}
