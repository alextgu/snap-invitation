import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { EventGoLogo } from "../../components/eventgo-logo";
import { RsvpForm } from "./rsvp-form";
import type { PublicEventPayload } from "../../../src/features/events/service";

type EventPageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ invite?: string | string[] }>;
};

function isPublicEventPayload(value: unknown): value is PublicEventPayload {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  const event = candidate.event;
  const summary = candidate.summary;
  return typeof event === "object"
    && event !== null
    && typeof (event as Record<string, unknown>).title === "string"
    && typeof (event as Record<string, unknown>).emoji === "string"
    && typeof (event as Record<string, unknown>).publicSlug === "string"
    && Array.isArray((event as Record<string, unknown>).candidateDates)
    && typeof summary === "object"
    && summary !== null
    && typeof (summary as Record<string, unknown>).responseCount === "number";
}

function dateLabel(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date(Date.UTC(year, month - 1, day, 12)));
}

async function publicEvent(slug: string): Promise<PublicEventPayload | null> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  if (!host) return null;
  const protocol = requestHeaders.get("x-forwarded-proto") ?? "https";
  const response = await fetch(`${protocol}://${host}/api/events/${encodeURIComponent(slug)}`, { cache: "no-store" });
  if (!response.ok) return null;
  const payload: unknown = await response.json().catch(() => null);
  return isPublicEventPayload(payload) ? payload : null;
}

export default async function EventPage({ params, searchParams }: EventPageProps) {
  const { slug } = await params;
  const [payload, query] = await Promise.all([publicEvent(slug), searchParams]);
  if (!payload) notFound();
  const invite = typeof query.invite === "string" ? query.invite : undefined;
  const { event } = payload;

  return (
    <main className="guest-shell">
      <header className="site-header">
        <EventGoLogo />
        <p>Private group planning</p>
      </header>

      <section className="guest-event" aria-labelledby="event-heading">
        <p className="eyebrow">You’re invited</p>
        <h1 id="event-heading"><span aria-hidden="true">{event.emoji}</span> {event.title}</h1>
        {event.description ? <p className="hero-copy">{event.description}</p> : null}
        <dl className="event-details">
          {event.location ? <div><dt>Location</dt><dd>{event.location}</dd></div> : null}
          <div>
            <dt>Possible dates</dt>
            <dd>{event.candidateDates.map(dateLabel).join(", ")}</dd>
          </div>
          <div><dt>Time zone</dt><dd>{event.timezone}</dd></div>
        </dl>
      </section>

      <RsvpForm event={payload} inviteToken={invite} />
    </main>
  );
}
