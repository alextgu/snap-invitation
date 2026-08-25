import assert from "node:assert/strict";
import test from "node:test";
import {
  recommendWindow,
  validateLock,
} from "../../src/features/events/recommendation";
import { eventFixture, responseFixture } from "../helpers/fixtures";

test("ranks in count, then maybe count, then earliest start", () => {
  const recommendation = recommendWindow(eventFixture(), [
    responseFixture({ rsvp: "in", availableSlotStarts: ["2026-09-05T13:00:00.000Z", "2026-09-05T14:00:00.000Z"] }),
    responseFixture({ rsvp: "maybe", availableSlotStarts: ["2026-09-05T13:00:00.000Z", "2026-09-05T14:00:00.000Z"], id: "response_002" }),
  ]);

  assert.deepEqual(recommendation, {
    startAt: "2026-09-05T13:00:00.000Z",
    endAt: "2026-09-05T15:00:00.000Z",
    inCount: 1,
    maybeCount: 1,
  });
});

test("requires every cell of a contiguous window to be available", () => {
  const recommendation = recommendWindow(eventFixture({ dailyStartHour: 9, dailyEndHour: 12 }), [
    responseFixture({
      availableSlotStarts: ["2026-09-05T13:00:00.000Z", "2026-09-05T14:00:00.000Z", "2026-09-05T15:00:00.000Z"],
    }),
    responseFixture({
      rsvp: "maybe",
      id: "response_002",
      availableSlotStarts: ["2026-09-05T14:00:00.000Z", "2026-09-05T15:00:00.000Z"],
    }),
  ]);

  assert.deepEqual(recommendation, {
    startAt: "2026-09-05T14:00:00.000Z",
    endAt: "2026-09-05T16:00:00.000Z",
    inCount: 1,
    maybeCount: 1,
  });
});

test("returns no recommendation when the event has no duration-sized window", () => {
  assert.equal(recommendWindow(eventFixture({ dailyStartHour: 9, dailyEndHour: 10, durationHours: 2 }), []), null);
});

test("below-quorum lock requires explicit confirmation", () => {
  const result = validateLock(eventFixture({ quorum: 4 }), [responseFixture({ rsvp: "in" })], {
    startAt: "2026-09-05T13:00:00.000Z",
    confirmBelowQuorum: false,
  });

  assert.deepEqual(result, { ok: false, error: "Confirm that you want to lock before quorum." });
});

test("rejects invalid, unavailable, and already locked selections", () => {
  const event = eventFixture();
  const responses = [responseFixture({ availableSlotStarts: ["2026-09-05T13:00:00.000Z"] })];

  assert.deepEqual(
    validateLock(event, responses, { startAt: "2026-09-05T20:00:00.000Z", confirmBelowQuorum: true }),
    { ok: false, error: "Choose a valid event window." },
  );
  assert.deepEqual(
    validateLock(event, responses, { startAt: "2026-09-05T13:00:00.000Z", confirmBelowQuorum: true }),
    { ok: false, error: "Choose a window with an available In guest." },
  );
  assert.deepEqual(
    validateLock(eventFixture({ status: "locked" }), responses, { startAt: "2026-09-05T13:00:00.000Z", confirmBelowQuorum: true }),
    { ok: false, error: "This invitation is already locked." },
  );
});

test("returns the duration-derived lock decision", () => {
  const result = validateLock(eventFixture(), [
    responseFixture(),
    responseFixture({ id: "response_002" }),
  ], {
    startAt: "2026-09-05T13:00:00.000Z",
    confirmBelowQuorum: false,
  });

  assert.deepEqual(result, {
    ok: true,
    value: {
      startAt: "2026-09-05T13:00:00.000Z",
      endAt: "2026-09-05T15:00:00.000Z",
    },
  });
});
