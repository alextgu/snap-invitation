import assert from "node:assert/strict";
import test from "node:test";
import { buildEventGoHandoffUrl } from "../../src/integrations/eventgo/handoff";

const lockedEvent = {
  title: "Lake hike",
  description: "An easy afternoon hike.",
  location: "High Park",
  timezone: "America/Toronto",
  lockedStartAt: "2026-09-05T13:00:00.000Z",
  lockedEndAt: "2026-09-05T15:00:00.000Z",
  inCount: 3,
};

test("handoff contains exactly the approved event fields and attribution", () => {
  const url = buildEventGoHandoffUrl({
    ...lockedEvent,
    guest: "Private Ari",
    responses: { in: 3, maybe: 1, out: 2 },
    managementToken: "management-secret",
    invitationToken: "invitation-secret",
    hostEmail: "host@example.com",
    id: "event_001",
  }, "https://eventgo.ai/eventgo-event-builder?unapproved=discarded#private");

  assert.equal(url.origin, "https://eventgo.ai");
  assert.equal(url.pathname, "/eventgo-event-builder");
  assert.deepEqual([...url.searchParams.keys()].sort(), [
    "description",
    "ends_at",
    "expected_attendance",
    "location",
    "starts_at",
    "timezone",
    "title",
    "utm_campaign",
    "utm_medium",
    "utm_source",
  ]);
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    title: "Lake hike",
    description: "An easy afternoon hike.",
    location: "High Park",
    timezone: "America/Toronto",
    starts_at: "2026-09-05T13:00:00.000Z",
    ends_at: "2026-09-05T15:00:00.000Z",
    expected_attendance: "3",
    utm_source: "eventgo_invitation",
    utm_medium: "product",
    utm_campaign: "invitation_handoff",
  });
  assert.equal(url.hash, "");
  assert.doesNotMatch(url.toString(), /Private|management-secret|invitation-secret|host%40|event_001|maybe|out|unapproved/);
});

test("handoff omits blank optional text and rejects unsafe builder bases", () => {
  const url = buildEventGoHandoffUrl({ ...lockedEvent, description: " ", location: null }, "https://eventgo.ai/eventgo-event-builder");

  assert.equal(url.searchParams.has("description"), false);
  assert.equal(url.searchParams.has("location"), false);
});

test("handoff rejects incomplete locked data and invalid attendance", () => {
  assert.throws(() => buildEventGoHandoffUrl({ ...lockedEvent, lockedEndAt: null }, "https://eventgo.ai/eventgo-event-builder"), /locked/);
  assert.throws(() => buildEventGoHandoffUrl({ ...lockedEvent, inCount: 2.5 }, "https://eventgo.ai/eventgo-event-builder"), /attendance/);
});

test("handoff rejects every destination except the exact approved EventGo builder", () => {
  const invalidDestinations = [
    "http://eventgo.ai/eventgo-event-builder",
    "https://user:secret@eventgo.ai/eventgo-event-builder",
    "https://eventgo.ai.evil.test/eventgo-event-builder",
    "https://sub.eventgo.ai/eventgo-event-builder",
    "https://eventg0.ai/eventgo-event-builder",
    "https://eventgo.ai/create-event",
    "https://eventgo.ai/eventgo-event-builder/",
  ];

  for (const destination of invalidDestinations) {
    assert.throws(() => buildEventGoHandoffUrl(lockedEvent, destination), destination);
  }
});
