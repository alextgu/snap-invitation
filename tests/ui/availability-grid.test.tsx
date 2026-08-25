import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import { AvailabilityGrid } from "../../app/components/availability-grid";

const slotFixtures = [
  { startAt: "2026-09-05T13:00:00.000Z", localDate: "2026-09-05", localHour: 9 },
  { startAt: "2026-09-05T14:00:00.000Z", localDate: "2026-09-05", localHour: 10 },
];

function ControlledGrid() {
  const [selected, setSelected] = useState<string[]>([]);
  return <AvailabilityGrid slots={slotFixtures} selected={selected} onChange={setSelected} />;
}

afterEach(cleanup);

describe("AvailabilityGrid", () => {
  test("paints consecutive cells during a pointer drag", () => {
    const onChange = vi.fn();
    render(<AvailabilityGrid slots={slotFixtures} selected={[]} onChange={onChange} />);

    fireEvent.pointerDown(screen.getByRole("checkbox", { name: "Saturday 9:00 AM" }));
    fireEvent.pointerEnter(screen.getByRole("checkbox", { name: "Saturday 10:00 AM" }), { buttons: 1 });
    fireEvent.pointerUp(window);

    expect(onChange).toHaveBeenLastCalledWith([slotFixtures[0].startAt, slotFixtures[1].startAt]);
  });

  test("lets keyboard users focus and toggle every cell", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<AvailabilityGrid slots={slotFixtures} selected={[]} onChange={onChange} />);

    await user.tab();
    const firstCell = screen.getByRole("checkbox", { name: "Saturday 9:00 AM" });
    expect(firstCell).toHaveFocus();
    await user.keyboard(" ");

    expect(onChange).toHaveBeenLastCalledWith([slotFixtures[0].startAt]);
  });

  test("lets a pointer tap toggle a cell", async () => {
    const user = userEvent.setup();
    render(<ControlledGrid />);

    await user.click(screen.getByRole("checkbox", { name: "Saturday 9:00 AM" }));

    expect(screen.getByRole("checkbox", { name: "Saturday 9:00 AM" })).toBeChecked();
  });
});
