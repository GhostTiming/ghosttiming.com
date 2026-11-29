"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useGoogleSession } from "./google-session-provider";

function statusLabel(status: string | undefined, expired: boolean) {
  if (expired) return "Reconnect required";
  switch (status) {
    case "connected":
      return "Connected";
    case "syncing":
      return "Syncing";
    case "synced":
      return "Synced";
    case "error":
      return "Sync error";
    case "expired":
      return "Reconnect required";
    default:
      return "Not connected";
  }
}

export function GoogleConnectionControl({
  variant = "menu",
}: {
  variant?: "menu" | "inline";
}) {
  const google = useGoogleSession();
  const router = useRouter();
  const [open, setOpen] = useState(variant === "inline");
  const [busy, setBusy] = useState<string | null>(null);

  function run(label: string, work: () => Promise<void>) {
    if (label === "connect" || label === "add-account") {
      setBusy(label);
      void work().catch(() => setBusy(null));
      return;
    }
    setBusy(label);
    work().then(() => router.refresh()).catch(() => undefined).finally(() => setBusy(null));
  }

  const connected = Boolean(google.connection?.has_offline_grant && google.accessToken);
  const needsOfflineLink = Boolean(google.connection && !google.connection.has_offline_grant);
  const label = google.progress?.label
    ? google.progress.label
    : google.restoring
      ? "Reconnecting Google…"
      : connected
        ? `Google · ${statusLabel(google.connection?.gmail_status, google.expired)}`
        : needsOfflineLink || google.expired
          ? "Finish Google link"
          : google.connection
            ? "Authorize Google"
            : "Connect Google";

  const panel = (
        <section className={variant === "inline"
          ? "rounded-xl bg-white p-4 text-slate-950"
          : "absolute right-0 z-30 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-4 text-slate-950 shadow-lg"}>
          <h2 className="text-sm font-bold">Google</h2>
          <div className="mt-3 space-y-3 text-sm">
              {google.connections.length ? (
                <ul className="space-y-1 text-xs">
                  {google.connections.map((item) => {
                    const badges = [
                      item.google_sub === google.sendConnection?.google_sub ? "default send" : null,
                      item.google_sub === google.calendarConnection?.google_sub ? "default calendar" : null,
                    ].filter(Boolean);
                    return (
                      <li key={item.google_sub}>
                        <span className="font-medium">{item.google_email}</span>
                        {" · "}
                        {statusLabel(
                          item.gmail_status,
                          google.expired && item.google_sub === google.connection?.google_sub,
                        )}
                        {badges.length ? (
                          <span className="block text-[11px] text-brand-800">{badges.join(" · ")}</span>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p>No Gmail accounts connected yet.</p>
              )}
              <p>
                Active Gmail: {statusLabel(google.sendConnection?.gmail_status ?? google.connection?.gmail_status, google.expired)}
                {google.sendConnection?.gmail_backfill_completed_at || google.connection?.gmail_backfill_completed_at ? " · history loaded" : ""}
              </p>
              <p>
                Calendar: {statusLabel(google.calendarConnection?.calendar_status ?? google.connection?.calendar_status, google.expired)}
                {google.calendarConnection?.calendar_summary
                  ? ` · ${google.calendarConnection.calendar_summary}`
                  : google.connection?.calendar_summary
                    ? ` · ${google.connection.calendar_summary}`
                    : ""}
              </p>
              {google.pendingCalendarCount ? (
                <p className="text-amber-800">
                  {google.pendingCalendarCount} calendar events need syncing
                </p>
              ) : null}
              {google.progress ? (
                <p className="text-brand-800">{google.progress.label}</p>
              ) : null}
              {google.error ? <p className="text-red-700">{google.error}</p> : null}
              {google.connection?.gmail_last_error ? (
                <p className="text-red-700">{google.connection.gmail_last_error}</p>
              ) : null}
              {google.calendars.length ? (
                <label className="grid gap-1 text-xs font-medium">
                  Target calendar
                  {google.calendarConnection?.google_email ? (
                    <span className="font-normal text-slate-500">
                      From {google.calendarConnection.google_email}
                    </span>
                  ) : null}
                  <select
                    className="rounded-lg border border-slate-300 px-2 py-1 text-sm"
                    value={google.calendarConnection?.calendar_id ?? google.connection?.calendar_id ?? ""}
                    onChange={(event) => {
                      const selected = google.calendars.find((item) => item.id === event.target.value);
                      if (selected) void google.selectCalendar(selected.id, selected.summary ?? selected.id);
                    }}
                  >
                    {google.calendars.map((calendar) => (
                      <option key={calendar.id} value={calendar.id}>
                        {calendar.summary ?? calendar.id}
                        {calendar.primary ? " (primary)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => run("connect", () => google.connect())}
                  className="rounded-lg bg-slate-950 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  {connected ? "Reconnect" : needsOfflineLink ? "Finish Google link" : google.connection ? "Authorize this session" : "Connect Google"}
                </button>
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => run("add-account", () => google.connect({ addAccount: true }))}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
                >
                  Add another Gmail account
                </button>
                <button
                  type="button"
                  disabled={!connected || Boolean(busy)}
                  onClick={() => run("backfill", google.backfillGmail)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
                >
                  Backfill Email History
                </button>
                <button
                  type="button"
                  disabled={!connected || Boolean(busy)}
                  onClick={() => run("gmail", google.syncGmail)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
                >
                  Sync Gmail Now
                </button>
                <button
                  type="button"
                  disabled={!connected || Boolean(busy)}
                  onClick={() => run("calendar", google.syncCalendar)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
                >
                  Sync Calendar Now
                </button>
                {google.connection ? (
                  <button
                    type="button"
                    disabled={Boolean(busy)}
                    onClick={() => run("disconnect", () => google.disconnect(google.connection?.google_sub))}
                    className="rounded-lg px-3 py-1.5 text-xs font-semibold text-red-700"
                  >
                    Disconnect
                  </button>
                ) : null}
              </div>
              <p className="text-[11px] leading-snug text-slate-500">
                Connect Google once. While the CRM is open on this device, new Gmail from
                people already in the CRM is pulled in automatically. Backfill still loads older
                mail. Choose default send and calendar
                accounts in{" "}
                <Link href="/settings#google" className="font-semibold text-brand-800">
                  Settings
                </Link>
                .
              </p>
            </div>
        </section>
  );

  if (variant === "inline") return panel;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        title={google.connection?.google_email ? `${label} (${google.connection.google_email})` : label}
        aria-expanded={open}
        className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm text-slate-300 hover:bg-white/10 hover:text-white"
      >
        <span
          aria-hidden
          className={`size-2 rounded-full ${
            connected && !google.expired && google.connection?.gmail_status !== "error"
              ? "bg-emerald-400"
              : "bg-amber-400"
          }`}
        />
        <span className="max-w-40 truncate">{connected ? "Google" : label}</span>
      </button>
      {open ? panel : null}
    </div>
  );
}
