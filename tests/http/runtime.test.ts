import assert from "node:assert/strict";
import test from "node:test";
import * as runtimeModule from "../../app/api/runtime";

type RuntimeAdapter = <Runtime>(
  factory: () => Promise<Runtime>,
  handle: (runtime: Runtime) => Promise<Response>,
) => Promise<Response>;

test("runtime construction failures become redacted stable JSON errors", async () => {
  const withApiRuntime = (runtimeModule as { withApiRuntime?: RuntimeAdapter }).withApiRuntime;
  assert.equal(typeof withApiRuntime, "function");
  if (!withApiRuntime) return;
  let handlerCalled = false;

  const response = await withApiRuntime(
    async () => { throw new Error("D1 binding secret detail"); },
    async () => {
      handlerCalled = true;
      return new Response("unexpected");
    },
  );

  assert.equal(response.status, 500);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { error: "Something went wrong." });
  assert.equal(handlerCalled, false);
});
