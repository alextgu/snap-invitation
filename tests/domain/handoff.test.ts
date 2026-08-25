import assert from "node:assert/strict";
import test from "node:test";
import {
  approvedEventGoHandoffUrl,
  buildEventGoHandoffUrl,
} from "../../src/integrations/eventgo/handoff";

const lockedEvent = {
  title: "Lake hike",
  description: "An easy afternoon hike.",
  location: "High Park",
  timezone: "America/Toronto",
  lockedStartAt: "2026-09-05T13:00:00.000Z",
  lockedEndAt: "2026-09-05T15:00:00.000Z",
  inCount: 3,
};

const exactHandoffUrl = new URL("https://eventgo.ai/eventgo-event-builder");
exactHandoffUrl.search = new URLSearchParams({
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
}).toString();

function changedHandoffUrl(change: (url: URL) => void): string {
  const url = new URL(exactHandoffUrl);
  change(url);
  return url.toString();
}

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

test("strict handoff validation accepts the exact approved URL", () => {
  assert.equal(approvedEventGoHandoffUrl(exactHandoffUrl).toString(), exactHandoffUrl.toString());
});

test("strict handoff validation rejects malformed or expanded query contracts", () => {
  const invalidUrls: Array<[string, string]> = [
    ["extra key", changedHandoffUrl((url) => url.searchParams.set("guest", "Private Ari"))],
    ["duplicate key", changedHandoffUrl((url) => url.searchParams.append("title", "Another title"))],
    ["fragment", changedHandoffUrl((url) => { url.hash = "private"; })],
    ["missing required key", changedHandoffUrl((url) => url.searchParams.delete("timezone"))],
    ["wrong UTM source", changedHandoffUrl((url) => url.searchParams.set("utm_source", "unapproved"))],
    ["wrong UTM medium", changedHandoffUrl((url) => url.searchParams.set("utm_medium", "email"))],
    ["wrong UTM campaign", changedHandoffUrl((url) => url.searchParams.set("utm_campaign", "other"))],
    ["signed attendance", changedHandoffUrl((url) => url.searchParams.set("expected_attendance", "+3"))],
    ["negative attendance", changedHandoffUrl((url) => url.searchParams.set("expected_attendance", "-1"))],
    ["leading-zero attendance", changedHandoffUrl((url) => url.searchParams.set("expected_attendance", "03"))],
    ["exponent attendance", changedHandoffUrl((url) => url.searchParams.set("expected_attendance", "3e0"))],
    ["invalid start", changedHandoffUrl((url) => url.searchParams.set("starts_at", "not-an-instant"))],
    ["noncanonical start", changedHandoffUrl((url) => url.searchParams.set("starts_at", "2026-09-05T13:00:00Z"))],
    ["reversed timestamps", changedHandoffUrl((url) => url.searchParams.set("ends_at", "2026-09-05T12:00:00.000Z"))],
    ["blank title", changedHandoffUrl((url) => url.searchParams.set("title", " "))],
    ["blank timezone", changedHandoffUrl((url) => url.searchParams.set("timezone", ""))],
    ["blank description", changedHandoffUrl((url) => url.searchParams.set("description", " "))],
    ["blank location", changedHandoffUrl((url) => url.searchParams.set("location", ""))],
  ];

  for (const [label, url] of invalidUrls) {
    assert.throws(() => approvedEventGoHandoffUrl(url), label);
  }
});

test("server builder validates its final handoff output", () => {
  assert.throws(() => buildEventGoHandoffUrl(
    { ...lockedEvent, title: " " },
    "https://eventgo.ai/eventgo-event-builder",
  ), /approved EventGo handoff/);
  assert.throws(() => buildEventGoHandoffUrl(
    { ...lockedEvent, timezone: "" },
    "https://eventgo.ai/eventgo-event-builder",
  ), /approved EventGo handoff/);
});
