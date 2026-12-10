import Link from "next/link";
import { redirect } from "next/navigation";
import { requireCrewCookie } from "@/lib/crew-auth";
import {
  parseEventParam,
  ProviderRequestError,
  ProviderSetupError,
  providersConfigured,
  resultsStatus,
  type EventResultsStatus,
  type LastPosted,
  type RaceResultsStatus,
} from "@/lib/results-status";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const TIME_ZONE = "America/New_York";

function clock(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

function postedText(lp: LastPosted): string {
  switch (lp.kind) {
    case "exact":
      return `${clock(lp.at)} ET`;
    case "within":
      return `Changed ${lp.label}`;
    case "older":
      return `No changes in the last week`;
    default:
      return "—";
  }
}

function RaceRow({ race }: { race: RaceResultsStatus }) {
  const posted = race.resultsCount > 0;
  const hidden = race.sets.some((s) => s.resultsCount > 0 && !s.isPublic);
  const prelim = race.sets.some((s) => s.preliminary);
  return (
    <li className="rounded-xl border border-border bg-card px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="min-w-0 flex-1 text-base font-medium">
          {race.name}
          {race.virtual ? <span className="ml-2 text-sm font-normal text-muted">virtual</span> : null}
        </p>
        <span
          className={`shrink-0 rounded-md px-2 py-1 text-sm font-medium ${
            posted ? "bg-green-600/20 text-green-400" : "bg-amber-500/20 text-amber-300"
          }`}
        >
          {posted ? `${race.resultsCount} online` : "Not posted"}
        </span>
      </div>
      <p className="mt-1 text-sm text-muted">
        Last posted: {postedText(race.lastPosted)}
        {hidden ? " · some results hidden from public" : ""}
        {prelim ? " · marked preliminary" : ""}
        {race.resultsUrl ? (
          <>
            {" · "}
            <a className="underline" href={race.resultsUrl} target="_blank" rel="noreferrer">
              results page
            </a>
          </>
        ) : null}
      </p>
      {race.sets.length > 1 ? (
        <ul className="mt-2 flex flex-col gap-1 text-sm text-muted">
          {race.sets.map((s) => (
            <li key={s.id} className="flex justify-between gap-3">
              <span className="truncate">{s.name}</span>
              <span className="shrink-0 tabular-nums">{s.resultsCount}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function StatusView({ status }: { status: EventResultsStatus }) {
  const timed = status.races.filter((r) => !r.virtual);
  const postedCount = timed.filter((r) => r.resultsCount > 0).length;
  return (
    <section className="mt-6">
      <h2 className="text-2xl font-semibold">{status.eventName}</h2>
      <p className="mt-1 text-sm text-muted">
        {status.provider === "runsignup" ? "RunSignup" : "Race Roster"} · {postedCount} of {timed.length} race
        {timed.length === 1 ? "" : "s"} posted · checked {clock(status.checkedAt)} ET
      </p>
      {status.warnings.map((w) => (
        <p key={w} className="mt-2 text-sm text-amber-300">
          {w}
        </p>
      ))}
      <ul className="mt-4 flex flex-col gap-2">
        {status.races.map((race) => (
          <RaceRow key={race.id} race={race} />
        ))}
      </ul>
      {status.races.length === 0 ? <p className="mt-4 text-muted">No races found for this event.</p> : null}
    </section>
  );
}

export default async function ResultsStatusPage({
  searchParams,
}: {
  searchParams: { rsu?: string | string[]; rr?: string | string[] };
}) {
  if (!(await requireCrewCookie())) {
    redirect("/crew/live/login?next=/crew/results");
  }
  const target = parseEventParam(searchParams);
  const configured = providersConfigured();
  let status: EventResultsStatus | null = null;
  let error = "";
  if (target) {
    try {
      status = await resultsStatus(target.provider, target.ref);
    } catch (err) {
      error =
        err instanceof ProviderSetupError || err instanceof ProviderRequestError
          ? err.message
          : "Could not check results right now.";
      if (!(err instanceof ProviderSetupError || err instanceof ProviderRequestError)) {
        console.error("results status page failed", err);
      }
    }
  }

  return (
    <div className="min-h-screen">
      <div className="mx-auto w-full max-w-3xl px-3 py-6 sm:px-5">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs uppercase tracking-[0.18em] text-muted">Ghost Timing</p>
          <Link className="text-sm text-muted hover:text-foreground" href="/crew/live">
            Crew live
          </Link>
        </div>
        <h1 className="mt-1 text-3xl font-semibold">Results posted</h1>
        <p className="mt-2 text-base text-muted">
          Check whether results are online, how many, and when they last changed.
        </p>

        <form method="get" className="mt-5 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <label className="block text-sm text-muted">
            RunSignup race ID
            <input
              name="rsu"
              inputMode="numeric"
              defaultValue={target?.provider === "runsignup" ? target.ref : ""}
              placeholder={configured.runsignup ? "145306" : "not connected yet"}
              className="mt-1 min-h-11 w-full rounded-md border border-border bg-background px-3 py-2 text-base text-foreground"
            />
          </label>
          <label className="block text-sm text-muted">
            or Race Roster event ID
            <input
              name="rr"
              defaultValue={target?.provider === "raceroster" ? target.ref : ""}
              placeholder={configured.raceroster ? "event UUID" : "not connected yet"}
              className="mt-1 min-h-11 w-full rounded-md border border-border bg-background px-3 py-2 text-base text-foreground"
            />
          </label>
          <button
            type="submit"
            className="min-h-11 self-end rounded-md bg-accent px-4 py-2 text-base font-medium text-white"
          >
            {target ? "Check again" : "Check"}
          </button>
        </form>

        {error ? <p className="mt-4 rounded-xl border border-border bg-card p-4 text-red-400">{error}</p> : null}
        {status ? <StatusView status={status} /> : null}
      </div>
    </div>
  );
}
