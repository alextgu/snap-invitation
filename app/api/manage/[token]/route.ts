import { env } from "cloudflare:workers";
import { getManagedEventHandler } from "./handler";
import { createApiRuntime, withApiRuntime, type ApiEnvironment } from "../../runtime";

type Context = { params: Promise<{ token: string }> };

export async function GET(request: Request, context: Context): Promise<Response> {
  return withApiRuntime(
    () => createApiRuntime(env as unknown as ApiEnvironment),
    async ({ service }) => {
      const { token } = await context.params;
      return getManagedEventHandler(request, { service, token });
    },
  );
}
