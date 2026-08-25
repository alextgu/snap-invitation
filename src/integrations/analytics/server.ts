export const SERVER_ANALYTICS_EVENTS = [
  "invite_created",
  "invite_response_saved",
  "invite_quorum_reached",
  "invite_locked",
  "eventgo_handoff_viewed",
  "eventgo_handoff_clicked",
] as const;

export type ServerAnalyticsEventName = typeof SERVER_ANALYTICS_EVENTS[number];

export type ServerAnalyticsProperties = Partial<{
  response_count: number;
  quorum: number;
  named_invitation_count: number;
  locked_below_quorum: boolean;
}>;

export type ServerAnalyticsEvent = {
  name: ServerAnalyticsEventName;
  scopeId: string;
  properties?: ServerAnalyticsProperties;
};

export interface ServerAnalytics {
  capture(event: ServerAnalyticsEvent): Promise<void>;
}

export type ServerAnalyticsOptions = {
  apiKey: string | null | undefined;
  host: string | null | undefined;
  fetch?: typeof globalThis.fetch;
  newDistinctId?: () => string;
};

const allowedEvents = new Set<string>(SERVER_ANALYTICS_EVENTS);
const allowedPropertyTypes: Record<keyof ServerAnalyticsProperties, "number" | "boolean"> = {
  response_count: "number",
  quorum: "number",
  named_invitation_count: "number",
  locked_below_quorum: "boolean",
};

function allowlistedProperties(properties: ServerAnalyticsProperties | undefined): ServerAnalyticsProperties {
  if (!properties || typeof properties !== "object") return {};
  const safe: ServerAnalyticsProperties = {};
  for (const key of Object.keys(allowedPropertyTypes) as Array<keyof ServerAnalyticsProperties>) {
    const value = properties[key];
    if (typeof value === allowedPropertyTypes[key]) {
      (safe as Record<string, unknown>)[key] = value;
    }
  }
  return safe;
}

export function createServerAnalytics(options: ServerAnalyticsOptions): ServerAnalytics {
  const request = options.fetch ?? globalThis.fetch;
  const distinctIds = new Map<string, string>();
  const newDistinctId = options.newDistinctId ?? (() => crypto.randomUUID());
  const host = options.host?.replace(/\/+$/, "") ?? "";

  return {
    async capture(event) {
      if (!options.apiKey || !host || !allowedEvents.has(event.name)) return;
      let distinctId = distinctIds.get(event.scopeId);
      if (!distinctId) {
        distinctId = newDistinctId();
        distinctIds.set(event.scopeId, distinctId);
      }

      const response = await request(`${host}/capture/`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          api_key: options.apiKey,
          event: event.name,
          properties: {
            distinct_id: distinctId,
            ...allowlistedProperties(event.properties),
          },
        }),
      });
      if (!response.ok) throw new Error(`PostHog rejected the analytics event (${response.status}).`);
    },
  };
}
