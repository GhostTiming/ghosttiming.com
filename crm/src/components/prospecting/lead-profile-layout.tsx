import type { ReactNode } from "react";

/**
 * Lead page layout. Desktop: the working area (log, email, timeline) on the
 * left and the lead's facts (contact, next step, race) in a sidebar.
 * Phone: the facts come first, then the work.
 */
export function LeadProfileLayout({
  header,
  contacts,
  glance,
  race,
  log,
  email,
  timeline,
  footer,
}: {
  header: ReactNode;
  contacts: ReactNode;
  glance: ReactNode;
  race: ReactNode;
  log: ReactNode;
  email: ReactNode;
  timeline: ReactNode;
  footer: ReactNode;
}) {
  return (
    <div className="space-y-5">
      {header}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <aside className="min-w-0 space-y-5 lg:col-start-2 lg:row-start-1">
          {contacts}
          {glance}
          {race}
          <details className="group rounded-xl border border-slate-200 bg-white px-4 py-3">
            <summary className="cursor-pointer list-none text-sm font-semibold text-slate-600 hover:text-slate-900">
              Archive or delete
            </summary>
            <div className="mt-3">{footer}</div>
          </details>
        </aside>
        <div className="min-w-0 space-y-5 lg:col-start-1 lg:row-start-1">
          {log}
          {email}
          {timeline}
        </div>
      </div>
    </div>
  );
}
