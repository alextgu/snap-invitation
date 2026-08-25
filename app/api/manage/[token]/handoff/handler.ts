import type { EventService } from "../../../../../src/features/events/service";
import type { ServerAnalytics } from "../../../../../src/integrations/analytics/server";
import { internalErrorResponse, jsonResponse, notFoundResponse } from "../../../http";

export type PostHandoffDependencies = {
  service: Pick<EventService, "getManagedEvent">;
  analytics: ServerAnalytics;
  token: string;
};

export async function postHandoffHandler(
  _request: Request,
  dependencies: PostHandoffDependencies,
): Promise<Response> {
  try {
    const payload = await dependencies.service.getManagedEvent(dependencies.token);
    if (!payload) return notFoundResponse(true);
    try {
      await dependencies.analytics.capture({
        name: "eventgo_handoff_clicked",
        scopeId: payload.event.id,
      });
    } catch {
      // Analytics is optional and never changes the authenticated handoff response.
    }
    return jsonResponse({ accepted: true }, 202, true);
  } catch {
    return internalErrorResponse(true);
  }
}
