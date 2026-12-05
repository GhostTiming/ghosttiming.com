"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { CrewIndexEvent } from "@/lib/crew-auth";
import { LiveBoard } from "@/components/crew/LiveBoard";

const LIST_POLL_MS = 10_000;

/**
 * Signed-in overview: every event that is online right now, each with the
 * no-login crew link to text out, and the live board for the one selected.
 */
export function CrewLiveView() {
  const router = useRouter();
  const [events, setEvents] = useState<CrewIndexEvent[]>([]);
  const [selectedCode, setSelectedCode] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function tick() {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/crew/live/index", {
          credentials: "include",
          cache: "no-store",
        });
        if (res.status === 401) {
          router.replace("/crew/live/login");
          return;
        }
        if (!res.ok) throw new Error("Could not load active events.");
        const index = (await res.json()) as { events?: CrewIndexEvent[] };
        const next = Array.isArray(index.events) ? index.events : [];
        if (cancelled) return;
        setEvents(next);
        setSelectedCode((current) =>
          current && next.some((ev) => ev.code === current)
            ? current
            : (next[0]?.code ?? ""),
        );
        setError("");
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Live feed unavailable.");
        }
      }
    }
    void tick();
    const id = window.setInterval(() => void tick(), LIST_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [router]);

  async function logout() {
    await fetch("/api/crew/live/logout", { method: "POST", credentials: "include" });
    router.replace("/crew/live/login");
  }

  async function copyLink(code: string) {
    const url = `${window.location.origin}/live/${code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(code);
      window.setTimeout(() => setCopied(""), 2500);
    } catch {
      window.prompt("Copy this crew link", url);
    }
  }

  return (
    <div className="min-h-screen">
      <div className="mx-auto w-full max-w-5xl px-3 pt-4 sm:px-5">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted">
            Events online now. Each has its own crew link that opens without a password.
          </p>
          <button
            type="button"
            onClick={() => void logout()}
            className="shrink-0 rounded-md border border-border px-3 py-2 text-sm text-muted hover:text-foreground"
          >
            Sign out
          </button>
        </div>
        {error ? <p className="mt-2 text-sm text-red-400">{error}</p> : null}
        {events.length === 0 ? (
          <p className="mt-3 rounded-xl border border-border bg-card p-5 text-muted">
            No events are online. Turn on “Push this online” in Ghost Streamer.
          </p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2">
            {events.map((ev) => (
              <li
                key={ev.event_id}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card px-3 py-2 ${
                  ev.code === selectedCode ? "border-sky-500" : "border-border"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedCode(ev.code)}
                  className="min-w-0 flex-1 truncate text-left text-base font-medium"
                >
                  {ev.event_name}
                  {ev.status === "ended" ? (
                    <span className="ml-2 text-sm font-normal text-muted">ended</span>
                  ) : null}
                </button>
                <button
                  type="button"
                  onClick={() => void copyLink(ev.code)}
                  className="shrink-0 rounded-md bg-accent px-3 py-2 text-sm font-medium text-white"
                >
                  {copied === ev.code ? "Copied" : "Copy crew link"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {selectedCode ? <LiveBoard key={selectedCode} code={selectedCode} /> : null}
    </div>
  );
}
