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
 * Results updates: races open for participant fixes from crews and runners.
 * One row per RunSignup race. award_config drives the "does this change an award?" check.
 */
export const updateRaces = pgTable(
  "update_races",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    /** Short public code used in the runner link: /results/update/<code>. */
    code: text("code").notNull().unique(),
    provider: text("provider").notNull().default("runsignup"),
    providerRaceId: text("provider_race_id").notNull(),
    name: text("name").notNull(),
    awardConfig: jsonb("award_config").notNull(),
    acceptCrew: boolean("accept_crew").notNull().default(false),
    acceptRunners: boolean("accept_runners").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    providerRaceIdx: index("update_races_provider_race_idx").on(t.provider, t.providerRaceId),
  }),
);

/**
 * One participant update request. Statuses:
 * awaiting_email (runner has not clicked the link yet), needs_review, approved,
 * rejected, applied, apply_failed.
 */
export const updateRequests = pgTable(
  "update_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    raceId: uuid("race_id")
      .notNull()
      .references(() => updateRaces.id, { onDelete: "cascade" }),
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
    appliedAt: timestamp("applied_at", { withTimezone: true }),
    /**
     * After a write to RunSignup: waiting (not seen in posted results yet), alerted
     * (Michelle was emailed that it is still missing), reflected (seen and confirmed),
     * gave_up (no results to check against within 14 days).
     */
    verifyStatus: text("verify_status"),
    verifyCheckedAt: timestamp("verify_checked_at", { withTimezone: true }),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
  },
  (t) => ({
    statusIdx: index("update_requests_status_idx").on(t.status, t.createdAt.desc()),
    raceIdx: index("update_requests_race_idx").on(t.raceId, t.createdAt.desc()),
    verifyIdx: index("update_requests_verify_idx").on(t.verifyStatus, t.appliedAt),
  }),
);
