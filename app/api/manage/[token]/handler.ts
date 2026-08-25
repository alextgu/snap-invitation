import type { EventService } from "../../../../src/features/events/service";
import { internalErrorResponse, jsonResponse, notFoundResponse } from "../../http";

export type GetManagedEventDependencies = {
  service: Pick<EventService, "getManagedEvent">;
  token: string;
};

export async function getManagedEventHandler(
  _request: Request,
  dependencies: GetManagedEventDependencies,
): Promise<Response> {
  try {
    const payload = await dependencies.service.getManagedEvent(dependencies.token);
    return payload ? jsonResponse(payload, 200, true) : notFoundResponse(true);
  } catch {
    return internalErrorResponse(true);
  }
}
