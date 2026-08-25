import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import { ShareButton } from "../../app/components/share-button";

const guestUrl = "https://invite.eventgo.ai/e/lake-hike";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Object.defineProperty(window.navigator, "share", { configurable: true, value: undefined });
  Object.defineProperty(window.navigator, "clipboard", { configurable: true, value: undefined });
});

describe("ShareButton", () => {
  test("uses the native share sheet and announces the result when available", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(window.navigator, "share", { configurable: true, value: share });
    const user = userEvent.setup();

    render(<ShareButton label="Guest link" url={guestUrl} />);
    await user.click(screen.getByRole("button", { name: "Share guest link" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Guest link shared.");
    expect(share).toHaveBeenCalledWith({ title: "EventGo invitation", url: guestUrl });
  });

  test("copies the URL and announces the fallback result when sharing is unavailable", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(window.navigator, "clipboard", { configurable: true, value: { writeText } });

    render(<ShareButton label="Private management link" url="https://invite.eventgo.ai/manage/secret" />);
    await user.click(screen.getByRole("button", { name: "Copy private management link" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Private management link copied.");
    expect(writeText).toHaveBeenCalledWith("https://invite.eventgo.ai/manage/secret");
  });
});
