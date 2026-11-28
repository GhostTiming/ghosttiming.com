"use client";

import { ChevronDown } from "lucide-react";
import { useLayoutEffect, useRef, type ReactNode } from "react";

const STORAGE_PREFIX = "crm:collapsible:";

function readStoredOpen(key: string | undefined): boolean | null {
  if (!key) return null;
  try {
    const value = window.localStorage.getItem(STORAGE_PREFIX + key);
    return value === "1" ? true : value === "0" ? false : null;
  } catch {
    return null;
  }
}

function writeStoredOpen(key: string | undefined, open: boolean) {
  if (!key) return;
  try {
    window.localStorage.setItem(STORAGE_PREFIX + key, open ? "1" : "0");
  } catch {
    // Storage can be unavailable (private mode); the card still works.
  }
}

/**
 * A card that opens and closes. Pass `storageKey` to remember the open/closed
 * choice in this browser, so a section you collapse stays collapsed next visit.
 */
export function CollapsibleCard({
  title,
  icon,
  children,
  defaultOpen = true,
  nested = false,
  meta,
  id,
  storageKey,
}: {
  title: string;
  icon?: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  nested?: boolean;
  meta?: ReactNode;
  id?: string;
  storageKey?: string;
}) {
  const detailsRef = useRef<HTMLDetailsElement>(null);

  useLayoutEffect(() => {
    const details = detailsRef.current;
    if (!details) return;
    details.open = readStoredOpen(storageKey) ?? defaultOpen;
  }, [defaultOpen, storageKey]);

  const heading = (
    <>
      {icon}
      {title}
      {meta ? (
        <span className="ml-1 truncate font-medium text-slate-500">{meta}</span>
      ) : null}
    </>
  );

  return (
    <section
      id={id}
      className={`scroll-mt-32 ${
        nested
          ? "rounded-xl border border-slate-200 bg-white"
          : "rounded-xl border border-slate-200 bg-white shadow-sm"
      }`}
    >
      <details
        ref={detailsRef}
        className={nested ? "group/nested" : "group/card"}
        onToggle={(event) => writeStoredOpen(storageKey, event.currentTarget.open)}
      >
        <summary
          className={`flex cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden ${
            nested ? "px-4 py-3" : "px-5 py-4"
          }`}
        >
          {nested ? (
            <h3 className="flex min-w-0 flex-1 items-center gap-2 text-sm font-bold text-slate-950">
              {heading}
            </h3>
          ) : (
            <h2 className="flex min-w-0 flex-1 items-center gap-2 text-lg font-bold text-slate-950">
              {heading}
            </h2>
          )}
          <ChevronDown
            aria-hidden
            className={`size-5 shrink-0 text-slate-400 transition ${
              nested ? "group-open/nested:rotate-180" : "group-open/card:rotate-180"
            }`}
          />
        </summary>
        <div
          className={`border-t border-slate-100 ${nested ? "px-4 py-4" : "px-5 py-4"}`}
        >
          {children}
        </div>
      </details>
    </section>
  );
}
