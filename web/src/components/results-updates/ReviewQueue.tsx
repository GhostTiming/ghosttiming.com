"use client";

import { useCallback, useEffect, useState } from "react";
import { inputClass } from "./fields";

type Changes = {
  first_name?: string;
  last_name?: string;
  age?: number;
  gender?: string;
  event_id?: string;
  division?: string;
};
type Before = {
  bib?: string;
  first_name?: string;
  last_name?: string;
  age?: number | null;
  gender?: string;
  event_id?: string;
  event_name?: string | null;
};
type Req = {
  id: string;
  race_name: string;
  source: string;
  submitted_by: string | null;
  before: Before | null;
  requested: Changes;
  final_changes: Changes | null;
  impact: { reasons?: string[] } | null;
  note: string | null;
  status: string;
  decided_by: string | null;
  apply_result: { message?: string; manual?: string[] } | null;
  verify_status: string | null;
  created_at: string;
};
type AwardConfig = {
  overall_depth: number;
  masters_depth: number;
  masters_min_age: number;
  age_group_depth: number;
  age_brackets: Array<[number, number]>;
  overall_in_age_groups: boolean;
  time_field: "chip" | "clock";
};
type Race = {
  id: string;
  code: string;
  name: string;
  provider_race_id: string;
  award_config: AwardConfig;
  accept_crew: boolean;
  accept_runners: boolean;
};

const TABS = [
  { key: "review", label: "Needs you" },
  { key: "apply", label: "Apply list" },
  { key: "email", label: "Waiting on runner" },
  { key: "done", label: "History" },
  { key: "races", label: "Races" },
] as const;
type Tab = (typeof TABS)[number]["key"];

function fmtTime(iso: string) {
  return new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function ChangeLines({ before, changes }: { before: Before | null; changes: Changes }) {
  const rows: Array<[string, string, string]> = [];
  if (changes.first_name !== undefined) rows.push(["First name", before?.first_name ?? "", changes.first_name]);
  if (changes.last_name !== undefined) rows.push(["Last name", before?.last_name ?? "", changes.last_name]);
  if (changes.age !== undefined) rows.push(["Age", String(before?.age ?? ""), String(changes.age)]);
  if (changes.gender !== undefined) rows.push(["Gender", before?.gender ?? "", changes.gender]);
  if (changes.event_id !== undefined) rows.push(["Distance", before?.event_name ?? before?.event_id ?? "", changes.event_id]);
  if (changes.division !== undefined) rows.push(["Division", "", changes.division]);
  return (
    <table className="mt-2 w-full text-sm">
      <tbody>
        {rows.map(([k, b, a]) => (
          <tr key={k}>
            <td className="py-0.5 pr-3 text-muted">{k}</td>
            <td className="py-0.5 pr-3 line-through opacity-60">{b || "—"}</td>
            <td className="py-0.5 font-medium">{a}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function RequestCard({ r, onDone }: { r: Req; onDone: () => void }) {
  const [editing, setEditing] = useState(false);
  const [edit, setEdit] = useState<Changes>(r.final_changes ?? r.requested);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function act(action: string) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/updates/admin/requests/${r.id}`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, note, final_changes: action === "approve" && editing ? edit : undefined }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(body.error || "Could not update.");
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update.");
    } finally {
      setBusy(false);
    }
  }

  const who = r.before ? `Bib ${r.before.bib || "?"} · ${r.before.first_name ?? ""} ${r.before.last_name ?? ""}` : "";
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-medium">{who}</p>
        <p className="text-xs text-muted">
          {r.race_name} · {r.source === "crew" ? `crew${r.submitted_by ? ` (${r.submitted_by})` : ""}` : "runner"} ·{" "}
          {fmtTime(r.created_at)}
        </p>
      </div>
      <ChangeLines before={r.before} changes={r.final_changes ?? r.requested} />
      {r.impact?.reasons?.length ? (
        <ul className="mt-2 list-disc pl-5 text-sm text-amber-300">
          {r.impact.reasons.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      ) : null}
      {r.note ? <p className="mt-2 text-sm">Note: {r.note}</p> : null}
      {r.apply_result?.message ? <p className="mt-2 text-sm text-muted">{r.apply_result.message}</p> : null}
      {r.apply_result?.manual?.length ? (
        <p className="mt-1 text-sm text-amber-300">Do by hand: {r.apply_result.manual.join("; ")}</p>
      ) : null}
      {r.verify_status ? (
        <p className="mt-1 text-xs text-muted">
          Results check:{" "}
          {{ waiting: "waiting to see it in results", alerted: "not in results yet (you were emailed)", reflected: "showing in results", gave_up: "no results to check" }[
            r.verify_status
          ] ?? r.verify_status}
        </p>
      ) : null}

      {r.status === "needs_review" ? (
        <div className="mt-3 space-y-2">
          {editing ? (
            <div className="grid grid-cols-2 gap-2">
              {(["first_name", "last_name", "age", "gender", "division"] as const)
                .filter((k) => (r.requested as Record<string, unknown>)[k] !== undefined)
                .map((k) => (
                  <label key={k} className="text-xs text-muted">
                    {k.replace("_", " ")}
                    <input
                      className={inputClass}
                      value={String(edit[k] ?? "")}
                      onChange={(e) => setEdit({ ...edit, [k]: k === "age" ? Number(e.target.value) || undefined : e.target.value })}
                    />
                  </label>
                ))}
            </div>
          ) : null}
          <input className={inputClass} placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <button disabled={busy} onClick={() => void act("approve")} className="min-h-10 rounded-md bg-emerald-700 px-4 text-white disabled:opacity-60">
              {editing ? "Approve edited" : "Approve"}
            </button>
            <button disabled={busy} onClick={() => setEditing(!editing)} className="min-h-10 rounded-md border border-border px-4">
              {editing ? "Cancel edit" : "Edit values"}
            </button>
            <button disabled={busy} onClick={() => void act("reject")} className="min-h-10 rounded-md border border-red-700 px-4 text-red-300">
              Reject
            </button>
          </div>
        </div>
      ) : null}
      {r.status === "approved" || r.status === "apply_failed" ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <button disabled={busy} onClick={() => void act("mark_applied")} className="min-h-10 rounded-md bg-emerald-700 px-4 text-white disabled:opacity-60">
            I&apos;ve made this change
          </button>
          {r.status === "apply_failed" ? (
            <button disabled={busy} onClick={() => void act("retry_apply")} className="min-h-10 rounded-md border border-border px-4">
              Retry RunSignup write
            </button>
          ) : null}
        </div>
      ) : null}
      {r.status === "rejected" || r.status === "applied" ? (
        <p className="mt-2 text-xs text-muted">
          {r.status === "applied" ? "Applied" : "Rejected"}
          {r.decided_by === "auto" ? " (approved automatically)" : ""}
        </p>
      ) : null}
      {error ? <p className="mt-2 text-sm text-red-400">{error}</p> : null}
    </div>
  );
}

function bracketsText(b: Array<[number, number]>) {
  return b.map(([lo, hi]) => (hi >= 99 ? `${lo}+` : `${lo}-${hi}`)).join(", ");
}

function parseBracketsText(text: string): Array<[number, number]> | null {
  const out: Array<[number, number]> = [];
  for (const raw of text.split(/[,\n;]+/)) {
    const p = raw.trim();
    if (!p) continue;
    let m = p.match(/^(\d{1,3})\s*[-–]\s*(\d{1,3})$/);
    if (m && Number(m[2]) >= Number(m[1])) {
      out.push([Number(m[1]), Number(m[2])]);
      continue;
    }
    m = p.match(/^(\d{1,3})\s*\+$/);
    if (m) {
      out.push([Number(m[1]), 120]);
      continue;
    }
    return null;
  }
  return out.length ? out : null;
}

const DEFAULT_CONFIG: AwardConfig = {
  overall_depth: 3,
  masters_depth: 0,
  masters_min_age: 40,
  age_group_depth: 3,
  age_brackets: [
    [0, 14], [15, 19], [20, 24], [25, 29], [30, 34], [35, 39], [40, 44],
    [45, 49], [50, 54], [55, 59], [60, 64], [65, 69], [70, 120],
  ],
  overall_in_age_groups: false,
  time_field: "chip",
};

function RaceEditor({ race, onSaved }: { race: Race | null; onSaved: () => void }) {
  const [raceId, setRaceId] = useState("");
  const [cfg, setCfg] = useState<AwardConfig>(race?.award_config ?? DEFAULT_CONFIG);
  const [brackets, setBrackets] = useState(bracketsText((race?.award_config ?? DEFAULT_CONFIG).age_brackets));
  const [crew, setCrew] = useState(race?.accept_crew ?? true);
  const [runners, setRunners] = useState(race?.accept_runners ?? false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  async function save() {
    const parsed = parseBracketsText(brackets);
    if (!parsed) {
      setMsg("Age groups should look like 0-14, 15-19, …, 70+");
      return;
    }
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/updates/admin/races", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: race?.id,
          provider_race_id: raceId,
          award_config: { ...cfg, age_brackets: parsed },
          accept_crew: crew,
          accept_runners: runners,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(body.error || "Could not save.");
      setMsg("Saved.");
      onSaved();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }

  const num = (k: keyof AwardConfig) => (
    <input
      className={inputClass}
      inputMode="numeric"
      value={String(cfg[k])}
      onChange={(e) => setCfg({ ...cfg, [k]: Number(e.target.value.replace(/\D/g, "")) || 0 })}
    />
  );

  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-4">
      {race ? (
        <div>
          <p className="font-medium">{race.name}</p>
          <p className="text-xs text-muted">
            RunSignup {race.provider_race_id} · runner link: /results/update/{race.code}
          </p>
        </div>
      ) : (
        <label className="block text-sm text-muted">
          RunSignup race ID
          <input className={inputClass} inputMode="numeric" value={raceId} onChange={(e) => setRaceId(e.target.value.replace(/\D/g, ""))} />
        </label>
      )}
      <div className="grid grid-cols-2 gap-3 text-sm text-muted sm:grid-cols-4">
        <label>Overall places{num("overall_depth")}</label>
        <label>Masters places{num("masters_depth")}</label>
        <label>Masters from age{num("masters_min_age")}</label>
        <label>Age group places{num("age_group_depth")}</label>
      </div>
      <label className="block text-sm text-muted">
        Age groups
        <input className={inputClass} value={brackets} onChange={(e) => setBrackets(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={cfg.overall_in_age_groups} onChange={(e) => setCfg({ ...cfg, overall_in_age_groups: e.target.checked })} />
          Overall winners can also win age group
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={cfg.time_field === "clock"} onChange={(e) => setCfg({ ...cfg, time_field: e.target.checked ? "clock" : "chip" })} />
          Awards by gun time
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={crew} onChange={(e) => setCrew(e.target.checked)} />
          Crews can send updates
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={runners} onChange={(e) => setRunners(e.target.checked)} />
          Runners can send updates
        </label>
      </div>
      <div className="flex items-center gap-3">
        <button disabled={busy} onClick={() => void save()} className="min-h-10 rounded-md bg-accent px-4 text-white disabled:opacity-60">
          {race ? "Save" : "Add race"}
        </button>
        {msg ? <span className="text-sm text-muted">{msg}</span> : null}
      </div>
    </div>
  );
}

export function ReviewQueue() {
  const [tab, setTab] = useState<Tab>("review");
  const [open, setOpen] = useState<Req[]>([]);
  const [done, setDone] = useState<Req[]>([]);
  const [races, setRaces] = useState<Race[]>([]);
  const [writeEnabled, setWriteEnabled] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const [o, d, r] = await Promise.all([
        fetch("/api/updates/admin/requests", { credentials: "include" }).then((x) => x.json()),
        fetch("/api/updates/admin/requests?view=done", { credentials: "include" }).then((x) => x.json()),
        fetch("/api/updates/admin/races", { credentials: "include" }).then((x) => x.json()),
      ]);
      setOpen(o.requests ?? []);
      setWriteEnabled(Boolean(o.write_enabled));
      setDone(d.requests ?? []);
      setRaces(r.races ?? []);
      if (o.error || r.error) setError(o.error || r.error);
    } catch {
      setError("Could not load.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const lists: Record<Exclude<Tab, "races">, Req[]> = {
    review: open.filter((r) => r.status === "needs_review"),
    apply: open.filter((r) => r.status === "approved" || r.status === "apply_failed"),
    email: open.filter((r) => r.status === "awaiting_email"),
    done,
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      <p className="text-xs uppercase tracking-[0.18em] text-muted">Ghost Timing</p>
      <h1 className="mt-1 text-2xl font-semibold">Results updates</h1>
      <p className="mt-1 text-sm text-muted">
        RunSignup writes are {writeEnabled ? "on: approved changes go straight to RunSignup." : "off: approved changes wait on the apply list."}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`min-h-10 rounded-md border px-3 text-sm ${tab === t.key ? "border-accent bg-accent text-white" : "border-border"}`}
          >
            {t.label}
            {t.key !== "races" && t.key !== "done" && lists[t.key].length ? ` (${lists[t.key].length})` : ""}
          </button>
        ))}
        <button onClick={() => void load()} className="min-h-10 rounded-md border border-border px-3 text-sm">
          Refresh
        </button>
      </div>
      {error ? <p className="mt-3 text-sm text-red-400">{error}</p> : null}
      <div className="mt-4 space-y-3">
        {tab === "races" ? (
          <>
            <RaceEditor race={null} onSaved={() => void load()} />
            {races.map((r) => (
              <RaceEditor key={r.id} race={r} onSaved={() => void load()} />
            ))}
          </>
        ) : lists[tab].length ? (
          lists[tab].map((r) => <RequestCard key={r.id} r={r} onDone={() => void load()} />)
        ) : (
          <p className="text-sm text-muted">Nothing here.</p>
        )}
      </div>
    </div>
  );
}
