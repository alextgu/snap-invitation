import { env } from "cloudflare:workers";
import { getManagedEventHandler } from "./handler";
import { createApiRuntime, type ApiEnvironment } from "../../runtime";

type Context = { params: Promise<{ token: string }> };

export async function GET(request: Request, context: Context): Promise<Response> {
  const { token } = await context.params;
  const { service } = await createApiRuntime(env as unknown as ApiEnvironment);
  return getManagedEventHandler(request, { service, token });
}
