import { ArrowLeft, ArrowRight, CheckCircle2, ChevronRight, Circle, Trash2 } from "lucide-react";
import Link from "next/link";
import { updateTaskStatusAction } from "@/app/actions";
import { bulkUpdateTasksAction } from "@/app/bulk-actions";
import { removeTaskAction } from "@/app/task-actions";
import { DatasetBulkBar, DatasetBulkRoot, DatasetCheckbox, DatasetHeaderCheckbox } from "@/components/dataset-bulk";
import { TaskCalendarSyncControl } from "@/components/google/task-calendar-sync-control";
import { effectiveAccessUserId } from "@/lib/auth/access";
import { requireTasksAccess } from "@/lib/auth/server";
import { taskBulkFields } from "@/lib/crm/bulk-fields";
import { formatTaskHeadline, taskRecordHref } from "@/lib/crm/domain";
import { ui } from "@/lib/ui";
import { PageHeader } from "@/components/page-header";
import { filePastProspectsWithPool, listTasks, type TaskListRow } from "@/lib/crm/queries";

export const metadata = { title: "Tasks" };

const PAGE_SIZE = 10;
const TASK_MODULES = ["overdue", "today", "upcoming", "completed"] as const;
type TaskModule = (typeof TASK_MODULES)[number];
type TaskSearchParams = Partial<Record<TaskModule, string | string[]>>;

function startOfToday() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function pageFor(total: number, value: string | string[] | undefined) {
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const requested = Number(first(value) ?? 1);
  if (!Number.isFinite(requested) || requested < 1) return 1;
  return Math.min(lastPage, Math.floor(requested));
}

function sectionHref(
  pages: Record<TaskModule, number>,
  key: TaskModule,
  page: number,
) {
  const query = new URLSearchParams();
  for (const sectionKey of TASK_MODULES) {
    const value = sectionKey === key ? page : pages[sectionKey];
    if (value > 1) query.set(sectionKey, String(value));
  }
  const qs = query.toString();
  return qs ? `/tasks?${qs}` : "/tasks";
}

function dueLabel(value: string, module: TaskModule) {
  const due = new Date(value);
  const time = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }).format(due);
  const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" }).format(due);
  const showTime = time !== "12:00 AM";
  if (module === "today") return showTime ? `Today, ${time}` : "Today";
  if (module === "overdue") {
    const days = Math.max(1, Math.floor((startOfToday().getTime() - due.getTime()) / 86_400_000) + 1);
    return `${date}, ${days} ${days === 1 ? "day" : "days"} overdue`;
  }
  return showTime ? `${date}, ${time}` : date;
}

function TaskSection({
  title,
  module,
  tasks,
  page,
  pages,
  currentUserName,
}: {
  title: string;
  module: TaskModule;
  tasks: TaskListRow[];
  page: number;
  pages: Record<TaskModule, number>;
  currentUserName: string;
}) {
  const lastPage = Math.max(1, Math.ceil(tasks.length / PAGE_SIZE));
  const start = (page - 1) * PAGE_SIZE;
  const visible = tasks.slice(start, start + PAGE_SIZE);
  const end = start + visible.length;
  const tone =
    module === "overdue" ? "text-red-700" : module === "today" ? "text-signal-700" : "text-slate-500";

  return (
    <section aria-labelledby={`tasks-${module}`}>
      <div className="mb-2 flex items-center gap-3 px-1">
        <DatasetHeaderCheckbox ids={visible.map((task) => task.id)} />
        <h2 id={`tasks-${module}`} className="font-display text-xl font-semibold text-slate-900">
          {title}
        </h2>
        <span className={`font-display text-xl font-semibold ${tone}`}>{tasks.length}</span>
      </div>
      <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
        {visible.map((task) => (
          <article key={task.id} className="group flex items-start gap-3 px-4 py-3">
            <div className="pt-1">
              <DatasetCheckbox id={task.id} />
            </div>
            {task.status === "open" ? (
              <form action={updateTaskStatusAction} className="pt-0.5">
                <input type="hidden" name="taskId" value={task.id} />
                <input type="hidden" name="status" value="complete" />
                <button
                  title="Mark complete"
                  className="rounded-full text-slate-300 hover:text-emerald-600"
                >
                  <Circle aria-hidden className="size-5" />
                  <span className="sr-only">Mark complete</span>
                </button>
              </form>
            ) : (
              <CheckCircle2 aria-hidden className="mt-0.5 size-5 shrink-0 text-emerald-600" />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <Link
                  href={taskRecordHref(task)}
                  className={`line-clamp-2 font-semibold hover:text-brand-700 ${task.status === "open" ? "text-slate-900" : "text-slate-500 line-through decoration-slate-300"}`}
                >
                  {formatTaskHeadline(task.title, task.notes)}
                </Link>
                <TaskCalendarSyncControl taskId={task.id} syncStatus={task.calendar_sync_status} />
              </div>
              <p className="mt-0.5 text-sm text-slate-500">
                <span className={module === "overdue" ? "font-medium text-red-700" : undefined}>
                  {task.status === "open" ? dueLabel(task.due_at, module) : `${task.status === "complete" ? "Completed" : "Canceled"}`}
                </span>
                {task.race_name ? <>, {task.race_name}</> : null}
                {task.assignee_name && task.assignee_name !== currentUserName ? <>, {task.assignee_name}</> : null}
              </p>
            </div>
            {task.status === "open" ? (
              <form action={removeTaskAction} className="opacity-60 group-hover:opacity-100">
                <input type="hidden" name="taskId" value={task.id} />
                <button type="submit" title="Delete task" className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600">
                  <Trash2 aria-hidden className="size-4" />
                  <span className="sr-only">Delete task</span>
                </button>
              </form>
            ) : null}
          </article>
        ))}
      </div>
      {tasks.length > PAGE_SIZE ? (
        <div className="mt-2 flex items-center justify-between px-1 text-sm">
          <p className="text-slate-500">
            {start + 1} to {end} of {tasks.length}
          </p>
          <div className="flex gap-2">
            <Link
              href={sectionHref(pages, module, page - 1)}
              aria-disabled={page <= 1}
              className={`${ui.buttonSecondary} aria-disabled:pointer-events-none aria-disabled:opacity-40`}
            >
              <ArrowLeft aria-hidden className="size-4" />
              Previous
            </Link>
            <Link
              href={sectionHref(pages, module, page + 1)}
              aria-disabled={page >= lastPage}
              className={`${ui.buttonSecondary} aria-disabled:pointer-events-none aria-disabled:opacity-40`}
            >
              Next
              <ArrowRight aria-hidden className="size-4" />
            </Link>
          </div>
        </div>
      ) : null}
    </section>
  );
}
export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<TaskSearchParams>;
}) {
  const access = await requireTasksAccess();
  await filePastProspectsWithPool();
  const params = await searchParams;
  const tasks = await listTasks({
    userId: effectiveAccessUserId(access),
    showAll: access.isSuperAdmin,
    organizationIds: access.isSuperAdmin ? null : access.assignedOrgIds,
  });
  const today = startOfToday();
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  const sections: { key: TaskModule; title: string; tasks: TaskListRow[] }[] = [
    {
      key: "overdue",
      title: "Overdue",
      tasks: tasks.filter(
        (task) => task.status === "open" && new Date(task.due_at) < today,
      ),
    },
    {
      key: "today",
      title: "Today",
      tasks: tasks.filter((task) => {
        const due = new Date(task.due_at);
        return task.status === "open" && due >= today && due < tomorrow;
      }),
    },
    {
      key: "upcoming",
      title: "Upcoming",
      tasks: tasks.filter(
        (task) => task.status === "open" && new Date(task.due_at) >= tomorrow,
      ),
    },
    {
      key: "completed",
      title: "Completed / Canceled",
      tasks: tasks.filter((task) => task.status !== "open"),
    },
  ];

  const pages = Object.fromEntries(
    sections.map((section) => [
      section.key,
      pageFor(section.tasks.length, params[section.key]),
    ]),
  ) as Record<TaskModule, number>;

  const open = sections.filter((section) => section.key !== "completed");
  const done = sections.find((section) => section.key === "completed")!;
  const openCount = open.reduce((sum, section) => sum + section.tasks.length, 0);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title="Tasks"
        description={
          openCount
            ? `${openCount} open ${openCount === 1 ? "task" : "tasks"}${access.isSuperAdmin ? " across the team" : ""}`
            : "You're all caught up."
        }
      />
      <DatasetBulkRoot>
      <div className="space-y-6">
      <DatasetBulkBar
        noun="tasks"
        fields={taskBulkFields}
        updateAction={bulkUpdateTasksAction}
      />
      {open
        .filter((section) => section.tasks.length > 0)
        .map((section) => (
          <TaskSection
            key={section.key}
            title={section.title}
            module={section.key}
            tasks={section.tasks}
            page={pages[section.key]}
            pages={pages}
            currentUserName={access.user.name}
          />
        ))}
      {openCount === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
          <CheckCircle2 aria-hidden className="mx-auto size-8 text-emerald-600" />
          <p className="mt-2 font-semibold text-slate-900">Nothing due</p>
          <p className="text-sm text-slate-500">New tasks from bookings and leads will show up here.</p>
        </div>
      ) : null}
      {done.tasks.length ? (
        <details className="group" open={Boolean(params.completed)}>
          <summary className="flex cursor-pointer list-none items-center gap-2 px-1 text-sm font-semibold text-slate-600 hover:text-slate-900">
            <ChevronRight aria-hidden className="size-4 transition-transform group-open:rotate-90" />
            Completed and canceled ({done.tasks.length})
          </summary>
          <div className="mt-3">
            <TaskSection
              title="Done"
              module="completed"
              tasks={done.tasks}
              page={pages.completed}
              pages={pages}
              currentUserName={access.user.name}
            />
          </div>
        </details>
      ) : null}
      </div>
      </DatasetBulkRoot>
    </div>
  );
}