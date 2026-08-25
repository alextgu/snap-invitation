import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { Heatmap } from "../../app/components/heatmap";

const slotFixtures = [
  { startAt: "2026-09-05T13:00:00.000Z", localDate: "2026-09-05", localHour: 9 },
  { startAt: "2026-09-05T14:00:00.000Z", localDate: "2026-09-05", localHour: 10 },
  { startAt: "2026-09-05T15:00:00.000Z", localDate: "2026-09-05", localHour: 11 },
];

const recommendedWindow = {
  startAt: slotFixtures[0].startAt,
  endAt: "2026-09-05T15:00:00.000Z",
  inCount: 3,
  maybeCount: 1,
};

afterEach(cleanup);

describe("Heatmap", () => {
  test("renders availability counts as text in addition to color", () => {
    render(
      <Heatmap
        slots={slotFixtures}
        counts={{ [slotFixtures[0].startAt]: 3 }}
        responseCount={4}
      />,
    );

    expect(screen.getByRole("gridcell", { name: "Saturday 9:00 AM, 3 of 4 available" })).toBeVisible();
    expect(screen.getByText("3 / 4")).toBeVisible();
  });

  test("owns every gridcell through an accessible row", () => {
    render(<Heatmap slots={slotFixtures} counts={{}} responseCount={4} />);

    const row = screen.getByRole("row");
    expect(within(row).getAllByRole("gridcell")).toHaveLength(slotFixtures.length);
  });

  test("marks every cell in the server-recommended duration-sized window", () => {
    render(
      <Heatmap
        slots={slotFixtures}
        recommendation={recommendedWindow}
        counts={{
          [slotFixtures[0].startAt]: 3,
          [slotFixtures[1].startAt]: 3,
          [slotFixtures[2].startAt]: 1,
        }}
        responseCount={4}
      />,
    );

    expect(screen.getByText("Best overlap")).toBeVisible();
    expect(screen.getByRole("gridcell", { name: /Saturday 9:00 AM.*best overlap/i })).toHaveAttribute("data-recommended", "true");
    expect(screen.getByRole("gridcell", { name: /Saturday 10:00 AM.*best overlap/i })).toHaveAttribute("data-recommended", "true");
    expect(screen.getByRole("gridcell", { name: "Saturday 11:00 AM, 1 of 4 available" })).toHaveAttribute("data-recommended", "false");
  });
});
