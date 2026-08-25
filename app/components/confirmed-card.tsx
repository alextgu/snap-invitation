"use client";

import { useEffect, useRef, useState } from "react";
import { captureClientEvent } from "../../src/integrations/analytics/client";
import { EventGoLogo } from "./eventgo-logo";

type ConfirmedEvent = {
  title: string;
  emoji: string;
  timezone: string;
  lockedStartAt: string;
  lockedEndAt: string;
};

type ConfirmedCardProps = {
  event: ConfirmedEvent;
  inCount: number;
  onHandoff?: () => Promise<void>;
};

function formatWindow(event: ConfirmedEvent): string {
  const start = new Date(event.lockedStartAt);
  const end = new Date(event.lockedEndAt);
  const dateAndStart = new Intl.DateTimeFormat(undefined, {
    timeZone: event.timezone,
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(start);
  const endTime = new Intl.DateTimeFormat(undefined, {
    timeZone: event.timezone,
    hour: "numeric",
    minute: "2-digit",
  }).format(end);
  return `${dateAndStart} – ${endTime}`;
}

export function ConfirmedCard({ event, inCount, onHandoff }: ConfirmedCardProps) {
  const viewedRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!onHandoff || viewedRef.current) return;
    viewedRef.current = true;
    captureClientEvent("eventgo_handoff_viewed");
  }, [onHandoff]);

  async function continueToEventGo(): Promise<void> {
    if (!onHandoff || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onHandoff();
    } catch {
      setError("We couldn’t open EventGo. Try again.");
      setBusy(false);
    }
  }

  return (
    <section className={onHandoff ? "manage-card locked-manage-card" : "rsvp-confirmation"} aria-labelledby="confirmed-heading">
      <EventGoLogo />
      <p className="eyebrow">Plan confirmed</p>
      {onHandoff
        ? <h1 id="confirmed-heading"><span aria-hidden="true">{event.emoji}</span> {event.title}</h1>
        : <h2 id="confirmed-heading"><span aria-hidden="true">{event.emoji}</span> {event.title}</h2>}
      <p role="status">This event has been confirmed. This event is locked, and the final time cannot be changed.</p>
      <p className="locked-window">{formatWindow(event)}</p>
      <p><strong>{inCount} In</strong></p>
      {onHandoff ? (
        <div className="eventgo-handoff">
          <h2>Make it official with EventGo</h2>
          <p>Add tickets, collect deposits, and publish your event.</p>
          {error ? <p role="alert">{error}</p> : null}
          <button className="primary-button" type="button" disabled={busy} onClick={() => void continueToEventGo()}>
            {busy ? "Opening EventGo…" : "Make it official with EventGo"}
          </button>
        </div>
      ) : null}
    </section>
  );
}
