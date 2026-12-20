import { randomBytes } from "node:crypto";
import { gzipSync } from "node:zlib";
import { put } from "@vercel/blob";

/**
 * The RunSignup race-day connector's safety rules, applied to website writes.
 *
 * 1. Before any change, a full backup of every participant in the race (all
 *    current events) is saved. If the backup can't be saved, nothing is sent.
 * 2. Backups and change-log entries go to the connector's own private Blob
 *    store, in its format and paths (backups/race-<id>/<date>/<time>_<tool>_<hex>.json.gz,
 *    a .csv beside it, and changes/... .json), so the connector's list_backups
 *    and lookup_in_backup see them and restores work the same way from chat.
 * 3. Only participant edits and distance switches can be sent (enforced in
 *    runsignup.ts). Deleting or clearing is impossible.
 *
 * Access to the connector's store comes from either RUNSIGNUP_BACKUP_BLOB_TOKEN
 * (its read-write token) or RUNSIGNUP_BACKUP_BLOB_STORE_ID, which Vercel creates
 * when the store is connected to this project; with the store id, Vercel signs
 * in with the project's built-in OIDC identity. Both are separate from
 * BLOB_READ_WRITE_TOKEN, which belongs to this site's own store.
 */

export const BACKUP_FORMAT = "runsignup-race-backup/v1";
const TOOL = "results_update";

export class BackupError extends Error {
  constructor(message: string) {
    super(`No changes made: the backup failed (${message}).`);
    this.name = "BackupError";
  }
}

export type BackupCredential = { token: string } | { storeId: string };

/**
 * A read-write token set by hand wins. Otherwise use the store id that
 * connecting the connector's Blob store (prefix RUNSIGNUP_BACKUP_BLOB) creates.
 */
function credential(): BackupCredential | null {
  const t = (process.env.RUNSIGNUP_BACKUP_BLOB_TOKEN || process.env.RUNSIGNUP_BACKUP_BLOB_READ_WRITE_TOKEN || "").trim();
  if (t) return { token: t };
  const storeId = (process.env.RUNSIGNUP_BACKUP_BLOB_STORE_ID || "").trim();
  if (storeId) return { storeId };
  return null;
}

export function backupsConfigured(): boolean {
  return Boolean(credential());
}

function localStamp(tz: string): { date: string; time: string } {
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-CA", {
        timeZone: tz,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      })
        .formatToParts(new Date())
        .map((p) => [p.type, p.value]),
    );
    return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}${parts.minute}${parts.second}` };
  } catch {
    return tz === "America/New_York" ? localStamp("UTC") : localStamp("America/New_York");
  }
}

const CSV_COLS = [
  "registration_id", "event_id", "event_name", "first_name", "middle_name", "last_name", "gender", "dob", "age",
  "bib_num", "chip_num", "email", "phone", "city", "state", "team_name", "team_id", "giveaway", "status",
] as const;

type RawParticipant = Record<string, unknown> & {
  registration_id?: number | string;
  event_id?: number | string;
  user?: Record<string, unknown> & { address?: Record<string, unknown> };
};

function compact(p: RawParticipant, eventNames: Map<string, string>): Record<string, unknown> {
  const u = p.user ?? {};
  return {
    registration_id: p.registration_id,
    event_id: p.event_id,
    event_name: eventNames.get(String(p.event_id)),
    first_name: u.first_name,
    middle_name: u.middle_name,
    last_name: u.last_name,
    gender: u.gender,
    dob: u.dob,
    age: p.age,
    bib_num: p.bib_num,
    chip_num: p.chip_num,
    email: u.email,
    phone: u.phone,
    city: u.address?.city,
    state: u.address?.state,
    team_name: p.team_name,
    team_id: p.team_id,
    giveaway: p.giveaway,
    status: p.status,
  };
}

function toCsv(rows: Array<Record<string, unknown>>): string {
  const esc = (v: unknown) => {
    if (v === null || v === undefined) return "";
    let s = String(v);
    if (/^[=@]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [CSV_COLS.join(","), ...rows.map((r) => CSV_COLS.map((c) => esc(r[c])).join(","))].join("\r\n") + "\r\n";
}

export type RaceSnapshot = {
  race: { race_id: string; name?: string; next_date?: string; timezone?: string };
  events: Array<{ event_id: number; name: string; start_time?: string; participant_count: number }>;
  participants: RawParticipant[];
};

export type Backup = { file: string; csv: string; participants_backed_up: number };

type Putter = (pathname: string, body: Buffer | string, contentType: string, cred: BackupCredential) => Promise<unknown>;
let putter: Putter = (pathname, body, contentType, cred) =>
  put(pathname, body, { access: "private", addRandomSuffix: false, contentType, ...cred });

/** Tests only: replace the Blob upload. */
export function setBackupPutterForTests(fn: Putter) {
  putter = fn;
}

async function putPrivate(pathname: string, body: Buffer | string, contentType: string) {
  const cred = credential();
  if (!cred) throw new Error("backup storage is not configured (RUNSIGNUP_BACKUP_BLOB_STORE_ID or RUNSIGNUP_BACKUP_BLOB_TOKEN)");
  await putter(pathname, body, contentType, cred);
}

/** Save the full participant list. Throws BackupError if anything goes wrong. */
export async function saveBackup(snap: RaceSnapshot, summary: string): Promise<Backup> {
  if (!credential()) throw new BackupError("backup storage is not configured on the website");
  const { date, time } = localStamp(snap.race.timezone || "America/New_York");
  const base = `backups/race-${snap.race.race_id}/${date}/${time}_${TOOL}_${randomBytes(3).toString("hex")}`;
  const doc = {
    format: BACKUP_FORMAT,
    race: snap.race,
    taken_at: new Date().toISOString(),
    taken_before: { tool: TOOL, summary, source: "ghosttiming.com results updates" },
    rsu_user_id: null,
    events: snap.events,
    participant_count: snap.participants.length,
    participants: snap.participants,
  };
  const names = new Map(snap.events.map((e) => [String(e.event_id), e.name]));
  try {
    await putPrivate(`${base}.json.gz`, gzipSync(Buffer.from(JSON.stringify(doc))), "application/gzip");
    await putPrivate(`${base}.csv`, toCsv(snap.participants.map((p) => compact(p, names))), "text/csv; charset=utf-8");
  } catch (err) {
    throw new BackupError(err instanceof Error ? err.message : String(err));
  }
  return { file: `${base}.json.gz`, csv: `${base}.csv`, participants_backed_up: doc.participant_count };
}

/** Change-log entry beside the backup. Returns a warning instead of throwing: the change is already made. */
export async function logChange(raceId: string, backup: Backup, detail: Record<string, unknown>): Promise<string | null> {
  const path = `changes/${backup.file.slice("backups/".length).replace(/\.json\.gz$/, ".json")}`;
  try {
    await putPrivate(
      path,
      JSON.stringify(
        { tool: TOOL, source: "ghosttiming.com results updates", at: new Date().toISOString(), rsu_user_id: null, race_id: Number(raceId), backup_file: backup.file, ...detail },
        null,
        1,
      ),
      "application/json",
    );
    return null;
  } catch (err) {
    return `The change was made, but its change-log entry could not be saved (${err instanceof Error ? err.message : err}). The backup ${backup.file} is safe.`;
  }
}
