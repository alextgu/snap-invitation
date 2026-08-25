import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, test, vi } from "vitest";
import { CreateEventForm, type EventCreateFetcher } from "../../app/create-event-form";

const createdEvent = {
  event: {
    id: "event_001",
    publicSlug: "lake-hike",
    title: "Lake hike",
    emoji: "🎉",
    description: null,
    location: null,
    timezone: "America/Toronto",
    candidateDates: ["2026-09-05"],
    dailyStartHour: 9,
    dailyEndHour: 17,
    durationHours: 2,
    quorum: 2,
    hostEmail: null,
    status: "collecting" as const,
    lockedStartAt: null,
    lockedEndAt: null,
    eventgoEventId: null,
    convertedAt: null,
    createdAt: "2026-08-25T12:00:00.000Z",
    updatedAt: "2026-08-25T12:00:00.000Z",
  },
  publicUrl: "https://invite.eventgo.ai/e/lake-hike",
  manageUrl: "https://invite.eventgo.ai/manage/secret",
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("CreateEventForm", () => {
  test("keeps browser-derived timezone and dates out of server markup", () => {
    const resolvedOptions = Intl.DateTimeFormat.prototype.resolvedOptions;
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockImplementation(function (this: Intl.DateTimeFormat) {
      return { ...resolvedOptions.call(this), timeZone: "America/Toronto" };
    });

    const serverMarkup = renderToString(<CreateEventForm />);

    expect(serverMarkup).toContain("UTC");
    expect(serverMarkup).not.toContain("America/Toronto");
    expect(serverMarkup).not.toContain("data-testid=\"candidate-date\"");
  });

  test("submits the bounded event shape and reveals both links", async () => {
    const user = userEvent.setup();
    const fetcher = vi.fn<EventCreateFetcher>().mockResolvedValue(
      new Response(JSON.stringify(createdEvent), { status: 201 }),
    );

    render(<CreateEventForm fetcher={fetcher} timezone="America/Toronto" />);
    await user.type(screen.getByLabelText("Event title"), "Lake hike");
    await user.click(screen.getAllByTestId("candidate-date")[0]);
    await user.click(screen.getByRole("button", { name: /create private invite/i }));

    expect(fetcher).toHaveBeenCalledWith({
      title: "Lake hike",
      emoji: "🎉",
      description: null,
      location: null,
      timezone: "America/Toronto",
      candidateDates: [new Date().toLocaleDateString("en-CA")],
      dailyStartHour: 9,
      dailyEndHour: 17,
      durationHours: 2,
      quorum: 2,
      hostEmail: null,
    });
    expect(screen.getByLabelText("Guest link")).toHaveValue("https://invite.eventgo.ai/e/lake-hike");
    expect(screen.getByLabelText("Private management link")).toHaveValue("https://invite.eventgo.ai/manage/secret");
    expect(screen.getByText(/anyone with it can manage this plan/i)).toBeInTheDocument();
  });

  test("keeps entered values when the server rejects creation", async () => {
    const user = userEvent.setup();
    const fetcher = vi.fn<EventCreateFetcher>().mockResolvedValue(
      new Response(JSON.stringify({ error: "Unable to create the invitation." }), { status: 500 }),
    );

    render(<CreateEventForm fetcher={fetcher} timezone="America/Toronto" />);
    await user.type(screen.getByLabelText("Event title"), "Lake hike");
    const firstDate = screen.getAllByTestId("candidate-date")[0];
    await user.click(firstDate);
    await user.click(screen.getByRole("button", { name: /create private invite/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to create the invitation.");
    expect(screen.getByLabelText("Event title")).toHaveValue("Lake hike");
    expect(firstDate).toHaveAttribute("aria-pressed", "true");
  });
});
