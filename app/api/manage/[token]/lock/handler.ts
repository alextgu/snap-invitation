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

export type PostLockDependencies = {
  service: Pick<EventService, "lockEvent" | "getManagedEvent">;
  rateLimiter: RateLimitConsumer;
  token: string;
};

export async function postLockHandler(
  request: Request,
  dependencies: PostLockDependencies,
): Promise<Response> {
  try {
    const limited = await consumeMutationLimit(request, dependencies.rateLimiter, "lock");
    if (limited) {
      limited.headers.set("cache-control", "no-store");
      return limited;
    }
    const parsed = await readJson(request);
    if (!parsed.ok) {
      parsed.response.headers.set("cache-control", "no-store");
      return parsed.response;
    }
    const result = await dependencies.service.lockEvent(dependencies.token, parsed.value);
    if (result.ok) return jsonResponse(result.value, 200, true);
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
