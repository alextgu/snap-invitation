import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import HomePage from "../../app/page";

describe("EventGo invitation shell", () => {
  test("introduces the free private planning loop", () => {
    render(<HomePage />);
    expect(screen.getByRole("img", { name: "EventGo" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /find the plan everyone can make/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/private answers/i)).toBeInTheDocument();
  });
});
