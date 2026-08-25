import { env } from "cloudflare:workers";
import { postHandoffHandler } from "./handler";
import { createApiRuntime, withApiRuntime, type ApiEnvironment } from "../../../runtime";

type Context = { params: Promise<{ token: string }> };
type HandoffEnvironment = ApiEnvironment & { EVENTGO_BUILDER_URL?: string };

export async function POST(request: Request, context: Context): Promise<Response> {
  return withApiRuntime(
    () => createApiRuntime(env as unknown as ApiEnvironment),
    async (runtime) => {
      const { token } = await context.params;
      const builderBaseUrl = (env as unknown as HandoffEnvironment).EVENTGO_BUILDER_URL ?? "";
      return postHandoffHandler(request, { ...runtime, token, builderBaseUrl });
    },
  );
}
