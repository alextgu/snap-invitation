import { createEventService } from "../../src/features/events/service";
import { createNullHostLinkMailer } from "../../src/integrations/email";
import type { ServerAnalytics, ServerAnalyticsEvent } from "../../src/integrations/analytics/server";
import type { EventsRepository } from "../../src/features/events/repository";

export const validCreateInput = {
  title: "Lake hike",
  emoji: "🥾",
  description: "An easy afternoon hike.",
  location: "High Park",
  timezone: "America/Toronto",
  candidateDates: ["2026-09-05"],
  dailyStartHour: 9,
  dailyEndHour: 17,
  durationHours: 2,
  quorum: 2,
  hostEmail: "host@example.com",
};

export const validResponseInput = {
  displayName: "Ari",
  rsvp: "in",
  availableSlotStarts: [
    "2026-09-05T13:00:00.000Z",
    "2026-09-05T14:00:00.000Z",
  ],
};

export function createAnalyticsCapture() {
  const events: ServerAnalyticsEvent[] = [];
  const analytics: ServerAnalytics = {
    async capture(event) {
      events.push(structuredClone(event));
    },
  };
  return { analytics, events };
}

export function createTestService(
  repository: EventsRepository,
  options: {
    analytics?: ServerAnalytics;
    secrets?: string[];
    ids?: string[];
  } = {},
) {
  const secrets = [...(options.secrets ?? ["manage-raw", "invite-raw", "named-guest-raw"])];
  const ids = [...(options.ids ?? ["event_001", "invitation_001", "response_001"])];
  return createEventService({
    repository,
    analytics: options.analytics ?? { async capture() {} },
    mailer: createNullHostLinkMailer(),
    newId: () => ids.shift() ?? crypto.randomUUID(),
    newPublicSlug: () => "lake-hike",
    newSecret: () => secrets.shift() ?? crypto.randomUUID(),
    now: () => "2026-08-25T12:00:00.000Z",
  });
}

export function jsonRequest(url: string, method: string, body: unknown, headers: HeadersInit = {}): Request {
  return new Request(url, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}
