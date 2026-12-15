import { Mail, Phone } from "lucide-react";
import { saveInquiryNotesAction, updateInquiryStatusAction } from "@/app/inquiry-actions";
import { FilterChipNav } from "@/components/filter-chip-nav";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { WebsiteTabs } from "@/components/website/website-ui";
import { PendingSubmitButton } from "@/components/pending-submit-button";
import { getPool } from "@/db";
import { requireAdminConsole } from "@/lib/auth/server";
import {
  countInquiriesByStatus,
  formatInquiryDetail,
  inquiryDetailLabels,
  inquiryNeedLabels,
  inquiryRoutingLabels,
  inquiryStatusLabels,
  listInquiries,
  parseInquiryFilter,
  type InquiryRow,
  type InquiryStatus,
} from "@/lib/crm/inquiries";

export const metadata = { title: "Website inquiries" };

const RECEIVED = new Intl.DateTimeFormat("en-US", {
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

function formatReceived(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : RECEIVED.format(date);
}

function formatRaceDay(value: string | null) {
  if (!value) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.valueOf()) ? value : RACE_DAY.format(date);
}

const ROUTING_BADGE: Record<string, string> = {
  run_4_a_cause: "bg-brand-50 text-brand-800",
  ghost_timing: "bg-signal-50 text-signal-700",
  review: "bg-amber-50 text-amber-800",
};

const STATUS_BADGE: Record<InquiryStatus, string> = {
  new: "bg-emerald-50 text-emerald-800",
  replied: "bg-slate-100 text-slate-700",
  closed: "bg-slate-100 text-slate-500",
  spam: "bg-red-50 text-red-700",
};

const BUTTON = "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-50";

function replyHref(inquiry: InquiryRow) {
  const need = inquiryNeedLabels[inquiry.need]?.toLowerCase() ?? "inquiry";
  const subject = inquiry.eventName ? `Re: ${inquiry.eventName}` : `Re: your ${need} inquiry`;
  return `mailto:${inquiry.email}?subject=${encodeURIComponent(subject)}`;
}

function StatusButton({ id, status, label }: { id: string; status: InquiryStatus; label: string }) {
  return (
    <form action={updateInquiryStatusAction}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <PendingSubmitButton className={BUTTON} pendingLabel="Saving…">
        {label}
      </PendingSubmitButton>
    </form>
  );
}

function InquiryCard({ inquiry }: { inquiry: InquiryRow }) {
  const details = Object.entries(inquiry.details ?? {})
    .map(([key, value]) => [inquiryDetailLabels[key] ?? key, formatInquiryDetail(value)] as const)
    .filter(([, value]) => value);
  const raceLine = [inquiry.eventName, formatRaceDay(inquiry.eventDate), inquiry.location].filter(Boolean);

  return (
    <article id={`inquiry-${inquiry.id}`} className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-slate-950">{inquiry.name}</h2>
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_BADGE[inquiry.status]}`}>
              {inquiryStatusLabels[inquiry.status]}
            </span>
          </div>
          {inquiry.organization ? <p className="text-sm text-slate-600">{inquiry.organization}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">
            {inquiryNeedLabels[inquiry.need] ?? inquiry.need}
          </span>
          <span className={`rounded-full px-2 py-0.5 ${ROUTING_BADGE[inquiry.routing] ?? ROUTING_BADGE.review}`}>
            {inquiryRoutingLabels[inquiry.routing] ?? inquiry.routing}
          </span>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <a href={replyHref(inquiry)} className="inline-flex items-center gap-1.5 font-medium text-brand-700 hover:underline">
          <Mail aria-hidden className="size-4" />
          {inquiry.email}
        </a>
        {inquiry.phone ? (
          <a href={`tel:${inquiry.phone}`} className="inline-flex items-center gap-1.5 font-medium text-brand-700 hover:underline">
            <Phone aria-hidden className="size-4" />
            {inquiry.phone}
          </a>
        ) : null}
        <span className="text-slate-500">Received {formatReceived(inquiry.createdAt)}</span>
        {inquiry.sessionId ? (
          <Link href={`/website/visits?visit=${inquiry.sessionId}`} className="font-medium text-brand-700 hover:underline">
            See their visit
          </Link>
        ) : null}
      </div>

      {raceLine.length || details.length ? (
        <dl className="mt-4 grid gap-x-6 gap-y-2 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-2">
          {raceLine.length ? (
            <div className="sm:col-span-2">
              <dt className="text-xs text-slate-500">Race</dt>
              <dd className="font-medium text-slate-900">{raceLine.join(" · ")}</dd>
            </div>
          ) : null}
          {details.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-slate-500">{label}</dt>
              <dd className="break-words text-slate-900">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {inquiry.message ? (
        <p className="mt-4 whitespace-pre-line text-[15px] text-slate-800">{inquiry.message}</p>
      ) : null}

      <form action={saveInquiryNotesAction} className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-start">
        <input type="hidden" name="id" value={inquiry.id} />
        <label className="min-w-0 flex-1">
          <span className="sr-only">Notes</span>
          <textarea
            name="notes"
            rows={1}
            defaultValue={inquiry.notes ?? ""}
            placeholder="Notes for yourself"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </label>
        <PendingSubmitButton className={BUTTON} pendingLabel="Saving…">
          Save note
        </PendingSubmitButton>
      </form>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
        <a href={replyHref(inquiry)} className="rounded-lg bg-slate-950 px-3 py-1.5 text-sm font-semibold text-white hover:bg-slate-800">
          Reply
        </a>
        {inquiry.status === "new" ? (
          <>
            <StatusButton id={inquiry.id} status="replied" label="Mark replied" />
            <StatusButton id={inquiry.id} status="closed" label="Close" />
            <StatusButton id={inquiry.id} status="spam" label="Spam" />
          </>
        ) : (
          <>
            <StatusButton id={inquiry.id} status="new" label="Move back to new" />
            {inquiry.status !== "closed" ? <StatusButton id={inquiry.id} status="closed" label="Close" /> : null}
          </>
        )}
        <span className="ml-auto text-xs text-slate-500">
          {inquiry.handledAt
            ? `${inquiryStatusLabels[inquiry.status]} ${formatReceived(inquiry.handledAt)}${inquiry.handledByName ? ` by ${inquiry.handledByName}` : ""}`
            : inquiry.emailNotifiedAt
              ? "Email alert sent"
              : "No email alert went out"}
        </span>
      </div>
    </article>
  );
}

export default async function InquiriesPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string }>;
}) {
  await requireAdminConsole();
  const params = await searchParams;
  const filter = parseInquiryFilter(params.show);
  const pool = getPool();
  const [inquiries, counts] = await Promise.all([listInquiries(pool, filter), countInquiriesByStatus(pool)]);
  const total = counts.new + counts.replied + counts.closed + counts.spam;

  const options = [
    { value: "open", label: `New (${counts.new})`, href: "/website/inquiries" },
    { value: "replied", label: `Replied (${counts.replied})`, href: "/website/inquiries?show=replied" },
    { value: "closed", label: `Closed (${counts.closed})`, href: "/website/inquiries?show=closed" },
    { value: "spam", label: `Spam (${counts.spam})`, href: "/website/inquiries?show=spam" },
    { value: "all", label: `All (${total})`, href: "/website/inquiries?show=all" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Website" description="Everything sent from the contact form on ghosttiming.com." />
      <WebsiteTabs active="/website/inquiries" newInquiries={counts.new} />
      <FilterChipNav options={options} value={filter} ariaLabel="Show inquiries" />
      {inquiries.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-500">
          {filter === "open" ? "No new inquiries. You're all caught up." : "Nothing here."}
        </p>
      ) : (
        <div className="space-y-4">
          {inquiries.map((inquiry) => (
            <InquiryCard key={inquiry.id} inquiry={inquiry} />
          ))}
        </div>
      )}
    </div>
  );
}
