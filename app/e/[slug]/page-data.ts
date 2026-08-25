import type { PublicEventPayload } from "../../../src/features/events/service";

type PublicEventReader = (slug: string) => Promise<PublicEventPayload | null>;

export type GuestEventPageData =
  | { kind: "ready"; payload: PublicEventPayload }
  | { kind: "not-found" }
  | { kind: "error" };

export async function loadGuestEventPage(
  getPublicEvent: PublicEventReader,
  slug: string,
): Promise<GuestEventPageData> {
  try {
    const payload = await getPublicEvent(slug);
    return payload ? { kind: "ready", payload } : { kind: "not-found" };
  } catch {
    return { kind: "error" };
  }
}
