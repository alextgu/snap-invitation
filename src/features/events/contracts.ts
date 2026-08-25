export type EventStatus = "collecting" | "locked";
export type Rsvp = "in" | "maybe" | "out";
export type PresentationStage = "spark" | "gathering" | "ready" | "confirmed";

export type ParseResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

export type CreateEventInput = {
  title: string;
  emoji: string;
  description: string | null;
  location: string | null;
  timezone: string;
  candidateDates: string[];
  dailyStartHour: number;
  dailyEndHour: number;
  durationHours: number;
  quorum: number;
  hostEmail: string | null;
};

export type UpsertResponseInput = {
  displayName: string;
  rsvp: Rsvp;
  availableSlotStarts: string[];
};

export type EventRecord = CreateEventInput & {
  id: string;
  publicSlug: string;
  managementTokenHash: string;
  responseRevision: number;
  status: EventStatus;
  lockedStartAt: string | null;
  lockedEndAt: string | null;
  eventgoEventId: string | null;
  convertedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ResponseRecord = UpsertResponseInput & {
  id: string;
  eventId: string;
  guestIdentityHash: string;
  createdAt: string;
  updatedAt: string;
};

export type InvitationRecord = {
  id: string;
  eventId: string;
  tokenHash: string;
  guestIdentityHash: string;
  suggestedName: string | null;
  createdAt: string;
};
