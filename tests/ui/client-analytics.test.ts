import { afterEach, describe, expect, test, vi } from "vitest";

const posthog = vi.hoisted(() => ({
  capture: vi.fn(),
  init: vi.fn(),
}));

vi.mock("posthog-js", () => ({
  default: posthog,
}));

const originalKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const originalHost = process.env.NEXT_PUBLIC_POSTHOG_HOST;

afterEach(() => {
  posthog.capture.mockReset();
  posthog.init.mockReset();
  process.env.NEXT_PUBLIC_POSTHOG_KEY = originalKey;
  process.env.NEXT_PUBLIC_POSTHOG_HOST = originalHost;
  vi.resetModules();
});

describe("client invitation analytics", () => {
  test("initializes only privacy-safe manual capture and ignores unapproved events or properties", async () => {
    process.env.NEXT_PUBLIC_POSTHOG_KEY = "public-key";
    process.env.NEXT_PUBLIC_POSTHOG_HOST = "https://analytics.eventgo.ai";
    const { captureClientEvent } = await import("../../src/integrations/analytics/client");

    captureClientEvent("invite_created");
    captureClientEvent("invite_response_started");
    captureClientEvent("eventgo_handoff_viewed");
    (captureClientEvent as (name: string, properties?: Record<string, unknown>) => void)("$pageview");
    (captureClientEvent as (name: string, properties?: Record<string, unknown>) => void)(
      "invite_share_clicked",
      { url: "https://invite.eventgo.ai/manage/secret" },
    );

    await vi.waitFor(() => expect(posthog.capture).toHaveBeenCalledWith("invite_response_started", undefined));
    expect(posthog.init).toHaveBeenCalledWith("public-key", expect.objectContaining({
      api_host: "https://analytics.eventgo.ai",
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
    }));
    const initOptions = posthog.init.mock.calls[0][1] as {
      before_send: (event: { event: string; properties: Record<string, unknown> }) => unknown;
    };
    expect(initOptions.before_send({
      event: "invite_created",
      properties: { token: "public-key", $current_url: "https://invite.eventgo.ai/manage/secret" },
    })).toEqual({ event: "invite_created", properties: { token: "public-key" } });
    expect(initOptions.before_send({ event: "$pageview", properties: { token: "public-key" } })).toBeNull();
    expect(posthog.capture).toHaveBeenCalledWith("eventgo_handoff_viewed", undefined);
    expect(posthog.capture).toHaveBeenCalledTimes(3);
  });
});
