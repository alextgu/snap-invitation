import type { EventService } from "../../../src/features/events/service";
import {
  consumeMutationLimit,
  internalErrorResponse,
  jsonResponse,
  readJson,
  type RateLimitConsumer,
} from "../http";

export type PostRecoveryDependencies = {
  service: Pick<EventService, "requestRecovery">;
  rateLimiter: RateLimitConsumer;
};

export async function postRecoveryHandler(
  request: Request,
  dependencies: PostRecoveryDependencies,
): Promise<Response> {
  try {
    const limited = await consumeMutationLimit(request, dependencies.rateLimiter, "recovery");
    if (limited) {
      limited.headers.set("cache-control", "no-store");
      return limited;
    }
    const parsed = await readJson(request);
    if (!parsed.ok) {
      parsed.response.headers.set("cache-control", "no-store");
      return parsed.response;
    }
    const result = await dependencies.service.requestRecovery(
      parsed.value,
      new URL(request.url).origin,
    );
    return jsonResponse(result, 202, true);
  } catch {
    return internalErrorResponse(true);
  }
}
