export type ManagementLinkMessage = {
  to: string;
  eventTitle: string;
  manageUrl: string;
};

export interface HostLinkMailer {
  sendManagementLink(message: ManagementLinkMessage): Promise<void>;
}

export interface CapturingHostLinkMailer extends HostLinkMailer {
  readonly messages: ManagementLinkMessage[];
}
