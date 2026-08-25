export type EventGoHandoffEvent = {
  title: string;
  description: string | null;
  location: string | null;
  timezone: string;
  lockedStartAt: string | null;
  lockedEndAt: string | null;
  inCount: number;
};

const APPROVED_EVENTGO_ORIGIN = "https://eventgo.ai";
const APPROVED_EVENTGO_PATHNAME = "/eventgo-event-builder";
const REQUIRED_HANDOFF_KEYS = [
  "title",
  "timezone",
  "starts_at",
  "ends_at",
  "expected_attendance",
  "utm_source",
  "utm_medium",
  "utm_campaign",
] as const;
const OPTIONAL_HANDOFF_KEYS = ["description", "location"] as const;
const APPROVED_HANDOFF_KEYS = new Set<string>([
  ...REQUIRED_HANDOFF_KEYS,
  ...OPTIONAL_HANDOFF_KEYS,
]);

function invalidHandoffUrl(): never {
  throw new Error("URL is not an approved EventGo handoff.");
}

function eventGoBuilderDestination(value: string | URL): URL {
  const url = new URL(value.toString());
  if (url.origin !== APPROVED_EVENTGO_ORIGIN
    || url.pathname !== APPROVED_EVENTGO_PATHNAME
    || url.username
    || url.password) {
    invalidHandoffUrl();
  }
  return url;
}

function canonicalInstant(value: string): number {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString() !== value) {
    invalidHandoffUrl();
  }
  return timestamp;
}

export function approvedEventGoHandoffUrl(value: string | URL): URL {
  const url = eventGoBuilderDestination(value);
  if (url.hash) invalidHandoffUrl();

  for (const key of url.searchParams.keys()) {
    if (!APPROVED_HANDOFF_KEYS.has(key)) invalidHandoffUrl();
  }
  for (const key of REQUIRED_HANDOFF_KEYS) {
    if (url.searchParams.getAll(key).length !== 1) invalidHandoffUrl();
  }
  for (const key of OPTIONAL_HANDOFF_KEYS) {
    if (url.searchParams.getAll(key).length > 1) invalidHandoffUrl();
  }

  const title = url.searchParams.get("title");
  const timezone = url.searchParams.get("timezone");
  if (!title?.trim() || !timezone?.trim()) invalidHandoffUrl();
  for (const key of OPTIONAL_HANDOFF_KEYS) {
    const value = url.searchParams.get(key);
    if (value !== null && !value.trim()) invalidHandoffUrl();
  }

  if (url.searchParams.get("utm_source") !== "eventgo_invitation"
    || url.searchParams.get("utm_medium") !== "product"
    || url.searchParams.get("utm_campaign") !== "invitation_handoff") {
    invalidHandoffUrl();
  }

  const attendance = url.searchParams.get("expected_attendance");
  if (!attendance
    || !/^(0|[1-9]\d*)$/.test(attendance)
    || !Number.isSafeInteger(Number(attendance))) {
    invalidHandoffUrl();
  }

  const startsAt = canonicalInstant(url.searchParams.get("starts_at")!);
  const endsAt = canonicalInstant(url.searchParams.get("ends_at")!);
  if (endsAt <= startsAt) invalidHandoffUrl();
  return url;
}

function lockedInstant(value: string | null, field: string): string {
  if (typeof value !== "string" || value === "" || !Number.isFinite(Date.parse(value))) {
    throw new Error(`EventGo handoff requires a locked ${field}.`);
  }
  return value;
}

export function buildEventGoHandoffUrl<Event extends EventGoHandoffEvent>(
  event: Event,
  builderBaseUrl: string,
): URL {
  const url = eventGoBuilderDestination(builderBaseUrl);
  if (!Number.isSafeInteger(event.inCount) || event.inCount < 0) {
    throw new Error("EventGo handoff requires valid expected attendance.");
  }
  const startsAt = lockedInstant(event.lockedStartAt, "start time");
  const endsAt = lockedInstant(event.lockedEndAt, "end time");
  if (Date.parse(endsAt) <= Date.parse(startsAt)) {
    throw new Error("EventGo handoff requires a valid locked window.");
  }

  url.search = "";
  url.hash = "";
  url.searchParams.set("title", event.title);
  if (event.description?.trim()) url.searchParams.set("description", event.description.trim());
  if (event.location?.trim()) url.searchParams.set("location", event.location.trim());
  url.searchParams.set("timezone", event.timezone);
  url.searchParams.set("starts_at", startsAt);
  url.searchParams.set("ends_at", endsAt);
  url.searchParams.set("expected_attendance", String(event.inCount));
  url.searchParams.set("utm_source", "eventgo_invitation");
  url.searchParams.set("utm_medium", "product");
  url.searchParams.set("utm_campaign", "invitation_handoff");
  return approvedEventGoHandoffUrl(url);
}
