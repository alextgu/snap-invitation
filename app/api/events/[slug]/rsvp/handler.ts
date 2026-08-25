import type { GuestIdentityInput, EventService } from "../../../../../src/features/events/service";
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
  resolveGuestIdentity: GuestIdentityResolver;
  createGuestId?: () => string;
};

type GuestIdentityResolver = (
  request: Request,
  createId?: () => string,
) => { guestId: string; setCookie: string | null };

export type PutRsvpDependencies = GuestDependencies & {
  service: Pick<EventService, "getGuestResponse" | "upsertGuestResponse" | "getPublicEvent">;
  rateLimiter: RateLimitConsumer;
};

function guestIdentity(
  request: Request,
  resolveIdentity: GuestIdentityResolver,
  createGuestId?: () => string,
): { identity: GuestIdentityInput; setCookie: string | null } {
  const url = new URL(request.url);
  const invitationToken = url.searchParams.get("invite");
  if (invitationToken) {
    return {
      identity: { invitationToken },
      setCookie: null,
    };
  }
  const resolved = resolveIdentity(request, createGuestId);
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
    const { identity, setCookie } = guestIdentity(
      request,
      dependencies.resolveGuestIdentity,
      dependencies.createGuestId,
    );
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
    const { identity, setCookie } = guestIdentity(
      request,
      dependencies.resolveGuestIdentity,
      dependencies.createGuestId,
    );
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
