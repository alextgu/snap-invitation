import assert from "node:assert/strict";
import test from "node:test";
import { buildGuestPageModel } from "../../app/e/[slug]/page-model";
import { eventFixture } from "../helpers/fixtures";

const privateMarkers = /invitation-secret|management-secret|host@example|event_001|Private Ari|maybeCount|outCount|responses/;

test("collecting guest client props serialize only public event and generic progress fields", () => {
  const model = buildGuestPageModel({
    event: {
      ...eventFixture({ publicSlug: "lake-hike", managementTokenHash: "management-secret" }),
      invitationToken: "invitation-secret",
      managementToken: "management-secret",
    },
    summary: {
      responseCount: 4,
      quorumReached: true,
      presentationStage: "ready" as const,
      inCount: 3,
      maybeCount: 1,
      outCount: 0,
    },
    responses: [{ displayName: "Private Ari" }],
  });
  const serialized = JSON.stringify(model);

  if (model.kind !== "collecting") assert.fail("expected collecting page model");
  assert.deepEqual(Object.keys(model.rsvpProps), ["event"]);
  assert.deepEqual(Object.keys(model.rsvpProps.event.summary).sort(), [
    "presentationStage",
    "quorumReached",
    "responseCount",
  ]);
  assert.doesNotMatch(serialized, privateMarkers);
});

test("locked guest client props serialize only the confirmed card fields", () => {
  const model = buildGuestPageModel({
    event: {
      ...eventFixture({
        publicSlug: "lake-hike",
        status: "locked",
        lockedStartAt: "2026-09-05T13:00:00.000Z",
        lockedEndAt: "2026-09-05T15:00:00.000Z",
        managementTokenHash: "management-secret",
      }),
      invitationToken: "invitation-secret",
      managementToken: "management-secret",
    },
    summary: {
      responseCount: 4,
      quorumReached: true,
      presentationStage: "confirmed" as const,
      inCount: 3,
      maybeCount: 1,
      outCount: 0,
    },
    responses: [{ displayName: "Private Ari" }],
  });
  const serialized = JSON.stringify(model);

  if (model.kind !== "confirmed") assert.fail("expected confirmed page model");
  assert.deepEqual(Object.keys(model.cardProps).sort(), ["event", "inCount"]);
  assert.deepEqual(Object.keys(model.cardProps.event).sort(), [
    "emoji",
    "lockedEndAt",
    "lockedStartAt",
    "timezone",
    "title",
  ]);
  assert.doesNotMatch(serialized, privateMarkers);
});
