import type { EventService } from "../../../src/features/events/service";
import {
  consumeMutationLimit,
  internalErrorResponse,
  jsonResponse,
  readJson,
  type RateLimitConsumer,
} from "../http";

export type PostEventsDependencies = {
  service: Pick<EventService, "createEvent">;
  rateLimiter: RateLimitConsumer;
};

export async function postEventsHandler(
  request: Request,
  dependencies: PostEventsDependencies,
): Promise<Response> {
  try {
    const limited = await consumeMutationLimit(request, dependencies.rateLimiter, "create");
    if (limited) return limited;
    const parsed = await readJson(request);
    if (!parsed.ok) return parsed.response;

    const result = await dependencies.service.createEvent(parsed.value, new URL(request.url).origin);
    if (!result.ok) return jsonResponse({ error: result.error }, 400);
    return jsonResponse(result.value, 201, true);
  } catch {
    return internalErrorResponse(true);
  }
}
