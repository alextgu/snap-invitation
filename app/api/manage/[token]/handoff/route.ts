import { env } from "cloudflare:workers";
import { postHandoffHandler } from "./handler";
import { createApiRuntime, type ApiEnvironment } from "../../../runtime";

type Context = { params: Promise<{ token: string }> };

export async function POST(request: Request, context: Context): Promise<Response> {
  const { token } = await context.params;
  const runtime = await createApiRuntime(env as unknown as ApiEnvironment);
  return postHandoffHandler(request, { ...runtime, token });
}
