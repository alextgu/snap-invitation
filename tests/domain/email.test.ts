import assert from "node:assert/strict";
import test from "node:test";
import {
  createHostLinkMailer,
  createNullHostLinkMailer,
} from "../../src/integrations/email";
import { createResendHostLinkMailer } from "../../src/integrations/email/resend";
import { createServerAnalytics } from "../../src/integrations/analytics/server";

const message = {
  to: "host@example.com",
  eventTitle: "Lake <Hike>",
  manageUrl: "https://invite.eventgo.ai/manage/manage-raw",
};

test("Resend receives the approved management-link email contract", async () => {
  const requests: Array<{ url: string; init: RequestInit }> = [];
  const mailer = createResendHostLinkMailer({
    apiKey: "resend-key",
    fromEmail: "EventGo Invitations <invites@eventgo.ai>",
    fetch: async (input, init) => {
      requests.push({ url: String(input), init: init ?? {} });
      return new Response(null, { status: 202 });
    },
  });

  await mailer.sendManagementLink(message);

  assert.equal(requests.length, 1);
  assert.equal(requests[0]?.url, "https://api.resend.com/emails");
  assert.equal(new Headers(requests[0]?.init.headers).get("authorization"), "Bearer resend-key");
  const body = JSON.parse(String(requests[0]?.init.body)) as Record<string, unknown>;
  assert.deepEqual(Object.keys(body).sort(), ["from", "html", "subject", "text", "to"]);
  assert.deepEqual(body.to, ["host@example.com"]);
  assert.match(String(body.subject), /Lake <Hike>/);
  assert.match(String(body.text), /https:\/\/invite\.eventgo\.ai\/manage\/manage-raw/);
  assert.match(String(body.html), /Lake &lt;Hike&gt;/);
  assert.doesNotMatch(String(body.html), /Lake <Hike>/);
});

test("the null mailer captures messages without network calls", async () => {
  let fetchCalls = 0;
  const mailer = createNullHostLinkMailer();
  const selected = createHostLinkMailer({
    provider: "disabled",
    apiKey: "",
    fromEmail: "",
    fetch: async () => {
      fetchCalls += 1;
      return new Response(null, { status: 500 });
    },
    disabledMailer: mailer,
  });

  await selected.sendManagementLink(message);

  assert.deepEqual(mailer.messages, [message]);
  assert.equal(fetchCalls, 0);
});

test("server analytics allowlists events and properties and uses an opaque scoped identity", async () => {
  const requests: Array<{ url: string; body: Record<string, unknown> }> = [];
  let sequence = 0;
  const analytics = createServerAnalytics({
    apiKey: "posthog-key",
    host: "https://analytics.example/",
    newDistinctId: () => `opaque-${++sequence}`,
    fetch: async (input, init) => {
      requests.push({
        url: String(input),
        body: JSON.parse(String(init?.body)) as Record<string, unknown>,
      });
      return new Response(null, { status: 200 });
    },
  });

  await analytics.capture({
    name: "invite_response_saved",
    scopeId: "internal-event-id",
    properties: {
      response_count: 3,
      email: "host@example.com",
      guest_name: "Ari",
      management_token: "manage-raw",
      response: { rsvp: "in" },
    } as never,
  });
  await analytics.capture({ name: "invite_quorum_reached", scopeId: "internal-event-id" });
  await analytics.capture({ name: "not_allowlisted" as never, scopeId: "internal-event-id" });

  assert.equal(requests.length, 2);
  assert.equal(requests[0]?.url, "https://analytics.example/capture/");
  const properties = requests[0]?.body.properties as Record<string, unknown>;
  assert.deepEqual(properties, { distinct_id: "opaque-1", response_count: 3 });
  assert.equal((requests[1]?.body.properties as Record<string, unknown>).distinct_id, "opaque-1");
  assert.doesNotMatch(JSON.stringify(requests), /host@example|Ari|manage-raw|internal-event-id|rsvp/);
});

test("server analytics is a no-op when no project key is configured", async () => {
  let fetchCalls = 0;
  const analytics = createServerAnalytics({
    apiKey: "",
    host: "https://analytics.example",
    fetch: async () => {
      fetchCalls += 1;
      return new Response(null, { status: 200 });
    },
  });

  await analytics.capture({ name: "invite_created", scopeId: "event-id" });
  assert.equal(fetchCalls, 0);
});
