import assert from "node:assert/strict";
import test from "node:test";
import { createEventService } from "../../src/features/events/service";
import { hashSecret } from "../../src/features/events/ids";
import type { ServerAnalytics } from "../../src/integrations/analytics/server";
import { createNullHostLinkMailer } from "../../src/integrations/email";
import { createMemoryEventsRepository } from "../helpers/memory-repository";
import { eventFixture, responseFixture } from "../helpers/fixtures";

const validCreateInput = {
  title: " Lake hike ",
  emoji: "🥾",
  description: "An easy afternoon hike.",
  location: "High Park",
  timezone: "America/Toronto",
  candidateDates: ["2026-09-05"],
  dailyStartHour: 9,
  dailyEndHour: 17,
  durationHours: 2,
  quorum: 2,
  hostEmail: " HOST@EXAMPLE.COM ",
};

const validResponseInput = {
  displayName: "Ari",
  rsvp: "in",
  availableSlotStarts: [
    "2026-09-05T13:00:00.000Z",
    "2026-09-05T14:00:00.000Z",
  ],
};

type CapturedEvent = Parameters<ServerAnalytics["capture"]>[0];

function createAnalyticsCapture(options: { reject?: boolean } = {}) {
  const events: CapturedEvent[] = [];
  const analytics: ServerAnalytics = {
    async capture(event) {
      events.push(structuredClone(event));
      if (options.reject) throw new Error("analytics unavailable");
    },
  };
  return { analytics, events };
}

function createDependencies(overrides: Record<string, unknown> = {}) {
  const ids = ["event-001", "invitation-001", "response-001", "response-002"];
  const secrets = ["manage-raw", "named-raw", "invite-guest-raw", "recovered-manage-raw"];
  return {
    newId: () => ids.shift() ?? "extra-id",
    newPublicSlug: () => "lake-hike",
    newSecret: () => secrets.shift() ?? "extra-secret",
    now: () => "2026-08-25T12:00:00.000Z",
    ...overrides,
  };
}

test("creation persists a management hash but returns the one-time raw URLs", async () => {
  const repository = createMemoryEventsRepository();
  const mailer = createNullHostLinkMailer();
  const { analytics, events } = createAnalyticsCapture();
  const service = createEventService({
    repository,
    mailer,
    analytics,
    ...createDependencies(),
  });

  const result = await service.createEvent(validCreateInput, "https://invite.eventgo.ai");
  if (!result.ok) assert.fail(result.error);

  assert.equal(result.value.event.hostEmail, "host@example.com");
  assert.equal(result.value.publicUrl, "https://invite.eventgo.ai/e/lake-hike");
  assert.equal(result.value.manageUrl, "https://invite.eventgo.ai/manage/manage-raw");
  const stored = await repository.findEventBySlug("lake-hike");
  assert.equal(stored?.managementTokenHash, await hashSecret("manage-raw"));
  assert.doesNotMatch(JSON.stringify(stored), /manage-raw/);
  assert.deepEqual(mailer.messages, [{
    to: "host@example.com",
    eventTitle: "Lake hike",
    manageUrl: "https://invite.eventgo.ai/manage/manage-raw",
  }]);
  assert.deepEqual(events, [{ name: "invite_created", scopeId: "event-001" }]);
});

test("public reads are aggregate-only while managed reads include individual responses", async () => {
  const managementHash = await hashSecret("manage-raw");
  const repository = createMemoryEventsRepository({
    events: [eventFixture({ publicSlug: "lake-hike", managementTokenHash: managementHash })],
    responses: [responseFixture()],
  });
  const { analytics } = createAnalyticsCapture();
  const service = createEventService({ repository, analytics, mailer: createNullHostLinkMailer(), ...createDependencies() });

  const publicEvent = await service.getPublicEvent("lake-hike");
  const managedEvent = await service.getManagedEvent("manage-raw");

  assert.equal(publicEvent?.summary.responseCount, 1);
  assert.equal("responses" in (publicEvent ?? {}), false);
  assert.equal("hostEmail" in (publicEvent?.event ?? {}), false);
  assert.equal("managementTokenHash" in (publicEvent?.event ?? {}), false);
  assert.equal("eventgoEventId" in (publicEvent?.event ?? {}), false);
  assert.equal("convertedAt" in (publicEvent?.event ?? {}), false);
  assert.deepEqual(managedEvent?.responses, [responseFixture()]);
  assert.equal(managedEvent?.event.hostEmail, "host@example.com");
  assert.equal("managementTokenHash" in (managedEvent?.event ?? {}), false);
  assert.equal("responseRevision" in (managedEvent?.event ?? {}), false);
});

test("named invitation creation stores two hashes and returns only the invitation URL", async () => {
  const managementHash = await hashSecret("manage-raw");
  const repository = createMemoryEventsRepository({
    events: [eventFixture({ publicSlug: "lake-hike", managementTokenHash: managementHash })],
  });
  const { analytics } = createAnalyticsCapture();
  const service = createEventService({ repository, analytics, mailer: createNullHostLinkMailer(), ...createDependencies({
    newId: () => "invitation-001",
    newSecret: (() => {
      const values = ["named-raw", "invite-guest-raw"];
      return () => values.shift() ?? "extra-secret";
    })(),
  }) });

  const result = await service.createInvitations("manage-raw", [" Ari "], "https://invite.eventgo.ai");
  if (!result.ok) assert.fail(result.error);

  assert.deepEqual(result.value.invitations, [{
    suggestedName: "Ari",
    invitationUrl: "https://invite.eventgo.ai/e/lake-hike?invite=named-raw",
  }]);
  const stored = await repository.findInvitation("event_001", await hashSecret("named-raw"));
  assert.equal(stored?.guestIdentityHash, await hashSecret("invite-guest-raw"));
  assert.doesNotMatch(JSON.stringify(stored), /named-raw|invite-guest-raw/);
});

test("named invitation identity overrides and does not hash the browser identity", async () => {
  const repository = createMemoryEventsRepository({
    events: [eventFixture({ publicSlug: "lake-hike" })],
    invitations: [{
      id: "invitation-001",
      eventId: "event_001",
      tokenHash: await hashSecret("named-raw"),
      guestIdentityHash: await hashSecret("invite-guest-raw"),
      suggestedName: "Ari",
      createdAt: "2026-08-25T12:00:00.000Z",
    }],
  });
  const { analytics } = createAnalyticsCapture();
  const service = createEventService({ repository, analytics, mailer: createNullHostLinkMailer(), ...createDependencies({
    newId: () => "response-001",
  }) });

  const result = await service.upsertGuestResponse("lake-hike", {
    browserGuestId: "browser-a",
    invitationToken: "named-raw",
  }, validResponseInput);
  if (!result.ok) assert.fail(result.error);

  assert.deepEqual(result.value.response, {
    displayName: "Ari",
    rsvp: "in",
    availableSlotStarts: [
      "2026-09-05T13:00:00.000Z",
      "2026-09-05T14:00:00.000Z",
    ],
    createdAt: "2026-08-25T12:00:00.000Z",
    updatedAt: "2026-08-25T12:00:00.000Z",
  });
  assert.equal(
    (await repository.findResponse("event_001", await hashSecret("invite-guest-raw")))?.displayName,
    "Ari",
  );
  assert.equal(await repository.findResponse("event_001", await hashSecret("browser-a")), null);
});

test("guest reads return only that identity's redacted response and named prefill", async () => {
  const namedIdentityHash = await hashSecret("invite-guest-raw");
  const browserIdentityHash = await hashSecret("browser-a");
  const repository = createMemoryEventsRepository({
    events: [eventFixture({ publicSlug: "lake-hike" })],
    invitations: [{
      id: "invitation-001",
      eventId: "event_001",
      tokenHash: await hashSecret("named-raw"),
      guestIdentityHash: namedIdentityHash,
      suggestedName: "Named Ari",
      createdAt: "2026-08-25T12:00:00.000Z",
    }],
    responses: [
      responseFixture({ id: "named-response", guestIdentityHash: namedIdentityHash, displayName: "Ari" }),
      responseFixture({ id: "browser-response", guestIdentityHash: browserIdentityHash, displayName: "Browser guest" }),
    ],
  });
  const { analytics } = createAnalyticsCapture();
  const service = createEventService({ repository, analytics, mailer: createNullHostLinkMailer(), ...createDependencies() });

  const result = await service.getGuestResponse("lake-hike", {
    browserGuestId: "browser-a",
    invitationToken: "named-raw",
  });

  assert.equal(result?.response?.displayName, "Ari");
  assert.equal(result?.suggestedName, "Named Ari");
  assert.equal("guestIdentityHash" in (result?.response ?? {}), false);
  assert.equal("eventId" in (result?.response ?? {}), false);
  assert.equal("id" in (result?.response ?? {}), false);
});

test("response validation, offered slots, locked events, and invalid named links fail without writes", async () => {
  const repository = createMemoryEventsRepository({ events: [eventFixture({ publicSlug: "lake-hike" })] });
  const { analytics, events } = createAnalyticsCapture();
  const service = createEventService({ repository, analytics, mailer: createNullHostLinkMailer(), ...createDependencies() });

  assert.deepEqual(
    await service.upsertGuestResponse("lake-hike", { browserGuestId: "browser-a" }, { ...validResponseInput, displayName: "" }),
    { ok: false, error: "Display name is required." },
  );
  assert.deepEqual(
    await service.upsertGuestResponse("lake-hike", { browserGuestId: "browser-a" }, {
      ...validResponseInput,
      availableSlotStarts: ["2026-09-06T13:00:00.000Z"],
    }),
    { ok: false, error: "Choose availability offered by this event." },
  );
  assert.deepEqual(
    await service.upsertGuestResponse("lake-hike", { browserGuestId: "browser-a", invitationToken: "wrong" }, validResponseInput),
    { ok: false, error: "Invitation not found." },
  );

  const lockedRepository = createMemoryEventsRepository({ events: [eventFixture({ publicSlug: "locked", status: "locked" })] });
  const lockedService = createEventService({ repository: lockedRepository, analytics, mailer: createNullHostLinkMailer(), ...createDependencies() });
  assert.deepEqual(
    await lockedService.upsertGuestResponse("locked", { browserGuestId: "browser-a" }, validResponseInput),
    { ok: false, error: "This invitation is locked.", code: "locked" },
  );
  assert.deepEqual(await repository.listResponses("event_001"), []);
  assert.deepEqual(events, []);
});

test("quorum analytics fires only on the first below-to-reached transition", async () => {
  const repository = createMemoryEventsRepository({
    events: [eventFixture({ publicSlug: "lake-hike", quorum: 2 })],
    responses: [responseFixture({ id: "response-existing", guestIdentityHash: await hashSecret("browser-a") })],
  });
  const { analytics, events } = createAnalyticsCapture();
  const service = createEventService({ repository, analytics, mailer: createNullHostLinkMailer(), ...createDependencies({
    newId: (() => {
      const values = ["response-002", "response-003"];
      return () => values.shift() ?? "extra-response";
    })(),
  }) });

  const reached = await service.upsertGuestResponse("lake-hike", { browserGuestId: "browser-b" }, { ...validResponseInput, displayName: "Bea" });
  assert.equal(reached.ok, true);
  const edited = await service.upsertGuestResponse("lake-hike", { browserGuestId: "browser-b" }, { ...validResponseInput, displayName: "Bea edited" });
  assert.equal(edited.ok, true);

  assert.deepEqual(events.map((event) => event.name), [
    "invite_response_saved",
    "invite_quorum_reached",
    "invite_response_saved",
  ]);
});

test("locking below the selected-window quorum requires confirmation and an atomic transition", async () => {
  const managementHash = await hashSecret("manage-raw");
  const repository = createMemoryEventsRepository({
    events: [eventFixture({ publicSlug: "lake-hike", managementTokenHash: managementHash, quorum: 2 })],
    responses: [responseFixture()],
  });
  const { analytics, events } = createAnalyticsCapture();
  const service = createEventService({ repository, analytics, mailer: createNullHostLinkMailer(), ...createDependencies() });
  const selection = { startAt: "2026-09-05T13:00:00.000Z", confirmBelowQuorum: false };

  assert.deepEqual(await service.lockEvent("manage-raw", selection), {
    ok: false,
    error: "Confirm that you want to lock before quorum.",
  });
  const result = await service.lockEvent("manage-raw", { ...selection, confirmBelowQuorum: true });
  if (!result.ok) assert.fail(result.error);
  assert.equal(result.value.event.status, "locked");
  assert.equal(result.value.event.lockedEndAt, "2026-09-05T15:00:00.000Z");
  assert.deepEqual(await service.lockEvent("manage-raw", { ...selection, confirmBelowQuorum: true }), {
    ok: false,
    error: "This invitation is already locked.",
    code: "locked",
  });
  assert.deepEqual(events.map((event) => event.name), ["invite_locked"]);
});

test("recovery rotates only a matching event token and always reports accepted", async () => {
  const repository = createMemoryEventsRepository({
    events: [eventFixture({ publicSlug: "lake-hike", managementTokenHash: await hashSecret("manage-raw") })],
  });
  const mailer = createNullHostLinkMailer();
  const diagnostics: Array<{ operation: string; error: unknown }> = [];
  const { analytics } = createAnalyticsCapture();
  const service = createEventService({ repository, analytics, mailer, ...createDependencies({
    newSecret: () => "recovered-manage-raw",
    diagnostics: { report: (operation: string, error: unknown) => diagnostics.push({ operation, error }) },
  }) });

  assert.deepEqual(
    await service.requestRecovery({ publicSlug: "lake-hike", email: " HOST@EXAMPLE.COM " }, "https://invite.eventgo.ai"),
    { accepted: true },
  );
  assert.equal((await repository.findEventByManagementHash(await hashSecret("recovered-manage-raw")))?.id, "event_001");
  assert.deepEqual(mailer.messages, [{
    to: "host@example.com",
    eventTitle: "Lake hike",
    manageUrl: "https://invite.eventgo.ai/manage/recovered-manage-raw",
  }]);

  assert.deepEqual(
    await service.requestRecovery({ publicSlug: "lake-hike", email: "wrong@example.com" }, "https://invite.eventgo.ai"),
    { accepted: true },
  );
  assert.equal(mailer.messages.length, 1);
  assert.deepEqual(diagnostics, []);
});

test("mail and analytics failures are diagnosed after successful domain mutations", async () => {
  const repository = createMemoryEventsRepository();
  const reports: string[] = [];
  const { analytics } = createAnalyticsCapture({ reject: true });
  const service = createEventService({
    repository,
    analytics,
    mailer: { async sendManagementLink() { throw new Error("mail unavailable"); } },
    diagnostics: { report: (operation) => reports.push(operation) },
    ...createDependencies(),
  });

  const result = await service.createEvent(validCreateInput, "https://invite.eventgo.ai");

  assert.equal(result.ok, true);
  assert.equal((await repository.findEventBySlug("lake-hike"))?.title, "Lake hike");
  assert.deepEqual(reports.sort(), ["analytics.invite_created", "email.management_link"]);
});

test("an RSVP racing with a lock is rejected by the repository invariant", async () => {
  const repository = createMemoryEventsRepository({ events: [eventFixture({ publicSlug: "lake-hike" })] });
  const originalUpsert = repository.upsertResponseIfCollecting.bind(repository);
  repository.upsertResponseIfCollecting = async (response) => {
    const snapshot = await repository.getResponseSnapshot(response.eventId);
    assert.ok(snapshot);
    await repository.lockEvent(
      response.eventId,
      "2026-09-05T13:00:00.000Z",
      "2026-09-05T15:00:00.000Z",
      "2026-08-25T12:00:01.000Z",
      snapshot.revision,
    );
    return originalUpsert(response);
  };
  const { analytics, events } = createAnalyticsCapture();
  const service = createEventService({ repository, analytics, mailer: createNullHostLinkMailer(), ...createDependencies() });

  const result = await service.upsertGuestResponse(
    "lake-hike",
    { browserGuestId: "browser-a" },
    validResponseInput,
  );

  assert.deepEqual(result, { ok: false, error: "This invitation is locked.", code: "locked" });
  assert.deepEqual(await repository.listResponses("event_001"), []);
  assert.deepEqual(events, []);
});

test("locking rejects a response snapshot that changes after validation", async () => {
  const base = createMemoryEventsRepository({
    events: [eventFixture({ publicSlug: "lake-hike", managementTokenHash: await hashSecret("manage-raw"), quorum: 2 })],
    responses: [responseFixture()],
  });
  const repository = {
    ...base,
    async getResponseSnapshot(eventId: string) {
      const stale = await base.getResponseSnapshot(eventId);
      await base.upsertResponseIfCollecting(responseFixture({
        id: "response-racing",
        guestIdentityHash: "racing-guest-hash",
        displayName: "Racing guest",
      }));
      return stale;
    },
  };
  const { analytics, events } = createAnalyticsCapture();
  const service = createEventService({ repository, analytics, mailer: createNullHostLinkMailer(), ...createDependencies() });

  const result = await service.lockEvent("manage-raw", {
    startAt: "2026-09-05T13:00:00.000Z",
    confirmBelowQuorum: true,
  });

  assert.deepEqual(result, {
    ok: false,
    error: "Responses changed while locking. Review the latest responses and try again.",
    code: "conflict",
  });
  assert.equal((await base.findEventBySlug("lake-hike"))?.status, "collecting");
  assert.deepEqual(events, []);
});

test("diagnostics receive no raw management URL from a mailer error", async () => {
  const repository = createMemoryEventsRepository();
  const reports: Array<{ operation: string; detail: unknown }> = [];
  const { analytics } = createAnalyticsCapture();
  const service = createEventService({
    repository,
    analytics,
    mailer: {
      async sendManagementLink({ manageUrl }) {
        const error = new Error(`Delivery failed for ${manageUrl}`) as Error & { status: number };
        error.status = 503;
        throw error;
      },
    },
    diagnostics: { report: (operation, detail) => reports.push({ operation, detail }) },
    ...createDependencies(),
  });

  const result = await service.createEvent(validCreateInput, "https://invite.eventgo.ai");

  assert.equal(result.ok, true);
  assert.deepEqual(reports, [{
    operation: "email.management_link",
    detail: { classification: "external_adapter_failure", status: 503 },
  }]);
  assert.doesNotMatch(JSON.stringify(reports), /manage-raw|\/manage\//);
});
