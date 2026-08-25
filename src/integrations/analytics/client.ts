"use client";

import type posthog from "posthog-js";

export type ClientAnalyticsEventName =
  | "invite_create_started"
  | "invite_created"
  | "invite_share_clicked";

type ClientAnalyticsProperties = Record<string, boolean | number>;
type PosthogClient = Pick<typeof posthog, "capture">;

let clientPromise: Promise<PosthogClient | null> | null = null;

function publicAnalyticsConfig(): { key: string; host: string } | null {
  const environment = typeof process === "undefined" ? undefined : process.env;
  const key = environment?.NEXT_PUBLIC_POSTHOG_KEY;
  const host = environment?.NEXT_PUBLIC_POSTHOG_HOST;
  return key && host ? { key, host } : null;
}

function loadClient(): Promise<PosthogClient | null> {
  const config = publicAnalyticsConfig();
  if (!config) return Promise.resolve(null);
  if (!clientPromise) {
    clientPromise = import("posthog-js")
      .then(({ default: posthog }) => {
        posthog.init(config.key, { api_host: config.host, autocapture: false });
        return posthog;
      })
      .catch(() => null);
  }
  return clientPromise;
}

export function captureClientEvent(
  name: ClientAnalyticsEventName,
  properties?: ClientAnalyticsProperties,
): void {
  void loadClient().then((client) => {
    try {
      client?.capture(name, properties);
    } catch {
      // Client analytics must never interrupt an invitation action.
    }
  });
}
