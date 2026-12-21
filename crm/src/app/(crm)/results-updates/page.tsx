import Link from "next/link";
import { decideUpdateAction, setRacePausedAction } from "@/app/results-update-actions";
import { FilterChipNav } from "@/components/filter-chip-nav";
import { PageHeader } from "@/components/page-header";
import { PendingSubmitButton } from "@/components/pending-submit-button";
import { getPool } from "@/db";
import { requireAdminConsole } from "@/lib/auth/server";
import {
  HISTORY_LIMIT,
  INFO_ASK_OPTIONS,
  actionsForStatus,
  awardSourceLabel,
  countUnsentEmails,
  countUpdatesByTab,
  crewUpdateUrl,
  describeUpdate,
  groupByRace,
  listUpdateMessages,
  listUpdateRaces,
  messageKindLabels,
  listUpdateRequests,
  parseUpdateTab,
  raceUpdateState,
  runnerUpdateUrl,
  updateStatusLabels,
  updateTabLabels,
  verifyLabels,
  type UpdateMessageRow,
  type UpdateRaceRow,
  type UpdateRequestRow,
  type UpdateTab,
} from "@/lib/crm/results-updates";

export const metadata = { title: "Results updates" };

const WHEN = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/New_York",
});

const RACE_DAY = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

function formatWhen(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : WHEN.format(date);
}

function formatRaceDay(value: string | null) {
  if (!value) return "No date";
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(date.valueOf()) ? value : RACE_DAY.format(date);
}

const STATUS_BADGE: Record<string, string> = {
  needs_review: "bg-amber-50 text-amber-800",
  apply_failed: "bg-red-50 text-red-700",
  approved: "bg-amber-50 text-amber-800",
  awaiting_email: "bg-slate-100 text-slate-700",
  applying: "bg-slate-100 text-slate-700",
  applied: "bg-emerald-50 text-emerald-800",
  rejected: "bg-slate-100 text-slate-500",
};

const BUTTON = "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-50";
const PRIMARY = "rounded-lg bg-slate-950 px-3 py-1.5 text-sm font-semibold text-white hover:bg-slate-800";
const INPUT = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";

const SOURCE_LABEL: Record<string, string> = { crew: "Crew", runner: "Runner" };

function tabHref(tab: UpdateTab) {
  return tab === "needs_you" ? "/results-updates" : `/results-updates?show=${tab}`;
}

function DecisionButton({
  id,
  tab,
  decision,
  label,
  primary,
}: {
  id: string;
  tab: UpdateTab;
  decision: string;
  label: string;
  primary?: boolean;
}) {
  return (
    <form action={decideUpdateAction}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="tab" value={tab} />
      <input type="hidden" name="decision" value={decision} />
      <PendingSubmitButton className={primary ? PRIMARY : BUTTON} pendingLabel="Working…" savedLabel={label}>
        {label}
      </PendingSubmitButton>
    </form>
  );
}

/** Tick boxes for the things Michelle most often needs from a runner. */
function AskBoxes() {
  return (
    <fieldset className="mt-3">
      <legend className="text-xs text-slate-500">Need more from the runner? Tick what to suggest (or nothing), then press Ask for more info. The email offers these as options, never as requirements.</legend>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
        {INFO_ASK_OPTIONS.map((option) => (
          <label key={option.key} className="flex items-center gap-1.5 text-sm text-slate-800">
            <input type="checkbox" name={`ask_${option.key}`} />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Every email sent about one request. Closed by default; each email opens by itself. */
function Emails({ messages }: { messages: UpdateMessageRow[] }) {
  if (!messages.length) return null;
  return (
    <details className="mt-3 rounded-xl border border-slate-200 text-sm">
      <summary className="cursor-pointer px-4 py-3 font-semibold text-slate-800">
        Emails about this update ({messages.length})
      </summary>
      <ul className="divide-y divide-slate-100 border-t border-slate-100">
        {messages.map((message) => (
          <li key={message.id}>
            <details>
              <summary className="flex cursor-pointer flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2.5 text-slate-800">
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                    message.audience === "runner" ? "bg-blue-50 text-blue-800" : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {message.audience === "runner" ? "To the runner" : "To you"}
                </span>
                <span className="font-medium">{messageKindLabels[message.kind] ?? message.subject}</span>
                {message.sent ? (
                  message.via ? (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                      {message.via === "gmail" ? "Sent by your Gmail" : "Sent by the backup sender"}
                    </span>
                  ) : null
                ) : (
                  <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">Did not send</span>
                )}
                <span className="text-xs text-slate-500">{formatWhen(message.createdAt)}</span>
              </summary>
              <div className="space-y-2 bg-slate-50 px-4 py-3">
                <p className="text-xs text-slate-500">
                  Sent to: {message.sentTo} · Subject: {message.subject}
                </p>
                <p className="whitespace-pre-line break-words text-slate-800">{message.body}</p>
              </div>
            </details>
          </li>
        ))}
      </ul>
    </details>
  );
}

function RequestCard({ request, tab, messages }: { request: UpdateRequestRow; tab: UpdateTab; messages: UpdateMessageRow[] }) {
  const changes = request.finalChanges ?? request.requested ?? {};
  const lines = describeUpdate(changes, request.before);
  const actions = actionsForStatus(request.status);
  const impact = request.impact;
  const who = [request.before?.first_name, request.before?.last_name].filter(Boolean).join(" ");
  const canApprove = actions.includes("approve");
  const key = request.lookupKey;
  const typed = [[key?.first_name, key?.last_name].filter(Boolean).join(" "), key?.bib ? `bib ${key.bib}` : ""].filter(Boolean).join(", ");
  const manual = request.applyResult?.manual ?? [];
  const canAsk = actions.includes("request_info") && request.source === "runner" && Boolean(key?.contact_email);
  const proofUrl = key?.proof_url ?? "";
  const proofIsLink = /^https?:\/\//i.test(proofUrl);

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-slate-950">
              {request.unverified
                ? `Entered: ${typed || "nothing"}`
                : `${request.before?.bib ? `Bib ${request.before.bib}` : "No bib"}${who ? ` · ${who}` : ""}`}
            </h2>
            {request.unverified ? (
              <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-800">Unverified</span>
            ) : null}
            {request.unconfirmed ? (
              <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-800">Not confirmed by runner</span>
            ) : null}
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_BADGE[request.status] ?? STATUS_BADGE.applying}`}>
              {updateStatusLabels[request.status] ?? request.status}
            </span>
          </div>
          <p className="text-sm text-slate-600">
            {request.bookingId ? (
              <Link href={`/bookings/${request.bookingId}`} className="font-medium text-brand-700 hover:underline">
                {request.raceName}
              </Link>
            ) : (
              request.raceName
            )}
            {request.before?.event_name ? ` · ${request.before.event_name}` : ""}
          </p>
        </div>
        <p className="text-xs text-slate-500">
          {SOURCE_LABEL[request.source] ?? request.source}
          {request.submittedBy ? ` (${request.submittedBy})` : ""} · {formatWhen(request.createdAt)}
        </p>
      </div>

      <ul className="mt-4 space-y-1 rounded-xl bg-slate-50 p-4 text-[15px] font-medium text-slate-900">
        {lines.length ? lines.map((line) => <li key={line}>{line}</li>) : <li>No change details were recorded.</li>}
      </ul>

      {key?.contact_email ? (
        <p className="mt-3 text-sm text-slate-700">
          Runner&apos;s email:{" "}
          <a href={`mailto:${key.contact_email}`} className="font-medium text-brand-700 hover:underline">
            {key.contact_email}
          </a>
        </p>
      ) : null}

      {proofUrl || request.attachmentIds.length ? (
        <div className="mt-3 rounded-xl border border-slate-200 p-4 text-sm text-slate-800">
          <p className="font-semibold">Proof they sent</p>
          {proofUrl ? (
            <p className="mt-1 break-all">
              Workout link:{" "}
              {proofIsLink ? (
                <a href={proofUrl} target="_blank" rel="noopener noreferrer nofollow" className="font-medium text-brand-700 hover:underline">
                  {proofUrl}
                </a>
              ) : (
                proofUrl
              )}
            </p>
          ) : null}
          {request.attachmentIds.map((attachmentId) => (
            <a
              key={attachmentId}
              href={`/results-updates/attachment/${attachmentId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 block"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/results-updates/attachment/${attachmentId}`}
                alt="Photo or screenshot the runner attached"
                className="max-h-80 rounded-lg border border-slate-200"
              />
            </a>
          ))}
        </div>
      ) : null}

      {request.note ? <p className="mt-3 whitespace-pre-line text-sm text-slate-700">Note from sender: {request.note}</p> : null}

      {impact?.reasons?.length ? (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-semibold">Why this needs you</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {impact.reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {impact?.categories?.length ? (
        <details className="mt-3 text-sm text-slate-600">
          <summary className="cursor-pointer font-medium text-slate-700">
            {awardSourceLabel(impact.award_source) || "Award categories"} ({impact.categories.length})
          </summary>
          <p className="mt-1">{impact.categories.join(", ")}</p>
        </details>
      ) : impact && impact.award_source === "none" ? (
        <p className="mt-3 text-sm text-slate-600">No award categories were found for this race yet, so nothing was assumed.</p>
      ) : null}

      {request.status === "apply_failed" && request.applyResult?.message ? (
        <p className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{request.applyResult.message}</p>
      ) : null}

      {manual.length ? (
        <div className="mt-3 rounded-xl border border-slate-200 p-4 text-sm text-slate-800">
          <p className="font-semibold">Enter by hand</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {manual.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {request.status === "applied" && request.verifyStatus ? (
        <p className="mt-3 text-sm text-slate-600">{verifyLabels[request.verifyStatus] ?? request.verifyStatus}</p>
      ) : null}

      {request.reviewerNote ? <p className="mt-3 text-sm text-slate-600">Your note: {request.reviewerNote}</p> : null}

      <Emails messages={messages} />

      {canApprove ? (
        <form action={decideUpdateAction} className="mt-4 border-t border-slate-100 pt-4">
          <input type="hidden" name="id" value={request.id} />
          <input type="hidden" name="tab" value={tab} />
          <div className="grid gap-3 sm:grid-cols-4">
            {request.requested.first_name !== undefined ? (
              <label className="text-xs text-slate-500">
                First name
                <input name="first_name" defaultValue={request.requested.first_name} maxLength={60} className={INPUT} />
              </label>
            ) : null}
            {request.requested.last_name !== undefined ? (
              <label className="text-xs text-slate-500">
                Last name
                <input name="last_name" defaultValue={request.requested.last_name} maxLength={60} className={INPUT} />
              </label>
            ) : null}
            {request.requested.age !== undefined ? (
              <label className="text-xs text-slate-500">
                Age
                <input name="age" type="number" min={1} max={110} defaultValue={request.requested.age} className={INPUT} />
              </label>
            ) : null}
            {request.requested.gender !== undefined ? (
              <label className="text-xs text-slate-500">
                Gender
                <select name="gender" defaultValue={request.requested.gender} className={INPUT}>
                  <option value="M">M</option>
                  <option value="F">F</option>
                  <option value="X">X</option>
                </select>
              </label>
            ) : null}
          </div>
          <label className="mt-3 block text-xs text-slate-500">
            {request.source === "runner" && key?.contact_email
              ? "Note to the runner (optional). It goes in the email they get about this."
              : "Note (optional)"}
            <input name="note" maxLength={500} className={INPUT} placeholder="Anything they should know, or what else you need" />
          </label>
          {canAsk ? <AskBoxes /> : null}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="submit" name="decision" value="approve" className={PRIMARY}>
              Approve
            </button>
            <button type="submit" name="decision" value="reject" className={BUTTON}>
              Reject
            </button>
            {canAsk ? (
              <button type="submit" name="decision" value="request_info" className={BUTTON}>
                Ask for more info
              </button>
            ) : null}
            <span className="text-xs text-slate-500">
              {request.unverified
                ? "No registration matched, so approving changes nothing: it moves this to To do by hand. Reject it if it's junk."
                : changes.finish_time !== undefined
                  ? "A finish time is fixed in scoring, not RunSignup. Approving moves this to To do by hand; press I entered it by hand once the time is fixed, and the runner is emailed."
                  : request.unconfirmed
                    ? "The runner has NOT confirmed this by email, so it may have come from someone else. Approving still backs up the registration and writes the change to RunSignup."
                    : "Approving backs up the registration, then writes the change to RunSignup. You can correct the values first."}
            </span>
          </div>
        </form>
      ) : actions.length ? (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
          {actions.includes("retry_apply") ? (
            <DecisionButton id={request.id} tab={tab} decision="retry_apply" label="Try again" primary />
          ) : null}
          {actions.includes("mark_applied") ? (
            <DecisionButton id={request.id} tab={tab} decision="mark_applied" label="I entered it by hand" />
          ) : null}
          {canAsk ? (
            <form action={decideUpdateAction} className="mt-2 w-full">
              <input type="hidden" name="id" value={request.id} />
              <input type="hidden" name="tab" value={tab} />
              <input type="hidden" name="decision" value="request_info" />
              <AskBoxes />
              <label className="mt-2 block text-xs text-slate-500">
                Or type what you need
                <input name="note" maxLength={500} className={INPUT} />
              </label>
              <PendingSubmitButton className={`${BUTTON} mt-2`} pendingLabel="Sending…" savedLabel="Ask for more info">
                Ask for more info
              </PendingSubmitButton>
            </form>
          ) : null}
        </div>
      ) : request.decidedAt ? (
        <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
          {request.decidedBy === "auto" ? "Applied automatically (no award affected)" : `Decided by ${request.decidedBy ?? "you"}`} ·{" "}
          {formatWhen(request.decidedAt)}
        </p>
      ) : null}
    </article>
  );
}

/** History: a race opens to its updates, an update opens to its details and emails. Everything starts closed. */
function HistoryByRace({ requests, messages }: { requests: UpdateRequestRow[]; messages: Map<string, UpdateMessageRow[]> }) {
  return (
    <div className="space-y-3">
      {groupByRace(requests).map((race) => (
        <details key={race.occurrenceId} className="rounded-2xl border border-slate-200 bg-white">
          <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 px-5 py-4">
            <span className="text-lg font-semibold text-slate-950">{race.raceName}</span>
            <span className="text-sm text-slate-600">
              {race.rows.length} update{race.rows.length === 1 ? "" : "s"} · latest {formatWhen(race.rows[0]?.createdAt ?? null)}
            </span>
          </summary>
          <ul className="divide-y divide-slate-100 border-t border-slate-100">
            {race.rows.map((request) => {
              const who = [request.before?.first_name, request.before?.last_name].filter(Boolean).join(" ");
              const typed = [request.lookupKey?.first_name, request.lookupKey?.last_name].filter(Boolean).join(" ");
              const bib = request.before?.bib || request.lookupKey?.bib;
              const lines = describeUpdate(request.finalChanges ?? request.requested ?? {}, request.before);
              const emails = messages.get(request.id) ?? [];
              return (
                <li key={request.id}>
                  <details>
                    <summary className="flex cursor-pointer flex-wrap items-center gap-x-2 gap-y-1 px-5 py-3 text-sm">
                      <span className="font-semibold text-slate-950">
                        {who || typed || "No name"}
                        {bib ? ` · bib ${bib}` : ""}
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_BADGE[request.status] ?? STATUS_BADGE.applying}`}>
                        {updateStatusLabels[request.status] ?? request.status}
                      </span>
                      <span className="min-w-0 truncate text-slate-600">{lines[0] ?? ""}</span>
                      <span className="ml-auto text-xs text-slate-500">
                        {emails.length ? `${emails.length} email${emails.length === 1 ? "" : "s"} · ` : ""}
                        {formatWhen(request.createdAt)}
                      </span>
                    </summary>
                    <div className="px-3 pb-4">
                      <RequestCard request={request} tab="history" messages={emails} />
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        </details>
      ))}
    </div>
  );
}

function RaceRow({ race }: { race: UpdateRaceRow }) {
  const state = raceUpdateState(race);
  const switchable = race.provider === "runsignup" && Boolean(race.providerRaceId);
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
      <div className="min-w-0">
        <Link href={`/bookings/${race.bookingId}`} className="font-semibold text-slate-950 hover:underline">
          {race.name}
        </Link>
        <p className="text-sm text-slate-600">
          {formatRaceDay(race.raceDate)} · {race.stage}
          {race.requests ? ` · ${race.requests} update${race.requests === 1 ? "" : "s"}` : ""}
        </p>
        <p className={`text-sm ${state.open ? "text-emerald-700" : "text-slate-500"}`}>{state.label}</p>
      </div>
      {switchable ? (
        <form action={setRacePausedAction}>
          <input type="hidden" name="occurrence_id" value={race.occurrenceId} />
          <input type="hidden" name="paused" value={race.paused ? "false" : "true"} />
          <PendingSubmitButton className={BUTTON} pendingLabel="Saving…">
            {race.paused ? "Turn back on" : "Pause"}
          </PendingSubmitButton>
        </form>
      ) : null}
    </li>
  );
}

const EMPTY: Record<Exclude<UpdateTab, "races">, string> = {
  needs_you: "Nothing needs you. Fixes that don't touch an award are applied automatically.",
  by_hand: "Nothing to enter by hand.",
  waiting: "No runner requests are waiting on an email confirmation.",
  history: "No updates yet.",
};

export default async function ResultsUpdatesPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string; notice?: string }>;
}) {
  await requireAdminConsole();
  const params = await searchParams;
  const tab = parseUpdateTab(params.show);
  const notice = typeof params.notice === "string" ? params.notice.slice(0, 300) : "";
  const pool = getPool();
  const [unsentEmails, counts, requests, races] = await Promise.all([
    countUnsentEmails(pool),
    countUpdatesByTab(pool),
    tab === "races" ? Promise.resolve([] as UpdateRequestRow[]) : listUpdateRequests(pool, tab),
    tab === "races" ? listUpdateRaces(pool) : Promise.resolve([] as UpdateRaceRow[]),
  ]);
  const messages = await listUpdateMessages(
    pool,
    requests.map((request) => request.id),
  );

  const options = (["needs_you", "by_hand", "waiting", "history", "races"] as const).map((value) => ({
    value,
    label: value === "races" || value === "history" ? updateTabLabels[value] : `${updateTabLabels[value]} (${counts[value]})`,
    href: tabHref(value),
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Results updates"
        description="Fixes sent by crews and runners. Anything that could change an award waits here for your OK."
        actions={
          <a href={crewUpdateUrl()} className={BUTTON}>
            Open the crew form
          </a>
        }
      />
      <FilterChipNav options={options} value={tab} ariaLabel="Show updates" />
      {notice ? (
        <p role="status" className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-900">
          {notice}
        </p>
      ) : null}

      {unsentEmails ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          {unsentEmails} email{unsentEmails === 1 ? "" : "s"} from the last week did not send. The website keeps retrying for two hours. Open History and
          look for the red &ldquo;Did not send&rdquo; tag to see which.
        </p>
      ) : null}
      {tab === "history" && requests.length >= HISTORY_LIMIT ? (
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
          Showing the latest {HISTORY_LIMIT.toLocaleString("en-US")} updates. Older ones are still saved but are not listed here.
        </p>
      ) : null}

      {tab === "races" ? (
        <section className="space-y-3">
          <p className="text-sm text-slate-600">
            Every booking in the CRM is listed here by itself, from 3 days before race day until 30 days after. Nothing to set up.
            Award categories are read from the posted results; before results are posted, the booking&apos;s scoring setup is used.
          </p>
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <p className="text-sm font-semibold text-slate-950">Runner link (the same for every race)</p>
            <p className="mt-1 break-all text-[15px]">
              <a href={runnerUpdateUrl()} className="font-medium text-brand-700 hover:underline">
                {runnerUpdateUrl()}
              </a>
            </p>
            <p className="mt-2 text-sm text-slate-600">
              Put this one link on any results page. It works out which race the runner came from. When the results site
              doesn&apos;t pass that along, the runner gets a short form that comes straight to you. Races are never listed
              publicly.
            </p>
          </div>
          {races.length === 0 ? (
            <p className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-500">
              No bookings are in their update window right now.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
              {races.map((race) => (
                <RaceRow key={race.occurrenceId} race={race} />
              ))}
            </ul>
          )}
        </section>
      ) : requests.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-500">{EMPTY[tab]}</p>
      ) : tab === "history" ? (
        <HistoryByRace requests={requests} messages={messages} />
      ) : (
        <div className="space-y-4">
          {requests.map((request) => (
            <RequestCard key={request.id} request={request} tab={tab} messages={messages.get(request.id) ?? []} />
          ))}
        </div>
      )}
    </div>
  );
}
