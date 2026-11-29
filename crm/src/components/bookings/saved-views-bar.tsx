"use client";

import { Bookmark, Star, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { deleteViewAction, saveViewAction, setDefaultViewAction } from "@/app/saved-view-actions";
import { PendingSubmitButton } from "@/components/pending-submit-button";

type View = { key: string; name: string; query: string; hint?: string };
type SavedView = { id: string; name: string; query: string; isDefault: boolean };

export function SavedViewsBar({
  builtIns,
  saved,
  currentQuery,
}: {
  builtIns: View[];
  saved: SavedView[];
  currentQuery: string;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const defaultView = saved.find((view) => view.isDefault) ?? null;
  // A saved view with the same filters as a built-in just stars the built-in chip.
  const builtInQueries = new Set(builtIns.map((view) => view.query));
  const ownViews = saved.filter((view) => !builtInQueries.has(view.query));
  const savedMatch = saved.find((view) => view.query === currentQuery) ?? null;
  const builtInMatch = builtIns.find((view) => view.query === currentQuery) ?? null;
  const isDefaultHere = defaultView
    ? defaultView.query === currentQuery
    : builtIns[0]?.query === currentQuery;

  const chip = (view: View, isDefault: boolean) => {
    const active = view.query === currentQuery;
    return (
      <Link
        key={view.key}
        href={`/bookings?${view.query}`}
        title={view.hint}
        aria-current={active ? "page" : undefined}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold transition ${
          active
            ? "bg-slate-900 text-white"
            : "bg-white text-slate-700 ring-1 ring-slate-200 hover:ring-slate-400"
        }`}
      >
        {isDefault ? (
          <Star
            aria-label="Default view"
            className={`size-3.5 ${active ? "fill-amber-300 text-amber-300" : "fill-amber-400 text-amber-400"}`}
          />
        ) : null}
        {view.name}
      </Link>
    );
  };

  async function save(formData: FormData) {
    setError(null);
    const result = await saveViewAction(formData);
    if (result.ok) setSaving(false);
    else setError(result.message);
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <nav aria-label="Saved views" className="flex w-full min-w-0 gap-2 overflow-x-auto pb-1 sm:w-auto sm:flex-1">
          {builtIns.map((view, index) =>
            chip(view, defaultView ? defaultView.query === view.query : index === 0),
          )}
          {ownViews.length ? <span aria-hidden className="mx-1 w-px shrink-0 self-stretch bg-slate-300" /> : null}
          {ownViews.map((view) => chip({ key: view.id, name: view.name, query: view.query }, view.isDefault))}
        </nav>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5 text-sm">
          {isDefaultHere ? (
            <span className="inline-flex items-center gap-1 px-2 text-xs font-semibold text-slate-500">
              <Star aria-hidden className="size-3.5 fill-amber-400 text-amber-400" /> Your default view
            </span>
          ) : savedMatch ? (
            <form action={setDefaultViewAction}>
              <input type="hidden" name="page" value="bookings" />
              <input type="hidden" name="viewId" value={savedMatch.id} />
              <PendingSubmitButton className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-100" pendingLabel="Saving…">
                <Star aria-hidden className="size-3.5" /> Make default
              </PendingSubmitButton>
            </form>
          ) : builtInMatch ? (
            <form action={save}>
              <input type="hidden" name="page" value="bookings" />
              <input type="hidden" name="query" value={currentQuery} />
              <input type="hidden" name="name" value={builtInMatch.name} />
              <input type="hidden" name="makeDefault" value="1" />
              <PendingSubmitButton className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-100" pendingLabel="Saving…">
                <Star aria-hidden className="size-3.5" /> Make default
              </PendingSubmitButton>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setSaving((open) => !open)}
              className="inline-flex items-center gap-1 rounded-lg bg-brand-700 px-3 py-1.5 font-semibold text-white hover:bg-brand-800"
            >
              <Bookmark aria-hidden className="size-3.5" /> Save view
            </button>
          )}
          {savedMatch && !builtInMatch ? (
            <form action={deleteViewAction}>
              <input type="hidden" name="page" value="bookings" />
              <input type="hidden" name="viewId" value={savedMatch.id} />
              <PendingSubmitButton className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold text-slate-500 hover:bg-red-50 hover:text-red-700" pendingLabel="Removing…">
                <Trash2 aria-hidden className="size-3.5" /> Remove view
              </PendingSubmitButton>
            </form>
          ) : null}
          {defaultView ? (
            <form action={setDefaultViewAction}>
              <input type="hidden" name="page" value="bookings" />
              <PendingSubmitButton className="rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-400 hover:text-slate-700" pendingLabel="…">
                Reset default
              </PendingSubmitButton>
            </form>
          ) : null}
        </div>
      </div>

      {saving && !savedMatch && !builtInMatch ? (
        <form
          className="flex flex-wrap items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-3 py-2 text-sm"
          action={save}
        >
          <input type="hidden" name="page" value="bookings" />
          <input type="hidden" name="query" value={currentQuery} />
          <label className="sr-only" htmlFor="view-name">View name</label>
          <input
            id="view-name"
            name="name"
            required
            maxLength={60}
            autoFocus
            placeholder="Name this view, e.g. Run 4 a Cause 2027"
            className="min-w-[14rem] flex-1 rounded-lg border border-brand-300 bg-white px-3 py-1.5"
          />
          <label className="inline-flex items-center gap-1.5 font-medium text-brand-950">
            <input type="checkbox" name="makeDefault" className="size-4 rounded border-brand-400" />
            Open Bookings to this view
          </label>
          <PendingSubmitButton className="rounded-lg bg-brand-700 px-3 py-1.5 font-semibold text-white">Save</PendingSubmitButton>
          <button type="button" onClick={() => setSaving(false)} className="px-2 py-1.5 font-semibold text-slate-500">Cancel</button>
        </form>
      ) : null}
      {error ? <p className="text-sm text-red-700" role="alert">{error}</p> : null}
    </div>
  );
}
