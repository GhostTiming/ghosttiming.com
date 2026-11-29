"use client";

import { Ban, Building2, CalendarDays, ChevronDown, Contact } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

export function HeaderMoreNav({
  canAccessOperations,
  canAccessProspecting,
}: {
  canAccessOperations: boolean;
  canAccessProspecting: boolean;
}) {
  const pathname = usePathname();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const items = [
    canAccessOperations
      ? {
          href: "/organizations",
          label: "Organizations",
          icon: Building2,
        }
      : null,
    canAccessOperations || canAccessProspecting
      ? {
          href: "/contacts",
          label: "Contacts",
          icon: Contact,
        }
      : null,
    canAccessProspecting
      ? {
          href: "/prospecting/blacklist",
          label: "Email blacklist",
          icon: Ban,
        }
      : null,
    canAccessOperations
      ? {
          href: "/events",
          label: "Events",
          icon: CalendarDays,
        }
      : null,
  ].filter((item): item is NonNullable<typeof item> => Boolean(item));
  const active = items.some((item) => pathname.startsWith(item.href));

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, []);

  if (!items.length) return null;

  return (
    <div ref={rootRef} className="relative flex">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((current) => !current)}
        className={`relative flex h-full items-center gap-1 px-3 text-[15px] font-medium transition-colors ${
          active ? "text-white" : "text-slate-400 hover:text-white"
        }`}
      >
        More
        <ChevronDown aria-hidden className="size-4" />
        {active ? (
          <span aria-hidden className="absolute inset-x-3 bottom-0 h-[3px] rounded-t-sm bg-signal-500" />
        ) : null}
      </button>
      {open ? (
        <div
          role="menu"
          className="absolute left-0 top-full z-50 mt-1 min-w-52 rounded-xl border border-slate-200 bg-white py-1 text-slate-900 shadow-lg"
        >
          {items.map((item) => {
            const Icon = item.icon;
            const isActive = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                role="menuitem"
                onClick={() => setOpen(false)}
                className={`flex items-center gap-2 px-3 py-2 text-sm hover:bg-slate-50 ${
                  isActive ? "font-semibold text-brand-800" : "text-slate-800"
                }`}
              >
                <Icon aria-hidden className="size-4" />
                {item.label}
              </Link>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
