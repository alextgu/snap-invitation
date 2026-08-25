import type { D1DatabaseBinding } from "../../../db";
import type { EventRecord, InvitationRecord, ResponseRecord } from "./contracts";

export type ResponseSnapshot = {
  responses: ResponseRecord[];
  revision: number;
};

export interface EventsRepository {
  insertEvent(event: EventRecord): Promise<EventRecord>;
  findEventBySlug(slug: string): Promise<EventRecord | null>;
  findEventByManagementHash(hash: string): Promise<EventRecord | null>;
  replaceManagementHash(eventId: string, expectedEmail: string, nextHash: string, updatedAt: string): Promise<boolean>;
  insertInvitations(records: InvitationRecord[]): Promise<InvitationRecord[]>;
  findInvitation(eventId: string, tokenHash: string): Promise<InvitationRecord | null>;
  findResponse(eventId: string, guestIdentityHash: string): Promise<ResponseRecord | null>;
  listResponses(eventId: string): Promise<ResponseRecord[]>;
  getResponseSnapshot(eventId: string): Promise<ResponseSnapshot | null>;
  upsertResponseIfCollecting(response: ResponseRecord): Promise<ResponseRecord | null>;
  lockEvent(eventId: string, startAt: string, endAt: string, updatedAt: string, expectedResponseRevision: number): Promise<EventRecord | null>;
  consumeRateLimit(bucket: string, keyHash: string, windowStart: string, windowEnd: string, limit: number): Promise<boolean>;
  deleteEligibleEvents(now: string): Promise<number>;
}

type D1Result = {
  meta?: { changes?: number };
  results?: unknown[];
};
type D1Statement = {
  bind(...values: unknown[]): D1Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<D1Result>;
};

type D1RepositoryBinding = Omit<D1DatabaseBinding, "prepare" | "batch"> & {
  prepare(query: string): D1Statement;
  batch(statements: D1Statement[]): Promise<D1Result[]>;
};

type EventRow = Omit<EventRecord, "candidateDates" | "dailyStartHour" | "dailyEndHour" | "durationHours" | "quorum"> & {
  candidateDates: string;
  dailyStartHour: number;
  dailyEndHour: number;
  durationHours: number;
  quorum: number;
};

type ResponseRow = Omit<ResponseRecord, "availableSlotStarts"> & { availableSlotStarts: string };

function eventFromRow(row: EventRow): EventRecord {
  return { ...row, candidateDates: JSON.parse(row.candidateDates) as string[] };
}

function responseFromRow(row: ResponseRow): ResponseRecord {
  return { ...row, availableSlotStarts: JSON.parse(row.availableSlotStarts) as string[] };
}

function changes(result: D1Result): number {
  return result.meta?.changes ?? 0;
}

const eventColumns = `
  id, public_slug AS publicSlug, management_token_hash AS managementTokenHash,
  response_revision AS responseRevision,
  title, emoji, description, location, timezone, candidate_dates_json AS candidateDates,
  daily_start_hour AS dailyStartHour, daily_end_hour AS dailyEndHour,
  duration_hours AS durationHours, quorum, host_email AS hostEmail, status,
  locked_start_at AS lockedStartAt, locked_end_at AS lockedEndAt,
  eventgo_event_id AS eventgoEventId, converted_at AS convertedAt,
  created_at AS createdAt, updated_at AS updatedAt`;

const responseColumns = `
  id, event_id AS eventId, guest_identity_hash AS guestIdentityHash,
  display_name AS displayName, rsvp, available_slot_starts_json AS availableSlotStarts,
  created_at AS createdAt, updated_at AS updatedAt`;

export function createD1EventsRepository(database: D1DatabaseBinding): EventsRepository {
  const d1 = database as D1RepositoryBinding;

  async function findEvent(where: string, value: string): Promise<EventRecord | null> {
    const row = await d1.prepare(`SELECT ${eventColumns} FROM events WHERE ${where} = ?`).bind(value).first<EventRow>();
    return row ? eventFromRow(row) : null;
  }

  async function findResponse(eventId: string, guestIdentityHash: string): Promise<ResponseRecord | null> {
    const row = await d1.prepare(`SELECT ${responseColumns} FROM responses
      WHERE event_id = ? AND guest_identity_hash = ?`).bind(eventId, guestIdentityHash).first<ResponseRow>();
    return row ? responseFromRow(row) : null;
  }

  async function listResponses(eventId: string): Promise<ResponseRecord[]> {
    const { results } = await d1.prepare(`SELECT ${responseColumns} FROM responses
      WHERE event_id = ? ORDER BY created_at ASC`).bind(eventId).all<ResponseRow>();
    return results.map(responseFromRow);
  }

  return {
    async insertEvent(event) {
      await d1.prepare(`INSERT INTO events (
        id, public_slug, management_token_hash, response_revision, title, emoji, description, location, timezone,
        candidate_dates_json, daily_start_hour, daily_end_hour, duration_hours, quorum, host_email,
        status, locked_start_at, locked_end_at, eventgo_event_id, converted_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(event.id, event.publicSlug, event.managementTokenHash, event.responseRevision, event.title, event.emoji, event.description, event.location, event.timezone,
          JSON.stringify(event.candidateDates), event.dailyStartHour, event.dailyEndHour, event.durationHours, event.quorum, event.hostEmail,
          event.status, event.lockedStartAt, event.lockedEndAt, event.eventgoEventId, event.convertedAt, event.createdAt, event.updatedAt)
        .run();
      return event;
    },
    findEventBySlug: (slug) => findEvent("public_slug", slug),
    findEventByManagementHash: (hash) => findEvent("management_token_hash", hash),
    async replaceManagementHash(eventId, expectedEmail, nextHash, updatedAt) {
      const result = await d1.prepare(`UPDATE events
        SET management_token_hash = ?, updated_at = ?
        WHERE id = ? AND lower(trim(host_email)) = lower(trim(?))`)
        .bind(nextHash, updatedAt, eventId, expectedEmail).run();
      return changes(result) === 1;
    },
    async insertInvitations(records) {
      for (const record of records) {
        await d1.prepare(`INSERT INTO invitations
          (id, event_id, token_hash, guest_identity_hash, suggested_name, created_at)
          VALUES (?, ?, ?, ?, ?, ?)`)
          .bind(record.id, record.eventId, record.tokenHash, record.guestIdentityHash, record.suggestedName, record.createdAt).run();
      }
      return records;
    },
    async findInvitation(eventId, tokenHash) {
      return d1.prepare(`SELECT id, event_id AS eventId, token_hash AS tokenHash,
        guest_identity_hash AS guestIdentityHash, suggested_name AS suggestedName, created_at AS createdAt
        FROM invitations WHERE event_id = ? AND token_hash = ?`).bind(eventId, tokenHash).first<InvitationRecord>();
    },
    findResponse,
    listResponses,
    async getResponseSnapshot(eventId) {
      const [responseResult, eventResult] = await d1.batch([
        d1.prepare(`SELECT ${responseColumns} FROM responses
          WHERE event_id = ? ORDER BY created_at ASC`).bind(eventId),
        d1.prepare("SELECT response_revision AS responseRevision FROM events WHERE id = ?").bind(eventId),
      ]);
      const revisionRow = eventResult?.results?.[0] as { responseRevision: number } | undefined;
      if (!revisionRow) return null;
      return {
        responses: ((responseResult?.results ?? []) as ResponseRow[]).map(responseFromRow),
        revision: revisionRow.responseRevision,
      };
    },
    async upsertResponseIfCollecting(response) {
      const [, revisionResult] = await d1.batch([
        d1.prepare(`INSERT INTO responses
        (id, event_id, guest_identity_hash, display_name, rsvp, available_slot_starts_json, created_at, updated_at)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM events WHERE id = ? AND status = 'collecting')
        ON CONFLICT(event_id, guest_identity_hash) DO UPDATE SET
          display_name = excluded.display_name,
          rsvp = excluded.rsvp,
          available_slot_starts_json = excluded.available_slot_starts_json,
          updated_at = excluded.updated_at
        WHERE EXISTS (SELECT 1 FROM events WHERE id = ? AND status = 'collecting')`)
        .bind(response.id, response.eventId, response.guestIdentityHash, response.displayName, response.rsvp,
          JSON.stringify(response.availableSlotStarts), response.createdAt, response.updatedAt, response.eventId, response.eventId),
        d1.prepare(`UPDATE events SET response_revision = response_revision + 1, updated_at = ?
          WHERE id = ? AND status = 'collecting'`).bind(response.updatedAt, response.eventId),
      ]);
      if (changes(revisionResult ?? {}) !== 1) return null;
      const persisted = await findResponse(response.eventId, response.guestIdentityHash);
      if (!persisted) throw new Error("Response upsert did not persist.");
      return persisted;
    },
    async lockEvent(eventId, startAt, endAt, updatedAt, expectedResponseRevision) {
      const result = await d1.prepare(`UPDATE events
        SET status = 'locked', locked_start_at = ?, locked_end_at = ?, updated_at = ?
        WHERE id = ? AND status = 'collecting' AND response_revision = ?`)
        .bind(startAt, endAt, updatedAt, eventId, expectedResponseRevision).run();
      return changes(result) === 1 ? findEvent("id", eventId) : null;
    },
    async consumeRateLimit(bucket, keyHash, windowStart, windowEnd, limit) {
      const result = await d1.prepare(`INSERT INTO rate_limit_windows
        (bucket, key_hash, window_start, window_end, count) VALUES (?, ?, ?, ?, 1)
        ON CONFLICT(bucket, key_hash, window_start) DO UPDATE SET count = count + 1
        WHERE count < ?`).bind(bucket, keyHash, windowStart, windowEnd, limit).run();
      return changes(result) === 1;
    },
    async deleteEligibleEvents(now) {
      const result = await d1.prepare(`DELETE FROM events WHERE
        (status = 'locked' AND locked_end_at <= ?) OR
        (status = 'collecting' AND updated_at <= ?)`)
        .bind(now, now).run();
      return changes(result);
    },
  };
}
