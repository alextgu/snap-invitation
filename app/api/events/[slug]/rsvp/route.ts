import { env } from "cloudflare:workers";
import { getRsvpHandler, putRsvpHandler } from "./handler";
import { createApiRuntime, type ApiEnvironment } from "../../../runtime";

type Context = { params: Promise<{ slug: string }> };

export async function GET(request: Request, context: Context): Promise<Response> {
  const { slug } = await context.params;
  const { service } = await createApiRuntime(env as unknown as ApiEnvironment);
  return getRsvpHandler(request, { service, slug });
}

export async function PUT(request: Request, context: Context): Promise<Response> {
  const { slug } = await context.params;
  const runtime = await createApiRuntime(env as unknown as ApiEnvironment);
  return putRsvpHandler(request, { ...runtime, slug });
}
