"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { AvailabilityGrid } from "../../components/availability-grid";
import { ConfirmedCard } from "../../components/confirmed-card";
import { captureClientEvent } from "../../../src/integrations/analytics/client";
import { generateSlots } from "../../../src/features/events/availability";
import type { GuestResponse, PublicEventPayload, PublicEventSummary } from "../../../src/features/events/service";

type Rsvp = "in" | "maybe" | "out";
type SavedResponse = { response: GuestResponse; summary: PublicEventSummary };

export type RsvpFetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

type RsvpFormProps = {
  event: PublicEventPayload;
  fetcher?: RsvpFetcher;
};

function rsvpPath(slug: string): string {
  const inviteToken = typeof window === "undefined"
    ? null
    : new URLSearchParams(window.location.search).get("invite");
  if (!inviteToken) return `/api/events/${encodeURIComponent(slug)}/rsvp`;
  const query = new URLSearchParams({ invite: inviteToken });
  return `/api/events/${encodeURIComponent(slug)}/rsvp?${query}`;
}

function isRsvp(value: unknown): value is Rsvp {
  return value === "in" || value === "maybe" || value === "out";
}

function isGuestResponse(value: unknown): value is GuestResponse {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.displayName === "string"
    && isRsvp(candidate.rsvp)
    && Array.isArray(candidate.availableSlotStarts)
    && candidate.availableSlotStarts.every((slot) => typeof slot === "string");
}

function isSummary(value: unknown): value is PublicEventSummary {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.responseCount === "number"
    && typeof candidate.quorumReached === "boolean"
    && (candidate.inCount === undefined || typeof candidate.inCount === "number")
    && (candidate.presentationStage === "spark" || candidate.presentationStage === "gathering" || candidate.presentationStage === "ready" || candidate.presentationStage === "confirmed");
}

function errorMessage(value: unknown, fallback: string): string {
  if (typeof value === "object" && value !== null && typeof (value as Record<string, unknown>).error === "string") {
    return (value as Record<string, string>).error;
  }
  return fallback;
}

function confirmedPayload(value: unknown): PublicEventPayload | null {
  if (typeof value !== "object" || value === null) return null;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.event !== "object" || candidate.event === null || !isSummary(candidate.summary)) return null;
  const locked = candidate.event as Record<string, unknown>;
  if (locked.status !== "locked"
    || typeof locked.title !== "string"
    || typeof locked.emoji !== "string"
    || typeof locked.timezone !== "string"
    || typeof locked.lockedStartAt !== "string"
    || typeof locked.lockedEndAt !== "string"
    || typeof candidate.summary.inCount !== "number") return null;
  return { event: candidate.event, summary: candidate.summary } as PublicEventPayload;
}

async function requestRsvp(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  return fetch(input, init);
}

export function RsvpForm({ event, fetcher = requestRsvp }: RsvpFormProps) {
  const [displayName, setDisplayName] = useState("");
  const [rsvp, setRsvp] = useState<Rsvp>("in");
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loadingResponse, setLoadingResponse] = useState(event.event.status !== "locked");
  const [isSaving, setIsSaving] = useState(false);
  const [confirmed, setConfirmed] = useState<PublicEventPayload | null>(() => confirmedPayload(event));
  const [saved, setSaved] = useState<SavedResponse | null>(null);
  const startedRef = useRef(false);
  const slots = generateSlots(event.event);

  useEffect(() => {
    if (event.event.status === "locked") return;
    let active = true;
    const path = rsvpPath(event.event.publicSlug);
    void fetcher(path)
      .then(async (response) => {
        const body: unknown = await response.json().catch(() => null);
        if (!active) return;
        if (!response.ok || typeof body !== "object" || body === null) {
          setError(errorMessage(body, "Unable to load your response."));
          return;
        }
        const own = body as Record<string, unknown>;
        if (typeof own.suggestedName === "string") setDisplayName(own.suggestedName);
        if (isGuestResponse(own.response)) {
          setDisplayName(own.response.displayName);
          setRsvp(own.response.rsvp);
          setSelected(own.response.availableSlotStarts);
        }
      })
      .catch(() => {
        if (active) setError("Unable to load your response.");
      })
      .finally(() => {
        if (active) setLoadingResponse(false);
      });
    return () => {
      active = false;
    };
  }, [event.event.publicSlug, event.event.status, fetcher]);

  function captureStarted(): void {
    if (startedRef.current) return;
    startedRef.current = true;
    captureClientEvent("invite_response_started");
  }

  async function submit(formEvent: FormEvent<HTMLFormElement>): Promise<void> {
    formEvent.preventDefault();
    setError(null);
    const trimmedName = displayName.trim();
    const availableSlotStarts = rsvp === "out" ? [] : selected;
    if (!trimmedName) {
      setError("Add your name before saving your response.");
      return;
    }
    if (rsvp !== "out" && availableSlotStarts.length === 0) {
      setError("Choose at least one time you can make.");
      return;
    }

    setIsSaving(true);
    try {
      const response = await fetcher(rsvpPath(event.event.publicSlug), {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ displayName: trimmedName, rsvp, availableSlotStarts }),
      });
      const body: unknown = await response.json().catch(() => null);
      const nextConfirmed = response.status === 409 ? confirmedPayload(body) : null;
      if (nextConfirmed) {
        setConfirmed(nextConfirmed);
        return;
      }
      if (!response.ok || typeof body !== "object" || body === null) {
        setError(errorMessage(body, "Unable to save your response."));
        return;
      }
      const payload = body as Record<string, unknown>;
      if (!isGuestResponse(payload.response) || !isSummary(payload.summary)) {
        setError("Unable to save your response.");
        return;
      }
      setSaved({ response: payload.response, summary: payload.summary });
    } catch {
      setError("Unable to save your response.");
    } finally {
      setIsSaving(false);
    }
  }

  if (confirmed
    && confirmed.event.lockedStartAt
    && confirmed.event.lockedEndAt
    && typeof confirmed.summary.inCount === "number") {
    return (
      <ConfirmedCard
        event={{
          title: confirmed.event.title,
          emoji: confirmed.event.emoji,
          timezone: confirmed.event.timezone,
          lockedStartAt: confirmed.event.lockedStartAt,
          lockedEndAt: confirmed.event.lockedEndAt,
        }}
        inCount={confirmed.summary.inCount}
      />
    );
  }

  if (saved) {
    const { summary } = saved;
    return (
      <section className="rsvp-confirmation" aria-live="polite">
        <p className="eyebrow">Response saved</p>
        <h2>Thanks for sharing your availability.</h2>
        <p role="status">
          {summary.responseCount} of {event.event.quorum} responses received. {summary.quorumReached ? "Quorum reached." : "Still gathering responses."}
        </p>
        <button className="secondary-button" type="button" onClick={() => setSaved(null)}>Edit response</button>
      </section>
    );
  }

  return (
    <form className="rsvp-form" onSubmit={submit} noValidate onFocus={captureStarted} onPointerDown={captureStarted}>
      <div className="form-intro">
        <p className="eyebrow">Your private response</p>
        <h2>Can you make it?</h2>
        <p>Your answer is visible only to you and the event organizer.</p>
      </div>

      {error ? <p className="form-alert" role="alert">{error}</p> : null}
      {loadingResponse ? <p role="status">Loading your saved response…</p> : null}

      <fieldset disabled={loadingResponse || isSaving}>
        <legend>Your response</legend>
        <label>
          <span>Your name</span>
          <input value={displayName} onChange={(input) => setDisplayName(input.target.value)} autoComplete="name" required />
        </label>
        <div className="rsvp-options" role="radiogroup" aria-label="Can you make it?">
          {(["in", "maybe", "out"] as const).map((option) => {
            const label = option === "in" ? "In" : option === "maybe" ? "Maybe" : "Out";
            return (
              <label key={option} className="rsvp-option">
                <input type="radio" name="rsvp" value={option} checked={rsvp === option} onChange={() => setRsvp(option)} />
                <span>{label}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {rsvp === "out" ? <p className="field-hint">No availability will be shared.</p> : (
        <fieldset disabled={loadingResponse || isSaving}>
          <legend>When could you make it?</legend>
          <p className="field-hint">Select every one-hour time that works for you.</p>
          <AvailabilityGrid slots={slots} selected={selected} onChange={setSelected} disabled={loadingResponse || isSaving} />
        </fieldset>
      )}

      <button className="primary-button" type="submit" disabled={loadingResponse || isSaving}>
        {isSaving ? "Saving response…" : "Save response"}
      </button>
      {isSaving ? <p role="status">Saving your response…</p> : null}
    </form>
  );
}
