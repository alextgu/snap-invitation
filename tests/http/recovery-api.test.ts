import assert from "node:assert/strict";
import test from "node:test";
import { postRecoveryHandler } from "../../app/api/recovery/handler";
import { RateLimiter } from "../../src/features/http/rate-limit";
import { createMemoryEventsRepository } from "../helpers/memory-repository";
import { eventFixture } from "../helpers/fixtures";
import { createTestService, jsonRequest } from "./helpers";

test("recovery match and mismatch return identical accepted responses", async () => {
  const repository = createMemoryEventsRepository({
    events: [eventFixture({ publicSlug: "lake-hike", hostEmail: "host@example.com" })],
  });
  const dependencies = {
    service: createTestService(repository, { secrets: ["rotated-one", "rotated-two"] }),
    rateLimiter: new RateLimiter(repository),
  };
  const matching = await postRecoveryHandler(jsonRequest(
    "https://app.test/api/recovery",
    "POST",
    { publicSlug: "lake-hike", email: "host@example.com" },
    { "CF-Connecting-IP": "203.0.113.4" },
  ), dependencies);
  const mismatching = await postRecoveryHandler(jsonRequest(
    "https://app.test/api/recovery",
    "POST",
    { publicSlug: "lake-hike", email: "unknown@example.com" },
    { "CF-Connecting-IP": "198.51.100.8" },
  ), dependencies);

  assert.equal(matching.status, 202);
  assert.equal(mismatching.status, 202);
  assert.equal(matching.headers.get("cache-control"), "no-store");
  assert.equal(mismatching.headers.get("cache-control"), "no-store");
  assert.deepEqual(await matching.json(), { accepted: true });
  assert.deepEqual(await mismatching.json(), { accepted: true });
});

test("recovery rate limiting does not disclose whether an event or email exists", async () => {
  const repository = createMemoryEventsRepository();
  const dependencies = {
    service: createTestService(repository),
    rateLimiter: new RateLimiter(repository, () => new Date("2026-08-25T12:30:00.000Z")),
  };
  const request = (email: string) => jsonRequest(
    "https://app.test/api/recovery",
    "POST",
    { publicSlug: "missing", email },
    { "CF-Connecting-IP": "203.0.113.4" },
  );

  for (let attempt = 1; attempt <= 5; attempt += 1) {
    assert.equal((await postRecoveryHandler(request(`guest${attempt}@example.com`), dependencies)).status, 202);
  }
  const limited = await postRecoveryHandler(request("host@example.com"), dependencies);

  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("cache-control"), "no-store");
  assert.deepEqual(await limited.json(), { error: "Too many requests. Please try again later." });
});
