import { env } from "cloudflare:workers";
import { notFound } from "next/navigation";
import { createApiRuntime, type ApiEnvironment } from "../../api/runtime";
import { ConfirmedCard } from "../../components/confirmed-card";
import { EventGoLogo } from "../../components/eventgo-logo";
import { loadGuestEventPage } from "./page-data";
import { buildGuestPageModel } from "./page-model";
import { RsvpForm } from "./rsvp-form";
import { buildEventMetadata } from "../../../src/features/events/metadata";

type EventPageProps = {
  params: Promise<{ slug: string }>;
};

function dateLabel(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date(Date.UTC(year, month - 1, day, 12)));
}

async function readPublicEvent(slug: string) {
  const { service } = await createApiRuntime(env as unknown as ApiEnvironment);
  return service.getPublicEvent(slug);
}

export async function generateMetadata({ params }: EventPageProps) {
  const { slug } = await params;
  const model = await loadGuestEventPage(readPublicEvent, slug);
  return model.kind === "ready" ? buildEventMetadata(model.payload) : {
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
  const model = await loadGuestEventPage(readPublicEvent, slug);
  if (model.kind !== "ready") notFound();
  const payload = model.payload;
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
