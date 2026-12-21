import {
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

/**
 * Server-side OIDC transaction state.
 *
 * The browser only ever holds an opaque, HttpOnly session cookie that maps to
 * `sessions.id`. No ID token, access token or authorization code verifier is
 * ever written to localStorage / sessionStorage (eSignet RP guidance).
 */
export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  state: text("state").notNull(),
  nonce: text("nonce").notNull(),
  codeVerifier: text("code_verifier").notNull(),
  /** Minimum-claims projection only. Phone is stored already masked. */
  claims: jsonb("claims").$type<Record<string, string> | null>(),
  /**
   * Lifecycle: pending (auth request in flight) → awaiting_consent (tokens
   * verified, RP consent not yet granted) → active (cookie issued).
   */
  stage: text("stage").notNull().default("pending"),
  /** Pairwise `sub` — retained so the session survives claim refresh. */
  subFp: text("sub_fp"),
  acr: text("acr"),
  authTime: timestamp("auth_time", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

/** Back-office queue. Bodies are PII-redacted before they are written. */
export const tickets = pgTable(
  "tickets",
  {
    id: serial("id").primaryKey(),
    ref: text("ref").notNull().unique(),
    status: text("status").notNull().default("open"),
    priority: text("priority").notNull().default("normal"),
    locale: text("locale").notNull().default("am"),
    category: text("category").notNull().default("general"),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    /** SHA-256 of the pairwise sub, truncated. Never the raw identifier. */
    requesterFp: text("requester_fp"),
    assignee: text("assignee"),
    resolution: text("resolution"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("tickets_status_idx").on(t.status)],
);

/**
 * Audit trail. Contract: this table and the application log stream must never
 * contain personal data — see `src/lib/redact.ts`.
 */
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: serial("id").primaryKey(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    action: text("action").notNull(),
    outcome: text("outcome").notNull().default("ok"),
    actorFp: text("actor_fp"),
    requestId: text("request_id"),
    /** Redacted key/value detail. `redact()` is applied on write. */
    detail: jsonb("detail").$type<Record<string, unknown>>(),
    severity: integer("severity").notNull().default(1),
  },
  (t) => [index("audit_at_idx").on(t.at)],
);

export type Session = typeof sessions.$inferSelect;
export type Ticket = typeof tickets.$inferSelect;
export type AuditLog = typeof auditLogs.$inferSelect;
