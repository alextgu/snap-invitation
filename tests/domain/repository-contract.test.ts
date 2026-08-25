import assert from "node:assert/strict";
import test from "node:test";
import { ensureDatabase } from "../../db/initialize";
import {
  createD1EventsRepository,
  type EventsRepository,
} from "../../src/features/events/repository";
import { eventFixture, responseFixture } from "../helpers/fixtures";
import { createMemoryEventsRepository } from "../helpers/memory-repository";
import { SqliteD1Binding } from "../helpers/sqlite-d1";

async function repositoryImplementations(): Promise<Array<[string, EventsRepository]>> {
  const binding = new SqliteD1Binding();
  await ensureDatabase(binding);
  return [
    ["memory", createMemoryEventsRepository()],
    ["D1 SQL", createD1EventsRepository(binding)],
  ];
}

test("upserts one response per event and identity hash", async () => {
  const repository = createMemoryEventsRepository();
  await repository.insertEvent(eventFixture());
  await repository.upsertResponseIfCollecting(responseFixture({ displayName: "First" }));
  await repository.upsertResponseIfCollecting(responseFixture({ displayName: "Edited", updatedAt: "2026-08-26T12:30:00.000Z" }));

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
  const locked = await repository.lockEvent("event_001", "2026-09-05T13:00:00.000Z", "2026-09-05T15:00:00.000Z", "2026-08-26T00:00:00.000Z", 0);

  assert.equal(locked?.status, "locked");
  assert.equal(await repository.lockEvent("event_001", "2026-09-06T13:00:00.000Z", "2026-09-06T15:00:00.000Z", "2026-08-27T00:00:00.000Z", 0), null);
  assert.equal((await repository.findEventBySlug("lake-hike-september"))?.lockedStartAt, "2026-09-05T13:00:00.000Z");
  assert.equal(await repository.consumeRateLimit("recovery", "client-hash", "2026-08-25T12:00:00.000Z", "2026-08-25T13:00:00.000Z", 2), true);
  assert.equal(await repository.consumeRateLimit("recovery", "client-hash", "2026-08-25T12:00:00.000Z", "2026-08-25T13:00:00.000Z", 2), true);
  assert.equal(await repository.consumeRateLimit("recovery", "client-hash", "2026-08-25T12:00:00.000Z", "2026-08-25T13:00:00.000Z", 2), false);
  assert.equal(await repository.deleteEligibleEvents("2026-12-04T15:00:00.000Z"), 1);
});

test("response writes are rejected after an atomic lock in every repository", async () => {
  for (const [name, repository] of await repositoryImplementations()) {
    await repository.insertEvent(eventFixture());
    const snapshot = await repository.getResponseSnapshot("event_001");
    assert.ok(snapshot, name);
    const locked = await repository.lockEvent(
      "event_001",
      "2026-09-05T13:00:00.000Z",
      "2026-09-05T15:00:00.000Z",
      "2026-08-26T00:00:00.000Z",
      snapshot.revision,
    );

    assert.equal(locked?.status, "locked", name);
    assert.equal(await repository.upsertResponseIfCollecting(responseFixture()), null, name);
    assert.equal(await repository.findResponse("event_001", "guest-identity-hash"), null, name);
  }
});

test("a stale response snapshot cannot lock in every repository", async () => {
  for (const [name, repository] of await repositoryImplementations()) {
    await repository.insertEvent(eventFixture());
    const stale = await repository.getResponseSnapshot("event_001");
    assert.ok(stale, name);
    assert.ok(await repository.upsertResponseIfCollecting(responseFixture()), name);

    const locked = await repository.lockEvent(
      "event_001",
      "2026-09-05T13:00:00.000Z",
      "2026-09-05T15:00:00.000Z",
      "2026-08-26T00:00:00.000Z",
      stale.revision,
    );

    assert.equal(locked, null, name);
    assert.equal((await repository.findEventBySlug("lake-hike-september"))?.status, "collecting", name);
    assert.equal((await repository.getResponseSnapshot("event_001"))?.revision, stale.revision + 1, name);
  }
});
