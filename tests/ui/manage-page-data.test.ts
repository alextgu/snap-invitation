import { expect, test, vi } from "vitest";
import { loadManagedDashboardPage } from "../../app/manage/[token]/page-data";

const managedApiPayload = {
  event: {
    id: "internal-event-id",
    publicSlug: "lake-hike",
    title: "Lake hike",
    emoji: "🥾",
    description: null,
    location: null,
    timezone: "America/Toronto",
    candidateDates: ["2026-09-05"],
    dailyStartHour: 9,
    dailyEndHour: 12,
    durationHours: 2,
    quorum: 2,
    hostEmail: "private@example.com",
    status: "collecting",
    lockedStartAt: null,
    lockedEndAt: null,
    eventgoEventId: null,
    convertedAt: null,
    createdAt: "2026-08-25T12:00:00.000Z",
    updatedAt: "2026-08-25T12:00:00.000Z",
  },
  responses: [{
    id: "internal-response-id",
    eventId: "internal-event-id",
    guestIdentityHash: "private-identity-hash",
    displayName: "Ari",
    rsvp: "in",
    availableSlotStarts: ["2026-09-05T13:00:00.000Z"],
    createdAt: "2026-08-25T12:00:00.000Z",
    updatedAt: "2026-08-25T12:00:00.000Z",
  }],
  summary: {
    privateSummaryMarker: "private-summary-marker",
    responseCount: 1,
    inCount: 1,
    maybeCount: 0,
    outCount: 0,
    quorumReached: false,
    presentationStage: "gathering",
    slots: [
      { startAt: "2026-09-05T13:00:00.000Z", inCount: 1, maybeCount: 0 },
      { startAt: "2026-09-05T14:00:00.000Z", inCount: 1, maybeCount: 0 },
      { startAt: "2026-09-05T15:00:00.000Z", inCount: 0, maybeCount: 0 },
    ],
  },
  recommendation: {
    privateRecommendationMarker: "private-recommendation-marker",
    startAt: "2026-09-05T13:00:00.000Z",
    endAt: "2026-09-05T15:00:00.000Z",
    inCount: 1,
    maybeCount: 0,
  },
};

test("loads private page data without caching or serializing repository identifiers", async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(managedApiPayload)));

  const result = await loadManagedDashboardPage(fetcher, "https://invite.eventgo.ai", "manage/token");

  expect(fetcher).toHaveBeenCalledWith(
    "https://invite.eventgo.ai/api/manage/manage%2Ftoken",
    { cache: "no-store" },
  );
  expect(result.kind).toBe("ready");
  if (result.kind !== "ready") throw new Error("expected ready model");
  expect(result.lockWindows).toEqual([
    { startAt: "2026-09-05T13:00:00.000Z", endAt: "2026-09-05T15:00:00.000Z" },
    { startAt: "2026-09-05T14:00:00.000Z", endAt: "2026-09-05T16:00:00.000Z" },
  ]);
  expect(result.publicUrl).toBe("https://invite.eventgo.ai/e/lake-hike");
  expect(result.initialPayload.responses).toEqual([{
    displayName: "Ari",
    rsvp: "in",
    availableSlotStarts: ["2026-09-05T13:00:00.000Z"],
  }]);
  expect(JSON.stringify(result)).not.toMatch(/internal-event-id|internal-response-id|private-identity-hash|private@example.com|private-summary-marker|private-recommendation-marker/);
});

test("distinguishes a missing private route from a retryable server failure", async () => {
  const notFound = vi.fn().mockResolvedValue(new Response("{}", { status: 404 }));
  const failed = vi.fn().mockResolvedValue(new Response("{}", { status: 500 }));

  await expect(loadManagedDashboardPage(notFound, "https://invite.eventgo.ai", "missing")).resolves.toEqual({ kind: "not-found" });
  await expect(loadManagedDashboardPage(failed, "https://invite.eventgo.ai", "private")).resolves.toEqual({ kind: "error" });
});
