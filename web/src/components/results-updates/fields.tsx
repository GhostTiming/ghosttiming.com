"use client";

import type { ReactNode } from "react";

/** Shared form pieces for the crew and runner update pages. */

export type LookupState = { bib: string; first_name: string; last_name: string };
export type ChangeState = {
  first_name: string;
  last_name: string;
  age: string;
  gender: "" | "M" | "F" | "X";
  event_id: string;
  finish_time: string;
  other: string;
};

export const emptyLookup: LookupState = { bib: "", first_name: "", last_name: "" };
export const emptyChanges: ChangeState = { first_name: "", last_name: "", age: "", gender: "", event_id: "", finish_time: "", other: "" };

export function lookupPayload(l: LookupState) {
  return { bib: l.bib.trim(), first_name: l.first_name.trim(), last_name: l.last_name.trim() };
}

/** Enough to look someone up: a bib, or a first and last name. */
export function hasLookup(l: LookupState): boolean {
  return Boolean(l.bib.trim() || (l.first_name.trim() && l.last_name.trim()));
}

export function changesPayload(c: ChangeState) {
  const out: Record<string, string | number> = {};
  if (c.first_name.trim()) out.first_name = c.first_name.trim();
  if (c.last_name.trim()) out.last_name = c.last_name.trim();
  if (c.age.trim()) out.age = Number(c.age.trim());
  if (c.gender) out.gender = c.gender;
  if (c.event_id) out.event_id = c.event_id;
  if (c.finish_time.trim()) out.finish_time = c.finish_time.trim();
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
      {hint ? <span className="mt-1 block text-sm text-muted">{hint}</span> : null}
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
  const yours = who === "runner";
  return (
    <fieldset className="space-y-3">
      <legend className="text-base font-semibold">{yours ? "Who are you?" : "Who is it?"}</legend>
      {yours ? null : <p className="text-xs text-muted">A bib number, a name, or both. Both works best when the bib isn&apos;t on file yet.</p>}
      <div className="grid grid-cols-2 gap-3">
        <Field label="First name">
          <input
            className={inputClass}
            value={value.first_name}
            autoComplete={yours ? "given-name" : "off"}
            required={yours}
            maxLength={60}
            onChange={(e) => onChange({ ...value, first_name: e.target.value })}
          />
        </Field>
        <Field label="Last name">
          <input
            className={inputClass}
            value={value.last_name}
            autoComplete={yours ? "family-name" : "off"}
            required={yours}
            maxLength={60}
            onChange={(e) => onChange({ ...value, last_name: e.target.value })}
          />
        </Field>
      </div>
      <Field
        label={yours ? "Bib number you wore" : "Bib number"}
        hint={yours ? "The number on the front of your bib. Leave it blank if you didn't get one." : undefined}
      >
        <input
          className={inputClass}
          inputMode="numeric"
          maxLength={12}
          value={value.bib}
          onChange={(e) => onChange({ ...value, bib: e.target.value })}
          autoComplete="off"
        />
      </Field>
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
      <Field
        label={yours ? "Is your finish time wrong or missing?" : "Finish time wrong or missing?"}
        hint={
          yours
            ? "Enter the time you believe you finished in, like 28:45 or 1:45:10. A person checks every time change, so add a photo or link below if you can."
            : "The time they say they finished in, like 28:45 or 1:45:10. Michelle checks every time change."
        }
      >
        <input
          className={inputClass}
          inputMode="text"
          autoComplete="off"
          placeholder="28:45"
          maxLength={20}
          value={value.finish_time}
          onChange={(e) => onChange({ ...value, finish_time: e.target.value.replace(/[^0-9:.]/g, "") })}
        />
      </Field>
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

export type ProofState = { url: string; picture: { type: string; data: string; name: string } | null };
export const emptyProof: ProofState = { url: "", picture: null };

/**
 * Shrink a photo in the browser before it is sent: phone pictures are far
 * bigger than needed to read a watch face. Longest side 1600px, JPEG.
 */
export async function shrinkPicture(file: File): Promise<{ type: string; data: string; name: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("That file isn't a picture we can read. Try a JPG or PNG, or a screenshot."));
      el.src = url;
    });
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("This browser couldn't prepare the picture. You can send without it.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL("image/jpeg", 0.8).replace(/^data:[^,]*,/, "");
    return { type: "image/jpeg", data, name: file.name };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Optional proof: a photo or screenshot, and a link to a public workout. */
export function ProofFields({
  value,
  onChange,
  onError,
}: {
  value: ProofState;
  onChange: (v: ProofState) => void;
  onError: (message: string) => void;
}) {
  return (
    <fieldset className="space-y-3">
      <legend className="text-base font-semibold">Anything to back it up? (optional)</legend>
      <p className="text-xs text-muted">
        Not required. A screenshot or photo of your watch or running app, a link to your workout, or a few words under
        Something else about when you started and finished all help. Send whatever you have.
      </p>
      <Field label="Photo or screenshot">
        <input
          className={`${inputClass} file:mr-3 file:rounded file:border-0 file:bg-accent file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-white`}
          type="file"
          accept="image/*"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return onChange({ ...value, picture: null });
            onError("");
            shrinkPicture(file)
              .then((picture) => onChange({ ...value, picture }))
              .catch((err) => {
                e.target.value = "";
                onChange({ ...value, picture: null });
                onError(err instanceof Error ? err.message : "Could not read that picture.");
              });
          }}
        />
      </Field>
      {value.picture ? <p className="text-xs text-muted">Attached: {value.picture.name}</p> : null}
      <Field label="Link to your workout" hint="A public link from Strava, Garmin Connect or similar.">
        <input
          className={inputClass}
          type="url"
          inputMode="url"
          autoComplete="off"
          placeholder="https://"
          maxLength={300}
          value={value.url}
          onChange={(e) => onChange({ ...value, url: e.target.value })}
        />
      </Field>
    </fieldset>
  );
}

/** Has the submitter asked for anything yet? */
export function hasChanges(c: ChangeState): boolean {
  return Object.keys(changesPayload(c)).length > 0;
}

/** Ready to send: something to fix, or a name plus the bib they wore (which asks for that bib to be put on file). */
export function canSend(l: LookupState, c: ChangeState): boolean {
  const named = Boolean(l.first_name.trim() && l.last_name.trim());
  return hasLookup(l) && (hasChanges(c) || (named && Boolean(l.bib.trim())));
}

export type Outcome = { kind: string; message: string };

export function OutcomeBox({ outcome }: { outcome: Outcome }) {
  const good = outcome.kind === "applied" || outcome.kind === "approved" || outcome.kind === "awaiting_email";
  const review = outcome.kind === "needs_review";
  return (
    <div
      role="status"
      className={`rounded-xl border p-3 text-sm ${
        good ? "border-ok-border bg-ok-bg" : review ? "border-warn-border bg-warn-bg" : "border-border bg-card"
      }`}
    >
      {outcome.message}
    </div>
  );
}
