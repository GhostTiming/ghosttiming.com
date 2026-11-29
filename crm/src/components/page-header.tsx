import type { ReactNode } from "react";

/**
 * The top of every page: a condensed title, at most one plain sentence of
 * context, and the page's actions on the right. No eyebrow labels.
 */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-[2rem] font-semibold leading-tight text-slate-900 sm:text-[2.5rem]">{title}</h1>
        {description ? <p className="mt-0.5 text-[15px] text-slate-600">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}
