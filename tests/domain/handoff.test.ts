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
  }, "https://eventgo.ca/create-event?unapproved=discarded#private");

  assert.equal(url.origin, "https://eventgo.ca");
  assert.equal(url.pathname, "/create-event");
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
  const url = buildEventGoHandoffUrl({ ...lockedEvent, description: " ", location: null }, "https://eventgo.ca/create-event");

  assert.equal(url.searchParams.has("description"), false);
  assert.equal(url.searchParams.has("location"), false);
  assert.throws(() => buildEventGoHandoffUrl(lockedEvent, "http://eventgo.ca/create-event"), /HTTPS/);
  assert.throws(() => buildEventGoHandoffUrl(lockedEvent, "https://user:secret@eventgo.ca/create-event"), /credentials/);
});

test("handoff rejects incomplete locked data and invalid attendance", () => {
  assert.throws(() => buildEventGoHandoffUrl({ ...lockedEvent, lockedEndAt: null }, "https://eventgo.ca/create-event"), /locked/);
  assert.throws(() => buildEventGoHandoffUrl({ ...lockedEvent, inCount: 2.5 }, "https://eventgo.ca/create-event"), /attendance/);
});
