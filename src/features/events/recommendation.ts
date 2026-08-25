import {
  generateSlots,
  isValidLockWindow,
} from "./availability";
import type {
  EventRecord,
  ParseResult,
  ResponseRecord,
} from "./contracts";
import { summarizeEvent } from "./summary";

export type RecommendedWindow = {
  startAt: string;
  endAt: string;
  inCount: number;
  maybeCount: number;
};

export type LockInput = {
  startAt: string;
  confirmBelowQuorum: boolean;
};

export type LockDecision = {
  startAt: string;
  endAt: string;
};

function endAt(startAt: string, durationHours: number): string {
  return new Date(Date.parse(startAt) + durationHours * 60 * 60 * 1000).toISOString();
}

function isAvailableForWindow(response: ResponseRecord, startAt: string, durationHours: number): boolean {
  const available = new Set(response.availableSlotStarts);
  const start = Date.parse(startAt);

  for (let hour = 0; hour < durationHours; hour += 1) {
    if (!available.has(new Date(start + hour * 60 * 60 * 1000).toISOString())) return false;
  }
  return true;
}

function countAvailableForWindow(
  responses: readonly ResponseRecord[],
  rsvp: "in" | "maybe",
  startAt: string,
  durationHours: number,
): number {
  return responses.filter(
    (response) => response.rsvp === rsvp && isAvailableForWindow(response, startAt, durationHours),
  ).length;
}

export function recommendWindow(
  event: EventRecord,
  responses: readonly ResponseRecord[],
): RecommendedWindow | null {
  const candidateSlotStarts = generateSlots(event).map((slot) => slot.startAt);
  const windows = candidateSlotStarts
    .filter((startAt) => isValidLockWindow(candidateSlotStarts, startAt, event.durationHours))
    .map((startAt) => ({
      startAt,
      endAt: endAt(startAt, event.durationHours),
      inCount: countAvailableForWindow(responses, "in", startAt, event.durationHours),
      maybeCount: countAvailableForWindow(responses, "maybe", startAt, event.durationHours),
    }));

  windows.sort((left, right) => right.inCount - left.inCount
    || right.maybeCount - left.maybeCount
    || left.startAt.localeCompare(right.startAt));

  return windows[0] ?? null;
}

export function validateLock(
  event: EventRecord,
  responses: readonly ResponseRecord[],
  input: LockInput,
): ParseResult<LockDecision> {
  if (event.status === "locked") {
    return { ok: false, error: "This invitation is already locked." };
  }

  const candidateSlotStarts = generateSlots(event).map((slot) => slot.startAt);
  if (!isValidLockWindow(candidateSlotStarts, input.startAt, event.durationHours)) {
    return { ok: false, error: "Choose a valid event window." };
  }

  if (countAvailableForWindow(responses, "in", input.startAt, event.durationHours) === 0) {
    return { ok: false, error: "Choose a window with an available In guest." };
  }

  if (!summarizeEvent(event, responses).quorumReached && !input.confirmBelowQuorum) {
    return { ok: false, error: "Confirm that you want to lock before quorum." };
  }

  return {
    ok: true,
    value: {
      startAt: input.startAt,
      endAt: endAt(input.startAt, event.durationHours),
    },
  };
}
