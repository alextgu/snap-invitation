import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import { ConfirmedCard } from "../../app/components/confirmed-card";

const analytics = vi.hoisted(() => ({ captureClientEvent: vi.fn() }));

vi.mock("../../src/integrations/analytics/client", () => analytics);

const event = {
  title: "Lake hike",
  emoji: "🥾",
  timezone: "America/Toronto",
  lockedStartAt: "2026-09-05T13:00:00.000Z",
  lockedEndAt: "2026-09-05T15:00:00.000Z",
};

afterEach(() => {
  cleanup();
  analytics.captureClientEvent.mockReset();
});

describe("ConfirmedCard", () => {
  test("shows localized locked time, In count, and EventGo branding without a guest CTA", () => {
    render(<ConfirmedCard event={event} inCount={3} />);

    expect(screen.getByRole("heading", { name: /Lake hike/i })).toBeVisible();
    expect(screen.getByText(/Saturday, September 5, 2026/)).toHaveTextContent(/9:00 AM.*11:00 AM/);
    expect(screen.getByText("3 In")).toBeVisible();
    expect(screen.getByRole("img", { name: "EventGo" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /official with EventGo/i })).not.toBeInTheDocument();
    expect(analytics.captureClientEvent).not.toHaveBeenCalled();
  });

  test("shows the host handoff and captures its view once", async () => {
    const user = userEvent.setup();
    const onHandoff = vi.fn().mockResolvedValue(undefined);
    const view = render(<ConfirmedCard event={event} inCount={3} onHandoff={onHandoff} />);

    expect(await screen.findByText(/Add tickets, collect deposits, and publish your event/i)).toBeVisible();
    expect(analytics.captureClientEvent).toHaveBeenCalledOnce();
    expect(analytics.captureClientEvent).toHaveBeenCalledWith("eventgo_handoff_viewed");

    view.rerender(<ConfirmedCard event={event} inCount={3} onHandoff={onHandoff} />);
    expect(analytics.captureClientEvent).toHaveBeenCalledOnce();

    await user.click(screen.getByRole("button", { name: "Make it official with EventGo" }));
    expect(onHandoff).toHaveBeenCalledOnce();
  });
});
