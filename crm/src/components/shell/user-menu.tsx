"use client";

import { LogOut, Settings, Shield } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { signOutAction } from "@/app/actions";

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

/** Account menu: who you are, settings, admin and sign out in one place. */
export function UserMenu({
  name,
  role,
  canAccessAdminConsole,
}: {
  name: string;
  role: string;
  canAccessAdminConsole: boolean;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu for ${name}`}
        onClick={() => setOpen((value) => !value)}
        className="flex size-9 items-center justify-center rounded-full bg-slate-700 font-display text-[15px] font-semibold text-white ring-1 ring-white/10 hover:bg-slate-600"
      >
        {initials(name)}
      </button>
      {open ? (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-2 w-60 overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-lg"
        >
          <div className="border-b border-slate-100 px-4 py-3">
            <p className="truncate font-semibold">{name}</p>
            <p className="text-sm capitalize text-slate-500">{role}</p>
          </div>
          <div className="py-1 text-sm">
            <Link
              href="/settings"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 px-4 py-2 hover:bg-slate-50"
            >
              <Settings aria-hidden className="size-4 text-slate-500" />
              Settings
            </Link>
            {canAccessAdminConsole ? (
              <Link
                href="/admin"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2.5 px-4 py-2 hover:bg-slate-50"
              >
                <Shield aria-hidden className="size-4 text-slate-500" />
                Admin
              </Link>
            ) : null}
            <form action={signOutAction}>
              <button
                type="submit"
                role="menuitem"
                className="flex w-full items-center gap-2.5 px-4 py-2 text-left hover:bg-slate-50"
              >
                <LogOut aria-hidden className="size-4 text-slate-500" />
                Sign out
              </button>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
