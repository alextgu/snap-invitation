import assert from "node:assert/strict";
import test from "node:test";
import { runRetention, runScheduledRetention } from "../../src/features/retention/service";
import { ensureDatabase } from "../../db/initialize";
import { createD1EventsRepository } from "../../src/features/events/repository";
import { eventFixture, responseFixture } from "../helpers/fixtures";
import { createMemoryEventsRepository } from "../helpers/memory-repository";
import { SqliteD1Binding } from "../helpers/sqlite-d1";

test("deletes locked events at the ninety-day boundary and cascades private data", async () => {
  const repository = createMemoryEventsRepository({
    events: [eventFixture({
      status: "locked",
      lockedStartAt: "2026-01-01T13:00:00.000Z",
      lockedEndAt: "2026-01-01T15:00:00.000Z",
    })],
    invitations: [{
      id: "invite_001",
      eventId: "event_001",
      tokenHash: "invite-token-hash",
      guestIdentityHash: "invited-guest-hash",
      suggestedName: "Ari",
      createdAt: "2025-12-01T12:00:00.000Z",
    }],
    responses: [responseFixture()],
  });

  assert.equal(await runRetention(repository, "2026-04-01T15:00:00.000Z"), 1);
  assert.equal(await repository.findEventBySlug("lake-hike-september"), null);
  assert.equal(await repository.findInvitation("event_001", "invite-token-hash"), null);
  assert.equal(await repository.findResponse("event_001", "guest-identity-hash"), null);
});

test("keeps a locked event until its full ninety days have elapsed", async () => {
  const repository = createMemoryEventsRepository({
    events: [eventFixture({
      status: "locked",
      lockedStartAt: "2026-01-01T13:00:00.000Z",
      lockedEndAt: "2026-01-01T15:00:00.001Z",
    })],
  });

  assert.equal(await runRetention(repository, "2026-04-01T15:00:00.000Z"), 0);
  assert.ok(await repository.findEventBySlug("lake-hike-september"));
});

test("deletes collecting events at ninety days without updates", async () => {
  const repository = createMemoryEventsRepository({
    events: [eventFixture({
      status: "collecting",
      updatedAt: "2026-01-02T00:00:00.000Z",
    })],
  });

  assert.equal(await runRetention(repository, "2026-04-02T00:00:00.000Z"), 1);
});

test("keeps collecting events updated inside the retention window", async () => {
  const repository = createMemoryEventsRepository({
    events: [eventFixture({
      status: "collecting",
      updatedAt: "2026-01-02T00:00:00.001Z",
    })],
  });

  assert.equal(await runRetention(repository, "2026-04-02T00:00:00.000Z"), 0);
});

test("scheduled retention uses D1 and logs only its deletion count", async () => {
  const binding = new SqliteD1Binding();
  await ensureDatabase(binding);
  const repository = createD1EventsRepository(binding);
  await repository.insertEvent(eventFixture({
    updatedAt: "2025-12-01T15:00:00.000Z",
  }));
  await repository.insertInvitations([{
    id: "invite_001",
    eventId: "event_001",
    tokenHash: "invite-token-hash",
    guestIdentityHash: "invited-guest-hash",
    suggestedName: "Ari",
    createdAt: "2025-12-01T12:00:00.000Z",
  }]);
  await repository.upsertResponseIfCollecting(responseFixture({
    createdAt: "2025-12-01T15:30:00.000Z",
    updatedAt: "2025-12-01T15:30:00.000Z",
  }));
  const logs: unknown[][] = [];

  const deleted = await runScheduledRetention(binding, "2026-04-01T15:00:00.000Z", (...values) => logs.push(values));

  assert.equal(deleted, 1);
  assert.deepEqual(logs, [[{ deletedCount: 1 }]]);
  assert.equal(await repository.findEventBySlug("lake-hike-september"), null);
  assert.equal(await repository.findInvitation("event_001", "invite-token-hash"), null);
  assert.equal(await repository.findResponse("event_001", "guest-identity-hash"), null);
});
