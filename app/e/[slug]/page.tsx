import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ConfirmedCard } from "../../components/confirmed-card";
import { EventGoLogo } from "../../components/eventgo-logo";
import { buildGuestPageModel } from "./page-model";
import { RsvpForm } from "./rsvp-form";
import { buildEventMetadata } from "../../../src/features/events/metadata";
import type { PublicEventPayload } from "../../../src/features/events/service";

type EventPageProps = {
  params: Promise<{ slug: string }>;
};

function isPublicEventPayload(value: unknown): value is PublicEventPayload {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  const event = candidate.event;
  const summary = candidate.summary;
  const eventRecord = typeof event === "object" && event !== null ? event as Record<string, unknown> : null;
  const summaryRecord = typeof summary === "object" && summary !== null ? summary as Record<string, unknown> : null;
  return eventRecord !== null
    && typeof eventRecord.title === "string"
    && typeof eventRecord.emoji === "string"
    && typeof eventRecord.publicSlug === "string"
    && (eventRecord.status === "collecting" || eventRecord.status === "locked")
    && Array.isArray(eventRecord.candidateDates)
    && summaryRecord !== null
    && typeof summaryRecord.responseCount === "number"
    && (eventRecord.status !== "locked" || typeof summaryRecord.inCount === "number");
}

function dateLabel(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date(Date.UTC(year, month - 1, day, 12)));
}

function requestProtocol(requestHeaders: Headers, host: string): "http" | "https" {
  const forwardedProtocol = requestHeaders.get("x-forwarded-proto")?.split(",", 1)[0]?.trim();
  if (forwardedProtocol === "http" || forwardedProtocol === "https") return forwardedProtocol;
  const hostname = host.startsWith("[") ? host.slice(1, host.indexOf("]")) : host.split(":", 1)[0];
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" ? "http" : "https";
}

async function publicEvent(slug: string): Promise<PublicEventPayload | null> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  if (!host) return null;
  const protocol = requestProtocol(requestHeaders, host);
  const response = await fetch(`${protocol}://${host}/api/events/${encodeURIComponent(slug)}`, { cache: "no-store" });
  if (!response.ok) return null;
  const payload: unknown = await response.json().catch(() => null);
  return isPublicEventPayload(payload) ? payload : null;
}

export async function generateMetadata({ params }: EventPageProps) {
  const { slug } = await params;
  const payload = await publicEvent(slug);
  return payload ? buildEventMetadata(payload) : {
    title: "Event invitation | EventGo",
    description: "Plan a private group event with EventGo.",
    openGraph: {
      title: "Event invitation | EventGo",
      description: "Plan a private group event with EventGo.",
      images: [{ url: "/brand/eventgo-social-default.png" }],
    },
  };
}

export default async function EventPage({ params }: EventPageProps) {
  const { slug } = await params;
  const payload = await publicEvent(slug);
  if (!payload) notFound();
  const { event } = payload;
  const pageModel = buildGuestPageModel(payload);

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

      {pageModel.kind === "confirmed"
        ? <ConfirmedCard {...pageModel.cardProps} />
        : <RsvpForm {...pageModel.rsvpProps} />}
    </main>
  );
}
