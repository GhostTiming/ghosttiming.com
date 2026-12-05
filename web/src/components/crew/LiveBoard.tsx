"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CrewPublicSnapshot } from "@/lib/crew-auth";

type Device = CrewPublicSnapshot["devices"][number];
type Port = Device["ports"][number];
type Level = "ok" | "warn" | "late" | "gun" | "idle";

const POLL_MS = 3000;
const POLL_MS_AFTER_ERROR = 6000;
const QUIET_AFTER_SEC = 150;
const LATE_AFTER_SEC = 300;
const FEED_SLOW_AFTER_SEC = 20;
const FEED_LOST_AFTER_SEC = 60;

const TILE: Record<Level, string> = {
  ok: "bg-emerald-600 text-white",
  warn: "bg-amber-400 text-black",
  late: "bg-red-600 text-white",
  gun: "bg-slate-600 text-white",
  idle: "bg-slate-700 text-slate-200",
};

function clock(totalSeconds: number): string {
  const total = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function isGunPort(port: Port): boolean {
  return port.port === "0";
}

function portLevel(port: Port, elapsed: number | null): Level {
  if (isGunPort(port)) return "gun";
  if (elapsed === null) return "idle";
  if (elapsed < QUIET_AFTER_SEC) return "ok";
  if (elapsed < LATE_AFTER_SEC) return "warn";
  return "late";
}

function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  const width = 120;
  const height = 28;
  const count = Math.max(1, values.length);
  const step = width / count;
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="h-7 w-full text-sky-400"
      role="img"
      aria-label="Reads over the last two minutes"
    >
      {values.map((value, index) => {
        const barHeight = value > 0 ? Math.max(2, (value / max) * height) : 1;
        return (
          <rect
            key={index}
            x={index * step}
            y={height - barHeight}
            width={Math.max(0.5, step - 0.6)}
            height={barHeight}
            fill="currentColor"
            opacity={value > 0 ? 1 : 0.25}
          />
        );
      })}
    </svg>
  );
}

function PortTile({ port, elapsed }: { port: Port; elapsed: number | null }) {
  const level = portLevel(port, elapsed);
  return (
    <div
      className={`flex min-h-[76px] flex-col items-center justify-center rounded-lg px-1 py-2 ${TILE[level]}`}
    >
      <div className="text-[11px] font-semibold uppercase tracking-wide opacity-80">
        {isGunPort(port) ? "Gun" : `Port ${port.port}`}
      </div>
      <div className="text-xl font-bold leading-tight tabular-nums">
        {elapsed === null ? "—" : clock(elapsed)}
      </div>
      <div className="text-[11px] tabular-nums opacity-80">
        {isGunPort(port)
          ? `${port.count.toLocaleString()} press${port.count === 1 ? "" : "es"}`
          : `${port.count.toLocaleString()} reads`}
      </div>
    </div>
  );
}

function DeviceCard({
  device,
  ageSec,
}: {
  device: Device;
  ageSec: number;
}) {
  const ports = device.ports.map((port) => ({
    port,
    elapsed: port.elapsed_sec === null ? null : port.elapsed_sec + ageSec,
  }));
  const levels = ports.map(({ port, elapsed }) => portLevel(port, elapsed));
  const worst: Level = levels.includes("late")
    ? "late"
    : levels.includes("warn")
      ? "warn"
      : "ok";
  const recent = device.sparkline.reduce((sum, value) => sum + value, 0);
  const title = device.point_name || device.label;
  const subtitle = [
    device.point_name && device.label !== device.point_name ? device.label : "",
    device.location,
  ]
    .filter(Boolean)
    .join(" · ");
  const edge =
    worst === "late"
      ? "border-l-red-500"
      : worst === "warn"
        ? "border-l-amber-400"
        : "border-l-emerald-500";
  return (
    <section
      className={`rounded-xl border border-border border-l-4 bg-card p-3 sm:p-4 ${edge}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold leading-tight">{title}</h2>
          <p className="truncate text-sm text-muted">{subtitle || device.mac}</p>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-lg font-semibold leading-tight tabular-nums">
            {device.read_count.toLocaleString()}
          </div>
          <div className="text-xs text-muted">reads</div>
        </div>
      </div>
      <div className="mt-2 flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <Sparkline values={device.sparkline} />
        </div>
        <div className="shrink-0 text-xs text-muted tabular-nums">
          {recent.toLocaleString()} in last 2 min
        </div>
      </div>
      {ports.length === 0 ? (
        <p className="mt-3 text-sm text-muted">No reads on this box yet.</p>
      ) : (
        <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-2">
          {ports.map(({ port, elapsed }) => (
            <PortTile key={port.port} port={port} elapsed={elapsed} />
          ))}
        </div>
      )}
    </section>
  );
}

/**
 * Live board for one event. Polls a small cached feed every few seconds and
 * counts every timer on the phone in between, so the clocks move every second
 * no matter how often data arrives.
 */
export function LiveBoard({ code }: { code: string }) {
  const [snapshot, setSnapshot] = useState<CrewPublicSnapshot | null>(null);
  const [missing, setMissing] = useState(false);
  const [offline, setOffline] = useState(false);
  const [nowSec, setNowSec] = useState(() => Date.now() / 1000);
  const [shared, setShared] = useState("");
  // Smallest gap seen between "server received it" and "this phone got it".
  // It absorbs the difference between the phone's clock and the server's.
  const skewRef = useRef<number | null>(null);
  const lastReceivedRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;

    async function load() {
      let delay = POLL_MS;
      if (document.visibilityState === "visible") {
        try {
          const res = await fetch(`/api/crew/live/feed/${code}`, { cache: "no-store" });
          if (cancelled) return;
          if (res.status === 404) {
            setMissing(true);
            setOffline(false);
          } else if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
          } else {
            const body = (await res.json()) as { snapshot?: CrewPublicSnapshot };
            if (cancelled) return;
            const next = body.snapshot ?? null;
            if (next) {
              const received = next.received_at ?? next.updated_at;
              if (lastReceivedRef.current !== received) {
                lastReceivedRef.current = received;
                const gap = Date.now() / 1000 - received;
                skewRef.current =
                  skewRef.current === null ? gap : Math.min(skewRef.current, gap);
              }
              setSnapshot(next);
              setMissing(false);
            }
            setOffline(false);
          }
        } catch {
          if (cancelled) return;
          setOffline(true);
          delay = POLL_MS_AFTER_ERROR;
        }
      }
      if (!cancelled) timer = window.setTimeout(() => void load(), delay);
    }

    function onVisible() {
      if (document.visibilityState === "visible") {
        window.clearTimeout(timer);
        void load();
      }
    }

    void load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [code]);

  useEffect(() => {
    const id = window.setInterval(() => setNowSec(Date.now() / 1000), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Keep the phone awake while the board is open, where the browser allows it.
  useEffect(() => {
    type Sentinel = { release: () => Promise<void> };
    type WakeLockNavigator = Navigator & {
      wakeLock?: { request: (type: "screen") => Promise<Sentinel> };
    };
    let sentinel: Sentinel | null = null;
    let cancelled = false;
    async function acquire() {
      try {
        const lock = await (navigator as WakeLockNavigator).wakeLock?.request("screen");
        if (!lock) return;
        if (cancelled) {
          void lock.release();
          return;
        }
        sentinel = lock;
      } catch {
        // Not supported, or the phone is in low-power mode. The board still works.
      }
    }
    function onVisible() {
      if (document.visibilityState === "visible") void acquire();
    }
    void acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      void sentinel?.release().catch(() => undefined);
    };
  }, []);

  const share = useCallback(async () => {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: document.title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setShared("Link copied");
    } catch {
      setShared("");
      return;
    }
    window.setTimeout(() => setShared(""), 2500);
  }, []);

  const ageSec = useMemo(() => {
    if (!snapshot) return 0;
    const received = snapshot.received_at ?? snapshot.updated_at;
    return Math.max(0, nowSec - received - (skewRef.current ?? 0));
  }, [nowSec, snapshot]);

  const summary = useMemo(() => {
    if (!snapshot) return { reads: 0, late: 0, quiet: 0 };
    let reads = 0;
    let late = 0;
    let quiet = 0;
    for (const device of snapshot.devices) {
      reads += device.read_count;
      for (const port of device.ports) {
        const elapsed = port.elapsed_sec === null ? null : port.elapsed_sec + ageSec;
        const level = portLevel(port, elapsed);
        if (level === "late") late += 1;
        if (level === "warn") quiet += 1;
      }
    }
    return { reads, late, quiet };
  }, [ageSec, snapshot]);

  const ended = snapshot?.status === "ended";
  const feedLost = !ended && ageSec >= FEED_LOST_AFTER_SEC;
  const feedSlow = !ended && !feedLost && ageSec >= FEED_SLOW_AFTER_SEC;

  let pillClass = "bg-emerald-900/50 text-emerald-200";
  let pillText = "Live";
  if (ended) {
    pillClass = "bg-slate-700 text-slate-200";
    pillText = "Stream ended";
  } else if (feedLost) {
    pillClass = "bg-red-900/60 text-red-100";
    pillText = `No update for ${clock(ageSec)}`;
  } else if (feedSlow) {
    pillClass = "bg-amber-900/60 text-amber-100";
    pillText = `Last update ${Math.round(ageSec)}s ago`;
  }

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-5xl flex-col gap-3 px-3 py-4 sm:px-5">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-[0.18em] text-muted">
            Ghost Timing · Crew live
          </p>
          <h1 className="truncate text-2xl font-semibold leading-tight">
            {snapshot?.event_name ?? "Crew live"}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void share()}
          className="shrink-0 rounded-md border border-border px-3 py-2 text-sm text-muted hover:text-foreground"
        >
          {shared || "Share link"}
        </button>
      </header>

      {!snapshot ? (
        <div className="rounded-xl border border-border bg-card p-5 text-muted">
          {missing ? (
            <>
              <p className="text-foreground">Waiting for the timing laptop.</p>
              <p className="mt-1 text-sm">
                Nothing has been published for this link yet. This page will start on
                its own as soon as the event goes online.
              </p>
            </>
          ) : offline ? (
            <p>Can’t reach the live feed. Check your signal — retrying.</p>
          ) : (
            <p>Loading…</p>
          )}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted">
            <span className={`rounded-full px-3 py-1 font-medium ${pillClass}`}>
              {!ended && !feedLost && !feedSlow ? (
                <span className="mr-1.5 inline-block h-2 w-2 animate-pulse rounded-full bg-emerald-300 align-middle" />
              ) : null}
              {pillText}
            </span>
            {snapshot.gate_time ? <span>Gate {snapshot.gate_time}</span> : null}
            <span className="tabular-nums">
              {snapshot.devices.length} box{snapshot.devices.length === 1 ? "" : "es"} ·{" "}
              {summary.reads.toLocaleString()} reads
            </span>
            {offline ? <span className="text-amber-300">Weak signal — retrying</span> : null}
          </div>

          {feedLost ? (
            <p className="rounded-lg border border-red-900 bg-red-950/60 px-3 py-2 text-sm text-red-100">
              The timing laptop hasn’t sent an update for {clock(ageSec)}. It may be
              offline. Timers below keep counting from the last update.
            </p>
          ) : null}

          {!ended && snapshot.devices.length > 0 ? (
            <p
              className={`rounded-lg px-3 py-2 text-sm font-medium ${
                summary.late > 0
                  ? "bg-red-950/60 text-red-100"
                  : summary.quiet > 0
                    ? "bg-amber-950/60 text-amber-100"
                    : "bg-emerald-950/50 text-emerald-100"
              }`}
            >
              {summary.late > 0
                ? `${summary.late} port${summary.late === 1 ? "" : "s"} with no reads for 5+ minutes`
                : summary.quiet > 0
                  ? `${summary.quiet} port${summary.quiet === 1 ? "" : "s"} quiet for 2½+ minutes`
                  : "All ports reading"}
            </p>
          ) : null}

          {snapshot.devices.length === 0 ? (
            <p className="rounded-xl border border-border bg-card p-5 text-muted">
              Online, but no timing boxes have sent reads yet.
            </p>
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {snapshot.devices.map((device) => (
                <DeviceCard key={device.mac} device={device} ageSec={ageSec} />
              ))}
            </div>
          )}

          <p className="pb-2 pt-1 text-center text-xs text-muted">
            Green: read in the last 2½ min · Yellow: quiet 2½–5 min · Red: quiet 5+ min.
            Updates on its own; no need to refresh.
          </p>
        </>
      )}
    </div>
  );
}
