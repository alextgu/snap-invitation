import type { EventService } from "../../../../../src/features/events/service";
import {
  consumeMutationLimit,
  errorResponse,
  internalErrorResponse,
  jsonResponse,
  notFoundResponse,
  readJson,
  type RateLimitConsumer,
} from "../../../http";

export type PostInvitationsDependencies = {
  service: Pick<EventService, "createInvitations" | "getManagedEvent">;
  rateLimiter: RateLimitConsumer;
  token: string;
};

export async function postInvitationsHandler(
  request: Request,
  dependencies: PostInvitationsDependencies,
): Promise<Response> {
  try {
    const limited = await consumeMutationLimit(request, dependencies.rateLimiter, "invitations");
    if (limited) {
      limited.headers.set("cache-control", "no-store");
      return limited;
    }
    const parsed = await readJson(request);
    if (!parsed.ok) {
      parsed.response.headers.set("cache-control", "no-store");
      return parsed.response;
    }
    const names = typeof parsed.value === "object" && parsed.value !== null
      ? (parsed.value as Record<string, unknown>).names
      : undefined;
    const result = await dependencies.service.createInvitations(
      dependencies.token,
      names,
      new URL(request.url).origin,
    );
    if (result.ok) return jsonResponse(result.value, 201, true);
    if (result.error === "Event not found.") return notFoundResponse(true);
    if (result.code === "locked") {
      const current = await dependencies.service.getManagedEvent(dependencies.token);
      return current
        ? jsonResponse({ error: "This event is already locked.", event: current.event }, 409, true)
        : notFoundResponse(true);
    }
    if (result.code === "conflict") return errorResponse(result.error, 409, true);
    return errorResponse(result.error, 400, true);
  } catch {
    return internalErrorResponse(true);
  }
}
