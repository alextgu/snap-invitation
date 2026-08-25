import assert from "node:assert/strict";
import test from "node:test";
import { RateLimiter } from "../../src/features/http/rate-limit";
import { createMemoryEventsRepository } from "../helpers/memory-repository";

test("rejects the configured sixth recovery attempt in one fixed hour", async () => {
  let now = new Date("2026-08-25T12:34:56.000Z");
  const limiter = new RateLimiter(createMemoryEventsRepository(), () => now);
  const request = {
    bucket: "recovery",
    keyHash: "client-key-hash",
    limit: 5,
    windowSeconds: 3_600,
  };

  for (let attempt = 1; attempt <= 5; attempt += 1) {
    assert.equal(await limiter.consume(request), true, `attempt ${attempt}`);
  }
  assert.equal(await limiter.consume(request), false);

  now = new Date("2026-08-25T13:00:00.000Z");
  assert.equal(await limiter.consume(request), true);
});

test("rejects invalid bounds before touching persistence", async () => {
  const limiter = new RateLimiter(createMemoryEventsRepository(), () => new Date("2026-08-25T12:00:00.000Z"));

  await assert.rejects(
    limiter.consume({ bucket: "", keyHash: "hash", limit: 5, windowSeconds: 3_600 }),
    /bucket/i,
  );
  await assert.rejects(
    limiter.consume({ bucket: "rsvp", keyHash: "", limit: 5, windowSeconds: 3_600 }),
    /key hash/i,
  );
  await assert.rejects(
    limiter.consume({ bucket: "rsvp", keyHash: "hash", limit: 0, windowSeconds: 3_600 }),
    /limit/i,
  );
});
