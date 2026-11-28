/**
 * Filters for the bookings list: parsing URL params, turning quick date ranges
 * into real dates (Eastern time), and canonical query strings for saved views.
 */

export const WHEN_OPTIONS = [
  { value: "upcoming", label: "Upcoming" },
  { value: "next30", label: "Next 30 days" },
  { value: "month", label: "This month" },
  { value: "year", label: "Year" },
  { value: "past", label: "Past" },
  { value: "all", label: "All dates" },
  { value: "custom", label: "Custom" },
] as const;

export type WhenFilter = (typeof WHEN_OPTIONS)[number]["value"];

export const PAYMENT_OPTIONS = [
  { value: "all", label: "Any payment" },
  { value: "unpaid", label: "Unpaid" },
  { value: "overdue", label: "Overdue" },
  { value: "paid", label: "Paid" },
] as const;

export type PaymentFilter = (typeof PAYMENT_OPTIONS)[number]["value"];

export const SORT_OPTIONS = [
  { value: "date", label: "Race date" },
  { value: "event", label: "Event name" },
  { value: "client", label: "Client" },
  { value: "stage", label: "Stage" },
  { value: "expected", label: "Amount" },
] as const;

export type SortKey = (typeof SORT_OPTIONS)[number]["value"];

export type BookingListFilters = {
  when: WhenFilter;
  /** Only for when = "year". */
  year: number | null;
  /** Only for when = "custom". YYYY-MM-DD, inclusive. */
  dateFrom: string | null;
  dateTo: string | null;
  stage: string;
  clientId: string | null;
  /** Older links filter clients by name text. */
  client: string | null;
  q: string | null;
  payment: PaymentFilter;
  sort: SortKey;
  direction: "asc" | "desc";
  view: "list" | "kanban";
};

/** What /bookings shows when you have no saved default view. */
export const BUILT_IN_DEFAULT_QUERY = "when=upcoming&stage=active";

export type RawParams = Record<string, string | string[] | undefined>;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STAGE = /^[a-z_]{2,40}$/;

function first(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value[0] : value;
  const trimmed = raw?.trim();
  return trimmed ? trimmed : null;
}

function isWhen(value: string | null): value is WhenFilter {
  return WHEN_OPTIONS.some((option) => option.value === value);
}

/** True when the URL carries no filter at all (so the saved default applies). */
export function hasNoListParams(params: RawParams) {
  return Object.values(params).every((value) => first(value) == null);
}

export function parseBookingListParams(params: RawParams, today: string): BookingListFilters {
  const dateFrom = first(params.dateFrom);
  const dateTo = first(params.dateTo);
  const validFrom = dateFrom && ISO_DATE.test(dateFrom) ? dateFrom : null;
  const validTo = dateTo && ISO_DATE.test(dateTo) ? dateTo : null;
  const rawWhen = first(params.when);
  // Older links only carried dateFrom/dateTo; treat those as a custom range.
  const when: WhenFilter = isWhen(rawWhen)
    ? rawWhen
    : validFrom || validTo
      ? "custom"
      : rawWhen == null && first(params.stage)
        ? "all"
        : "upcoming";
  const yearRaw = Number(first(params.year));
  const year =
    when === "year"
      ? Number.isInteger(yearRaw) && yearRaw >= 2000 && yearRaw <= 2100
        ? yearRaw
        : Number(today.slice(0, 4))
      : null;
  const stageRaw = first(params.stage);
  const paymentRaw = first(params.payment);
  const sortRaw = first(params.sort);
  const clientId = first(params.clientId);
  return {
    when,
    year,
    dateFrom: when === "custom" ? validFrom : null,
    dateTo: when === "custom" ? validTo : null,
    stage: stageRaw && STAGE.test(stageRaw) ? stageRaw : "active",
    clientId: clientId && UUID.test(clientId) ? clientId.toLowerCase() : null,
    client: first(params.client),
    q: first(params.q),
    payment: PAYMENT_OPTIONS.some((option) => option.value === paymentRaw)
      ? (paymentRaw as PaymentFilter)
      : "all",
    sort: SORT_OPTIONS.some((option) => option.value === sortRaw) ? (sortRaw as SortKey) : "date",
    direction: first(params.direction) === "desc" ? "desc" : "asc",
    view: first(params.view) === "kanban" ? "kanban" : "list",
  };
}

function addDays(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function lastDayOfMonth(isoDate: string) {
  const [year, month] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

export type DateWindow = {
  /** Inclusive YYYY-MM-DD bounds in Eastern time; null = open. */
  from: string | null;
  to: string | null;
  /** Bookings with no date yet ("TBD") count as upcoming. */
  includeUndated: boolean;
};

export function resolveDateWindow(filters: BookingListFilters, today: string): DateWindow {
  switch (filters.when) {
    case "upcoming":
      return { from: today, to: null, includeUndated: true };
    case "next30":
      return { from: today, to: addDays(today, 30), includeUndated: false };
    case "month":
      return { from: `${today.slice(0, 7)}-01`, to: lastDayOfMonth(today), includeUndated: false };
    case "year": {
      const year = filters.year ?? Number(today.slice(0, 4));
      return { from: `${year}-01-01`, to: `${year}-12-31`, includeUndated: false };
    }
    case "past":
      return { from: null, to: addDays(today, -1), includeUndated: false };
    case "custom":
      return { from: filters.dateFrom, to: filters.dateTo, includeUndated: false };
    default:
      return { from: null, to: null, includeUndated: true };
  }
}

/** Today's date (YYYY-MM-DD) in Eastern time. */
export function easternToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * Stable query string for a set of filters: same filters, same string. Saved
 * views store this, and the page compares it to tell which view you're on.
 */
export function bookingListQuery(filters: BookingListFilters): string {
  const params = new URLSearchParams();
  params.set("when", filters.when);
  if (filters.when === "year" && filters.year) params.set("year", String(filters.year));
  if (filters.when === "custom") {
    if (filters.dateFrom) params.set("dateFrom", filters.dateFrom);
    if (filters.dateTo) params.set("dateTo", filters.dateTo);
  }
  params.set("stage", filters.stage);
  if (filters.clientId) params.set("clientId", filters.clientId);
  else if (filters.client) params.set("client", filters.client);
  if (filters.q) params.set("q", filters.q);
  if (filters.payment !== "all") params.set("payment", filters.payment);
  if (filters.sort !== "date") params.set("sort", filters.sort);
  if (filters.direction !== "asc") params.set("direction", filters.direction);
  if (filters.view !== "list") params.set("view", filters.view);
  return params.toString();
}

/** Clean up a query string from the browser before saving it as a view. */
export function normalizeBookingListQuery(query: string, today: string) {
  const params = Object.fromEntries(new URLSearchParams(query));
  return bookingListQuery(parseBookingListParams(params, today));
}

export const BUILT_IN_VIEWS: { key: string; name: string; query: string; hint: string }[] = [
  { key: "upcoming", name: "Upcoming", query: BUILT_IN_DEFAULT_QUERY, hint: "Open bookings from today on" },
  { key: "next30", name: "Next 30 days", query: "when=next30&stage=all", hint: "Everything racing in the next month" },
  { key: "unpaid", name: "Waiting on payment", query: "when=past&stage=active", hint: "Raced, not marked paid" },
  { key: "year", name: "This year", query: "when=year&stage=all", hint: "Every booking this calendar year" },
  { key: "needs_listing", name: "Needs listing", query: "when=all&stage=needs_listing", hint: "Not matched to an online listing" },
  { key: "archived", name: "Archived", query: "when=all&stage=archived", hint: "Archived bookings" },
];

/** Built-in queries normalized the same way as saved ones, for matching. */
export function builtInViews(today: string) {
  return BUILT_IN_VIEWS.map((view) => ({
    ...view,
    query: normalizeBookingListQuery(view.query, today),
  }));
}

/** "Today", "Tomorrow", "in 5 days", "3 days ago" relative to today (Eastern). */
export function relativeDayLabel(raceDay: string, today: string) {
  const diff = Math.round(
    (Date.parse(`${raceDay}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000,
  );
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  if (diff > 1 && diff <= 30) return `in ${diff} days`;
  return null;
}
