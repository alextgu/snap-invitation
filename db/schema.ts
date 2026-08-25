import { sql } from "drizzle-orm";
import { check, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const events = sqliteTable("events", {
  id: text("id").primaryKey(),
  publicSlug: text("public_slug").notNull(),
  managementTokenHash: text("management_token_hash").notNull(),
  responseRevision: integer("response_revision").notNull().default(0),
  title: text("title").notNull(),
  emoji: text("emoji").notNull(),
  description: text("description"),
  location: text("location"),
  timezone: text("timezone").notNull(),
  candidateDatesJson: text("candidate_dates_json").notNull(),
  dailyStartHour: integer("daily_start_hour").notNull(),
  dailyEndHour: integer("daily_end_hour").notNull(),
  durationHours: integer("duration_hours").notNull(),
  quorum: integer("quorum").notNull(),
  hostEmail: text("host_email"),
  status: text("status", { enum: ["collecting", "locked"] }).notNull(),
  lockedStartAt: text("locked_start_at"),
  lockedEndAt: text("locked_end_at"),
  eventgoEventId: text("eventgo_event_id"),
  convertedAt: text("converted_at"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  check("events_status_check", sql`${table.status} in ('collecting', 'locked')`),
  uniqueIndex("events_public_slug_unique").on(table.publicSlug),
  uniqueIndex("events_management_token_unique").on(table.managementTokenHash),
]);

export const responses = sqliteTable("responses", {
  id: text("id").primaryKey(),
  eventId: text("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  guestIdentityHash: text("guest_identity_hash").notNull(),
  displayName: text("display_name").notNull(),
  rsvp: text("rsvp", { enum: ["in", "maybe", "out"] }).notNull(),
  availableSlotStartsJson: text("available_slot_starts_json").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  check("responses_rsvp_check", sql`${table.rsvp} in ('in', 'maybe', 'out')`),
  uniqueIndex("responses_event_guest_unique").on(table.eventId, table.guestIdentityHash),
]);

export const invitations = sqliteTable("invitations", {
  id: text("id").primaryKey(),
  eventId: text("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull(),
  guestIdentityHash: text("guest_identity_hash").notNull(),
  suggestedName: text("suggested_name"),
  createdAt: text("created_at").notNull(),
}, (table) => [
  uniqueIndex("invitations_token_unique").on(table.tokenHash),
]);

export const rateLimitWindows = sqliteTable("rate_limit_windows", {
  bucket: text("bucket").notNull(),
  keyHash: text("key_hash").notNull(),
  windowStart: text("window_start").notNull(),
  windowEnd: text("window_end").notNull(),
  count: integer("count").notNull(),
}, (table) => [
  uniqueIndex("rate_limit_windows_bucket_key_window_unique").on(table.bucket, table.keyHash, table.windowStart),
]);
