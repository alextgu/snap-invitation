import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  ManageDashboard,
  type ManageDashboardFetcher,
  type ManagedDashboardPayload,
} from "../../app/manage/[token]/manage-dashboard";

const firstStart = "2026-09-05T13:00:00.000Z";
const secondStart = "2026-09-05T14:00:00.000Z";
const thirdStart = "2026-09-05T15:00:00.000Z";
const exactHandoffUrl = `https://eventgo.ai/eventgo-event-builder?${new URLSearchParams({
  title: "Lake hike",
  timezone: "America/Toronto",
  starts_at: firstStart,
  ends_at: thirdStart,
  expected_attendance: "1",
  utm_source: "eventgo_invitation",
  utm_medium: "product",
  utm_campaign: "invitation_handoff",
})}`;

const initialPayload: ManagedDashboardPayload = {
  event: {
    publicSlug: "lake-hike",
    title: "Lake hike",
    emoji: "🥾",
    timezone: "America/Toronto",
    quorum: 3,
    status: "collecting",
    lockedStartAt: null,
    lockedEndAt: null,
  },
  responses: [
    { displayName: "Private Ari", rsvp: "in", availableSlotStarts: [firstStart, secondStart] },
    { displayName: "Private Bea", rsvp: "maybe", availableSlotStarts: [firstStart, secondStart, thirdStart] },
  ],
  summary: {
    responseCount: 2,
    inCount: 1,
    maybeCount: 1,
    outCount: 0,
    quorumReached: false,
    presentationStage: "gathering",
    slots: [
      { startAt: firstStart, inCount: 1, maybeCount: 1, availableCount: 2 },
      { startAt: secondStart, inCount: 1, maybeCount: 1, availableCount: 2 },
      { startAt: thirdStart, inCount: 0, maybeCount: 1, availableCount: 1 },
    ],
  },
  recommendation: {
    startAt: firstStart,
    endAt: thirdStart,
    inCount: 1,
    maybeCount: 0,
  },
};

const slots = [
  { startAt: firstStart, localDate: "2026-09-05", localHour: 9 },
  { startAt: secondStart, localDate: "2026-09-05", localHour: 10 },
  { startAt: thirdStart, localDate: "2026-09-05", localHour: 11 },
];

const lockWindows = [
  { startAt: firstStart, endAt: thirdStart },
  { startAt: secondStart, endAt: "2026-09-05T16:00:00.000Z" },
];

function lockedResponse(startAt = secondStart, endAt = "2026-09-05T16:00:00.000Z"): Response {
  return new Response(JSON.stringify({
    event: { ...initialPayload.event, status: "locked", lockedStartAt: startAt, lockedEndAt: endAt },
    summary: { ...initialPayload.summary, presentationStage: "confirmed" },
    recommendation: initialPayload.recommendation,
  }));
}

function renderDashboard(fetcher: ManageDashboardFetcher = vi.fn()) {
  return render(
    <ManageDashboard
      initialPayload={initialPayload}
      slots={slots}
      lockWindows={lockWindows}
      fetcher={fetcher}
    />,
  );
}

beforeEach(() => {
  window.history.replaceState({}, "", "/manage/manage-private-token");
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("ManageDashboard", () => {
  test("posts to the path-derived handoff route before navigating to the returned URL", async () => {
    const user = userEvent.setup();
    const handoffUrl = exactHandoffUrl;
    const fetcher = vi.fn<ManageDashboardFetcher>().mockResolvedValue(new Response(JSON.stringify({ url: handoffUrl })));
    const navigate = vi.fn();
    render(
      <ManageDashboard
        initialPayload={{
          ...initialPayload,
          event: {
            ...initialPayload.event,
            status: "locked",
            lockedStartAt: firstStart,
            lockedEndAt: thirdStart,
          },
          summary: { ...initialPayload.summary, presentationStage: "confirmed" },
        }}
        slots={slots}
        lockWindows={lockWindows}
        fetcher={fetcher}
        navigate={navigate}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Make it official with EventGo" }));

    await waitFor(() => expect(navigate).toHaveBeenCalledWith(handoffUrl));
    expect(fetcher).toHaveBeenCalledWith("/api/manage/manage-private-token/handoff", {
      method: "POST",
      cache: "no-store",
    });
    expect(fetcher.mock.invocationCallOrder[0]).toBeLessThan(navigate.mock.invocationCallOrder[0]);
  });

  test.each([
    exactHandoffUrl.replace("https://eventgo.ai/", "https://eventgo.ai.evil.test/"),
    exactHandoffUrl.replace("/eventgo-event-builder?", "/create-event?"),
    `${exactHandoffUrl}&guest=Private+Ari`,
    `${exactHandoffUrl}#private`,
  ])("refuses an unapproved server-returned handoff URL: %s", async (handoffUrl) => {
    const user = userEvent.setup();
    const fetcher = vi.fn<ManageDashboardFetcher>().mockResolvedValue(new Response(JSON.stringify({ url: handoffUrl })));
    const navigate = vi.fn();
    render(
      <ManageDashboard
        initialPayload={{
          ...initialPayload,
          event: {
            ...initialPayload.event,
            status: "locked",
            lockedStartAt: firstStart,
            lockedEndAt: thirdStart,
          },
          summary: { ...initialPayload.summary, presentationStage: "confirmed" },
        }}
        slots={slots}
        lockWindows={lockWindows}
        fetcher={fetcher}
        navigate={navigate}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Make it official with EventGo" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn’t open EventGo");
    expect(navigate).not.toHaveBeenCalled();
  });

  test("renders individual names, RSVP states, and availability only in the private dashboard", () => {
    renderDashboard();

    expect(screen.getByRole("heading", { name: "Private responses" })).toBeVisible();
    expect(screen.getByRole("row", { name: /Private Ari In Saturday 9:00 AM, Saturday 10:00 AM/i })).toBeVisible();
    expect(screen.getByRole("row", { name: /Private Bea Maybe Saturday 9:00 AM, Saturday 10:00 AM, Saturday 11:00 AM/i })).toBeVisible();
    expect(screen.getByText(/visible only through this private host link/i)).toBeVisible();
  });

  test("renders the server aggregate count including In and Maybe availability", () => {
    renderDashboard();

    expect(screen.getByRole("gridcell", { name: /Saturday 9:00 AM, 2 of 2 available/i })).toBeVisible();
  });

  test("submits the selected server-provided alternate start and end", async () => {
    const user = userEvent.setup();
    const fetcher = vi.fn<ManageDashboardFetcher>().mockResolvedValue(lockedResponse());
    renderDashboard(fetcher);

    await user.selectOptions(screen.getByLabelText("Window to lock"), secondStart);
    await user.click(screen.getByRole("button", { name: "Lock this time" }));

    await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    expect(fetcher).toHaveBeenCalledWith(
      "/api/manage/manage-private-token/lock",
      expect.objectContaining({
        method: "POST",
        cache: "no-store",
        body: JSON.stringify({
          startAt: secondStart,
          endAt: "2026-09-05T16:00:00.000Z",
          confirmBelowQuorum: false,
        }),
      }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent("This event is locked");
    expect(screen.queryByRole("button", { name: "Lock this time" })).not.toBeInTheDocument();
  });

  test("requires explicit dialog consent before retrying a below-quorum lock", async () => {
    const user = userEvent.setup();
    const fetcher = vi.fn<ManageDashboardFetcher>()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        error: "Confirm that you want to lock before quorum.",
      }), { status: 400 }))
      .mockResolvedValueOnce(lockedResponse(firstStart, thirdStart));
    renderDashboard(fetcher);

    await user.click(screen.getByRole("button", { name: "Lock this time" }));

    const dialog = await screen.findByRole("dialog", { name: "Lock before quorum?" });
    expect(dialog).toHaveTextContent(/locking is final/i);
    expect(fetcher).toHaveBeenCalledOnce();

    await user.click(screen.getByRole("button", { name: "Lock anyway" }));

    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    expect(fetcher.mock.calls[1][1]).toMatchObject({
      body: JSON.stringify({
        startAt: firstStart,
        endAt: thirdStart,
        confirmBelowQuorum: true,
      }),
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  test("keeps one-time named URLs available for copy and download until navigation", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const invitationUrl = "https://invite.eventgo.ai/e/lake-hike?invite=named-raw";
    const secondInvitationUrl = "https://invite.eventgo.ai/e/lake-hike?invite=second-raw";
    const fetcher = vi.fn<ManageDashboardFetcher>()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        event: initialPayload.event,
        invitations: [{ suggestedName: "Ari", invitationUrl }],
      }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        event: initialPayload.event,
        invitations: [{ suggestedName: "Bea", invitationUrl: secondInvitationUrl }],
      }), { status: 201 }));
    renderDashboard(fetcher);

    await user.type(screen.getByLabelText("Guest names"), "Ari");
    await user.click(screen.getByRole("button", { name: "Create named links" }));

    expect(await screen.findByDisplayValue(invitationUrl)).toBeVisible();
    expect(screen.getByText(/copy or download these links now/i)).toBeVisible();
    expect(screen.getByRole("link", { name: "Download named links" })).toHaveAttribute("download");

    await user.click(screen.getByRole("button", { name: "Copy Ari’s link" }));

    expect(writeText).toHaveBeenCalledWith(invitationUrl);
    expect(screen.getByDisplayValue(invitationUrl)).toBeVisible();

    await user.type(screen.getByLabelText("Guest names"), "Bea");
    await user.click(screen.getByRole("button", { name: "Create named links" }));

    expect(await screen.findByDisplayValue(secondInvitationUrl)).toBeVisible();
    expect(screen.getByDisplayValue(invitationUrl)).toBeVisible();
  });

  test("keeps one-time named links visible after the event locks", async () => {
    const user = userEvent.setup();
    const invitationUrl = "https://invite.eventgo.ai/e/lake-hike?invite=named-before-lock";
    const fetcher = vi.fn<ManageDashboardFetcher>()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        event: initialPayload.event,
        invitations: [{ suggestedName: "Ari", invitationUrl }],
      }), { status: 201 }))
      .mockResolvedValueOnce(lockedResponse(firstStart, thirdStart));
    renderDashboard(fetcher);

    await user.type(screen.getByLabelText("Guest names"), "Ari");
    await user.click(screen.getByRole("button", { name: "Create named links" }));
    expect(await screen.findByDisplayValue(invitationUrl)).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Lock this time" }));

    expect(await screen.findByRole("status")).toHaveTextContent("This event is locked");
    expect(screen.getByDisplayValue(invitationUrl)).toBeVisible();
    expect(screen.getByText(/copy or download these links now/i)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Create named links" })).not.toBeInTheDocument();
  });

  test("never lets an older collecting refresh overwrite an observed lock", async () => {
    const user = userEvent.setup();
    let resolveRefresh: (response: Response) => void = () => undefined;
    const deferredRefresh = new Promise<Response>((resolve) => { resolveRefresh = resolve; });
    const fetcher = vi.fn<ManageDashboardFetcher>((input) => String(input).endsWith("/lock")
      ? Promise.resolve(lockedResponse(firstStart, thirdStart))
      : deferredRefresh);
    renderDashboard(fetcher);

    await user.click(screen.getByRole("button", { name: "Refresh responses" }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    await user.click(screen.getByRole("button", { name: "Lock this time" }));
    expect(await screen.findByRole("status")).toHaveTextContent("This event is locked");

    await act(async () => resolveRefresh(new Response(JSON.stringify(initialPayload))));

    expect(screen.getByRole("status")).toHaveTextContent("This event is locked");
    expect(screen.queryByRole("button", { name: "Lock this time" })).not.toBeInTheDocument();
  });

  test("refreshes server truth after a non-locked lock conflict", async () => {
    const user = userEvent.setup();
    const refreshedPayload = {
      ...initialPayload,
      responses: [...initialPayload.responses, {
        displayName: "Private Cam",
        rsvp: "in" as const,
        availableSlotStarts: [firstStart, secondStart],
      }],
      summary: { ...initialPayload.summary, responseCount: 3, inCount: 2 },
    };
    const fetcher = vi.fn<ManageDashboardFetcher>()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        error: "Responses changed while locking. Review the latest responses and try again.",
      }), { status: 409 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(refreshedPayload)));
    renderDashboard(fetcher);

    await user.click(screen.getByRole("button", { name: "Lock this time" }));

    expect(await screen.findByText("Private Cam")).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent("Responses changed while locking");
    expect(fetcher).toHaveBeenNthCalledWith(2, "/api/manage/manage-private-token", expect.objectContaining({ cache: "no-store" }));
  });

  test("polls only after a visible collecting dashboard has waited fifteen seconds", async () => {
    vi.useFakeTimers();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    const fetcher = vi.fn<ManageDashboardFetcher>().mockResolvedValue(new Response(JSON.stringify(initialPayload)));
    renderDashboard(fetcher);

    await vi.advanceTimersByTimeAsync(15_000);
    expect(fetcher).not.toHaveBeenCalled();

    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(15_000);

    expect(fetcher).toHaveBeenCalledOnce();
    expect(fetcher).toHaveBeenCalledWith("/api/manage/manage-private-token", expect.objectContaining({ cache: "no-store" }));
  });

  test("does not reschedule a pending poll after unmount", async () => {
    vi.useFakeTimers();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    let resolveRefresh: (response: Response) => void = () => undefined;
    const fetcher = vi.fn<ManageDashboardFetcher>().mockImplementation(() => new Promise<Response>((resolve) => {
      resolveRefresh = resolve;
    }));
    const view = renderDashboard(fetcher);

    await vi.advanceTimersByTimeAsync(15_000);
    expect(fetcher).toHaveBeenCalledOnce();
    view.unmount();
    await act(async () => resolveRefresh(new Response(JSON.stringify(initialPayload))));
    await vi.advanceTimersByTimeAsync(60_000);

    expect(fetcher).toHaveBeenCalledOnce();
  });

  test("preserves the last good private payload and offers retry after refresh failure", async () => {
    const user = userEvent.setup();
    const fetcher = vi.fn<ManageDashboardFetcher>().mockResolvedValue(new Response(JSON.stringify({ error: "Try again." }), { status: 500 }));
    renderDashboard(fetcher);

    await user.click(screen.getByRole("button", { name: "Refresh responses" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn’t refresh the private responses");
    expect(screen.getByText("Private Ari")).toBeVisible();
    expect(screen.getByRole("button", { name: "Retry refresh" })).toBeVisible();
  });

  test("renders a distinct successful empty state", () => {
    render(
      <ManageDashboard
        initialPayload={{
          ...initialPayload,
          responses: [],
          summary: {
            ...initialPayload.summary,
            responseCount: 0,
            inCount: 0,
            maybeCount: 0,
            slots: initialPayload.summary.slots.map((slot) => ({ ...slot, inCount: 0, maybeCount: 0, availableCount: 0 })),
            presentationStage: "spark",
          },
          recommendation: null,
        }}
        slots={slots}
        lockWindows={lockWindows}
      />,
    );

    expect(screen.getByText("No private responses yet")).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
