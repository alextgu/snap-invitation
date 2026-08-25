import { env } from "cloudflare:workers";
import { postRecoveryHandler } from "./handler";
import { createApiRuntime, withApiRuntime, type ApiEnvironment } from "../runtime";

export async function POST(request: Request): Promise<Response> {
  return withApiRuntime(
    () => createApiRuntime(env as unknown as ApiEnvironment),
    (runtime) => postRecoveryHandler(request, runtime),
  );
}
