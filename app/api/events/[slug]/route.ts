import { env } from "cloudflare:workers";
import { getPublicEventHandler } from "./handler";
import { createApiRuntime, type ApiEnvironment } from "../../runtime";

type Context = { params: Promise<{ slug: string }> };

export async function GET(request: Request, context: Context): Promise<Response> {
  const { slug } = await context.params;
  const { service } = await createApiRuntime(env as unknown as ApiEnvironment);
  return getPublicEventHandler(request, { service, slug });
}
