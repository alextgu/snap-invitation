import { hashSecret } from "../../src/features/events/ids";

export const mutationLimits = {
  create: { limit: 10, windowSeconds: 3_600 },
  rsvp: { limit: 60, windowSeconds: 3_600 },
  invitations: { limit: 20, windowSeconds: 3_600 },
  lock: { limit: 10, windowSeconds: 3_600 },
  recovery: { limit: 5, windowSeconds: 3_600 },
} as const;

export type MutationPurpose = keyof typeof mutationLimits;

export interface RateLimitConsumer {
  consume(input: {
    bucket: string;
    keyHash: string;
    limit: number;
    windowSeconds: number;
  }): Promise<boolean>;
}

export function jsonResponse(body: unknown, status = 200, noStore = false): Response {
  const headers = new Headers({ "content-type": "application/json; charset=utf-8" });
  if (noStore) headers.set("cache-control", "no-store");
  return new Response(JSON.stringify(body), { status, headers });
}

export function errorResponse(error: string, status: number, noStore = false): Response {
  return jsonResponse({ error }, status, noStore);
}

export function notFoundResponse(noStore = false): Response {
  return errorResponse("Event not found.", 404, noStore);
}

export function internalErrorResponse(noStore = false): Response {
  return errorResponse("Something went wrong.", 500, noStore);
}

export async function readJson(request: Request): Promise<
  { ok: true; value: unknown } | { ok: false; response: Response }
> {
  try {
    return { ok: true, value: await request.json() };
  } catch {
    return { ok: false, response: errorResponse("Invalid JSON.", 400) };
  }
}

export async function consumeMutationLimit(
  request: Request,
  rateLimiter: RateLimitConsumer,
  purpose: MutationPurpose,
): Promise<Response | null> {
  const ip = request.headers.get("CF-Connecting-IP")?.trim() || "unknown";
  const keyHash = await hashSecret(`${purpose}:${ip}`);
  const allowed = await rateLimiter.consume({
    bucket: purpose,
    keyHash,
    ...mutationLimits[purpose],
  });
  return allowed ? null : errorResponse("Too many requests. Please try again later.", 429);
}

export function withCookie(response: Response, setCookie: string | null): Response {
  if (setCookie) response.headers.set("set-cookie", setCookie);
  return response;
}
