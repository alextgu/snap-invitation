import assert from "node:assert/strict";
import test from "node:test";
import {
  generateSlots,
  isValidLockWindow,
} from "../../src/features/events/availability";

test("generates inclusive start and exclusive end one-hour cells", () => {
  const slots = generateSlots({
    timezone: "America/Toronto",
    candidateDates: ["2026-09-05"],
    dailyStartHour: 9,
    dailyEndHour: 12,
  });
  assert.equal(slots.length, 3);
  assert.deepEqual(slots.map((slot) => slot.localHour), [9, 10, 11]);
  assert.deepEqual(slots.map((slot) => slot.startAt), [
    "2026-09-05T13:00:00.000Z",
    "2026-09-05T14:00:00.000Z",
    "2026-09-05T15:00:00.000Z",
  ]);
});

test("skips nonexistent spring-forward local cells without using the server timezone", () => {
  const slots = generateSlots({
    timezone: "America/Toronto",
    candidateDates: ["2026-03-08"],
    dailyStartHour: 1,
    dailyEndHour: 4,
  });
  assert.deepEqual(slots.map((slot) => [slot.localHour, slot.startAt]), [
    [1, "2026-03-08T06:00:00.000Z"],
    [3, "2026-03-08T07:00:00.000Z"],
  ]);
});

test("uses the earlier deterministic instant for repeated fall-back local cells", () => {
  const slots = generateSlots({
    timezone: "America/Toronto",
    candidateDates: ["2026-11-01"],
    dailyStartHour: 0,
    dailyEndHour: 3,
  });
  assert.deepEqual(slots.map((slot) => [slot.localHour, slot.startAt]), [
    [0, "2026-11-01T04:00:00.000Z"],
    [1, "2026-11-01T05:00:00.000Z"],
    [2, "2026-11-01T07:00:00.000Z"],
  ]);
});

test("validates only contiguous candidate windows", () => {
  const starts = ["2026-09-05T13:00:00.000Z", "2026-09-05T14:00:00.000Z"];
  assert.equal(isValidLockWindow(starts, "2026-09-05T13:00:00.000Z", 2), true);
  assert.equal(isValidLockWindow(starts, "2026-09-05T14:00:00.000Z", 2), false);
});

test("rejects windows whose supplied cells have a missing hour", () => {
  assert.equal(
    isValidLockWindow(
      ["2026-09-05T13:00:00.000Z", "2026-09-05T15:00:00.000Z"],
      "2026-09-05T13:00:00.000Z",
      2,
    ),
    false,
  );
});
