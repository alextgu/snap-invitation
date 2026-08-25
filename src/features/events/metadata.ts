type MetadataEvent = {
  title: string;
  emoji: string;
  timezone: string;
  status: "collecting" | "locked";
  lockedStartAt: string | null;
};

type MetadataPayload = {
  event: MetadataEvent;
  summary: {
    responseCount: number;
    quorumReached: boolean;
    presentationStage: "spark" | "gathering" | "ready" | "confirmed";
  };
};

export type EventPageMetadata = {
  title: string;
  description: string;
  openGraph: {
    title: string;
    description: string;
    images: Array<{ url: string }>;
  };
};

const SOCIAL_IMAGE = "/brand/eventgo-social-default.png";

export function buildEventMetadata<Payload extends MetadataPayload>(payload: Payload): EventPageMetadata {
  const { event } = payload;
  const title = `${event.emoji} ${event.title} | EventGo`;
  const confirmedDate = event.status === "locked" && event.lockedStartAt
    ? new Intl.DateTimeFormat("en-US", {
      timeZone: event.timezone,
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    }).format(new Date(event.lockedStartAt))
    : null;
  const description = confirmedDate
    ? `${event.title} is confirmed for ${confirmedDate} with EventGo.`
    : `${event.title} is choosing a time with EventGo.`;
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      images: [{ url: SOCIAL_IMAGE }],
    },
  };
}
