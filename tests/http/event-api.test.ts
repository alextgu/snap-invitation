import assert from "node:assert/strict";
import test from "node:test";
import { postEventsHandler } from "../../app/api/events/handler";
import { getPublicEventHandler } from "../../app/api/events/[slug]/handler";
import { RateLimiter } from "../../src/features/http/rate-limit";
import { createMemoryEventsRepository } from "../helpers/memory-repository";
import { eventFixture, responseFixture } from "../helpers/fixtures";
import { createTestService, jsonRequest, validCreateInput } from "./helpers";

test("public event payload excludes secrets, personal data, and individual answers", async () => {
  const repository = createMemoryEventsRepository({
    events: [eventFixture({ publicSlug: "lake-hike", managementTokenHash: "stored-secret-hash" })],
    responses: [responseFixture({ displayName: "Private Ari", guestIdentityHash: "private-guest-hash" })],
  });
  const service = createTestService(repository);

  const response = await getPublicEventHandler(
    new Request("https://app.test/api/events/lake-hike"),
    { service, slug: "lake-hike" },
  );
  const body = await response.json();
  const serialized = JSON.stringify(body);

  assert.equal(response.status, 200);
  assert.deepEqual(Object.keys(body).sort(), ["event", "summary"]);
  assert.deepEqual(Object.keys(body.event).sort(), [
    "candidateDates",
    "createdAt",
    "dailyEndHour",
    "dailyStartHour",
    "description",
    "durationHours",
    "emoji",
    "location",
    "lockedEndAt",
    "lockedStartAt",
    "publicSlug",
    "quorum",
    "status",
    "timezone",
    "title",
    "updatedAt",
  ]);
  assert.deepEqual(Object.keys(body.summary).sort(), [
    "presentationStage",
    "quorumReached",
    "responseCount",
  ]);
  assert.equal(body.summary.responseCount, 1);
  assert.doesNotMatch(serialized, /Private Ari|private-guest-hash|stored-secret-hash|host@example\.com/);
});

test("missing public events use the stable not-found envelope", async () => {
  const service = createTestService(createMemoryEventsRepository());
  const response = await getPublicEventHandler(
    new Request("https://app.test/api/events/missing"),
    { service, slug: "missing" },
  );

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "Event not found." });
});

test("event creation returns private URLs once and never stored hashes", async () => {
  const repository = createMemoryEventsRepository();
  const service = createTestService(repository);
  const response = await postEventsHandler(
    jsonRequest("https://app.test/api/events", "POST", validCreateInput, { "CF-Connecting-IP": "203.0.113.4" }),
    { service, rateLimiter: new RateLimiter(repository) },
  );
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(body.publicUrl, "https://app.test/e/lake-hike");
  assert.equal(body.manageUrl, "https://app.test/manage/manage-raw");
  assert.equal("managementTokenHash" in body.event, false);
  assert.doesNotMatch(JSON.stringify(body), /stored-secret-hash/);
});

test("event creation rejects the eleventh request in the create bucket", async () => {
  const repository = createMemoryEventsRepository();
  const dependencies = {
    service: createTestService(repository),
    rateLimiter: new RateLimiter(repository, () => new Date("2026-08-25T12:30:00.000Z")),
  };
  const request = () => jsonRequest(
    "https://app.test/api/events",
    "POST",
    {},
    { "CF-Connecting-IP": "203.0.113.4" },
  );

  for (let attempt = 1; attempt <= 10; attempt += 1) {
    assert.equal((await postEventsHandler(request(), dependencies)).status, 400, `attempt ${attempt}`);
  }
  const limited = await postEventsHandler(request(), dependencies);
  assert.equal(limited.status, 429);
  assert.deepEqual(await limited.json(), { error: "Too many requests. Please try again later." });
});

test("malformed event JSON returns a stable validation failure", async () => {
  const repository = createMemoryEventsRepository();
  const response = await postEventsHandler(new Request("https://app.test/api/events", {
    method: "POST",
    headers: { "content-type": "application/json", "CF-Connecting-IP": "203.0.113.4" },
    body: "{",
  }), {
    service: createTestService(repository),
    rateLimiter: new RateLimiter(repository),
  });

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "Invalid JSON." });
});
