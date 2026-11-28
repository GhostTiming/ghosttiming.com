"use client";

import { ArrowDownWideNarrow, ArrowUpNarrowWide, Loader2, RotateCcw, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import {
  BUILT_IN_DEFAULT_QUERY,
  PAYMENT_OPTIONS,
  SORT_OPTIONS,
  bookingListQuery,
  type BookingListFilters,
  type PaymentFilter,
  type SortKey,
  type WhenFilter,
} from "@/lib/crm/booking-list";

const selectClass =
  "w-full min-w-0 rounded-lg border border-slate-300 bg-white py-1.5 pl-2.5 pr-8 text-sm text-slate-800 hover:border-slate-400 sm:w-auto";

function Segment({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`shrink-0 rounded-md px-3 py-1.5 text-sm font-semibold transition ${
        active ? "bg-white text-slate-950 shadow-sm" : "text-slate-600 hover:text-slate-950"
      }`}
    >
      {children}
    </button>
  );
}

export function BookingListToolbar({
  filters,
  years,
  currentYear,
  clients,
  stages,
  showFinancials,
}: {
  filters: BookingListFilters;
  years: number[];
  currentYear: number;
  clients: { id: string; name: string }[];
  stages: { key: string; name: string }[];
  showFinancials: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [search, setSearch] = useState(filters.q ?? "");
  const [range, setRange] = useState({ from: filters.dateFrom ?? "", to: filters.dateTo ?? "" });
  const [customOpen, setCustomOpen] = useState(filters.when === "custom");

  function go(patch: Partial<BookingListFilters>) {
    const next = { ...filters, ...patch };
    startTransition(() => router.push(`/bookings?${bookingListQuery(next)}`));
  }

  function setWhen(when: WhenFilter, year: number | null = null) {
    setCustomOpen(false);
    go({ when, year, dateFrom: null, dateTo: null });
  }

  const yearOptions = [...new Set([...years, currentYear])].sort((a, b) => b - a);

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex max-w-full overflow-x-auto rounded-lg bg-slate-100 p-1" role="group" aria-label="Race date">
          <Segment active={filters.when === "upcoming"} onClick={() => setWhen("upcoming")}>Upcoming</Segment>
          <Segment active={filters.when === "next30"} onClick={() => setWhen("next30")}>Next 30 days</Segment>
          <Segment active={filters.when === "month"} onClick={() => setWhen("month")}>This month</Segment>
          <Segment active={filters.when === "year" && filters.year === currentYear} onClick={() => setWhen("year", currentYear)}>
            {currentYear}
          </Segment>
          <Segment active={filters.when === "year" && filters.year === currentYear - 1} onClick={() => setWhen("year", currentYear - 1)}>
            {currentYear - 1}
          </Segment>
          <Segment active={filters.when === "past"} onClick={() => setWhen("past")}>Past</Segment>
          <Segment active={filters.when === "all"} onClick={() => setWhen("all")}>All</Segment>
          <Segment active={filters.when === "custom" || customOpen} onClick={() => setCustomOpen((open) => !open)}>
            Custom…
          </Segment>
        </div>
        <label className="sr-only" htmlFor="booking-year">Year</label>
        <select
          id="booking-year"
          value={filters.when === "year" && filters.year ? String(filters.year) : ""}
          onChange={(event) => event.target.value && setWhen("year", Number(event.target.value))}
          className={selectClass}
        >
          <option value="">Other year…</option>
          {yearOptions.map((year) => (
            <option key={year} value={year}>{year}</option>
          ))}
        </select>
        {pending ? <Loader2 aria-label="Loading" className="size-4 animate-spin text-slate-400" /> : null}
      </div>

      {customOpen ? (
        <form
          className="flex flex-wrap items-end gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm"
          onSubmit={(event) => {
            event.preventDefault();
            go({ when: "custom", year: null, dateFrom: range.from || null, dateTo: range.to || null });
          }}
        >
          <label className="text-xs font-semibold text-slate-600">From
            <input type="date" value={range.from} onChange={(event) => setRange((r) => ({ ...r, from: event.target.value }))}
              className="mt-1 block rounded-md border border-slate-300 px-2 py-1 text-sm" />
          </label>
          <label className="text-xs font-semibold text-slate-600">To
            <input type="date" value={range.to} onChange={(event) => setRange((r) => ({ ...r, to: event.target.value }))}
              className="mt-1 block rounded-md border border-slate-300 px-2 py-1 text-sm" />
          </label>
          <button className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white">Apply dates</button>
        </form>
      ) : null}

      <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
        <form
          className="relative col-span-2 min-w-[12rem] flex-1"
          onSubmit={(event) => {
            event.preventDefault();
            go({ q: search.trim() || null });
          }}
        >
          <Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onBlur={() => (search.trim() || null) !== filters.q && go({ q: search.trim() || null })}
            placeholder="Search events…"
            aria-label="Search events"
            className="w-full rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-sm"
          />
        </form>
        <label className="sr-only" htmlFor="booking-stage">Stage</label>
        <select id="booking-stage" value={filters.stage} onChange={(event) => go({ stage: event.target.value })} className={selectClass}>
          <option value="active">Open (not paid or lost)</option>
          <option value="all">All stages</option>
          {stages.map((stage) => (
            <option key={stage.key} value={stage.key}>{stage.name}</option>
          ))}
          <option value="needs_listing">Needs online listing</option>
          <option value="archived">Archived</option>
        </select>
        <label className="sr-only" htmlFor="booking-client">Client</label>
        <select
          id="booking-client"
          value={filters.clientId ?? ""}
          onChange={(event) => go({ clientId: event.target.value || null, client: null })}
          className={`${selectClass} sm:max-w-[14rem]`}
        >
          <option value="">All clients</option>
          {clients.map((client) => (
            <option key={client.id} value={client.id}>{client.name}</option>
          ))}
        </select>
        {showFinancials ? (
          <>
            <label className="sr-only" htmlFor="booking-payment">Payment</label>
            <select
              id="booking-payment"
              value={filters.payment}
              onChange={(event) => go({ payment: event.target.value as PaymentFilter })}
              className={selectClass}
            >
              {PAYMENT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </>
        ) : null}
        <div className="flex min-w-0 items-center gap-1">
          <label className="sr-only" htmlFor="booking-sort">Sort by</label>
          <select id="booking-sort" value={filters.sort} onChange={(event) => go({ sort: event.target.value as SortKey })} className={selectClass}>
            {SORT_OPTIONS.filter((option) => showFinancials || option.value !== "expected").map((option) => (
              <option key={option.value} value={option.value}>Sort: {option.label}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => go({ direction: filters.direction === "asc" ? "desc" : "asc" })}
            aria-label={filters.direction === "asc" ? "Ascending; switch to descending" : "Descending; switch to ascending"}
            title={filters.direction === "asc" ? "Soonest / A–Z first" : "Latest / Z–A first"}
            className="rounded-lg border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-50"
          >
            {filters.direction === "asc" ? <ArrowUpNarrowWide className="size-4" /> : <ArrowDownWideNarrow className="size-4" />}
          </button>
        </div>
        <button
          type="button"
          onClick={() => {
            setSearch("");
            setCustomOpen(false);
            startTransition(() => router.push(`/bookings?${BUILT_IN_DEFAULT_QUERY}`));
          }}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-900"
        >
          <RotateCcw aria-hidden className="size-3.5" /> Reset
        </button>
      </div>
    </div>
  );
}
