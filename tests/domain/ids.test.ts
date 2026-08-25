import assert from "node:assert/strict";
import test from "node:test";
import { hashSecret, newSecret } from "../../src/features/events/ids";

test("hashes a secret without retaining the raw value", async () => {
  const raw = newSecret();
  const hash = await hashSecret(raw);

  assert.notEqual(hash, raw);
  assert.equal(hash, await hashSecret(raw));
  assert.match(raw, /^[A-Za-z0-9_-]{40,}$/);
});
