import type { D1DatabaseBinding } from "../../db";
import { ensureDatabase } from "../../db/initialize";
import { createD1EventsRepository } from "../../src/features/events/repository";
import { createEventService } from "../../src/features/events/service";
import { RateLimiter } from "../../src/features/http/rate-limit";
import { createServerAnalytics } from "../../src/integrations/analytics/server";
import { createHostLinkMailer } from "../../src/integrations/email";

export type ApiEnvironment = {
  DB: D1DatabaseBinding;
  POSTHOG_KEY?: string;
  POSTHOG_HOST?: string;
  EMAIL_PROVIDER?: string;
  RESEND_API_KEY?: string;
  EVENTGO_INVITES_FROM_EMAIL?: string;
};

export async function createApiRuntime(environment: ApiEnvironment) {
  await ensureDatabase(environment.DB);
  const repository = createD1EventsRepository(environment.DB);
  const analytics = createServerAnalytics({
    apiKey: environment.POSTHOG_KEY,
    host: environment.POSTHOG_HOST,
  });
  const service = createEventService({
    repository,
    analytics,
    mailer: createHostLinkMailer({
      provider: environment.EMAIL_PROVIDER,
      apiKey: environment.RESEND_API_KEY,
      fromEmail: environment.EVENTGO_INVITES_FROM_EMAIL,
    }),
  });
  return { service, rateLimiter: new RateLimiter(repository), analytics };
}
