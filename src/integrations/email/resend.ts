import type { HostLinkMailer } from "./types";

export type ResendHostLinkMailerOptions = {
  apiKey: string;
  fromEmail: string;
  fetch?: typeof globalThis.fetch;
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function createResendHostLinkMailer(options: ResendHostLinkMailerOptions): HostLinkMailer {
  const request = options.fetch ?? globalThis.fetch;

  return {
    async sendManagementLink({ to, eventTitle, manageUrl }) {
      const safeTitle = escapeHtml(eventTitle);
      const safeUrl = escapeHtml(manageUrl);
      const response = await request("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          authorization: `Bearer ${options.apiKey}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          from: options.fromEmail,
          to: [to],
          subject: `Your EventGo management link for ${eventTitle}`,
          text: `Manage ${eventTitle} with this private link:\n\n${manageUrl}\n\nKeep this link private.`,
          html: `<div style="font-family:Arial,sans-serif;color:#18352d;line-height:1.5"><p>Manage <strong>${safeTitle}</strong> with this private EventGo link:</p><p><a href="${safeUrl}" style="color:#13795b;font-weight:700">Open your invitation dashboard</a></p><p style="font-size:13px;color:#53665f">Keep this link private.</p></div>`,
        }),
      });

      if (!response.ok) throw new Error(`Resend rejected the management-link email (${response.status}).`);
    },
  };
}
