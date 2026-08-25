import type { PublicEventPayload } from "../../../src/features/events/service";

type ConfirmedCardEvent = {
  title: string;
  emoji: string;
  timezone: string;
  lockedStartAt: string;
  lockedEndAt: string;
};

export type GuestPageModel =
  | { kind: "collecting"; rsvpProps: { event: PublicEventPayload } }
  | { kind: "confirmed"; cardProps: { event: ConfirmedCardEvent; inCount: number } };

export function buildGuestPageModel<Payload extends PublicEventPayload>(payload: Payload): GuestPageModel {
  const { event, summary } = payload;
  if (event.status === "locked"
    && event.lockedStartAt
    && event.lockedEndAt
    && typeof summary.inCount === "number") {
    return {
      kind: "confirmed",
      cardProps: {
        event: {
          title: event.title,
          emoji: event.emoji,
          timezone: event.timezone,
          lockedStartAt: event.lockedStartAt,
          lockedEndAt: event.lockedEndAt,
        },
        inCount: summary.inCount,
      },
    };
  }

  return {
    kind: "collecting",
    rsvpProps: {
      event: {
        event: {
          publicSlug: event.publicSlug,
          title: event.title,
          emoji: event.emoji,
          description: event.description,
          location: event.location,
          timezone: event.timezone,
          candidateDates: [...event.candidateDates],
          dailyStartHour: event.dailyStartHour,
          dailyEndHour: event.dailyEndHour,
          durationHours: event.durationHours,
          quorum: event.quorum,
          status: event.status,
          lockedStartAt: event.lockedStartAt,
          lockedEndAt: event.lockedEndAt,
          createdAt: event.createdAt,
          updatedAt: event.updatedAt,
        },
        summary: {
          responseCount: summary.responseCount,
          quorumReached: summary.quorumReached,
          presentationStage: summary.presentationStage,
        },
      },
    },
  };
}
