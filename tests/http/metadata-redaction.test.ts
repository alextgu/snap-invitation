import assert from "node:assert/strict";
import test from "node:test";
import { buildEventMetadata } from "../../src/features/events/metadata";
import { getPublicEventHandler } from "../../app/api/events/[slug]/handler";
import { createMemoryEventsRepository } from "../helpers/memory-repository";
import { eventFixture, responseFixture } from "../helpers/fixtures";
import { createTestService } from "./helpers";

test("collecting public serialization omits In count and every private field", async () => {
  const repository = createMemoryEventsRepository({
    events: [eventFixture({
      publicSlug: "lake-hike",
      managementTokenHash: "management-secret-hash",
      hostEmail: "host@example.com",
    })],
    responses: [
      responseFixture({ displayName: "Private Ari", rsvp: "in", guestIdentityHash: "guest-secret" }),
      responseFixture({ id: "response_002", guestIdentityHash: "guest-secret-2", displayName: "Private Bea", rsvp: "out" }),
    ],
  });
  const response = await getPublicEventHandler(new Request("https://app.test/api/events/lake-hike"), {
    service: createTestService(repository),
    slug: "lake-hike",
  });
  const body = await response.json();

  assert.deepEqual(Object.keys(body.summary).sort(), ["presentationStage", "quorumReached", "responseCount"]);
  assert.doesNotMatch(JSON.stringify(body), /Private Ari|Private Bea|guest-secret|management-secret|host@example|"inCount"|"outCount"/);
});

test("locked public serialization exposes only approved In count", async () => {
  const repository = createMemoryEventsRepository({
    events: [eventFixture({
      publicSlug: "lake-hike",
      status: "locked",
      lockedStartAt: "2026-09-05T13:00:00.000Z",
      lockedEndAt: "2026-09-05T15:00:00.000Z",
      managementTokenHash: "management-secret-hash",
    })],
    responses: [
      responseFixture({ displayName: "Private Ari", rsvp: "in" }),
      responseFixture({ id: "response_002", guestIdentityHash: "guest-secret-2", displayName: "Private Bea", rsvp: "maybe" }),
    ],
  });
  const response = await getPublicEventHandler(new Request("https://app.test/api/events/lake-hike"), {
    service: createTestService(repository),
    slug: "lake-hike",
  });
  const body = await response.json();

  assert.deepEqual(Object.keys(body.summary).sort(), ["inCount", "presentationStage", "quorumReached", "responseCount"]);
  assert.equal(body.summary.inCount, 1);
  assert.doesNotMatch(JSON.stringify(body), /Private Ari|Private Bea|management-secret|"maybeCount"|"outCount"|availableSlotStarts/);
});

test("metadata uses public progress or locked date and the static social image only", () => {
  const collecting = buildEventMetadata({
    event: {
      ...eventFixture({ publicSlug: "lake-hike" }),
      managementToken: "management-secret",
      invitationToken: "invitation-secret",
    },
    summary: {
      responseCount: 4,
      quorumReached: true,
      presentationStage: "ready",
      inCount: 3,
      maybeCount: 1,
      outCount: 2,
      guestNames: ["Private Ari"],
    },
  });
  const locked = buildEventMetadata({
    event: {
      ...eventFixture({
        publicSlug: "lake-hike",
        status: "locked",
        lockedStartAt: "2026-09-05T13:00:00.000Z",
        lockedEndAt: "2026-09-05T15:00:00.000Z",
      }),
      managementToken: "management-secret",
      invitationToken: "invitation-secret",
    },
    summary: { responseCount: 4, quorumReached: true, presentationStage: "confirmed", inCount: 3 },
  });
  const serialized = JSON.stringify({ collecting, locked });

  assert.match(collecting.description, /choosing a time/i);
  assert.doesNotMatch(collecting.description, /4|3|response|quorum/i);
  assert.match(locked.description, /Saturday, September 5, 2026/i);
  assert.deepEqual(locked.openGraph.images, [{ url: "/brand/eventgo-social-default.png" }]);
  assert.doesNotMatch(serialized, /Private Ari|management-secret|invitation-secret|maybeCount|outCount|guestNames|host@example/);
});
