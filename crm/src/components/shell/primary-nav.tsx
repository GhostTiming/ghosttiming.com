"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export type PrimaryNavItem = { href: string; label: string };

/** Top-bar links. The active page gets white text and a signal-orange start line. */
export function PrimaryNav({ items, children }: { items: PrimaryNavItem[]; children?: ReactNode }) {
  const pathname = usePathname();
  return (
    <nav className="flex h-full items-stretch gap-1" aria-label="Main navigation">
      {items.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`relative flex items-center px-3 text-[15px] font-medium transition-colors ${
              active ? "text-white" : "text-slate-400 hover:text-white"
            }`}
          >
            {item.label}
            {active ? (
              <span aria-hidden className="absolute inset-x-3 bottom-0 h-[3px] rounded-t-sm bg-signal-500" />
            ) : null}
          </Link>
        );
      })}
      {children}
    </nav>
  );
}
