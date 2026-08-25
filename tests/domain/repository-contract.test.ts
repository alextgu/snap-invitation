import assert from "node:assert/strict";
import test from "node:test";
import { createMemoryEventsRepository } from "../helpers/memory-repository";
import { eventFixture, responseFixture } from "../helpers/fixtures";

test("upserts one response per event and identity hash", async () => {
  const repository = createMemoryEventsRepository();
  await repository.insertEvent(eventFixture());
  await repository.upsertResponse(responseFixture({ displayName: "First" }));
  await repository.upsertResponse(responseFixture({ displayName: "Edited", updatedAt: "2026-08-26T12:30:00.000Z" }));

  const responses = await repository.listResponses("event_001");
  assert.equal(responses.length, 1);
  assert.equal(responses[0]?.displayName, "Edited");
  assert.equal(responses[0]?.createdAt, "2026-08-25T12:30:00.000Z");
});

test("finds invitation and rotates only the matching recovery record", async () => {
  const repository = createMemoryEventsRepository();
  await repository.insertEvent(eventFixture());
  await repository.insertEvent(eventFixture({ id: "event_002", publicSlug: "other-event", managementTokenHash: "other-hash" }));
  await repository.insertInvitations([{
    id: "invite_001",
    eventId: "event_001",
    tokenHash: "invite-hash",
    guestIdentityHash: "guest-hash",
    suggestedName: "Ari",
    createdAt: "2026-08-25T13:00:00.000Z",
  }]);

  assert.equal((await repository.findInvitation("event_001", "invite-hash"))?.suggestedName, "Ari");
  assert.equal(await repository.findInvitation("event_002", "invite-hash"), null);
  assert.equal(await repository.replaceManagementHash("event_001", " HOST@EXAMPLE.COM ", "rotated-hash", "2026-08-26T00:00:00.000Z"), true);
  assert.equal((await repository.findEventByManagementHash("rotated-hash"))?.id, "event_001");
  assert.equal(await repository.replaceManagementHash("event_002", "not-the-host@example.com", "wrong-hash", "2026-08-26T00:00:00.000Z"), false);
});

test("locks exactly once, applies rate limits, and deletes eligible events", async () => {
  const repository = createMemoryEventsRepository();
  await repository.insertEvent(eventFixture());
  const locked = await repository.lockEvent("event_001", "2026-09-05T13:00:00.000Z", "2026-09-05T15:00:00.000Z", "2026-08-26T00:00:00.000Z");

  assert.equal(locked?.status, "locked");
  assert.equal(await repository.lockEvent("event_001", "2026-09-06T13:00:00.000Z", "2026-09-06T15:00:00.000Z", "2026-08-27T00:00:00.000Z"), null);
  assert.equal((await repository.findEventBySlug("lake-hike-september"))?.lockedStartAt, "2026-09-05T13:00:00.000Z");
  assert.equal(await repository.consumeRateLimit("recovery", "client-hash", "2026-08-25T12:00:00.000Z", "2026-08-25T13:00:00.000Z", 2), true);
  assert.equal(await repository.consumeRateLimit("recovery", "client-hash", "2026-08-25T12:00:00.000Z", "2026-08-25T13:00:00.000Z", 2), true);
  assert.equal(await repository.consumeRateLimit("recovery", "client-hash", "2026-08-25T12:00:00.000Z", "2026-08-25T13:00:00.000Z", 2), false);
  assert.equal(await repository.deleteEligibleEvents("2026-12-04T15:00:00.000Z"), 1);
});
