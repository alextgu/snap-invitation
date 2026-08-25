"use client";

import { useEffect, useRef } from "react";
import type { AvailabilitySlot } from "../../src/features/events/availability";

type AvailabilityGridProps = {
  slots: readonly AvailabilitySlot[];
  selected: readonly string[];
  onChange(selected: string[]): void;
  disabled?: boolean;
};

function slotLabel(slot: AvailabilitySlot): string {
  const [year, month, day] = slot.localDate.split("-").map(Number);
  const localTime = new Date(Date.UTC(year, month - 1, day, slot.localHour));
  return new Intl.DateTimeFormat(undefined, {
    timeZone: "UTC",
    weekday: "long",
    hour: "numeric",
    minute: "2-digit",
  }).format(localTime);
}

export function AvailabilityGrid({ slots, selected, onChange, disabled = false }: AvailabilityGridProps) {
  const selectedSet = new Set(selected);
  const selectedRef = useRef(selectedSet);
  const paintValueRef = useRef<boolean | null>(null);
  const handledPointerRef = useRef(false);

  useEffect(() => {
    const stopPainting = () => {
      paintValueRef.current = null;
    };
    window.addEventListener("pointerup", stopPainting);
    window.addEventListener("pointercancel", stopPainting);
    return () => {
      window.removeEventListener("pointerup", stopPainting);
      window.removeEventListener("pointercancel", stopPainting);
    };
  }, []);

  selectedRef.current = selectedSet;

  function commit(next: Set<string>): void {
    selectedRef.current = next;
    onChange(slots.filter((slot) => next.has(slot.startAt)).map((slot) => slot.startAt));
  }

  function setSlot(startAt: string, available: boolean): void {
    const next = new Set(selectedRef.current);
    if (available) next.add(startAt);
    else next.delete(startAt);
    if (next.size === selectedRef.current.size && next.has(startAt) === selectedRef.current.has(startAt)) return;
    commit(next);
  }

  function beginPainting(startAt: string): void {
    const available = !selectedRef.current.has(startAt);
    paintValueRef.current = available;
    setSlot(startAt, available);
  }

  return (
    <div className="availability-grid" aria-label="Your availability">
      {slots.map((slot) => {
        const isSelected = selectedSet.has(slot.startAt);
        const stateId = `availability-state-${slot.startAt}`;
        return (
          <label className="availability-cell" data-selected={isSelected} key={slot.startAt}>
            <input
              type="checkbox"
              aria-label={slotLabel(slot)}
              aria-describedby={stateId}
              checked={isSelected}
              disabled={disabled}
              onChange={(event) => {
                if (handledPointerRef.current && event.nativeEvent instanceof MouseEvent && event.nativeEvent.detail > 0) return;
                setSlot(slot.startAt, event.currentTarget.checked);
              }}
              onPointerDown={(event) => {
                if (disabled) return;
                event.preventDefault();
                handledPointerRef.current = true;
                beginPainting(slot.startAt);
              }}
              onPointerEnter={(event) => {
                if (disabled || paintValueRef.current === null || event.buttons === 0) return;
                setSlot(slot.startAt, paintValueRef.current);
              }}
              onClick={(event) => {
                if (handledPointerRef.current && event.detail > 0) {
                  event.preventDefault();
                  handledPointerRef.current = false;
                }
              }}
            />
            <span aria-hidden="true">{slotLabel(slot)}</span>
            <span className="availability-state" aria-hidden="true">{isSelected ? "Available" : "Not selected"}</span>
            <span className="sr-only" id={stateId}>{isSelected ? "Available" : "Not selected"}</span>
          </label>
        );
      })}
    </div>
  );
}
