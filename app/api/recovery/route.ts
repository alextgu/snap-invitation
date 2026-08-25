import { env } from "cloudflare:workers";
import { postRecoveryHandler } from "./handler";
import { createApiRuntime, type ApiEnvironment } from "../runtime";

export async function POST(request: Request): Promise<Response> {
  return postRecoveryHandler(
    request,
    await createApiRuntime(env as unknown as ApiEnvironment),
  );
}
