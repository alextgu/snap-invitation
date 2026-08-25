import type {
  CreateEventInput,
  ParseResult,
  Rsvp,
  UpsertResponseInput,
} from "./contracts";

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_INSTANT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const RSVP_VALUES: readonly Rsvp[] = ["in", "maybe", "out"];

type InputObject = Record<string, unknown>;

function failure<T>(error: string): ParseResult<T> {
  return { ok: false, error };
}

function isObject(value: unknown): value is InputObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionalText(value: unknown): string | null | undefined {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return undefined;
  const normalized = value.trim();
  return normalized === "" ? null : normalized;
}

function isCalendarDate(value: string): boolean {
  const match = DATE_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

function isValidTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format();
    return true;
  } catch {
    return false;
  }
}

function isCanonicalIsoInstant(value: string): boolean {
  if (!ISO_INSTANT_PATTERN.test(value)) return false;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === value;
}

function isWholeNumberInRange(value: unknown, minimum: number, maximum: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= minimum && value <= maximum;
}

export function parseCreateEventInput(input: unknown): ParseResult<CreateEventInput> {
  if (!isObject(input)) return failure("Enter invitation details.");

  const title = typeof input.title === "string" ? input.title.trim() : "";
  if (title === "") return failure("Title is required.");

  const emoji = typeof input.emoji === "string" ? input.emoji.trim() : "";
  if (emoji === "") return failure("Emoji is required.");

  const description = optionalText(input.description);
  if (description === undefined) return failure("Description must be text.");

  const location = optionalText(input.location);
  if (location === undefined) return failure("Location must be text.");

  const timezone = typeof input.timezone === "string" ? input.timezone.trim() : "";
  if (!isValidTimezone(timezone)) return failure("Choose a valid IANA timezone.");

  if (!Array.isArray(input.candidateDates) || !input.candidateDates.every((date) => typeof date === "string" && isCalendarDate(date))) {
    return failure("Candidate dates must be valid local calendar dates.");
  }
  const candidateDates = [...new Set(input.candidateDates)];
  if (candidateDates.length < 1 || candidateDates.length > 7) {
    return failure("Choose between one and seven candidate dates.");
  }

  const dailyStartHour = input.dailyStartHour;
  const dailyEndHour = input.dailyEndHour;
  if (!isWholeNumberInRange(dailyStartHour, 0, 23)
    || !isWholeNumberInRange(dailyEndHour, 1, 24)
    || dailyEndHour <= dailyStartHour) {
    return failure("Choose a valid daily window.");
  }

  const durationHours = input.durationHours;
  if (!isWholeNumberInRange(durationHours, 1, 4)) {
    return failure("Duration must be a whole number from one to four hours.");
  }
  if (dailyEndHour - dailyStartHour < durationHours) {
    return failure("The daily window must fit the event duration.");
  }

  const quorum = input.quorum;
  if (!isWholeNumberInRange(quorum, 2, 50)) {
    return failure("Quorum must be a whole number from two to fifty.");
  }

  const hostEmail = optionalText(input.hostEmail);
  if (hostEmail === undefined || (hostEmail !== null && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(hostEmail))) {
    return failure("Enter a valid recovery email.");
  }

  return {
    ok: true,
    value: {
      title,
      emoji,
      description,
      location,
      timezone,
      candidateDates,
      dailyStartHour,
      dailyEndHour,
      durationHours,
      quorum,
      hostEmail: hostEmail?.toLowerCase() ?? null,
    },
  };
}

export function parseResponseInput(input: unknown): ParseResult<UpsertResponseInput> {
  if (!isObject(input)) return failure("Enter your response.");

  const displayName = typeof input.displayName === "string" ? input.displayName.trim() : "";
  if (displayName === "") return failure("Display name is required.");

  const rsvp = input.rsvp;
  if (typeof rsvp !== "string" || !RSVP_VALUES.includes(rsvp as Rsvp)) {
    return failure("Choose In, Maybe, or Out.");
  }

  const rawSlots = input.availableSlotStarts === undefined ? [] : input.availableSlotStarts;
  if (!Array.isArray(rawSlots) || !rawSlots.every((slot) => typeof slot === "string" && isCanonicalIsoInstant(slot))) {
    return failure("Availability must contain ISO instants.");
  }
  const availableSlotStarts = [...new Set(rawSlots)];
  if (rsvp !== "out" && availableSlotStarts.length === 0) {
    return failure("Choose at least one time that works.");
  }

  return { ok: true, value: { displayName, rsvp: rsvp as Rsvp, availableSlotStarts } };
}
