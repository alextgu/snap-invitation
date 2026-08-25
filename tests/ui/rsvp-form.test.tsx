import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import { RsvpForm, type RsvpFetcher } from "../../app/e/[slug]/rsvp-form";

const analytics = vi.hoisted(() => ({ captureClientEvent: vi.fn() }));

vi.mock("../../src/integrations/analytics/client", () => analytics);

const publicEvent = {
  event: {
    publicSlug: "lake-hike",
    title: "Lake hike",
    emoji: "🥾",
    description: "A morning on the trail.",
    location: "High Park",
    timezone: "America/Toronto",
    candidateDates: ["2026-09-05"],
    dailyStartHour: 9,
    dailyEndHour: 11,
    durationHours: 2,
    quorum: 3,
    status: "collecting" as const,
    lockedStartAt: null,
    lockedEndAt: null,
    createdAt: "2026-08-25T12:00:00.000Z",
    updatedAt: "2026-08-25T12:00:00.000Z",
  },
  summary: { responseCount: 1, quorumReached: false, presentationStage: "gathering" as const },
};

function ownResponse(response: unknown = null, suggestedName: string | null = null): Response {
  return new Response(JSON.stringify({ ...publicEvent, response, suggestedName }));
}

afterEach(() => {
  cleanup();
  analytics.captureClientEvent.mockReset();
});

describe("RsvpForm", () => {
  test("derives a named invitation token from the current guest URL instead of a server prop", async () => {
    window.history.replaceState({}, "", "/e/lake-hike?invite=named-browser-secret");
    const fetcher = vi.fn<RsvpFetcher>().mockResolvedValue(ownResponse());

    render(<RsvpForm event={publicEvent} fetcher={fetcher} />);

    await waitFor(() => expect(fetcher).toHaveBeenCalledWith("/api/events/lake-hike/rsvp?invite=named-browser-secret"));
    expect(document.body.innerHTML).not.toContain("named-browser-secret");
  });

  test("submits Out with no availability cells", async () => {
    const user = userEvent.setup();
    const fetcher = vi.fn<RsvpFetcher>()
      .mockResolvedValueOnce(ownResponse())
      .mockResolvedValueOnce(new Response(JSON.stringify({
        response: { displayName: "Ari", rsvp: "out", availableSlotStarts: [] },
        summary: { responseCount: 2, quorumReached: false, presentationStage: "gathering" },
      })));

    render(<RsvpForm event={publicEvent} fetcher={fetcher} />);
    await user.type(await screen.findByLabelText("Your name"), "Ari");
    await waitFor(() => expect(screen.getByRole("button", { name: "Save response" })).toBeEnabled());
    await user.click(screen.getByRole("radio", { name: "Out" }));
    await user.click(screen.getByRole("button", { name: "Save response" }));

    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    expect(fetcher.mock.calls[1][1]).toMatchObject({
      method: "PUT",
      body: JSON.stringify({ displayName: "Ari", rsvp: "out", availableSlotStarts: [] }),
    });
  });

  test("requires an availability cell for In", async () => {
    const user = userEvent.setup();
    const fetcher = vi.fn<RsvpFetcher>().mockResolvedValue(ownResponse());

    render(<RsvpForm event={publicEvent} fetcher={fetcher} />);
    await user.type(await screen.findByLabelText("Your name"), "Ari");
    await waitFor(() => expect(screen.getByRole("button", { name: "Save response" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Save response" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Choose at least one time you can make.");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  test("pre-fills an existing own response for editing", async () => {
    const fetcher = vi.fn<RsvpFetcher>().mockResolvedValue(ownResponse({
      displayName: "Ari",
      rsvp: "maybe",
      availableSlotStarts: ["2026-09-05T13:00:00.000Z"],
      createdAt: "2026-08-25T12:00:00.000Z",
      updatedAt: "2026-08-25T12:00:00.000Z",
    }));

    render(<RsvpForm event={publicEvent} fetcher={fetcher} />);

    expect(await screen.findByLabelText("Your name")).toHaveValue("Ari");
    expect(screen.getByRole("radio", { name: "Maybe" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Saturday 9:00 AM" })).toBeChecked();
  });

  test("confirms quietly without names or RSVP distribution", async () => {
    const user = userEvent.setup();
    const fetcher = vi.fn<RsvpFetcher>()
      .mockResolvedValueOnce(ownResponse())
      .mockResolvedValueOnce(new Response(JSON.stringify({
        response: { displayName: "Ari", rsvp: "maybe", availableSlotStarts: ["2026-09-05T13:00:00.000Z"] },
        summary: { responseCount: 2, quorumReached: false, presentationStage: "gathering" },
      })));

    render(<RsvpForm event={publicEvent} fetcher={fetcher} />);
    await user.type(await screen.findByLabelText("Your name"), "Ari");
    await waitFor(() => expect(screen.getByRole("button", { name: "Save response" })).toBeEnabled());
    await user.click(screen.getByRole("radio", { name: "Maybe" }));
    screen.getByRole("checkbox", { name: "Saturday 9:00 AM" }).focus();
    await user.keyboard(" ");
    await user.click(screen.getByRole("button", { name: "Save response" }));

    expect(await screen.findByRole("status")).toHaveTextContent("2 of 3 responses received");
    expect(screen.getByText(/response saved/i)).toBeInTheDocument();
    expect(screen.queryByText("Ari")).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "In" })).not.toBeInTheDocument();
  });

  test("retains entered answers when saving fails", async () => {
    const user = userEvent.setup();
    const fetcher = vi.fn<RsvpFetcher>()
      .mockResolvedValueOnce(ownResponse())
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "Try again shortly." }), { status: 500 }));

    render(<RsvpForm event={publicEvent} fetcher={fetcher} />);
    await user.type(await screen.findByLabelText("Your name"), "Ari");
    await waitFor(() => expect(screen.getByRole("button", { name: "Save response" })).toBeEnabled());
    screen.getByRole("checkbox", { name: "Saturday 9:00 AM" }).focus();
    await user.keyboard(" ");
    await user.click(screen.getByRole("button", { name: "Save response" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Try again shortly.");
    expect(screen.getByLabelText("Your name")).toHaveValue("Ari");
    expect(screen.getByRole("checkbox", { name: "Saturday 9:00 AM" })).toBeChecked();
  });

  test("renders locked invitations as a read-only confirmation", () => {
    const fetcher = vi.fn<RsvpFetcher>();
    render(<RsvpForm event={{ ...publicEvent, event: {
      ...publicEvent.event,
      status: "locked",
      lockedStartAt: "2026-09-05T13:00:00.000Z",
      lockedEndAt: "2026-09-05T15:00:00.000Z",
    }, summary: { ...publicEvent.summary, presentationStage: "confirmed", inCount: 1 } }} fetcher={fetcher} />);

    expect(screen.getByRole("status")).toHaveTextContent("This event has been confirmed.");
    expect(screen.queryByRole("button", { name: "Save response" })).not.toBeInTheDocument();
    expect(fetcher).not.toHaveBeenCalled();
  });

  test("captures response start once when pointer painting is the first interaction", async () => {
    const fetcher = vi.fn<RsvpFetcher>().mockResolvedValue(ownResponse());
    render(<RsvpForm event={publicEvent} fetcher={fetcher} />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Save response" })).toBeEnabled());

    fireEvent.pointerDown(screen.getByRole("checkbox", { name: "Saturday 9:00 AM" }));
    fireEvent.pointerEnter(screen.getByRole("checkbox", { name: "Saturday 10:00 AM" }), { buttons: 1 });
    fireEvent.pointerUp(window);

    expect(analytics.captureClientEvent).toHaveBeenCalledOnce();
    expect(analytics.captureClientEvent).toHaveBeenCalledWith("invite_response_started");
    fireEvent.focus(screen.getByLabelText("Your name"));
    expect(analytics.captureClientEvent).toHaveBeenCalledOnce();
  });
});
