import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import RecoverPage, { type RecoveryFetcher } from "../../app/recover/page";

const successCopy = "If those details match an invitation, a fresh management link is on its way.";

afterEach(cleanup);

describe("management-link recovery", () => {
  test.each([
    ["matched", { accepted: true }],
    ["unmatched", { accepted: false, error: "not found" }],
  ])("normalizes a full guest URL and shows neutral success for %s responses", async (_label, body) => {
    const user = userEvent.setup();
    const fetcher = vi.fn<RecoveryFetcher>().mockResolvedValue(new Response(JSON.stringify(body), { status: 202 }));
    render(<RecoverPage fetcher={fetcher} />);

    await user.type(screen.getByLabelText("Guest invitation URL or slug"), "https://invite.eventgo.ai/e/lake-hike?invite=guest-secret");
    await user.type(screen.getByLabelText("Recovery email"), "HOST@EXAMPLE.COM");
    await user.click(screen.getByRole("button", { name: "Send a fresh management link" }));

    expect(fetcher).toHaveBeenCalledWith("/api/recovery", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ publicSlug: "lake-hike", email: "HOST@EXAMPLE.COM" }),
    }));
    expect(await screen.findByRole("status")).toHaveTextContent(successCopy);
    expect(document.body).not.toHaveTextContent("not found");
    expect(JSON.stringify(fetcher.mock.calls)).not.toContain("guest-secret");
  });

  test("accepts a raw public slug and sends no extra fields", async () => {
    const user = userEvent.setup();
    const fetcher = vi.fn<RecoveryFetcher>().mockRejectedValue(new Error("network"));
    render(<RecoverPage fetcher={fetcher} />);

    await user.type(screen.getByLabelText("Guest invitation URL or slug"), "  lake-hike  ");
    await user.type(screen.getByLabelText("Recovery email"), "host@example.com");
    await user.click(screen.getByRole("button", { name: "Send a fresh management link" }));

    const init = fetcher.mock.calls[0][1] as RequestInit;
    expect(Object.keys(JSON.parse(String(init.body))).sort()).toEqual(["email", "publicSlug"]);
    expect(await screen.findByRole("status")).toHaveTextContent(successCopy);
  });

  test.each([
    "%E0%A4%A",
    "https://invite.eventgo.ai/e/%E0%A4%A",
  ])("treats a malformed percent-encoded slug as a normal validation error: %s", async (invitation) => {
    const user = userEvent.setup();
    const fetcher = vi.fn<RecoveryFetcher>();
    render(<RecoverPage fetcher={fetcher} />);

    await user.type(screen.getByLabelText("Guest invitation URL or slug"), invitation);
    await user.type(screen.getByLabelText("Recovery email"), "host@example.com");
    await user.click(screen.getByRole("button", { name: "Send a fresh management link" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Enter a guest invitation URL or slug.");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(fetcher).not.toHaveBeenCalled();
  });

  test.each(["", "not-an-email", "host @example.com"])(
    "retains values and rejects a missing or malformed recovery email: %s",
    async (email) => {
      const user = userEvent.setup();
      const fetcher = vi.fn<RecoveryFetcher>();
      render(<RecoverPage fetcher={fetcher} />);

      await user.type(screen.getByLabelText("Guest invitation URL or slug"), "lake-hike");
      if (email) await user.type(screen.getByLabelText("Recovery email"), email);
      await user.click(screen.getByRole("button", { name: "Send a fresh management link" }));

      expect(screen.getByRole("alert")).toHaveTextContent("Enter a valid recovery email.");
      expect(screen.getByLabelText("Guest invitation URL or slug")).toHaveValue("lake-hike");
      expect(screen.getByLabelText("Recovery email")).toHaveValue(email);
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      expect(fetcher).not.toHaveBeenCalled();
    },
  );
});
