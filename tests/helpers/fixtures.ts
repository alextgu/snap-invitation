import type {
  EventRecord,
  ResponseRecord,
} from "../../src/features/events/contracts";

const eventBase: EventRecord = {
  id: "event_001",
  publicSlug: "lake-hike-september",
  managementTokenHash: "management-token-hash",
  responseRevision: 0,
  title: "Lake hike",
  emoji: "🥾",
  description: "An easy afternoon hike.",
  location: "High Park",
  timezone: "America/Toronto",
  candidateDates: ["2026-09-05"],
  dailyStartHour: 9,
  dailyEndHour: 17,
  durationHours: 2,
  quorum: 2,
  hostEmail: "host@example.com",
  status: "collecting",
  lockedStartAt: null,
  lockedEndAt: null,
  eventgoEventId: null,
  convertedAt: null,
  createdAt: "2026-08-25T12:00:00.000Z",
  updatedAt: "2026-08-25T12:00:00.000Z",
};

const responseBase: ResponseRecord = {
  id: "response_001",
  eventId: "event_001",
  guestIdentityHash: "guest-identity-hash",
  displayName: "Ari",
  rsvp: "in",
  availableSlotStarts: [
    "2026-09-05T13:00:00.000Z",
    "2026-09-05T14:00:00.000Z",
  ],
  createdAt: "2026-08-25T12:30:00.000Z",
  updatedAt: "2026-08-25T12:30:00.000Z",
};

export function eventFixture(overrides: Partial<EventRecord> = {}): EventRecord {
  return { ...eventBase, ...overrides };
}

export function responseFixture(overrides: Partial<ResponseRecord> = {}): ResponseRecord {
  return { ...responseBase, ...overrides };
}
