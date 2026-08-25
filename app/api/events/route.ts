import { env } from "cloudflare:workers";
import { postEventsHandler } from "./handler";
import { createApiRuntime, type ApiEnvironment } from "../runtime";

export async function POST(request: Request): Promise<Response> {
  return postEventsHandler(
    request,
    await createApiRuntime(env as unknown as ApiEnvironment),
  );
}
