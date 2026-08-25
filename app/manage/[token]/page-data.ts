import { generateSlots, isValidLockWindow, type AvailabilitySlot } from "../../../src/features/events/availability";
import type { EventSummary } from "../../../src/features/events/summary";
import type { RecommendedWindow } from "../../../src/features/events/recommendation";
import type { EventStatus, PresentationStage, Rsvp } from "../../../src/features/events/contracts";
import type { LockWindowOption, ManagedDashboardPayload } from "./manage-dashboard";

type PageDataFetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export type ManagedDashboardPageData =
  | {
    kind: "ready";
    initialPayload: ManagedDashboardPayload;
    slots: AvailabilitySlot[];
    lockWindows: LockWindowOption[];
    publicUrl: string;
  }
  | { kind: "not-found" }
  | { kind: "error" };

type SourceEvent = ManagedDashboardPayload["event"] & {
  candidateDates: string[];
  dailyStartHour: number;
  dailyEndHour: number;
  durationHours: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sourceEvent(value: unknown): SourceEvent | null {
  if (!isRecord(value)) return null;
  const status: EventStatus | null = value.status === "collecting" || value.status === "locked" ? value.status : null;
  if (
    typeof value.publicSlug !== "string"
    || typeof value.title !== "string"
    || typeof value.emoji !== "string"
    || typeof value.timezone !== "string"
    || typeof value.quorum !== "number"
    || !status
    || (value.lockedStartAt !== null && typeof value.lockedStartAt !== "string")
    || (value.lockedEndAt !== null && typeof value.lockedEndAt !== "string")
    || !Array.isArray(value.candidateDates)
    || value.candidateDates.some((date) => typeof date !== "string")
    || typeof value.dailyStartHour !== "number"
    || typeof value.dailyEndHour !== "number"
    || typeof value.durationHours !== "number"
  ) return null;
  return {
    publicSlug: value.publicSlug,
    title: value.title,
    emoji: value.emoji,
    timezone: value.timezone,
    quorum: value.quorum,
    status,
    lockedStartAt: value.lockedStartAt as string | null,
    lockedEndAt: value.lockedEndAt as string | null,
    candidateDates: [...value.candidateDates] as string[],
    dailyStartHour: value.dailyStartHour,
    dailyEndHour: value.dailyEndHour,
    durationHours: value.durationHours,
  };
}

function privateResponses(value: unknown): ManagedDashboardPayload["responses"] | null {
  if (!Array.isArray(value)) return null;
  const responses = value.flatMap((response): ManagedDashboardPayload["responses"] => {
    if (!isRecord(response)
      || typeof response.displayName !== "string"
      || (response.rsvp !== "in" && response.rsvp !== "maybe" && response.rsvp !== "out")
      || !Array.isArray(response.availableSlotStarts)
      || response.availableSlotStarts.some((start) => typeof start !== "string")) return [];
    return [{
      displayName: response.displayName,
      rsvp: response.rsvp as Rsvp,
      availableSlotStarts: [...response.availableSlotStarts] as string[],
    }];
  });
  return responses.length === value.length ? responses : null;
}

function summary(value: unknown): EventSummary | null {
  if (!isRecord(value) || !Array.isArray(value.slots)) return null;
  const stages: PresentationStage[] = ["spark", "gathering", "ready", "confirmed"];
  if (
    typeof value.responseCount !== "number"
    || typeof value.inCount !== "number"
    || typeof value.maybeCount !== "number"
    || typeof value.outCount !== "number"
    || typeof value.quorumReached !== "boolean"
    || !stages.includes(value.presentationStage as PresentationStage)
    || value.slots.some((slot) => !isRecord(slot)
      || typeof slot.startAt !== "string"
      || typeof slot.inCount !== "number"
      || typeof slot.maybeCount !== "number")
  ) return null;
  return {
    responseCount: value.responseCount,
    inCount: value.inCount,
    maybeCount: value.maybeCount,
    outCount: value.outCount,
    quorumReached: value.quorumReached,
    presentationStage: value.presentationStage as PresentationStage,
    slots: value.slots.map((slot) => {
      const source = slot as Record<string, unknown>;
      return {
        startAt: source.startAt as string,
        inCount: source.inCount as number,
        maybeCount: source.maybeCount as number,
      };
    }),
  };
}

function recommendation(value: unknown): RecommendedWindow | null | undefined {
  if (value === null) return null;
  return isRecord(value)
    && typeof value.startAt === "string"
    && typeof value.endAt === "string"
    && typeof value.inCount === "number"
    && typeof value.maybeCount === "number"
    ? {
      startAt: value.startAt,
      endAt: value.endAt,
      inCount: value.inCount,
      maybeCount: value.maybeCount,
    }
    : undefined;
}

function dashboardModel(value: unknown): { event: SourceEvent; payload: ManagedDashboardPayload } | null {
  if (!isRecord(value)) return null;
  const event = sourceEvent(value.event);
  const responses = privateResponses(value.responses);
  const eventSummary = summary(value.summary);
  const recommended = recommendation(value.recommendation);
  if (!event || !responses || !eventSummary || recommended === undefined) return null;
  return {
    event,
    payload: {
      event: {
        publicSlug: event.publicSlug,
        title: event.title,
        emoji: event.emoji,
        timezone: event.timezone,
        quorum: event.quorum,
        status: event.status,
        lockedStartAt: event.lockedStartAt,
        lockedEndAt: event.lockedEndAt,
      },
      responses,
      summary: eventSummary,
      recommendation: recommended,
    },
  };
}

function addHours(startAt: string, hours: number): string {
  return new Date(Date.parse(startAt) + hours * 60 * 60 * 1000).toISOString();
}

export async function loadManagedDashboardPage(
  fetcher: PageDataFetcher,
  origin: string,
  managementToken: string,
): Promise<ManagedDashboardPageData> {
  try {
    const response = await fetcher(
      `${origin.replace(/\/+$/, "")}/api/manage/${encodeURIComponent(managementToken)}`,
      { cache: "no-store" },
    );
    if (response.status === 404) return { kind: "not-found" };
    if (!response.ok) return { kind: "error" };
    const parsed = dashboardModel(await response.json().catch(() => null));
    if (!parsed) return { kind: "error" };

    const slots = generateSlots(parsed.event);
    const starts = slots.map((slot) => slot.startAt);
    const lockWindows = starts
      .filter((startAt) => isValidLockWindow(starts, startAt, parsed.event.durationHours))
      .map((startAt) => ({ startAt, endAt: addHours(startAt, parsed.event.durationHours) }));
    return {
      kind: "ready",
      initialPayload: parsed.payload,
      slots,
      lockWindows,
      publicUrl: new URL(`/e/${encodeURIComponent(parsed.event.publicSlug)}`, `${origin.replace(/\/+$/, "")}/`).toString(),
    };
  } catch {
    return { kind: "error" };
  }
}
