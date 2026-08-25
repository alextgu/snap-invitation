import type { EventService } from "../../../../../src/features/events/service";
import type { ServerAnalytics } from "../../../../../src/integrations/analytics/server";
import { buildEventGoHandoffUrl } from "../../../../../src/integrations/eventgo/handoff";
import { errorResponse, internalErrorResponse, jsonResponse, notFoundResponse } from "../../../http";

export type PostHandoffDependencies = {
  service: Pick<EventService, "getManagedEvent">;
  analytics: ServerAnalytics;
  token: string;
  builderBaseUrl: string;
};

export async function postHandoffHandler(
  _request: Request,
  dependencies: PostHandoffDependencies,
): Promise<Response> {
  try {
    const payload = await dependencies.service.getManagedEvent(dependencies.token);
    if (!payload) return notFoundResponse(true);
    if (payload.event.status !== "locked" || !payload.event.lockedStartAt || !payload.event.lockedEndAt) {
      return errorResponse("Lock the invitation before continuing to EventGo.", 409, true);
    }
    const url = buildEventGoHandoffUrl({
      title: payload.event.title,
      description: payload.event.description,
      location: payload.event.location,
      timezone: payload.event.timezone,
      lockedStartAt: payload.event.lockedStartAt,
      lockedEndAt: payload.event.lockedEndAt,
      inCount: payload.summary.inCount,
    }, dependencies.builderBaseUrl);
    try {
      await dependencies.analytics.capture({
        name: "eventgo_handoff_clicked",
        scopeId: payload.event.id,
      });
    } catch {
      // Analytics is optional and never changes the authenticated handoff response.
    }
    return jsonResponse({ url: url.toString() }, 200, true);
  } catch {
    return internalErrorResponse(true);
  }
}
