import assert from "node:assert/strict";
import test from "node:test";
import { summarizeEvent } from "../../src/features/events/summary";
import { eventFixture, responseFixture } from "../helpers/fixtures";

test("quorum counts only in responses", () => {
  const event = eventFixture({ quorum: 2 });
  const responses = [responseFixture({ rsvp: "in" }), responseFixture({ rsvp: "maybe" })];
  const summary = summarizeEvent(event, responses);

  assert.equal(summary.inCount, 1);
  assert.equal(summary.quorumReached, false);
  assert.equal(summary.presentationStage, "gathering");
});

test("summarizes every generated slot without response identities", () => {
  const event = eventFixture({ dailyStartHour: 9, dailyEndHour: 11 });
  const responses = [
    responseFixture({ rsvp: "in", availableSlotStarts: ["2026-09-05T13:00:00.000Z"] }),
    responseFixture({ rsvp: "maybe", availableSlotStarts: ["2026-09-05T13:00:00.000Z", "2026-09-05T14:00:00.000Z"] }),
    responseFixture({ rsvp: "out", availableSlotStarts: [], id: "response_002" }),
  ];
  const summary = summarizeEvent(event, responses);

  assert.deepEqual(summary, {
    responseCount: 3,
    inCount: 1,
    maybeCount: 1,
    outCount: 1,
    quorumReached: false,
    presentationStage: "gathering",
    slots: [
      { startAt: "2026-09-05T13:00:00.000Z", inCount: 1, maybeCount: 1, availableCount: 2 },
      { startAt: "2026-09-05T14:00:00.000Z", inCount: 0, maybeCount: 1, availableCount: 1 },
    ],
  });
  const serializedSummary = JSON.stringify(summary);
  for (const privateValue of [
    event.id,
    event.managementTokenHash,
    responses[0].id,
    responses[0].guestIdentityHash,
    responses[0].displayName,
    "availableSlotStarts",
  ]) {
    assert.equal(serializedSummary.includes(privateValue), false);
  }
});

test("derives stages from responses, quorum, and locked status", () => {
  assert.equal(summarizeEvent(eventFixture(), []).presentationStage, "spark");
  assert.equal(
    summarizeEvent(eventFixture(), [
      responseFixture({ rsvp: "in" }),
      responseFixture({ rsvp: "in", id: "response_002" }),
    ]).presentationStage,
    "ready",
  );
  assert.equal(
    summarizeEvent(eventFixture({ status: "locked" }), []).presentationStage,
    "confirmed",
  );
});
