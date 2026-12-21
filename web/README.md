# Chip Streamer Cloud (Next.js + Neon)

Read-only browser dashboard for live RFID reads. Timers publish from the local
desktop app; this service stores normalized reads in Neon and renders a remote
viewer that mirrors workspace layout/state.

## Architecture

- Crew live (preferred race-day feed):
  - Ghost Streamer overwrites one small analytics snapshot per event every 2 seconds
    (`POST /api/crew/live/ingest`, bearer write token). Counts and timers only; this
    path must not write individual chip reads.
  - The snapshot is kept in Vercel Runtime Cache (`src/lib/crew-store.ts`), not Blob:
    it is a latest-value workload, and an overwritten Blob can serve its old copy
    for up to 60 seconds.
  - Crews open a no-login link, `https://ghosttiming.com/live/<code>`. The 12-character
    code is derived from the event's private id (`src/lib/crew-code.ts`); Ghost Streamer
    shows the link to copy.
  - The page polls `GET /api/crew/live/feed/<code>` every 3 seconds. That response is
    cached at the CDN for 1 second, so the function runs about once a second per event
    however many phones are watching. Timers count on the phone between updates.
  - `https://ghosttiming.com/crew/live` (shared crew password) lists every event that
    is online, with its crew link.
  - Cost notes: every request also produces Observability events while Observability
    Plus is on, so keep request counts low. Do not shorten the poll or publish
    intervals without re-estimating cost.
- Legacy API ingest (expensive; do not use for crew live):
  - `POST /api/ingest/<shortId>/reads` writes reads + aggregate counters.
  - `POST /api/ingest/<shortId>/state` updates event/workspace/mapping state.
- API read paths:
  - `GET /api/events/<shortId>/snapshot` for DB-backed state.
  - `GET /api/events/<shortId>/stream` for low-latency SSE updates.
- Viewer UI:
  - `EventDashboard` renders workspace-aware heatmap/chart + per-antenna status.
  - Uses SSE first with polling fallback.
- DB schema:
  - Event metadata, raw reads, MAC+port aggregates, timer workspace payloads.

## Results updates (crew and runner fixes)

Crews and runners send participant fixes (age, name, gender, distance, division)
instead of texting the timer. One engine (`src/lib/results-updates/engine.ts`)
handles every source. Michelle reviews in the CRM (`crm.ghosttiming.com/results-updates`,
her normal sign-in); this site has no review page and no extra password.

- **Races come from the CRM** (`races.ts`). Every race with a live booking
  (not archived, not Closed Lost, not Awaiting Decision) takes updates from 3 days
  before race day to 30 days after. Nothing is entered here. The RunSignup race id
  comes from the booking's event or its catalog listing. The only per-race setting is
  a pause switch (`update_race_settings`), set from the CRM.
- **Award categories are read, not configured** (`awards.ts`, pure). RaceDay Scoring
  posts each finisher's place in every division; those divisions are the award
  categories. How many places win comes from the booking's Race scoring in the CRM
  when it has it, otherwise 3. Results posted without divisions fall back to the CRM's
  age groups and awards. If neither exists, a finisher's age or gender change is reviewed.

Flow:

1. Find the participant in RunSignup by bib, or exact first + last name. Nothing
   about the participant is ever shown back to the person submitting.
2. Runners only: a confirmation link goes to the email on the registration; nothing
   happens until they press Confirm on that page. A registration gets at most 3 such
   emails a day. Runners can ask from race day on.
3. Award check. Distance and division changes always go to review. Name changes never
   do. Age or gender goes to review only when the person has a posted result and the
   change would take them out of a winning place or put them into one.
4. No award change: approved automatically and written to RunSignup (when
   `RESULTS_UPDATES_RSU_WRITE=on`). RaceDay Scoring picks it up on its own refresh.
   Award change: Michelle is emailed and decides in the CRM. The CRM records the
   decision in `update_actions` and calls `POST /api/updates/actions/run`; the cron
   runs anything that call missed.
   Every write follows the RunSignup race-day connector's rules (`safeguards.ts`): a full
   participant backup is saved first to the connector's own Blob store, in its format
   (no backup, no write); only participant edits and distance switches are allowed in
   code; the registration is read back to confirm each field; and a change-log entry is
   saved beside the backup. An age fix moves the birth year when the registration has a
   date of birth, because RunSignup works age out from it.
   Each status change is one conditional UPDATE (`approved → applying → applied`), so
   a double click or a retry can't write twice.
5. After a write, `/api/cron/results-updates-verify` (every minute, but it only touches
   the database when something is due) looks for the change in the posted results:
   confirmation email once it shows, an alert if it still isn't there 5 minutes after
   the write. Checks then back off (10, 20, 40 minutes... up to 6 hours, 14 days at most).

RunSignup calls share the account-wide limit of two at once through
`pipeline.rsu_api_request_slots`, like the race-day connector.

Pages: `/crew/updates` (crew password), `/results/update` (public, one link for every
race: the race comes from `?race=<RunSignup race id>` or from the results page the runner
came from, otherwise they pick from the races taking updates; open from race day).
Every applied change ends in one email: "showing in results", "not showing after 5
minutes", or "updated in RunSignup" when the person isn't in the posted results. Tables: `update_requests`, `update_actions`,
`update_race_settings` (`drizzle/0003_results_updates_crm.sql`).

Race Roster races show in the CRM list as not supported: its API does not allow
participant edits.

Tests: `npm test` (award inference, result parsing, the write path with a fake RunSignup).

Built so later pieces can slot in without changing the engine: a "questions about your
results" button on getrunvibes.com links to `/results/update` (add `?race=<RunSignup race id>` to be exact); a crew
console, request feed or volunteer logins would call `submitUpdate()` with their own `source`.

## Prerequisites

- Node 18+
- A [Neon](https://neon.tech) Postgres database
- A Vercel project connected to this Git repo

### Deploy from the repo root (recommended)

The repository includes a root [`package.json`](../package.json) with **npm workspaces** so `npm install` / `npm run build` run the Next.js app inside `web/`. Point Vercel at the **repository root** (leave **Root Directory** empty)—then deploy. Env vars stay the same (`DATABASE_URL`, etc.).

### Deploy only the `web/` folder

Alternatively, in Vercel → Project → **Settings → General → Root Directory**, set **`web`**, then redeploy. If Root Directory was wrong, you’ll get **`404 NOT_FOUND`** on `/api/health` because Vercel never shipped this Next.js app.

### Troubleshooting `404 NOT_FOUND` on `/api/health`

1. Confirm the deployment **build logs** show a Next.js build and routes like `/api/health`.
2. Set **Root Directory** to `web` **or** deploy from repo root **with** the root `package.json` workspaces (above).
3. Trigger a fresh **Redeploy** after fixing settings.

## Environment variables

Set these in Vercel (**Settings → Environment Variables**) and locally in `web/.env.local`:

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | Yes | Neon connection string (pooler URL recommended for serverless). |
| `SESSION_SECRET` | Yes | Long random string used to sign viewer session cookies (min ~16 chars). |
| `CRON_SECRET` | Optional | If set, `/api/cron/cleanup` requires `Authorization: Bearer <CRON_SECRET>`. Omit for development; protect in production or remove cron in `vercel.json`. |
| `NEXT_PUBLIC_APP_URL` | Optional | Public site URL (e.g. `https://your-app.vercel.app`). Returned in `POST /api/events` as `shareUrl`; viewers can use any valid base URL in the desktop app regardless. |
| `CREW_LIVE_PASSWORD` | Yes for `/crew/live` | Shared crew-view password. |
| `CREW_LIVE_WRITE_TOKEN` | Yes for desktop publish | Bearer token Chip Streamer uses to overwrite snapshots. Generate a long random string. |
| `BLOB_READ_WRITE_TOKEN` | Yes for `/crew/live` | Vercel Blob token. Crew live overwrites one JSON snapshot per event; it does not write chip reads. |

Copy from `.env.example` and fill values.

### Contact form email variables

`POST /api/contact` sends homepage contact submissions through SMTP. Set these as server-side environment variables (never `NEXT_PUBLIC_*`):

- `CONTACT_TO_EMAIL` — destination inbox (for example `info@ghosttiming.com`)
- `CONTACT_FROM_EMAIL` — verified sender (for example `noreply@ghosttiming.com`)
- `SMTP_HOST` — SMTP host (for example `smtp.sendgrid.net`)
- `SMTP_PORT` — SMTP port (`587` for STARTTLS or `465` for SSL)
- `SMTP_USER` — SMTP username
- `SMTP_PASS` — SMTP password / app password

## Database migrations

From this directory:

```bash
npm install
# Set DATABASE_URL for Drizzle
npx drizzle-kit push
```

**Windows PowerShell 5.x:** use `;` instead of `&&` (e.g. `cd web; npm install; npx drizzle-kit push`), or run each command on its own line. PowerShell 7+ supports `&&`.

**Env file name:** variables must live in **`web/.env.local`** or **`web/.env`** (leading dot — not `env.local`). `drizzle.config.ts` loads both so `npx drizzle-kit push` picks up `DATABASE_URL` the same way as Next.js dev/build.

Alternatively apply the SQL under `drizzle/` manually in the Neon SQL editor.
Latest cleanup migration: `drizzle/0001_race_day_cleanup.sql`.
Crew live snapshots are stored in Vercel Blob, not Neon.

## Local development

```bash
npm run dev
```

Open `http://localhost:3000`. Health: `http://localhost:3000/api/health`.

Homepage contact form: `http://localhost:3000/` (rewritten to `ghost-home.html`).

Create an event with:

```bash
curl -s -X POST http://localhost:3000/api/events -H "Content-Type: application/json" -d "{\"name\":\"Test\"}"
```

Use returned `shortId`, `ingestToken`, `viewerPassword`, and `shareUrl`.

### Test the contact form locally

1. Add the contact variables listed above to `web/.env.local`.
2. Start dev server with `npm run dev`.
3. Open `http://localhost:3000/` and submit the form with valid values.
4. Confirm:
   - UI shows a success message.
   - terminal logs do not show `/api/contact` errors.
   - the message arrives at `CONTACT_TO_EMAIL`.
5. Negative checks:
   - submit with an invalid email and confirm inline validation error.
   - fill the hidden honeypot field in DevTools and confirm request is blocked.
   - submit immediately after load and confirm anti-bot timing rejection.

### Vercel Preview and Production setup

Set all contact variables in Vercel Project Settings -> Environment Variables for:

- **Preview**: to validate form/email behavior on branch deployments.
- **Production**: for live traffic on `ghosttiming.com`.

Recommended flow:

1. Add/update values in Vercel for both environments.
2. Redeploy the target environment.
3. Submit a real contact form test from that deployment URL.
4. Verify request succeeds and inbox delivery completes.

## Desktop publishing

In **Chip Streamer**, set **Cloud URL** to this app’s origin, **Save URL**, **New…** to create an event (or paste tokens from another machine), enable **Publish**, and run ingest. Configuration is stored in `%USERPROFILE%\.chip_streamer\cloud.json` (each machine keeps its own ingest tokens and event list).

## API overview

- `POST /api/events` — create event; returns credentials once.
- `POST /api/ingest/<shortId>/reads` — `Authorization: Bearer <ingest_token>`; batched reads.
- `POST /api/ingest/<shortId>/state` — same auth; event name, MAC friendly names, timer workspaces.
- `POST /api/events/<shortId>/unlock` — viewer password → session cookie.
- `GET /api/events/<shortId>/snapshot` — authenticated snapshot.
- `GET /api/events/<shortId>/stream` — SSE (Edge) for live updates.
- `GET /api/cron/cleanup` — optional scheduled cleanup of idle/old events.

## Limits (v1)

- Ingest batches max 500 rows; server-side soft rate cap per event.
- Creation: soft limit on events created per IP per hour (see `POST /api/events`).
- Cron (in `vercel.json`): daily path to cleanup; requires `CRON_SECRET` if you enable auth on that route.
