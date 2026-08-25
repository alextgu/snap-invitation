"use client";

import { useEffect, useState, type FormEvent } from "react";
import { EventCard } from "./components/event-card";
import { captureClientEvent } from "../src/integrations/analytics/client";
import type { CreateEventInput } from "../src/features/events/contracts";

type CreateEventResponse = {
  event: { title: string; emoji: string };
  publicUrl: string;
  manageUrl: string;
};

export type EventCreateFetcher = (input: CreateEventInput) => Promise<Response>;

type CreateEventFormProps = {
  fetcher?: EventCreateFetcher;
  timezone?: string;
};

type DateOption = { value: string; label: string };
type CreatedInvite = { title: string; emoji: string; publicUrl: string; manageUrl: string };

const HOUR_OPTIONS = Array.from({ length: 25 }, (_, hour) => hour);
const DURATION_OPTIONS = [1, 2, 3, 4];

function defaultTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

function nextCandidateDates(): DateOption[] {
  const formatter = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  const now = new Date();
  return Array.from({ length: 14 }, (_, offset) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const value = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
    return { value, label: formatter.format(date) };
  });
}

function hourLabel(hour: number): string {
  if (hour === 24) return "Midnight";
  return new Intl.DateTimeFormat("en-US", { hour: "numeric" }).format(new Date(2026, 0, 1, hour));
}

function optionalValue(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function isCreatedInvite(value: unknown): value is CreateEventResponse {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  const event = candidate.event;
  return typeof candidate.publicUrl === "string"
    && typeof candidate.manageUrl === "string"
    && typeof event === "object"
    && event !== null
    && typeof (event as Record<string, unknown>).title === "string"
    && typeof (event as Record<string, unknown>).emoji === "string";
}

async function postEvent(input: CreateEventInput): Promise<Response> {
  return fetch("/api/events", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function CreateEventForm({ fetcher = postEvent, timezone }: CreateEventFormProps) {
  const [resolvedTimezone, setResolvedTimezone] = useState(timezone ?? "UTC");
  const [dateOptions, setDateOptions] = useState<DateOption[]>([]);
  const [title, setTitle] = useState("");
  const [emoji, setEmoji] = useState("🎉");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [candidateDates, setCandidateDates] = useState<string[]>([]);
  const [dailyStartHour, setDailyStartHour] = useState(9);
  const [dailyEndHour, setDailyEndHour] = useState(17);
  const [durationHours, setDurationHours] = useState(2);
  const [quorum, setQuorum] = useState(2);
  const [hostEmail, setHostEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdInvite, setCreatedInvite] = useState<CreatedInvite | null>(null);

  useEffect(() => {
    setResolvedTimezone(timezone ?? defaultTimezone());
    setDateOptions(nextCandidateDates());
  }, [timezone]);

  function toggleDate(value: string): void {
    setCandidateDates((selected) => {
      if (selected.includes(value)) return selected.filter((date) => date !== value);
      if (selected.length === 7) return selected;
      return [...selected, value];
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);

    const input: CreateEventInput = {
      title: title.trim(),
      emoji: emoji.trim(),
      description: optionalValue(description),
      location: optionalValue(location),
      timezone: resolvedTimezone,
      candidateDates,
      dailyStartHour,
      dailyEndHour,
      durationHours,
      quorum,
      hostEmail: optionalValue(hostEmail),
    };

    if (!input.title || !input.emoji) {
      setError("Add a title and emoji for your invitation.");
      return;
    }
    if (input.candidateDates.length < 1 || input.candidateDates.length > 7) {
      setError("Choose between one and seven possible dates.");
      return;
    }
    if (dailyEndHour <= dailyStartHour || dailyEndHour - dailyStartHour < durationHours) {
      setError("Choose a daily window that fits the event duration.");
      return;
    }
    if (quorum < 2 || quorum > 50) {
      setError("Choose a quorum from two to fifty people.");
      return;
    }

    setIsSubmitting(true);
    captureClientEvent("invite_create_started");
    try {
      const response = await fetcher(input);
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok || !isCreatedInvite(body)) {
        const serverError = typeof body === "object" && body !== null && typeof (body as Record<string, unknown>).error === "string"
          ? (body as Record<string, string>).error
          : "Unable to create the invitation.";
        setError(serverError);
        return;
      }
      setCreatedInvite({
        title: body.event.title,
        emoji: body.event.emoji,
        publicUrl: body.publicUrl,
        manageUrl: body.manageUrl,
      });
      captureClientEvent("invite_created");
    } catch {
      setError("Unable to create the invitation.");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (createdInvite) {
    return <EventCard {...createdInvite} guestUrl={createdInvite.publicUrl} />;
  }

  return (
    <form className="create-event-form" onSubmit={submit} noValidate>
      <div className="form-intro">
        <p className="eyebrow">Your next event</p>
        <h2>Start with a simple invite.</h2>
        <p>Pick a few days and a time range. Your group can tell you what works privately.</p>
      </div>

      {error ? <p className="form-alert" role="alert">{error}</p> : null}

      <fieldset>
        <legend>What are you planning?</legend>
        <label>
          <span>Event title</span>
          <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Saturday hike" required />
        </label>
        <label>
          <span>Emoji</span>
          <input className="emoji-input" value={emoji} onChange={(event) => setEmoji(event.target.value)} required />
        </label>
        <label>
          <span>Description <em>(optional)</em></span>
          <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={3} />
        </label>
        <label>
          <span>Location <em>(optional)</em></span>
          <input value={location} onChange={(event) => setLocation(event.target.value)} placeholder="High Park" />
        </label>
      </fieldset>

      <fieldset>
        <legend>Which days could work?</legend>
        <p className="field-hint">Choose 1–7 dates. You can select up to seven.</p>
        <div className="date-grid" aria-label="Possible dates">
          {dateOptions.map((date) => (
            <button
              className="date-toggle"
              data-testid="candidate-date"
              type="button"
              key={date.value}
              aria-pressed={candidateDates.includes(date.value)}
              onClick={() => toggleDate(date.value)}
            >
              {date.label}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend>When should it happen?</legend>
        <p className="field-hint">Choose one-hour cells in your local time ({resolvedTimezone}).</p>
        <div className="time-controls">
          <label>
            <span>Daily window start</span>
            <select value={dailyStartHour} onChange={(event) => setDailyStartHour(Number(event.target.value))}>
              {HOUR_OPTIONS.slice(0, -1).map((hour) => <option key={hour} value={hour}>{hourLabel(hour)}</option>)}
            </select>
          </label>
          <label>
            <span>Daily window end</span>
            <select value={dailyEndHour} onChange={(event) => setDailyEndHour(Number(event.target.value))}>
              {HOUR_OPTIONS.slice(1).map((hour) => <option key={hour} value={hour}>{hourLabel(hour)}</option>)}
            </select>
          </label>
          <label>
            <span>Event duration</span>
            <select value={durationHours} onChange={(event) => setDurationHours(Number(event.target.value))}>
              {DURATION_OPTIONS.map((hours) => <option key={hours} value={hours}>{hours} {hours === 1 ? "hour" : "hours"}</option>)}
            </select>
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend>Who needs to be there?</legend>
        <label>
          <span>Quorum</span>
          <input type="number" min="2" max="50" step="1" value={quorum} onChange={(event) => setQuorum(Number(event.target.value))} />
        </label>
        <p className="field-hint">Set a group size from 2 to 50 people.</p>
      </fieldset>

      <fieldset>
        <legend>Keep a backup <em>(optional)</em></legend>
        <label>
          <span>Recovery email</span>
          <input type="email" value={hostEmail} onChange={(event) => setHostEmail(event.target.value)} placeholder="you@example.com" />
        </label>
        <p className="field-hint">We’ll email your private management link if you add an address.</p>
      </fieldset>

      <button className="primary-button" type="submit" disabled={isSubmitting}>
        {isSubmitting ? "Creating invitation…" : "Create private invite"}
      </button>
    </form>
  );
}
