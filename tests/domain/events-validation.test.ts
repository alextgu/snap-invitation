import assert from "node:assert/strict";
import test from "node:test";
import {
  parseCreateEventInput,
  parseResponseInput,
} from "../../src/features/events/validation";

const validEvent = {
  title: "Lake hike",
  emoji: "🥾",
  timezone: "America/Toronto",
  candidateDates: ["2026-09-05", "2026-09-06"],
  dailyStartHour: 9,
  dailyEndHour: 17,
  durationHours: 2,
  quorum: 4,
};

test("accepts a bounded EventGo invitation", () => {
  const result = parseCreateEventInput(validEvent);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.deepEqual(result.value, {
      ...validEvent,
      description: null,
      location: null,
      hostEmail: null,
    });
  }
});

test("rejects a daily range shorter than the event duration", () => {
  const result = parseCreateEventInput({
    ...validEvent,
    dailyStartHour: 16,
    dailyEndHour: 17,
    durationHours: 2,
  });
  assert.deepEqual(result, {
    ok: false,
    error: "The daily window must fit the event duration.",
  });
});

test("enforces candidate date, duration, and quorum bounds after deduplication", () => {
  assert.deepEqual(
    parseCreateEventInput({ ...validEvent, candidateDates: [] }),
    { ok: false, error: "Choose between one and seven candidate dates." },
  );
  assert.deepEqual(
    parseCreateEventInput({ ...validEvent, candidateDates: Array(8).fill("2026-09-05").map((_, index) => `2026-09-${String(index + 1).padStart(2, "0")}`) }),
    { ok: false, error: "Choose between one and seven candidate dates." },
  );
  assert.deepEqual(
    parseCreateEventInput({ ...validEvent, durationHours: 5 }),
    { ok: false, error: "Duration must be a whole number from one to four hours." },
  );
  assert.deepEqual(
    parseCreateEventInput({ ...validEvent, quorum: 1 }),
    { ok: false, error: "Quorum must be a whole number from two to fifty." },
  );
});

test("rejects malformed dates and invalid IANA timezones", () => {
  assert.deepEqual(
    parseCreateEventInput({ ...validEvent, candidateDates: ["2026-02-30"] }),
    { ok: false, error: "Candidate dates must be valid local calendar dates." },
  );
  assert.deepEqual(
    parseCreateEventInput({ ...validEvent, timezone: "America/Not-A-Zone" }),
    { ok: false, error: "Choose a valid IANA timezone." },
  );
});

test("deduplicates valid dates and response slot instants", () => {
  const event = parseCreateEventInput({
    ...validEvent,
    candidateDates: ["2026-09-06", "2026-09-05", "2026-09-06"],
  });
  assert.equal(event.ok, true);
  if (event.ok) assert.deepEqual(event.value.candidateDates, ["2026-09-06", "2026-09-05"]);

  const response = parseResponseInput({
    displayName: " Ari ",
    rsvp: "maybe",
    availableSlotStarts: ["2026-09-05T13:00:00.000Z", "2026-09-05T13:00:00.000Z"],
  });
  assert.equal(response.ok, true);
  if (response.ok) {
    assert.deepEqual(response.value, {
      displayName: "Ari",
      rsvp: "maybe",
      availableSlotStarts: ["2026-09-05T13:00:00.000Z"],
    });
  }
});

test("out may omit availability while in and maybe may not", () => {
  assert.equal(parseResponseInput({ displayName: "Ari", rsvp: "out" }).ok, true);
  assert.deepEqual(
    parseResponseInput({ displayName: "Ari", rsvp: "in", availableSlotStarts: [] }),
    { ok: false, error: "Choose at least one time that works." },
  );
  assert.deepEqual(
    parseResponseInput({ displayName: "Ari", rsvp: "maybe", availableSlotStarts: [] }),
    { ok: false, error: "Choose at least one time that works." },
  );
});

test("rejects non-canonical response slot instants", () => {
  assert.deepEqual(
    parseResponseInput({
      displayName: "Ari",
      rsvp: "out",
      availableSlotStarts: ["2026-09-05T13:00:00Z"],
    }),
    { ok: false, error: "Availability must contain ISO instants." },
  );
});
