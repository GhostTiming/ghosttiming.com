import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const events = pgTable(
  "events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    shortId: text("short_id").notNull().unique(),
    name: text("name").notNull().default("Untitled event"),
    gateTime: text("gate_time"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    ingestTokenHash: text("ingest_token_hash").notNull(),
    viewerPasswordHash: text("viewer_password_hash").notNull(),
    lastIngestAt: timestamp("last_ingest_at", { withTimezone: true }),
  },
  (t) => ({
    shortIdx: index("events_short_id_idx").on(t.shortId),
  }),
);

export const macsEvent = pgTable(
  "macs_event",
  {
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    mac: text("mac").notNull(),
    friendlyName: text("friendly_name"),
    firstSeen: timestamp("first_seen", { withTimezone: true }).notNull().defaultNow(),
    lastSeen: timestamp("last_seen", { withTimezone: true }).notNull().defaultNow(),
    totalReads: bigint("total_reads", { mode: "number" }).notNull().default(0),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.eventId, t.mac] }),
    macSeenIdx: index("macs_event_last_seen_idx").on(t.eventId, t.lastSeen),
  }),
);

export const portsEvent = pgTable(
  "ports_event",
  {
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    mac: text("mac").notNull(),
    port: integer("port").notNull(),
    lastSeen: timestamp("last_seen", { withTimezone: true }).notNull().defaultNow(),
    totalReads: bigint("total_reads", { mode: "number" }).notNull().default(0),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.eventId, t.mac, t.port] }),
    seenIdx: index("ports_event_last_seen_idx").on(t.eventId, t.lastSeen),
  }),
);

export const reads = pgTable(
  "reads",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    mac: text("mac").notNull(),
    port: integer("port").notNull(),
    ts: timestamp("ts", { withTimezone: true }).notNull(),
  },
  (t) => ({
    evTsIdx: index("reads_event_ts_idx").on(t.eventId, t.ts.desc()),
    evMacTsIdx: index("reads_event_mac_ts_idx").on(t.eventId, t.mac, t.ts.desc()),
    evMacPortTsIdx: index("reads_event_mac_port_ts_idx").on(
      t.eventId,
      t.mac,
      t.port,
      t.ts.desc(),
    ),
  }),
);

export const timerWorkspaces = pgTable(
  "timer_workspaces",
  {
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    workspaceId: text("workspace_id").notNull(),
    payload: jsonb("payload").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.eventId, t.workspaceId] }),
  }),
);

/** Soft cap: creations per IP per hour bucket. */
export const creationIpHour = pgTable(
  "creation_ip_hour",
  {
    ipHash: text("ip_hash").notNull(),
    hourBucket: timestamp("hour_bucket", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.ipHash, t.hourBucket] }),
  }),
);

/**
 * Results updates. Races are NOT stored here: every race with a live booking in
 * the CRM (crm.bookings) takes updates automatically. This table only holds the
 * one thing Michelle can override per race: pausing it.
 * occurrence_id is crm.event_occurrences.id.
 */
export const updateRaceSettings = pgTable("update_race_settings", {
  occurrenceId: uuid("occurrence_id").primaryKey(),
  paused: boolean("paused").notNull().default(false),
  updatedBy: text("updated_by"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * One participant update request. Statuses:
 * awaiting_email (runner has not clicked the link yet), needs_review, approved
 * (waiting to be written, or on the do-by-hand list), applying (being written
 * right now), applied, apply_failed, rejected.
 */
export const updateRequests = pgTable(
  "update_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    /** crm.event_occurrences.id of the booked race this belongs to. */
    occurrenceId: uuid("occurrence_id").notNull(),
    raceName: text("race_name").notNull(),
    provider: text("provider").notNull().default("runsignup"),
    providerRaceId: text("provider_race_id").notNull(),
    source: text("source").notNull(),
    submittedBy: text("submitted_by"),
    lookupKey: jsonb("lookup_key").notNull(),
    registrationId: text("registration_id"),
    providerEventId: text("provider_event_id"),
    requested: jsonb("requested").notNull(),
    /** What Michelle approved, if she edited the values. Null means "as requested". */
    finalChanges: jsonb("final_changes"),
    /** The participant's current values for the changed fields (private: reviewer only). */
    before: jsonb("before"),
    impact: jsonb("impact"),
    note: text("note"),
    status: text("status").notNull(),
    decidedBy: text("decided_by"),
    reviewerNote: text("reviewer_note"),
    applyResult: jsonb("apply_result"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    /** When the write to RunSignup started (status applying). */
    applyStartedAt: timestamp("apply_started_at", { withTimezone: true }),
    appliedAt: timestamp("applied_at", { withTimezone: true }),
    /**
     * After a write to RunSignup: waiting (not seen in posted results yet), alerted
     * (Michelle was emailed that it is still missing), reflected (seen and confirmed),
     * gave_up (no results to check against within 14 days).
     */
    verifyStatus: text("verify_status"),
    verifyCheckedAt: timestamp("verify_checked_at", { withTimezone: true }),
    /** Earliest time the next "is it showing yet?" check should run (checks back off). */
    verifyNextAt: timestamp("verify_next_at", { withTimezone: true }),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
  },
  (t) => ({
    statusIdx: index("update_requests_status_idx").on(t.status, t.createdAt.desc()),
    occurrenceIdx: index("update_requests_occurrence_idx").on(t.occurrenceId, t.createdAt.desc()),
    verifyIdx: index("update_requests_verify_idx").on(t.verifyStatus, t.verifyNextAt),
    registrationIdx: index("update_requests_registration_idx").on(t.providerRaceId, t.registrationId, t.createdAt.desc()),
  }),
);

/**
 * A photo or screenshot a runner attached as proof (a watch or app screen, a
 * finish-line photo). Private: only the CRM review page reads it. Kept small:
 * the form shrinks the picture before sending it.
 */
export const updateAttachments = pgTable(
  "update_attachments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => updateRequests.id, { onDelete: "cascade" }),
    contentType: text("content_type").notNull(),
    /** The picture, base64. */
    data: text("data").notNull(),
    bytes: integer("bytes").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    requestIdx: index("update_attachments_request_idx").on(t.requestId),
  }),
);

/**
 * Decisions made on the CRM review page. The CRM (a separate app on the same
 * database) inserts a row, then asks this site to run it; the cron also picks
 * up anything left unprocessed. Only something that can write to the database
 * can create a decision, so the "run it" endpoint needs no password.
 * action: approve | reject | mark_applied | retry_apply.
 */
export const updateActions = pgTable(
  "update_actions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => updateRequests.id, { onDelete: "cascade" }),
    action: text("action").notNull(),
    payload: jsonb("payload"),
    /** Who decided (CRM user's name or email). */
    actor: text("actor").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    result: jsonb("result"),
  },
  (t) => ({
    pendingIdx: index("update_actions_pending_idx").on(t.processedAt, t.createdAt),
  }),
);

/**
 * Every email the results-update feature sends about a request, so the review
 * page can show the whole exchange. `audience` is "runner" or "timer".
 * `sent_to` describes where it went in words ("the email they typed"); the
 * address on a registration is never stored. Bodies are the plain-text copy,
 * with private links removed.
 */
export const updateMessages = pgTable(
  "update_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => updateRequests.id, { onDelete: "cascade" }),
    audience: text("audience").notNull(),
    kind: text("kind").notNull(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    sentTo: text("sent_to").notNull(),
    sent: boolean("sent").notNull(),
    /** How it went out: "gmail" (the timer's connected Gmail, through the CRM) or "smtp" (the site's backup sender). */
    via: text("via"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    requestIdx: index("update_messages_request_idx").on(t.requestId, t.createdAt),
  }),
);

/**
 * Emails waiting a few seconds for the CRM to send them through the timer's
 * connected Gmail. A row is deleted as soon as it is sent or handed to the
 * backup sender, so no address or private link stays in this table.
 */
export const updateOutbox = pgTable("update_outbox", {
  id: uuid("id").defaultRandom().primaryKey(),
  sendAs: text("send_as").notNull(),
  toAddress: text("to_address").notNull(),
  replyTo: text("reply_to"),
  subject: text("subject").notNull(),
  bodyText: text("body_text").notNull(),
  bodyHtml: text("body_html").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
