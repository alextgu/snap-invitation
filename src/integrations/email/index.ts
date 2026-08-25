import { createResendHostLinkMailer } from "./resend";
import type {
  CapturingHostLinkMailer,
  HostLinkMailer,
  ManagementLinkMessage,
} from "./types";

export type {
  CapturingHostLinkMailer,
  HostLinkMailer,
  ManagementLinkMessage,
} from "./types";

export function createNullHostLinkMailer(): CapturingHostLinkMailer {
  const messages: ManagementLinkMessage[] = [];
  return {
    messages,
    async sendManagementLink(message) {
      messages.push({ ...message });
    },
  };
}

export type HostLinkMailerOptions = {
  provider: string | null | undefined;
  apiKey: string | null | undefined;
  fromEmail: string | null | undefined;
  fetch?: typeof globalThis.fetch;
  disabledMailer?: HostLinkMailer;
};

export function createHostLinkMailer(options: HostLinkMailerOptions): HostLinkMailer {
  if (options.provider?.toLowerCase() === "resend" && options.apiKey && options.fromEmail) {
    return createResendHostLinkMailer({
      apiKey: options.apiKey,
      fromEmail: options.fromEmail,
      fetch: options.fetch,
    });
  }
  return options.disabledMailer ?? createNullHostLinkMailer();
}
