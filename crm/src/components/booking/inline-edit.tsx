"use client";

import { Pencil } from "lucide-react";
import { useState, type ReactNode } from "react";

/**
 * Shows `view` with an Edit button; Edit swaps in the form (`children`) on the
 * same page. Closes itself after a save, when `version` (a fingerprint of the
 * saved values) changes.
 */
export function InlineEdit({
  version,
  view,
  children,
  label = "Edit",
  heading,
}: {
  version: string;
  view: ReactNode;
  children: ReactNode;
  label?: string;
  heading?: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [seen, setSeen] = useState(version);
  if (seen !== version) {
    setSeen(version);
    setEditing(false);
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">{heading}</div>
        <button
          type="button"
          onClick={() => setEditing((open) => !open)}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm font-semibold ${
            editing
              ? "text-slate-600 hover:bg-slate-100"
              : "text-brand-700 hover:bg-brand-50"
          }`}
        >
          {editing ? "Cancel" : (
            <>
              <Pencil aria-hidden className="size-3.5" />
              {label}
            </>
          )}
        </button>
      </div>
      <div className="mt-3">{editing ? children : view}</div>
    </div>
  );
}
