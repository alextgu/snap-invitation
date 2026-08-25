import { env } from "cloudflare:workers";
import { resolveGuestIdentity } from "../../../../../src/features/guests/identity";
import { getRsvpHandler, putRsvpHandler } from "./handler";
import { createApiRuntime, withApiRuntime, type ApiEnvironment } from "../../../runtime";

type Context = { params: Promise<{ slug: string }> };

export async function GET(request: Request, context: Context): Promise<Response> {
  return withApiRuntime(
    () => createApiRuntime(env as unknown as ApiEnvironment),
    async ({ service }) => {
      const { slug } = await context.params;
      return getRsvpHandler(request, { service, slug, resolveGuestIdentity });
    },
  );
}

export async function PUT(request: Request, context: Context): Promise<Response> {
  return withApiRuntime(
    () => createApiRuntime(env as unknown as ApiEnvironment),
    async (runtime) => {
      const { slug } = await context.params;
      return putRsvpHandler(request, { ...runtime, slug, resolveGuestIdentity });
    },
  );
}
