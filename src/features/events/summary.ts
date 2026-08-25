import { generateSlots } from "./availability";
import type {
  EventRecord,
  PresentationStage,
  ResponseRecord,
} from "./contracts";

export type SlotSummary = {
  startAt: string;
  inCount: number;
  maybeCount: number;
  availableCount: number;
};

export type EventSummary = {
  responseCount: number;
  inCount: number;
  maybeCount: number;
  outCount: number;
  quorumReached: boolean;
  presentationStage: PresentationStage;
  slots: SlotSummary[];
};

function presentationStage(
  event: EventRecord,
  responseCount: number,
  quorumReached: boolean,
): PresentationStage {
  if (event.status === "locked") return "confirmed";
  if (responseCount === 0) return "spark";
  return quorumReached ? "ready" : "gathering";
}

export function summarizeEvent(event: EventRecord, responses: readonly ResponseRecord[]): EventSummary {
  const inResponses = responses.filter((response) => response.rsvp === "in");
  const maybeResponses = responses.filter((response) => response.rsvp === "maybe");
  const inCount = inResponses.length;
  const maybeCount = maybeResponses.length;
  const outCount = responses.length - inCount - maybeCount;
  const quorumReached = inCount >= event.quorum;

  return {
    responseCount: responses.length,
    inCount,
    maybeCount,
    outCount,
    quorumReached,
    presentationStage: presentationStage(event, responses.length, quorumReached),
    slots: generateSlots(event).map(({ startAt }) => {
      const slotInCount = countAvailable(inResponses, startAt);
      const slotMaybeCount = countAvailable(maybeResponses, startAt);
      return {
        startAt,
        inCount: slotInCount,
        maybeCount: slotMaybeCount,
        availableCount: slotInCount + slotMaybeCount,
      };
    }),
  };
}

function countAvailable(responses: readonly ResponseRecord[], startAt: string): number {
  return responses.filter((response) => response.availableSlotStarts.includes(startAt)).length;
}
