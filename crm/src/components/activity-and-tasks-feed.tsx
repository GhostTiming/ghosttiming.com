"use client";

import { ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";

const filters = [
  { key: "both", label: "Both" },
  { key: "tasks", label: "Tasks" },
  { key: "activities", label: "Activities" },
] as const;

type FeedFilter = (typeof filters)[number]["key"];

function countLabel(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

export function ActivityAndTasksFeed({
  taskCount,
  activityCount,
  addTask,
  children,
  collapsible = false,
}: {
  taskCount: number;
  activityCount: number;
  addTask?: ReactNode;
  children: ReactNode;
  /** Start closed behind a header that shows the counts. */
  collapsible?: boolean;
}) {
  const [filter, setFilter] = useState<FeedFilter>("both");
  const [open, setOpen] = useState(!collapsible);
  const empty =
    filter === "tasks"
      ? taskCount === 0
      : filter === "activities"
        ? activityCount === 0
        : taskCount === 0 && activityCount === 0;
  const counts = `${countLabel(taskCount, "task", "tasks")} · ${countLabel(activityCount, "activity", "activities")}`;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {collapsible ? (
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            className="flex min-w-0 flex-1 items-center gap-2 text-left"
          >
            <span className="min-w-0">
              <span className="block text-lg font-bold">Activity and tasks</span>
              <span className="block text-sm text-slate-500">{counts}</span>
            </span>
            <ChevronDown
              aria-hidden
              className={`ml-auto size-5 shrink-0 text-slate-400 transition sm:ml-2 ${open ? "rotate-180" : ""}`}
            />
          </button>
        ) : (
          <h2 className="text-lg font-bold">Activity and tasks</h2>
        )}
        {open ? (
          <div
            role="tablist"
            aria-label="Filter activity and tasks"
            className="flex rounded-lg bg-slate-100 p-1"
          >
            {filters.map((item) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={filter === item.key}
                onClick={() => setFilter(item.key)}
                className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                  filter === item.key
                    ? "bg-white text-slate-950 shadow-sm"
                    : "text-slate-600 hover:text-slate-950"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {open ? (
        <>
          <div
            className={`mt-4 space-y-4 ${
              filter === "tasks"
                ? "[&_[data-feed-kind=activity]]:hidden"
                : filter === "activities"
                  ? "[&_[data-feed-kind=task]]:hidden"
                  : ""
            }`}
          >
            {children}
            {empty ? (
              <p className="text-sm text-slate-500">
                {filter === "tasks"
                  ? "No tasks yet."
                  : filter === "activities"
                    ? "No activity yet."
                    : "No activity or tasks yet."}
              </p>
            ) : null}
          </div>
          {filter !== "activities" && addTask ? (
            <div className="mt-4">{addTask}</div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
