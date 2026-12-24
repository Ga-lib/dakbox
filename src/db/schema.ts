import { sql } from "drizzle-orm";
import {
  bigint, boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex,
} from "drizzle-orm/pg-core";

// Millisecond precision matches JavaScript dates, so pagination cursors compare exactly.
const ts = (name: string) => timestamp(name, { withTimezone: true, precision: 3 });
const createdAt = () => ts("created_at").notNull().defaultNow();

/* ---------- Sign-in (tables used by Better Auth) ---------- */

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  role: text("role", { enum: ["user", "admin", "demo"] }).notNull().default("user"),
  suspendedAt: ts("suspended_at"),
  isSample: boolean("is_sample").notNull().default(false),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [index("user_created_idx").on(t.createdAt)]);

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  token: text("token").notNull().unique(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  expiresAt: ts("expires_at").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [index("session_user_idx").on(t.userId)]);

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: ts("access_token_expires_at"),
  refreshTokenExpiresAt: ts("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [index("account_user_idx").on(t.userId)]);

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [index("verification_identifier_idx").on(t.identifier)]);

export const rateLimit = pgTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

/* ---------- Workspaces and people ---------- */

export const workspace = pgTable("workspace", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  ownerId: text("owner_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  // The plan in force now. Only the billing code changes it.
  plan: text("plan", { enum: ["free", "pro", "business"] }).notNull().default("free"),
  isDemo: boolean("is_demo").notNull().default(false),
  isSample: boolean("is_sample").notNull().default(false),
  createdAt: createdAt(),
}, (t) => [index("workspace_owner_idx").on(t.ownerId)]);

export const member = pgTable("member", {
  workspaceId: text("workspace_id").notNull().references(() => workspace.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  role: text("role", { enum: ["owner", "member"] }).notNull(),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.workspaceId, t.userId] }), index("member_user_idx").on(t.userId)]);

export const invite = pgTable("invite", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull().references(() => workspace.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  createdBy: text("created_by").notNull().references(() => user.id, { onDelete: "cascade" }),
  expiresAt: ts("expires_at").notNull(),
  createdAt: createdAt(),
}, (t) => [index("invite_workspace_idx").on(t.workspaceId)]);

export const apiKey = pgTable("api_key", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull().references(() => workspace.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  prefix: text("prefix").notNull(),
  hash: text("hash").notNull().unique(),
  lastUsedAt: ts("last_used_at"),
  createdAt: createdAt(),
}, (t) => [index("api_key_workspace_idx").on(t.workspaceId)]);

/* ---------- Forms and messages ---------- */

export const form = pgTable("form", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull().references(() => workspace.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  active: boolean("active").notNull().default(true),
  redirectUrl: text("redirect_url"),
  allowedOrigin: text("allowed_origin"),
  webhookUrl: text("webhook_url"),
  webhookSecret: text("webhook_secret").notNull(),
  createdAt: createdAt(),
}, (t) => [index("form_workspace_idx").on(t.workspaceId, t.createdAt)]);

export const submission = pgTable("submission", {
  id: text("id").primaryKey(),
  formId: text("form_id").notNull().references(() => form.id, { onDelete: "cascade" }),
  workspaceId: text("workspace_id").notNull().references(() => workspace.id, { onDelete: "cascade" }),
  data: jsonb("data").$type<Record<string, string>>().notNull(),
  status: text("status", { enum: ["new", "read", "spam"] }).notNull().default("new"),
  // Held messages arrived over the monthly limit. They open after an upgrade.
  held: boolean("held").notNull().default(false),
  origin: text("origin"),
  createdAt: createdAt(),
}, (t) => [
  index("submission_form_idx").on(t.formId, t.createdAt, t.id),
  index("submission_workspace_idx").on(t.workspaceId, t.createdAt),
]);

export const webhookDelivery = pgTable("webhook_delivery", {
  id: text("id").primaryKey(),
  formId: text("form_id").notNull().references(() => form.id, { onDelete: "cascade" }),
  submissionId: text("submission_id").notNull().references(() => submission.id, { onDelete: "cascade" }),
  status: text("status", { enum: ["pending", "delivered", "failed"] }).notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0),
  responseCode: integer("response_code"),
  error: text("error"),
  createdAt: createdAt(),
}, (t) => [index("delivery_form_idx").on(t.formId, t.createdAt)]);

// Devices that get a notification. The row belongs to a sign-in, so signing out ends it.
export const pushDevice = pgTable("push_device", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  sessionId: text("session_id").notNull().references(() => session.id, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: createdAt(),
}, (t) => [index("push_device_user_idx").on(t.userId), index("push_device_session_idx").on(t.sessionId)]);

/* ---------- Usage and billing ---------- */

export const usage = pgTable("usage", {
  workspaceId: text("workspace_id").notNull().references(() => workspace.id, { onDelete: "cascade" }),
  period: text("period").notNull(), // YYYY-MM in UTC
  count: integer("count").notNull().default(0),
  // Text stored this month, spam included. It stops one customer from filling the database.
  bytes: bigint("bytes", { mode: "number" }).notNull().default(0),
}, (t) => [primaryKey({ columns: [t.workspaceId, t.period] })]);

export const subscription = pgTable("subscription", {
  workspaceId: text("workspace_id").primaryKey().references(() => workspace.id, { onDelete: "cascade" }),
  provider: text("provider", { enum: ["sandbox", "stripe"] }).notNull(),
  providerCustomerId: text("provider_customer_id"),
  providerSubscriptionId: text("provider_subscription_id").notNull().unique(),
  plan: text("plan", { enum: ["pro", "business"] }).notNull(),
  status: text("status", { enum: ["active", "past_due", "canceled"] }).notNull(),
  // A cheaper plan the customer picked. It starts at the next renewal.
  nextPlan: text("next_plan", { enum: ["pro", "business"] }),
  periodStart: ts("period_start").notNull(),
  periodEnd: ts("period_end").notNull(),
  cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
  // Time of the newest event applied, so late events cannot undo newer ones.
  lastEventAt: ts("last_event_at").notNull(),
  createdAt: createdAt(),
}, (t) => [index("subscription_status_idx").on(t.status, t.periodEnd)]);

export const invoice = pgTable("invoice", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull().references(() => workspace.id, { onDelete: "cascade" }),
  providerInvoiceId: text("provider_invoice_id").notNull(),
  plan: text("plan", { enum: ["pro", "business"] }).notNull(),
  amountCents: integer("amount_cents").notNull(),
  status: text("status", { enum: ["paid", "failed"] }).notNull(),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex("invoice_provider_idx").on(t.providerInvoiceId),
  index("invoice_workspace_idx").on(t.workspaceId, t.createdAt),
]);

export const checkout = pgTable("checkout", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull().references(() => workspace.id, { onDelete: "cascade" }),
  plan: text("plan", { enum: ["pro", "business"] }).notNull(),
  amountCents: integer("amount_cents").notNull(),
  status: text("status", { enum: ["open", "paid"] }).notNull().default("open"),
  expiresAt: ts("expires_at").notNull(),
  createdAt: createdAt(),
}, (t) => [index("checkout_workspace_idx").on(t.workspaceId)]);

// Every payment event is stored once under its provider id, so a repeat has no effect.
export const billingEvent = pgTable("billing_event", {
  id: text("id").primaryKey(),
  provider: text("provider").notNull(),
  type: text("type").notNull(),
  workspaceId: text("workspace_id").references(() => workspace.id, { onDelete: "cascade" }),
  summary: text("summary").notNull(),
  createdAt: createdAt(),
}, (t) => [index("billing_event_created_idx").on(t.createdAt), index("billing_event_workspace_idx").on(t.workspaceId)]);

/* ---------- Running the service ---------- */

export const auditLog = pgTable("audit_log", {
  id: text("id").primaryKey(),
  actorId: text("actor_id").references(() => user.id, { onDelete: "set null" }),
  actorName: text("actor_name").notNull(),
  workspaceId: text("workspace_id").references(() => workspace.id, { onDelete: "cascade" }),
  action: text("action").notNull(),
  detail: text("detail").notNull().default(""),
  createdAt: createdAt(),
}, (t) => [index("audit_created_idx").on(t.createdAt), index("audit_workspace_idx").on(t.workspaceId, t.createdAt)]);

export const hitCounter = pgTable("hit_counter", {
  key: text("key").notNull(),
  windowStart: ts("window_start").notNull(),
  count: integer("count").notNull().default(1),
}, (t) => [primaryKey({ columns: [t.key, t.windowStart] })]);

export const jobRun = pgTable("job_run", {
  name: text("name").primaryKey(),
  lastRunAt: ts("last_run_at").notNull().default(sql`now()`),
});
