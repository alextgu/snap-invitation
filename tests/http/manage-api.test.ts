import assert from "node:assert/strict";
import test from "node:test";
import { getManagedEventHandler } from "../../app/api/manage/[token]/handler";
import { postInvitationsHandler } from "../../app/api/manage/[token]/invitations/handler";
import { postLockHandler } from "../../app/api/manage/[token]/lock/handler";
import { postHandoffHandler } from "../../app/api/manage/[token]/handoff/handler";
import { hashSecret } from "../../src/features/events/ids";
import { RateLimiter } from "../../src/features/http/rate-limit";
import { createMemoryEventsRepository } from "../helpers/memory-repository";
import { eventFixture, responseFixture } from "../helpers/fixtures";
import { createAnalyticsCapture, createTestService, jsonRequest } from "./helpers";

async function managedFixture() {
  const repository = createMemoryEventsRepository({
    events: [eventFixture({ publicSlug: "lake-hike", managementTokenHash: await hashSecret("manage-raw") })],
    responses: [responseFixture({ displayName: "Private Ari" })],
  });
  return {
    repository,
    service: createTestService(repository, { secrets: ["invite-raw", "named-guest-raw"] }),
  };
}

test("management reads include individual answers without echoing the management secret", async () => {
  const { service } = await managedFixture();
  const response = await getManagedEventHandler(
    new Request("https://app.test/api/manage/manage-raw"),
    { service, token: "manage-raw" },
  );
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(body.responses[0].displayName, "Private Ari");
  assert.equal("managementTokenHash" in body.event, false);
  assert.doesNotMatch(JSON.stringify(body), /manage-raw|management-token-hash/);
});

test("invalid management secrets use the same private 404 envelope", async () => {
  const { service } = await managedFixture();
  const invalid = await getManagedEventHandler(
    new Request("https://app.test/api/manage/wrong-secret"),
    { service, token: "wrong-secret" },
  );
  const empty = await getManagedEventHandler(
    new Request("https://app.test/api/manage/"),
    { service, token: "" },
  );

  assert.equal(invalid.status, 404);
  assert.equal(invalid.headers.get("cache-control"), "no-store");
  assert.deepEqual(await invalid.clone().json(), { error: "Event not found." });
  assert.deepEqual(await invalid.json(), await empty.json());
});

test("named invitation URLs are returned only by the private creation endpoint", async () => {
  const { repository, service } = await managedFixture();
  const response = await postInvitationsHandler(jsonRequest(
    "https://app.test/api/manage/manage-raw/invitations",
    "POST",
    { names: ["Bea"] },
    { "CF-Connecting-IP": "203.0.113.4" },
  ), { service, rateLimiter: new RateLimiter(repository), token: "manage-raw" });
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(body.invitations, [{
    suggestedName: "Bea",
    invitationUrl: "https://app.test/e/lake-hike?invite=invite-raw",
  }]);
  assert.equal("invitations" in (await service.getManagedEvent("manage-raw") ?? {}), false);
});

test("a service lock conflict maps intentionally to HTTP 409", async () => {
  const service = {
    async lockEvent() {
      return {
        ok: false as const,
        error: "Responses changed while locking. Review the latest responses and try again.",
        code: "conflict" as const,
      };
    },
    async getManagedEvent() {
      return null;
    },
  };
  const repository = createMemoryEventsRepository();
  const response = await postLockHandler(jsonRequest(
    "https://app.test/api/manage/manage-raw/lock",
    "POST",
    { startAt: "2026-09-05T13:00:00.000Z", confirmBelowQuorum: true },
    { "CF-Connecting-IP": "203.0.113.4" },
  ), { service, rateLimiter: new RateLimiter(repository), token: "manage-raw" });

  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), {
    error: "Responses changed while locking. Review the latest responses and try again.",
  });
});

test("handoff authenticates privately and records only server-side click analytics", async () => {
  const { service } = await managedFixture();
  const { analytics, events } = createAnalyticsCapture();
  const accepted = await postHandoffHandler(
    new Request("https://app.test/api/manage/manage-raw/handoff", { method: "POST" }),
    { service, analytics, token: "manage-raw", builderBaseUrl: "https://eventgo.ai/eventgo-event-builder" },
  );
  const rejected = await postHandoffHandler(
    new Request("https://app.test/api/manage/wrong-secret/handoff", { method: "POST" }),
    { service, analytics, token: "wrong-secret", builderBaseUrl: "https://eventgo.ai/eventgo-event-builder" },
  );

  assert.equal(accepted.status, 409);
  assert.deepEqual(await accepted.json(), { error: "Lock the invitation before continuing to EventGo." });
  assert.equal(rejected.status, 404);
  assert.deepEqual(await rejected.json(), { error: "Event not found." });
  assert.deepEqual(events, []);
});

test("locked handoff returns only the safe EventGo URL and captures immediately before returning", async () => {
  const repository = createMemoryEventsRepository({
    events: [eventFixture({
      publicSlug: "lake-hike",
      managementTokenHash: await hashSecret("manage-raw"),
      status: "locked",
      lockedStartAt: "2026-09-05T13:00:00.000Z",
      lockedEndAt: "2026-09-05T15:00:00.000Z",
    })],
    responses: [responseFixture({ displayName: "Private Ari", rsvp: "in" })],
  });
  const service = createTestService(repository);
  let captured = false;
  const analytics = {
    async capture() { captured = true; },
  };
  const response = await postHandoffHandler(
    new Request("https://app.test/api/manage/manage-raw/handoff", { method: "POST" }),
    { service, analytics, token: "manage-raw", builderBaseUrl: "https://eventgo.ai/eventgo-event-builder" },
  );
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(captured, true);
  assert.deepEqual(Object.keys(body), ["url"]);
  assert.match(body.url, /^https:\/\/eventgo\.ai\/eventgo-event-builder\?/);
  assert.doesNotMatch(JSON.stringify(body), /Private Ari|manage-raw|host@example/);
});

test("invitation denial uses the hashed invitation bucket before token resolution", async () => {
  let serviceCalled = false;
  const calls: unknown[] = [];
  const response = await postInvitationsHandler(jsonRequest(
    "https://app.test/api/manage/manage-raw/invitations",
    "POST",
    { names: ["Bea"] },
    { "CF-Connecting-IP": "203.0.113.4" },
  ), {
    service: {
      async createInvitations() { serviceCalled = true; throw new Error("unexpected"); },
      async getManagedEvent() { serviceCalled = true; throw new Error("unexpected"); },
    },
    rateLimiter: {
      async consume(input) {
        calls.push(input);
        return false;
      },
    },
    token: "manage-raw",
  });

  assert.equal(response.status, 429);
  assert.equal(serviceCalled, false);
  assert.deepEqual(calls, [{
    bucket: "invitations",
    keyHash: "eBFrj6t33iYsUqAaA_QuN6ZUhnGRpWtyR_XxFJV74rM",
    limit: 20,
    windowSeconds: 3_600,
  }]);
});

test("lock denial uses the hashed lock bucket before token resolution", async () => {
  let serviceCalled = false;
  const calls: unknown[] = [];
  const response = await postLockHandler(jsonRequest(
    "https://app.test/api/manage/manage-raw/lock",
    "POST",
    { startAt: "2026-09-05T13:00:00.000Z", confirmBelowQuorum: true },
    { "CF-Connecting-IP": "203.0.113.4" },
  ), {
    service: {
      async lockEvent() { serviceCalled = true; throw new Error("unexpected"); },
      async getManagedEvent() { serviceCalled = true; throw new Error("unexpected"); },
    },
    rateLimiter: {
      async consume(input) {
        calls.push(input);
        return false;
      },
    },
    token: "manage-raw",
  });

  assert.equal(response.status, 429);
  assert.equal(serviceCalled, false);
  assert.deepEqual(calls, [{
    bucket: "lock",
    keyHash: "k1t56V-v7uUup6Ce-FkQ1Oda3PhwgThPztjeqhhAbM4",
    limit: 10,
    windowSeconds: 3_600,
  }]);
});
