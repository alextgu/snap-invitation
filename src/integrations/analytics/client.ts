"use client";

import type posthog from "posthog-js";
import type { BeforeSendFn } from "posthog-js";

export type ClientAnalyticsEventName =
  | "invite_create_started"
  | "invite_created"
  | "invite_response_started"
  | "invite_share_clicked"
  | "eventgo_handoff_viewed";

type ClientAnalyticsProperties = never;
type PosthogClient = Pick<typeof posthog, "capture">;

let clientPromise: Promise<PosthogClient | null> | null = null;

const CLIENT_ANALYTICS_EVENTS: ReadonlySet<ClientAnalyticsEventName> = new Set([
  "invite_create_started",
  "invite_created",
  "invite_response_started",
  "invite_share_clicked",
  "eventgo_handoff_viewed",
]);

function isApprovedClientEvent(name: string): name is ClientAnalyticsEventName {
  return CLIENT_ANALYTICS_EVENTS.has(name as ClientAnalyticsEventName);
}

function hasApprovedProperties(properties: unknown): properties is undefined {
  return properties === undefined;
}

const keepOnlyApprovedCaptureData: BeforeSendFn = (event) => {
  if (!event || !isApprovedClientEvent(event.event)) return null;
  const token = event.properties.token;
  if (typeof token !== "string") return null;
  return { ...event, properties: { token } };
};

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
        posthog.init(config.key, {
          api_host: config.host,
          autocapture: false,
          capture_pageview: false,
          capture_pageleave: false,
          capture_performance: false,
          disable_session_recording: true,
          disable_surveys: true,
          disable_conversations: true,
          disable_product_tours: true,
          disable_external_dependency_loading: true,
          disable_persistence: true,
          disableDeviceModel: true,
          save_campaign_params: false,
          save_referrer: false,
          advanced_disable_flags: true,
          advanced_disable_feature_flags: true,
          advanced_disable_feature_flags_on_first_load: true,
          before_send: keepOnlyApprovedCaptureData,
        });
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
  if (!isApprovedClientEvent(name) || !hasApprovedProperties(properties)) return;
  void loadClient().then((client) => {
    try {
      client?.capture(name, properties);
    } catch {
      // Client analytics must never interrupt an invitation action.
    }
  });
}
