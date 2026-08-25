import { env } from "cloudflare:workers";
import { postInvitationsHandler } from "./handler";
import { createApiRuntime, withApiRuntime, type ApiEnvironment } from "../../../runtime";

type Context = { params: Promise<{ token: string }> };

export async function POST(request: Request, context: Context): Promise<Response> {
  return withApiRuntime(
    () => createApiRuntime(env as unknown as ApiEnvironment),
    async (runtime) => {
      const { token } = await context.params;
      return postInvitationsHandler(request, { ...runtime, token });
    },
  );
}
