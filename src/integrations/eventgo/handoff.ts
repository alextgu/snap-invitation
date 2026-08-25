export type EventGoHandoffEvent = {
  title: string;
  description: string | null;
  location: string | null;
  timezone: string;
  lockedStartAt: string | null;
  lockedEndAt: string | null;
  inCount: number;
};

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
  const url = new URL(builderBaseUrl);
  if (url.protocol !== "https:") throw new Error("EventGo builder URL must use HTTPS.");
  if (url.username || url.password) throw new Error("EventGo builder URL must not contain credentials.");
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
  return url;
}
