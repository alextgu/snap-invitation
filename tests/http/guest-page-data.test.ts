import assert from "node:assert/strict";
import test from "node:test";
import { loadGuestEventPage } from "../../app/e/[slug]/page-data";
import { eventFixture } from "../helpers/fixtures";

const publicPayload = {
  event: {
    ...eventFixture({ publicSlug: "lake-hike" }),
    managementTokenHash: undefined,
    hostEmail: undefined,
  },
  summary: {
    responseCount: 0,
    quorumReached: false,
    presentationStage: "spark" as const,
  },
};

test("loads the guest event through the injected internal service without outbound fetch", async () => {
  const originalFetch = globalThis.fetch;
  let outboundFetches = 0;
  globalThis.fetch = async () => {
    outboundFetches += 1;
    throw new Error("outbound fetch must not run");
  };
  const slugs: string[] = [];

  try {
    const result = await loadGuestEventPage(async (slug) => {
      slugs.push(slug);
      return publicPayload;
    }, "lake-hike");

    assert.deepEqual(result, { kind: "ready", payload: publicPayload });
    assert.deepEqual(slugs, ["lake-hike"]);
    assert.equal(outboundFetches, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("keeps missing guest events and internal failures neutral", async () => {
  const notFound = await loadGuestEventPage(async () => null, "missing");
  const failed = await loadGuestEventPage(async () => {
    throw new Error("D1 unavailable");
  }, "private-error");

  assert.deepEqual(notFound, { kind: "not-found" });
  assert.deepEqual(failed, { kind: "error" });
});
