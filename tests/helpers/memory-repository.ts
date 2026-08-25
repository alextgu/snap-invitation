import type { EventRecord, InvitationRecord, ResponseRecord } from "../../src/features/events/contracts";
import type { EventsRepository } from "../../src/features/events/repository";

type InitialState = {
  events?: EventRecord[];
  invitations?: InvitationRecord[];
  responses?: ResponseRecord[];
};

function cloneEvent(event: EventRecord): EventRecord {
  return { ...event, candidateDates: [...event.candidateDates] };
}

function cloneResponse(response: ResponseRecord): ResponseRecord {
  return { ...response, availableSlotStarts: [...response.availableSlotStarts] };
}

export function createMemoryEventsRepository(initial: InitialState = {}): EventsRepository {
  const events = new Map((initial.events ?? []).map((event) => [event.id, cloneEvent(event)]));
  const invitations = new Map((initial.invitations ?? []).map((invitation) => [invitation.id, { ...invitation }]));
  const responses = new Map((initial.responses ?? []).map((response) => [`${response.eventId}:${response.guestIdentityHash}`, cloneResponse(response)]));
  const rateLimits = new Map<string, number>();

  return {
    async insertEvent(event) {
      if (events.has(event.id) || [...events.values()].some((stored) => stored.publicSlug === event.publicSlug || stored.managementTokenHash === event.managementTokenHash)) {
        throw new Error("Event already exists.");
      }
      events.set(event.id, cloneEvent(event));
      return cloneEvent(event);
    },
    async findEventBySlug(slug) {
      const event = [...events.values()].find((stored) => stored.publicSlug === slug);
      return event ? cloneEvent(event) : null;
    },
    async findEventByManagementHash(hash) {
      const event = [...events.values()].find((stored) => stored.managementTokenHash === hash);
      return event ? cloneEvent(event) : null;
    },
    async replaceManagementHash(eventId, expectedEmail, nextHash, updatedAt) {
      const event = events.get(eventId);
      if (!event || !event.hostEmail || event.hostEmail.trim().toLowerCase() !== expectedEmail.trim().toLowerCase()) return false;
      if ([...events.values()].some((stored) => stored.id !== eventId && stored.managementTokenHash === nextHash)) throw new Error("Management token already exists.");
      event.managementTokenHash = nextHash;
      event.updatedAt = updatedAt;
      return true;
    },
    async insertInvitations(records) {
      for (const record of records) {
        if (!events.has(record.eventId) || invitations.has(record.id) || [...invitations.values()].some((stored) => stored.tokenHash === record.tokenHash)) {
          throw new Error("Invitation already exists.");
        }
      }
      for (const record of records) invitations.set(record.id, { ...record });
      return records.map((record) => ({ ...record }));
    },
    async findInvitation(eventId, tokenHash) {
      const invitation = [...invitations.values()].find((stored) => stored.eventId === eventId && stored.tokenHash === tokenHash);
      return invitation ? { ...invitation } : null;
    },
    async findResponse(eventId, guestIdentityHash) {
      const response = responses.get(`${eventId}:${guestIdentityHash}`);
      return response ? cloneResponse(response) : null;
    },
    async listResponses(eventId) {
      return [...responses.values()].filter((response) => response.eventId === eventId)
        .sort((left, right) => left.createdAt.localeCompare(right.createdAt)).map(cloneResponse);
    },
    async getResponseSnapshot(eventId) {
      const event = events.get(eventId);
      if (!event) return null;
      return {
        responses: [...responses.values()].filter((response) => response.eventId === eventId)
          .sort((left, right) => left.createdAt.localeCompare(right.createdAt)).map(cloneResponse),
        revision: event.responseRevision,
      };
    },
    async upsertResponseIfCollecting(response) {
      const event = events.get(response.eventId);
      if (!event) throw new Error("Event does not exist.");
      if (event.status !== "collecting") return null;
      const key = `${response.eventId}:${response.guestIdentityHash}`;
      const current = responses.get(key);
      const next = cloneResponse({ ...response, createdAt: current?.createdAt ?? response.createdAt });
      responses.set(key, next);
      event.responseRevision += 1;
      event.updatedAt = response.updatedAt;
      return cloneResponse(next);
    },
    async lockEvent(eventId, startAt, endAt, updatedAt, expectedResponseRevision) {
      const event = events.get(eventId);
      if (!event || event.status !== "collecting" || event.responseRevision !== expectedResponseRevision) return null;
      event.status = "locked";
      event.lockedStartAt = startAt;
      event.lockedEndAt = endAt;
      event.updatedAt = updatedAt;
      return cloneEvent(event);
    },
    async consumeRateLimit(bucket, keyHash, windowStart, _windowEnd, limit) {
      const key = `${bucket}:${keyHash}:${windowStart}`;
      const count = rateLimits.get(key) ?? 0;
      if (count >= limit) return false;
      rateLimits.set(key, count + 1);
      return true;
    },
    async deleteEligibleEvents(now) {
      const ids = [...events.values()].filter((event) =>
        (event.status === "locked" && event.lockedEndAt !== null && event.lockedEndAt <= now) ||
        (event.status === "collecting" && event.updatedAt <= now),
      ).map((event) => event.id);
      for (const id of ids) {
        events.delete(id);
        for (const [invitationId, invitation] of invitations) if (invitation.eventId === id) invitations.delete(invitationId);
        for (const [responseId, response] of responses) if (response.eventId === id) responses.delete(responseId);
      }
      return ids.length;
    },
  };
}
