import type { EventService } from "../../../../src/features/events/service";
import { internalErrorResponse, jsonResponse, notFoundResponse } from "../../http";

export type GetPublicEventDependencies = {
  service: Pick<EventService, "getPublicEvent">;
  slug: string;
};

export async function getPublicEventHandler(
  _request: Request,
  dependencies: GetPublicEventDependencies,
): Promise<Response> {
  try {
    const payload = await dependencies.service.getPublicEvent(dependencies.slug);
    return payload ? jsonResponse(payload) : notFoundResponse();
  } catch {
    return internalErrorResponse();
  }
}
