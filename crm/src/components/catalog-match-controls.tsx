"use client";

import { useEffect, useMemo, useState } from "react";
import { searchCatalogListingsAction } from "@/app/catalog-actions";
import {
  dismissBookingCatalogMatchAction,
  matchBookingCatalogListingAction,
} from "@/app/booking-actions";
import {
  dismissProspectCatalogMatchAction,
  matchProspectCatalogListingAction,
} from "@/app/prospect-actions";
import { PendingSubmitButton } from "@/components/pending-submit-button";
import type {
  CatalogListingCandidate,
  CatalogListingSuggestion,
} from "@/lib/crm/catalog-link";
import { catalogProviderLabel } from "@/lib/crm/catalog-display";
import {
  listingEventYear,
  listingMatchesSearch,
} from "@/lib/crm/catalog-search";
import { looksLikeEventUrl, shouldSearchOnlineListings } from "@/lib/crm/runsignup-parse";

type SearchableListing = CatalogListingCandidate & {
  source_label?: string;
  source_provider?: string | null;
  reason?: CatalogListingSuggestion["reason"];
  score?: number;
};

function listingPlace(listing: {
  city: string | null;
  state: string | null;
  zipcode?: string | null;
  next_start_at?: string | Date | null;
  edition_year?: number | null;
  source_label?: string;
  source_provider?: string | null;
}) {
  const cityState = [listing.city, listing.state].filter(Boolean).join(", ");
  const place = [cityState, listing.zipcode].filter(Boolean).join(" ") || "Location unknown";
  const year = listingEventYear(listing.next_start_at, listing.edition_year);
  const sourceLabel =
    listing.source_label ||
    (listing.source_provider ? catalogProviderLabel(listing.source_provider) : "");
  const source = sourceLabel ? ` · ${sourceLabel}` : "";
  return year ? `${place} · ${year}${source}` : `${place}${source}`;
}

function asSuggestion(listing: SearchableListing): CatalogListingSuggestion & {
  source_label?: string;
} {
  if ("reason" in listing && listing.reason) {
    return listing as CatalogListingSuggestion & { source_label?: string };
  }
  return { ...listing, score: 50, reason: "similar" };
}

const EMPTY_SUGGESTIONS: CatalogListingSuggestion[] = [];

function uniqueListings(rows: Array<CatalogListingSuggestion & { source_label?: string }>) {
  const seen = new Set<string>();
  const unique: Array<CatalogListingSuggestion & { source_label?: string }> = [];
  for (const row of rows) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    unique.push(row);
  }
  return unique;
}

export function CatalogMatchControls({
  bookingId,
  prospectId,
  suggestions,
  searchResults = EMPTY_SUGGESTIONS,
  searchQuery = "",
  returnTo,
  compact = false,
}: {
  bookingId?: string;
  prospectId?: string;
  suggestions: CatalogListingSuggestion[];
  searchResults?: SearchableListing[];
  searchQuery?: string;
  returnTo?: string;
  compact?: boolean;
}) {
  const [query, setQuery] = useState(searchQuery);
  const [remote, setRemote] = useState<SearchableListing[]>(searchResults);
  const [remoteQuery, setRemoteQuery] = useState(searchQuery);
  const [searchError, setSearchError] = useState<string | null>(null);
  const canSearch = shouldSearchOnlineListings(query);
  const searching = canSearch && remoteQuery !== query.trim();

  useEffect(() => {
    const requested = query.trim();
    if (!shouldSearchOnlineListings(requested)) return;
    let cancelled = false;
    const handle = window.setTimeout(() => {
      void searchCatalogListingsAction(requested)
        .then((rows) => {
          if (cancelled) return;
          setRemote(rows);
          setRemoteQuery(requested);
          setSearchError(null);
        })
        .catch(() => {
          if (cancelled) return;
          setRemoteQuery(requested);
          setSearchError("Could not search listings.");
        });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [query]);

  const listings = useMemo(() => {
    const remoteSuggestions = remote.map(asSuggestion);
    if (looksLikeEventUrl(query) || /^\d{3,}$/.test(query.trim())) {
      return uniqueListings([...searchResults.map(asSuggestion), ...remoteSuggestions]);
    }
    const pooled = uniqueListings([
      ...suggestions,
      ...searchResults.map(asSuggestion),
      ...remoteSuggestions,
    ]);
    if (!query.trim()) return suggestions;
    return pooled
      .filter((listing) => listingMatchesSearch(listing, query))
      .sort((left, right) => {
        const yearLeft = Number(
          listingEventYear(left.next_start_at, left.edition_year) ?? 0,
        );
        const yearRight = Number(
          listingEventYear(right.next_start_at, right.edition_year) ?? 0,
        );
        return yearRight - yearLeft;
      })
      .slice(0, 50);
  }, [query, remote, searchResults, suggestions]);

  const emptyLabel = query.trim()
    ? searching
      ? "Searching online listings…"
      : "No online listings match that search."
    : "No close online listing matches.";
  const matchAction = prospectId
    ? matchProspectCatalogListingAction
    : matchBookingCatalogListingAction;
  const dismissAction = prospectId
    ? dismissProspectCatalogMatchAction
    : dismissBookingCatalogMatchAction;

  function entityFields() {
    return (
      <>
        {bookingId ? <input type="hidden" name="bookingId" value={bookingId} /> : null}
        {prospectId ? <input type="hidden" name="prospectId" value={prospectId} /> : null}
        {returnTo ? <input type="hidden" name="returnTo" value={returnTo} /> : null}
      </>
    );
  }

  return (
    <div className={compact ? "space-y-2" : "space-y-3"}>
      <label className="block">
        <span className="sr-only">Search listings</span>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by name, or paste a RunSignUp / Race Roster link…"
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
      </label>
      {searchError && canSearch ? (
        <p className="text-sm text-red-700" role="alert">
          {searchError}
        </p>
      ) : null}
      {listings.length ? (
        <ul className="space-y-2">
          {listings.map((listing) => (
            <li
              key={listing.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2"
            >
              <div>
                <p className="font-medium text-slate-950">{listing.name}</p>
                <p className="text-xs text-slate-500">
                  {listingPlace(listing)}
                  {listing.reason === "exact" ? " · Same name" : " · Similar"}
                </p>
              </div>
              <form action={matchAction}>
                {entityFields()}
                <input type="hidden" name="listingId" value={listing.id} />
                <PendingSubmitButton className="rounded-md bg-brand-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60">
                  Match
                </PendingSubmitButton>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-500">{emptyLabel}</p>
      )}

      <form action={dismissAction}>
        {entityFields()}
        <PendingSubmitButton className="text-sm font-semibold text-slate-600 hover:text-slate-900 disabled:opacity-60">
          Not in the online catalog
        </PendingSubmitButton>
      </form>
    </div>
  );
}
