import {
  CalendarClock,
  CheckCircle2,
  ClockAlert,
  Search,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { getPool } from "@/db";
import { BusinessDashboard } from "@/components/dashboard/business-dashboard";
import { getAccessContext } from "@/lib/auth/server";
import {
  resolveDashboardPeriod,
  type DashboardPeriod,
} from "@/lib/crm/dashboard-period";
import { formatTaskHeadline } from "@/lib/crm/domain";

function Metric({
  label,
  value,
  icon,
}: {
  label: string;
  value: number | string;
  icon: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
      <div className="flex items-center justify-between text-slate-500">
        <p className="text-sm font-medium">{label}</p>
        {icon}
      </div>
      <p className="mt-2 text-2xl font-bold text-slate-950 sm:text-3xl">{value}</p>
    </div>
  );
}

function PeriodControls({ period }: { period: DashboardPeriod }) {
  return (
    <form
      method="get"
      className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-[minmax(10rem,1fr)_1fr_1fr_auto] sm:items-end"
    >
      <label className="grid gap-1 text-sm font-medium text-slate-700">
        Dashboard period
        <select
          name="period"
          defaultValue={period.key}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2"
        >
          <option value="year">Current year</option>
          <option value="all">All time</option>
          <option value="custom">Custom range</option>
        </select>
      </label>
      <label className="grid gap-1 text-sm font-medium text-slate-700">
        From
        <input
          type="date"
          name="from"
          defaultValue={period.customStartDefault}
          className="rounded-lg border border-slate-300 px-3 py-2"
        />
      </label>
      <label className="grid gap-1 text-sm font-medium text-slate-700">
        Through
        <input
          type="date"
          name="to"
          defaultValue={period.customEndDefault}
          className="rounded-lg border border-slate-300 px-3 py-2"
        />
      </label>
      <button className="rounded-lg bg-slate-950 px-4 py-2 font-semibold text-white hover:bg-slate-800">
        Apply
      </button>
      <p className="text-sm text-slate-500 sm:col-span-4">
        Showing {period.label}. Dates are used when Custom range is selected.
      </p>
    </form>
  );
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{
    period?: string | string[];
    from?: string | string[];
    to?: string | string[];
    year?: string | string[];
  }>;
}) {
  const access = await getAccessContext();
  const user = access.user;
  const params = await searchParams;
  if (access.canAccessOperations) {
    const yearParam = Number(Array.isArray(params.year) ? params.year[0] : params.year);
    return (
      <BusinessDashboard
        access={access}
        requestedYear={Number.isInteger(yearParam) ? yearParam : null}
      />
    );
  }
  const period = resolveDashboardPeriod(params);
  const periodParameters = [period.startDate, period.endExclusive];
  const prospectMetrics = await getPool().query<{
    active: number;
    untouched: number;
    contacted: number;
    contacting: number;
    scoping: number;
    meetings_set: number;
    converted: number;
    closed_lost: number;
    disqualified: number;
    unqualified: number;
  }>(
    `
      SELECT
        COUNT(*) FILTER (WHERE queue.closed_at IS NULL)::integer AS active,
        COUNT(*) FILTER (
          WHERE queue.closed_at IS NULL AND queue.touch_count = 0
        )::integer AS untouched,
        COUNT(*) FILTER (
          WHERE queue.closed_at IS NULL AND queue.touch_count > 0
        )::integer AS contacted,
        COUNT(*) FILTER (WHERE queue.stage_key = 'cold')::integer AS contacting,
        COUNT(*) FILTER (WHERE queue.stage_key = 'scoping')::integer AS scoping,
        COUNT(*) FILTER (
          WHERE EXISTS (
            SELECT 1 FROM crm.activities activity
            WHERE activity.prospect_id = queue.prospect_id
              AND activity.disposition = 'Meeting Set'
          )
        )::integer AS meetings_set,
        COUNT(*) FILTER (WHERE queue.converted_booking_id IS NOT NULL)::integer
          AS converted,
        COUNT(*) FILTER (WHERE queue.stage_key = 'closed_lost')::integer
          AS closed_lost,
        COUNT(*) FILTER (WHERE queue.stage_key = 'disqualified')::integer
          AS disqualified,
        COUNT(*) FILTER (WHERE queue.stage_key = 'unqualified')::integer
          AS unqualified
      FROM crm.prospect_work_queue queue
      JOIN crm.prospects prospect ON prospect.id = queue.prospect_id
      LEFT JOIN crm.event_occurrences occurrence
        ON occurrence.id = prospect.occurrence_id
      LEFT JOIN catalog.race_listings listing
        ON listing.id = prospect.race_listing_id
      LEFT JOIN catalog.race_editions edition
        ON edition.id = prospect.race_edition_id
      WHERE prospect.archived_at IS NULL
      AND (
        $1::date IS NULL OR
        COALESCE(occurrence.race_date, edition.starts_at, listing.next_start_at) >=
          $1::date::timestamp AT TIME ZONE 'America/New_York'
      )
      AND (
        $2::date IS NULL OR
        COALESCE(occurrence.race_date, edition.starts_at, listing.next_start_at) <
          $2::date::timestamp AT TIME ZONE 'America/New_York'
      )
    `,
    periodParameters,
  );
  const prospect = prospectMetrics.rows[0];

  const [taskMetrics, tasks, pipeline] = await Promise.all([
    getPool().query<{
      overdue: number;
      due_today: number;
      upcoming: number;
    }>(
      `
        SELECT
          COUNT(*) FILTER (WHERE due_at < CURRENT_DATE)::integer AS overdue,
          COUNT(*) FILTER (
            WHERE due_at >= CURRENT_DATE AND due_at < CURRENT_DATE + interval '1 day'
          )::integer AS due_today,
          COUNT(*) FILTER (WHERE due_at >= CURRENT_DATE + interval '1 day')::integer
            AS upcoming
        FROM crm.tasks
        WHERE assigned_user_id = $1::uuid AND status = 'open'
      `,
      [user.id],
    ),
    getPool().query<{
      id: string;
      title: string;
      notes: string | null;
      due_at: string;
      prospect_id: string;
      race_name: string;
    }>(
      `
        SELECT task.id::text, task.title, task.notes, task.due_at::text,
          task.prospect_id::text, COALESCE(event.name, listing.name) AS race_name
        FROM crm.tasks task
        JOIN crm.prospects prospect ON prospect.id = task.prospect_id
        LEFT JOIN catalog.race_listings listing
          ON listing.id = prospect.race_listing_id
        LEFT JOIN crm.events event ON event.id = prospect.event_id
        WHERE task.assigned_user_id = $1::uuid AND task.status = 'open'
          AND prospect.archived_at IS NULL
        ORDER BY task.due_at
        LIMIT 10
      `,
      [user.id],
    ),
    getPool().query<{ stage_name: string; count: number }>(
      `
        SELECT stage.name AS stage_name, COUNT(*)::integer AS count
        FROM crm.prospects prospect
        JOIN crm.pipeline_stages stage ON stage.id = prospect.stage_id
        LEFT JOIN crm.event_occurrences occurrence
          ON occurrence.id = prospect.occurrence_id
        LEFT JOIN catalog.race_listings listing
          ON listing.id = prospect.race_listing_id
        LEFT JOIN catalog.race_editions edition
          ON edition.id = prospect.race_edition_id
        WHERE prospect.closed_at IS NULL
          AND prospect.archived_at IS NULL
          AND (
            $1::date IS NULL OR
            COALESCE(occurrence.race_date, edition.starts_at, listing.next_start_at) >=
              $1::date::timestamp AT TIME ZONE 'America/New_York'
          )
          AND (
            $2::date IS NULL OR
            COALESCE(occurrence.race_date, edition.starts_at, listing.next_start_at) <
              $2::date::timestamp AT TIME ZONE 'America/New_York'
          )
        GROUP BY stage.id
        ORDER BY stage.sort_order
      `,
      periodParameters,
    ),
  ]);
  const taskCounts = taskMetrics.rows[0];

  return (
    <div className="space-y-8">
      <header>
        <p className="text-sm font-semibold uppercase tracking-wider text-cyan-700">
          Welcome back, {user.name.split(" ")[0]}
        </p>
        <h1 className="text-2xl font-bold text-slate-950 sm:text-3xl">Prospecting Dashboard</h1>
        <p className="mt-1 text-slate-600">Your leads and next actions.</p>
      </header>
      <PeriodControls period={period} />
      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Metric label="Untouched leads" value={prospect.untouched} icon={<Search className="size-5" />} />
        <Metric label="Overdue tasks" value={taskCounts.overdue} icon={<ClockAlert className="size-5" />} />
        <Metric label="Due today" value={taskCounts.due_today} icon={<CalendarClock className="size-5" />} />
        <Metric label="Upcoming tasks" value={taskCounts.upcoming} icon={<CheckCircle2 className="size-5" />} />
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
          <h2 className="border-b border-slate-100 px-5 py-4 font-bold">Next tasks</h2>
          <div className="divide-y divide-slate-100">
            {tasks.rows.map((task) => (
              <Link key={task.id} href={`/prospecting/${task.prospect_id}`} className="block px-5 py-4 hover:bg-slate-50">
                <p className="font-semibold">{formatTaskHeadline(task.title, task.notes)}</p>
                <p className="text-sm text-slate-500">{task.race_name}</p>
              </Link>
            ))}
            {!tasks.rows.length ? <p className="p-6 text-sm text-slate-500">No open tasks.</p> : null}
          </div>
        </section>
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-bold">Pipeline</h2>
          <div className="mt-4 space-y-3">
            {pipeline.rows.map((stage) => (
              <div key={stage.stage_name} className="flex items-center justify-between rounded-lg bg-slate-50 px-4 py-3">
                <span>{stage.stage_name}</span><strong>{stage.count}</strong>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
