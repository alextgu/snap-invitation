import { env } from "cloudflare:workers";
import { getPublicEventHandler } from "./handler";
import { createApiRuntime, withApiRuntime, type ApiEnvironment } from "../../runtime";

type Context = { params: Promise<{ slug: string }> };

export async function GET(request: Request, context: Context): Promise<Response> {
  return withApiRuntime(
    () => createApiRuntime(env as unknown as ApiEnvironment),
    async ({ service }) => {
      const { slug } = await context.params;
      return getPublicEventHandler(request, { service, slug });
    },
  );
}
