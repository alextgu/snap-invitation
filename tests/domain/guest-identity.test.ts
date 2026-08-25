import assert from "node:assert/strict";
import test from "node:test";
import {
  buildRsvpRequestPath,
  resolveGuestIdentity,
} from "../../src/features/guests/identity";

test("creates a persistent secure browser identity", () => {
  const identity = resolveGuestIdentity(
    new Request("https://invite.eventgo.ai/e/lake-hike"),
    () => "generated-guest",
  );

  assert.deepEqual(identity, {
    guestId: "generated-guest",
    setCookie: "eventgo_invite_guest=generated-guest; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax; Secure",
  });
});

test("restores a browser identity from the EventGo invitation cookie", () => {
  const identity = resolveGuestIdentity(
    new Request("https://invite.eventgo.ai/e/lake-hike", {
      headers: { cookie: "theme=light; eventgo_invite_guest=cookie-guest" },
    }),
    () => "different-guest",
  );

  assert.deepEqual(identity, { guestId: "cookie-guest", setCookie: null });
});

test("a valid guest header takes precedence over the cookie", () => {
  const identity = resolveGuestIdentity(
    new Request("https://invite.eventgo.ai/e/lake-hike", {
      headers: {
        cookie: "eventgo_invite_guest=cookie-guest",
        "x-eventgo-guest-id": "header-browser-guest",
      },
    }),
    () => "different-guest",
  );

  assert.deepEqual(identity, { guestId: "header-browser-guest", setCookie: null });
});

test("ignores malformed guest headers and omits Secure on localhost", () => {
  const identity = resolveGuestIdentity(
    new Request("http://localhost:3000/e/lake-hike", {
      headers: { "x-eventgo-guest-id": "bad id!" },
    }),
    () => "local-guest",
  );

  assert.equal(identity.guestId, "local-guest");
  assert.equal(
    identity.setCookie,
    "eventgo_invite_guest=local-guest; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax",
  );
});

test("preserves and encodes a named invitation in RSVP paths", () => {
  assert.equal(
    buildRsvpRequestPath("lake-hike", "invite token/unsafe"),
    "/api/events/lake-hike/rsvp?invite=invite%20token%2Funsafe",
  );
  assert.equal(buildRsvpRequestPath("lake-hike"), "/api/events/lake-hike/rsvp");
});
