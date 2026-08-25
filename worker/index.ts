import appRouter from "vinext/server/app-router-entry";
import { runScheduledRetention } from "../src/features/retention/service";

export interface D1Database {
  prepare(query: string): unknown;
  batch(statements: unknown[]): Promise<unknown[]>;
  exec(query: string): Promise<{ count: number; duration: number }>;
}

export interface Env {
  DB: D1Database;
  POSTHOG_KEY: string;
  POSTHOG_HOST: string;
  EMAIL_PROVIDER: string;
  RESEND_API_KEY: string;
  EVENTGO_INVITES_FROM_EMAIL: string;
  EVENTGO_BUILDER_URL: string;
}

interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
}

interface ScheduledControllerLike {
  scheduledTime: number;
}

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContextLike) {
    return appRouter.fetch(request, env as unknown as Parameters<typeof appRouter.fetch>[1], ctx);
  },
  scheduled(controller: ScheduledControllerLike, env: Env, ctx: ExecutionContextLike) {
    ctx.waitUntil(runScheduledRetention(env.DB, new Date(controller.scheduledTime).toISOString()));
  },
};
