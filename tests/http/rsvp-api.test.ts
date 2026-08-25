import assert from "node:assert/strict";
import test from "node:test";
import { getRsvpHandler, putRsvpHandler } from "../../app/api/events/[slug]/rsvp/handler";
import { hashSecret } from "../../src/features/events/ids";
import { resolveGuestIdentity } from "../../src/features/guests/identity";
import { RateLimiter } from "../../src/features/http/rate-limit";
import { createMemoryEventsRepository } from "../helpers/memory-repository";
import { eventFixture, responseFixture } from "../helpers/fixtures";
import { createTestService, jsonRequest, validResponseInput } from "./helpers";

test("named invitation identity wins over the browser cookie on guest reads", async () => {
  const namedHash = await hashSecret("named-guest-raw");
  const browserHash = await hashSecret("browser-guest");
  const repository = createMemoryEventsRepository({
    events: [eventFixture({ publicSlug: "lake-hike" })],
    invitations: [{
      id: "invitation_001",
      eventId: "event_001",
      tokenHash: await hashSecret("invite-raw"),
      guestIdentityHash: namedHash,
      suggestedName: "Named Ari",
      createdAt: "2026-08-25T12:00:00.000Z",
    }],
    responses: [
      responseFixture({ id: "named", guestIdentityHash: namedHash, displayName: "Named response" }),
      responseFixture({ id: "browser", guestIdentityHash: browserHash, displayName: "Browser response" }),
    ],
  });

  const response = await getRsvpHandler(new Request(
    "https://app.test/api/events/lake-hike/rsvp?invite=invite-raw",
    { headers: { cookie: "eventgo_invite_guest=browser-guest" } },
  ), { service: createTestService(repository), slug: "lake-hike", resolveGuestIdentity });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("set-cookie"), null);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(body.response.displayName, "Named response");
  assert.equal(body.suggestedName, "Named Ari");
  assert.equal("guestIdentityHash" in body.response, false);
  assert.doesNotMatch(JSON.stringify(body), /Browser response|named-guest-raw|invite-raw/);
});

test("guest reads use the injected identity resolver", async () => {
  const repository = createMemoryEventsRepository({ events: [eventFixture({ publicSlug: "lake-hike" })] });
  const response = await getRsvpHandler(
    new Request("https://app.test/api/events/lake-hike/rsvp"),
    {
      service: createTestService(repository),
      slug: "lake-hike",
      resolveGuestIdentity: () => ({
        guestId: "injected-guest",
        setCookie: "eventgo_invite_guest=injected-guest; Path=/; HttpOnly; SameSite=Lax; Secure",
      }),
    },
  );

  assert.equal(response.status, 200);
  assert.match(response.headers.get("set-cookie") ?? "", /^eventgo_invite_guest=injected-guest;/);
  assert.match(response.headers.get("set-cookie") ?? "", /HttpOnly; SameSite=Lax; Secure$/);
  assert.equal((await response.json()).response, null);
});

test("an empty invitation parameter falls back to a valid browser cookie", async () => {
  const browserHash = await hashSecret("browser-guest");
  const repository = createMemoryEventsRepository({
    events: [eventFixture({ publicSlug: "lake-hike" })],
    responses: [responseFixture({ guestIdentityHash: browserHash, displayName: "Browser response" })],
  });
  const response = await getRsvpHandler(new Request(
    "https://app.test/api/events/lake-hike/rsvp?invite=",
    { headers: { cookie: "eventgo_invite_guest=browser-guest" } },
  ), { service: createTestService(repository), slug: "lake-hike", resolveGuestIdentity });

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("set-cookie"), null);
  assert.equal((await response.json()).response.displayName, "Browser response");
});

test("invalid invitation tokens and missing events use the same 404 response", async () => {
  const repository = createMemoryEventsRepository({ events: [eventFixture({ publicSlug: "lake-hike" })] });
  const service = createTestService(repository);
  const invalid = await getRsvpHandler(
    new Request("https://app.test/api/events/lake-hike/rsvp?invite=wrong-secret"),
    { service, slug: "lake-hike", resolveGuestIdentity },
  );
  const missing = await getRsvpHandler(
    new Request("https://app.test/api/events/missing/rsvp?invite=wrong-secret"),
    { service, slug: "missing", resolveGuestIdentity },
  );

  assert.equal(invalid.status, 404);
  assert.equal(invalid.headers.get("set-cookie"), null);
  assert.equal(missing.status, 404);
  assert.deepEqual(await invalid.json(), { error: "Event not found." });
  assert.deepEqual(await missing.json(), { error: "Event not found." });
});

test("RSVP writes return only the resolved guest response and set a new anonymous cookie", async () => {
  const repository = createMemoryEventsRepository({ events: [eventFixture({ publicSlug: "lake-hike" })] });
  const response = await putRsvpHandler(jsonRequest(
    "https://app.test/api/events/lake-hike/rsvp",
    "PUT",
    validResponseInput,
    { "CF-Connecting-IP": "203.0.113.4" },
  ), {
    service: createTestService(repository),
    rateLimiter: new RateLimiter(repository),
    slug: "lake-hike",
    resolveGuestIdentity,
    createGuestId: () => "generated-guest",
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.match(response.headers.get("set-cookie") ?? "", /^eventgo_invite_guest=generated-guest;/);
  assert.equal(body.response.displayName, "Ari");
  assert.equal("id" in body.response, false);
  assert.equal("eventId" in body.response, false);
  assert.equal("guestIdentityHash" in body.response, false);
});

test("locked RSVP mutation returns 409 with confirmed public state", async () => {
  const repository = createMemoryEventsRepository({
    events: [eventFixture({
      publicSlug: "lake-hike",
      status: "locked",
      lockedStartAt: "2026-09-05T13:00:00.000Z",
      lockedEndAt: "2026-09-05T15:00:00.000Z",
    })],
  });
  const response = await putRsvpHandler(jsonRequest(
    "https://app.test/api/events/lake-hike/rsvp",
    "PUT",
    validResponseInput,
    { "CF-Connecting-IP": "203.0.113.4" },
  ), {
    service: createTestService(repository),
    rateLimiter: new RateLimiter(repository),
    slug: "lake-hike",
    resolveGuestIdentity,
    createGuestId: () => "generated-guest",
  });
  const body = await response.json();

  assert.equal(response.status, 409);
  assert.equal(body.error, "This event is already locked.");
  assert.equal(body.event.status, "locked");
  assert.equal(body.event.lockedStartAt, "2026-09-05T13:00:00.000Z");
  assert.equal("responses" in body, false);
  assert.equal("managementTokenHash" in body.event, false);
});

test("RSVP denial uses the hashed RSVP bucket and never resolves the event", async () => {
  let serviceCalled = false;
  const calls: unknown[] = [];
  const response = await putRsvpHandler(jsonRequest(
    "https://app.test/api/events/lake-hike/rsvp",
    "PUT",
    validResponseInput,
    { "CF-Connecting-IP": "203.0.113.4" },
  ), {
    service: {
      async getGuestResponse() { serviceCalled = true; throw new Error("unexpected"); },
      async upsertGuestResponse() { serviceCalled = true; throw new Error("unexpected"); },
      async getPublicEvent() { serviceCalled = true; throw new Error("unexpected"); },
    },
    rateLimiter: {
      async consume(input) {
        calls.push(input);
        return false;
      },
    },
    slug: "lake-hike",
    resolveGuestIdentity,
  });

  assert.equal(response.status, 429);
  assert.equal(serviceCalled, false);
  assert.deepEqual(calls, [{
    bucket: "rsvp",
    keyHash: "vczDgjsFNIEWmC5Iim4UF6OIOmrY0SLU8Te8X2Kpej0",
    limit: 60,
    windowSeconds: 3_600,
  }]);
});
