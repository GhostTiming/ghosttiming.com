"use client";

import { Check, ChevronDown } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * One numbered step of the booking setup flow. Open on first load when it
 * still needs work; finished steps collapse to their one-line summary.
 * Jumping to `#id` (from the checklist) opens it.
 */
export function SetupStep({
  id,
  step,
  title,
  done,
  summary,
  defaultOpen,
  children,
}: {
  id: string;
  step: number;
  title: string;
  done: boolean;
  summary: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const initialOpen = useRef(defaultOpen ?? !done);

  useEffect(() => {
    const details = ref.current;
    if (!details) return;
    details.open = initialOpen.current || window.location.hash === `#${id}`;
    const onHash = () => {
      if (window.location.hash === `#${id}` && ref.current) ref.current.open = true;
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [id]);

  return (
    <section id={id} className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white shadow-sm">
      <details ref={ref} className="group/step">
        <summary className="flex cursor-pointer list-none items-center gap-4 px-5 py-4 [&::-webkit-details-marker]:hidden">
          <span
            aria-hidden
            className={`grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold ${
              done
                ? "bg-emerald-100 text-emerald-700"
                : "border-2 border-slate-300 text-slate-500"
            }`}
          >
            {done ? <Check className="size-4" strokeWidth={3} /> : step}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-base font-bold text-slate-950">{title}</span>
            <span className="block truncate text-sm text-slate-500">{summary}</span>
          </span>
          <span className="sr-only">{done ? "Done" : "Needs attention"}</span>
          <ChevronDown
            aria-hidden
            className="size-5 shrink-0 text-slate-400 transition group-open/step:rotate-180"
          />
        </summary>
        <div className="border-t border-slate-100 px-5 py-5">{children}</div>
      </details>
    </section>
  );
}
