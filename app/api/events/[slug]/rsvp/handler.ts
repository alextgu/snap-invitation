import type { GuestIdentityInput, EventService } from "../../../../../src/features/events/service";
import { resolveGuestIdentity } from "../../../../../src/features/guests/identity";
import {
  consumeMutationLimit,
  errorResponse,
  internalErrorResponse,
  jsonResponse,
  notFoundResponse,
  readJson,
  withCookie,
  type RateLimitConsumer,
} from "../../../http";

type GuestDependencies = {
  service: Pick<EventService, "getGuestResponse">;
  slug: string;
  createGuestId?: () => string;
};

export type PutRsvpDependencies = GuestDependencies & {
  service: Pick<EventService, "getGuestResponse" | "upsertGuestResponse" | "getPublicEvent">;
  rateLimiter: RateLimitConsumer;
};

function guestIdentity(
  request: Request,
  createGuestId?: () => string,
): { identity: GuestIdentityInput; setCookie: string | null } {
  const url = new URL(request.url);
  if (url.searchParams.has("invite")) {
    return {
      identity: { invitationToken: url.searchParams.get("invite") ?? "" },
      setCookie: null,
    };
  }
  const resolved = resolveGuestIdentity(request, createGuestId);
  return {
    identity: { browserGuestId: resolved.guestId },
    setCookie: resolved.setCookie,
  };
}

export async function getRsvpHandler(
  request: Request,
  dependencies: GuestDependencies,
): Promise<Response> {
  try {
    const { identity, setCookie } = guestIdentity(request, dependencies.createGuestId);
    const payload = await dependencies.service.getGuestResponse(dependencies.slug, identity);
    if (!payload) return notFoundResponse(true);
    return withCookie(jsonResponse(payload, 200, true), setCookie);
  } catch {
    return internalErrorResponse(true);
  }
}

export async function putRsvpHandler(
  request: Request,
  dependencies: PutRsvpDependencies,
): Promise<Response> {
  try {
    const limited = await consumeMutationLimit(request, dependencies.rateLimiter, "rsvp");
    if (limited) {
      limited.headers.set("cache-control", "no-store");
      return limited;
    }
    const parsed = await readJson(request);
    if (!parsed.ok) {
      parsed.response.headers.set("cache-control", "no-store");
      return parsed.response;
    }
    const { identity, setCookie } = guestIdentity(request, dependencies.createGuestId);
    const result = await dependencies.service.upsertGuestResponse(
      dependencies.slug,
      identity,
      parsed.value,
    );
    if (result.ok) return withCookie(jsonResponse(result.value, 200, true), setCookie);
    if (result.code === "locked") {
      const current = await dependencies.service.getPublicEvent(dependencies.slug);
      return current
        ? jsonResponse({ error: "This event is already locked.", event: current.event }, 409, true)
        : notFoundResponse(true);
    }
    if (result.error === "Event not found." || result.error === "Invitation not found.") {
      return notFoundResponse(true);
    }
    if (result.code === "conflict") return errorResponse(result.error, 409, true);
    return errorResponse(result.error, 400, true);
  } catch {
    return internalErrorResponse(true);
  }
}
