import type {
  EventRecord,
  InvitationRecord,
  ResponseRecord,
} from "./contracts";
import { generateSlots } from "./availability";
import { hashSecret, newSecret } from "./ids";
import { recommendWindow, validateLock, type LockInput, type RecommendedWindow } from "./recommendation";
import type { EventsRepository } from "./repository";
import { summarizeEvent, type EventSummary } from "./summary";
import { parseCreateEventInput, parseResponseInput } from "./validation";
import type { HostLinkMailer } from "../../integrations/email/types";
import type { ServerAnalytics, ServerAnalyticsEventName } from "../../integrations/analytics/server";

type Failure = { ok: false; error: string; code?: "locked" | "conflict" };
type Success<T> = { ok: true; value: T };
type ServiceResult<T> = Success<T> | Failure;

export type GuestIdentityInput = {
  browserGuestId?: string | null;
  invitationToken?: string | null;
};

export type ManagedEvent = Omit<EventRecord, "managementTokenHash" | "responseRevision">;
export type PublicEvent = Omit<ManagedEvent,
  "id" | "hostEmail" | "eventgoEventId" | "convertedAt"
>;
export type PublicEventSummary = Pick<EventSummary,
  "responseCount" | "quorumReached" | "presentationStage"
> & { inCount?: number };

export type PublicEventPayload = {
  event: PublicEvent;
  summary: PublicEventSummary;
};

export type ManagedEventPayload = {
  event: ManagedEvent;
  responses: ResponseRecord[];
  summary: EventSummary;
  recommendation: RecommendedWindow | null;
};

export type GuestResponse = Omit<ResponseRecord, "id" | "eventId" | "guestIdentityHash">;

export type GuestResponsePayload = PublicEventPayload & {
  response: GuestResponse | null;
  suggestedName: string | null;
};

export type CreateEventResult = ServiceResult<{
  event: ManagedEvent;
  publicUrl: string;
  manageUrl: string;
}>;

export type CreateInvitationsResult = ServiceResult<{
  event: ManagedEvent;
  invitations: Array<{ suggestedName: string; invitationUrl: string }>;
}>;

export type UpsertResponseResult = ServiceResult<{
  response: GuestResponse;
  summary: PublicEventSummary;
}>;

export type LockEventResult = ServiceResult<{
  event: ManagedEvent;
  summary: EventSummary;
  recommendation: RecommendedWindow | null;
}>;

export type ServiceDiagnostic = {
  classification: "external_adapter_failure" | "repository_failure";
  status?: number;
};

export interface ServiceDiagnostics {
  report(operation: string, diagnostic: ServiceDiagnostic): void;
}

export type EventServiceDependencies = {
  repository: EventsRepository;
  mailer: HostLinkMailer;
  analytics: ServerAnalytics;
  diagnostics?: ServiceDiagnostics;
  newId?: () => string;
  newPublicSlug?: (title: string) => string;
  newSecret?: () => string;
  now?: () => string;
};

function defaultPublicSlug(title: string): string {
  const base = title.normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48) || "event";
  return `${base}-${crypto.randomUUID().slice(0, 8)}`;
}

function managedEvent(event: EventRecord): ManagedEvent {
  const copy: Partial<EventRecord> = { ...event, candidateDates: [...event.candidateDates] };
  delete copy.managementTokenHash;
  delete copy.responseRevision;
  return copy as ManagedEvent;
}

function publicEvent(event: EventRecord): PublicEvent {
  return {
    publicSlug: event.publicSlug,
    title: event.title,
    emoji: event.emoji,
    description: event.description,
    location: event.location,
    timezone: event.timezone,
    candidateDates: [...event.candidateDates],
    dailyStartHour: event.dailyStartHour,
    dailyEndHour: event.dailyEndHour,
    durationHours: event.durationHours,
    quorum: event.quorum,
    status: event.status,
    lockedStartAt: event.lockedStartAt,
    lockedEndAt: event.lockedEndAt,
    createdAt: event.createdAt,
    updatedAt: event.updatedAt,
  };
}

function publicSummary(event: Pick<EventRecord, "status">, summary: EventSummary): PublicEventSummary {
  const publicFields: PublicEventSummary = {
    responseCount: summary.responseCount,
    quorumReached: summary.quorumReached,
    presentationStage: summary.presentationStage,
  };
  if (event.status === "locked") publicFields.inCount = summary.inCount;
  return publicFields;
}

function guestResponse(response: ResponseRecord): GuestResponse;
function guestResponse(response: null): null;
function guestResponse(response: ResponseRecord | null): GuestResponse | null;
function guestResponse(response: ResponseRecord | null): GuestResponse | null {
  if (!response) return null;
  return {
    displayName: response.displayName,
    rsvp: response.rsvp,
    availableSlotStarts: [...response.availableSlotStarts],
    createdAt: response.createdAt,
    updatedAt: response.updatedAt,
  };
}

function pathUrl(origin: string, path: string): string {
  return new URL(path, `${origin.replace(/\/+$/, "")}/`).toString();
}

function parseInvitationNames(input: unknown): ServiceResult<string[]> {
  if (!Array.isArray(input) || input.length === 0) {
    return { ok: false, error: "Enter at least one guest name." };
  }
  const names = input.map((name) => typeof name === "string" ? name.trim() : "");
  if (names.some((name) => name === "")) return { ok: false, error: "Guest names are required." };
  return { ok: true, value: names };
}

function parseLockInput(input: unknown): ServiceResult<LockInput> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, error: "Choose a valid event window." };
  }
  const candidate = input as Record<string, unknown>;
  if (typeof candidate.startAt !== "string" || typeof candidate.confirmBelowQuorum !== "boolean") {
    return { ok: false, error: "Choose a valid event window." };
  }
  return {
    ok: true,
    value: {
      startAt: candidate.startAt,
      confirmBelowQuorum: candidate.confirmBelowQuorum,
    },
  };
}

function parseRecoveryInput(input: unknown): { publicSlug: string; email: string } | null {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return null;
  const candidate = input as Record<string, unknown>;
  if (typeof candidate.publicSlug !== "string" || typeof candidate.email !== "string") return null;
  const publicSlug = candidate.publicSlug.trim();
  const email = candidate.email.trim().toLowerCase();
  if (publicSlug === "" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return { publicSlug, email };
}

export function createEventService(dependencies: EventServiceDependencies) {
  const newId = dependencies.newId ?? (() => crypto.randomUUID());
  const newPublicSlug = dependencies.newPublicSlug ?? defaultPublicSlug;
  const createSecret = dependencies.newSecret ?? newSecret;
  const now = dependencies.now ?? (() => new Date().toISOString());

  function diagnose(operation: string, diagnostic: ServiceDiagnostic): void {
    try {
      dependencies.diagnostics?.report(operation, diagnostic);
    } catch {
      // Diagnostics must not turn an optional side-effect failure into a domain failure.
    }
  }

  function externalAdapterFailure(error: unknown): ServiceDiagnostic {
    let status: number | undefined;
    try {
      const candidate = (error as { status?: unknown } | null)?.status;
      if (typeof candidate === "number" && Number.isInteger(candidate) && candidate >= 100 && candidate <= 599) {
        status = candidate;
      }
    } catch {
      // Accessors on third-party errors are not trusted diagnostic input.
    }
    return status === undefined
      ? { classification: "external_adapter_failure" }
      : { classification: "external_adapter_failure", status };
  }

  async function capture(
    name: ServerAnalyticsEventName,
    scopeId: string,
    properties?: Parameters<ServerAnalytics["capture"]>[0]["properties"],
  ): Promise<void> {
    try {
      await dependencies.analytics.capture(properties
        ? { name, scopeId, properties }
        : { name, scopeId });
    } catch (error) {
      diagnose(`analytics.${name}`, externalAdapterFailure(error));
    }
  }

  async function sendManagementLink(
    event: Pick<EventRecord, "hostEmail" | "title">,
    manageUrl: string,
  ): Promise<void> {
    if (!event.hostEmail) return;
    try {
      await dependencies.mailer.sendManagementLink({
        to: event.hostEmail,
        eventTitle: event.title,
        manageUrl,
      });
    } catch (error) {
      diagnose("email.management_link", externalAdapterFailure(error));
    }
  }

  async function payloadFor(event: EventRecord): Promise<PublicEventPayload> {
    const responses = await dependencies.repository.listResponses(event.id);
    return { event: publicEvent(event), summary: publicSummary(event, summarizeEvent(event, responses)) };
  }

  async function responseIdentity(
    event: EventRecord,
    identity: GuestIdentityInput,
  ): Promise<{ guestIdentityHash: string; suggestedName: string | null } | null> {
    if (typeof identity.invitationToken === "string" && identity.invitationToken !== "") {
      const invitationHash = await hashSecret(identity.invitationToken);
      const invitation = await dependencies.repository.findInvitation(event.id, invitationHash);
      return invitation
        ? { guestIdentityHash: invitation.guestIdentityHash, suggestedName: invitation.suggestedName }
        : null;
    }
    if (typeof identity.browserGuestId !== "string" || identity.browserGuestId === "") return null;
    return {
      guestIdentityHash: await hashSecret(identity.browserGuestId),
      suggestedName: null,
    };
  }

  return {
    async createEvent(input: unknown, origin: string): Promise<CreateEventResult> {
      const parsed = parseCreateEventInput(input);
      if (!parsed.ok) return parsed;

      const createdAt = now();
      const rawManagementToken = createSecret();
      const event: EventRecord = {
        ...parsed.value,
        id: newId(),
        publicSlug: newPublicSlug(parsed.value.title),
        managementTokenHash: await hashSecret(rawManagementToken),
        responseRevision: 0,
        status: "collecting",
        lockedStartAt: null,
        lockedEndAt: null,
        eventgoEventId: null,
        convertedAt: null,
        createdAt,
        updatedAt: createdAt,
      };
      const persisted = await dependencies.repository.insertEvent(event);
      const publicUrl = pathUrl(origin, `/e/${encodeURIComponent(persisted.publicSlug)}`);
      const manageUrl = pathUrl(origin, `/manage/${encodeURIComponent(rawManagementToken)}`);

      await sendManagementLink(persisted, manageUrl);
      await capture("invite_created", persisted.id);

      return {
        ok: true,
        value: { event: managedEvent(persisted), publicUrl, manageUrl },
      };
    },

    async getPublicEvent(slug: string): Promise<PublicEventPayload | null> {
      const event = await dependencies.repository.findEventBySlug(slug);
      return event ? payloadFor(event) : null;
    },

    async getManagedEvent(rawManagementToken: string): Promise<ManagedEventPayload | null> {
      const event = await dependencies.repository.findEventByManagementHash(await hashSecret(rawManagementToken));
      if (!event) return null;
      const responses = await dependencies.repository.listResponses(event.id);
      return {
        event: managedEvent(event),
        responses,
        summary: summarizeEvent(event, responses),
        recommendation: recommendWindow(event, responses),
      };
    },

    async createInvitations(
      rawManagementToken: string,
      names: unknown,
      origin: string,
    ): Promise<CreateInvitationsResult> {
      const event = await dependencies.repository.findEventByManagementHash(await hashSecret(rawManagementToken));
      if (!event) return { ok: false, error: "Event not found." };
      if (event.status === "locked") return { ok: false, error: "This invitation is locked.", code: "locked" };
      const parsed = parseInvitationNames(names);
      if (!parsed.ok) return parsed;

      const createdAt = now();
      const outputs: Array<{ suggestedName: string; invitationUrl: string }> = [];
      const records: InvitationRecord[] = [];
      for (const suggestedName of parsed.value) {
        const rawInvitationToken = createSecret();
        const rawGuestIdentity = createSecret();
        records.push({
          id: newId(),
          eventId: event.id,
          tokenHash: await hashSecret(rawInvitationToken),
          guestIdentityHash: await hashSecret(rawGuestIdentity),
          suggestedName,
          createdAt,
        });
        outputs.push({
          suggestedName,
          invitationUrl: pathUrl(
            origin,
            `/e/${encodeURIComponent(event.publicSlug)}?invite=${encodeURIComponent(rawInvitationToken)}`,
          ),
        });
      }
      await dependencies.repository.insertInvitations(records);
      return { ok: true, value: { event: managedEvent(event), invitations: outputs } };
    },

    async getGuestResponse(
      slug: string,
      identity: GuestIdentityInput,
    ): Promise<GuestResponsePayload | null> {
      const event = await dependencies.repository.findEventBySlug(slug);
      if (!event) return null;
      const resolved = await responseIdentity(event, identity);
      if (!resolved) return null;
      return {
        ...await payloadFor(event),
        response: guestResponse(await dependencies.repository.findResponse(event.id, resolved.guestIdentityHash)),
        suggestedName: resolved.suggestedName,
      };
    },

    async upsertGuestResponse(
      slug: string,
      identity: GuestIdentityInput,
      input: unknown,
    ): Promise<UpsertResponseResult> {
      const event = await dependencies.repository.findEventBySlug(slug);
      if (!event) return { ok: false, error: "Event not found." };
      if (event.status === "locked") return { ok: false, error: "This invitation is locked.", code: "locked" };

      const parsed = parseResponseInput(input);
      if (!parsed.ok) return parsed;
      const offeredSlots = new Set(generateSlots(event).map((slot) => slot.startAt));
      if (parsed.value.availableSlotStarts.some((slot) => !offeredSlots.has(slot))) {
        return { ok: false, error: "Choose availability offered by this event." };
      }

      const resolved = await responseIdentity(event, identity);
      if (!resolved) {
        return {
          ok: false,
          error: identity.invitationToken ? "Invitation not found." : "Guest identity is required.",
        };
      }

      const beforeSnapshot = await dependencies.repository.getResponseSnapshot(event.id);
      if (!beforeSnapshot) return { ok: false, error: "Event not found." };
      const beforeSummary = summarizeEvent(event, beforeSnapshot.responses);
      const existing = beforeSnapshot.responses.find(
        (response) => response.guestIdentityHash === resolved.guestIdentityHash,
      );
      const updatedAt = now();
      const response = await dependencies.repository.upsertResponseIfCollecting({
        id: existing?.id ?? newId(),
        eventId: event.id,
        guestIdentityHash: resolved.guestIdentityHash,
        ...parsed.value,
        createdAt: existing?.createdAt ?? updatedAt,
        updatedAt,
      });
      if (!response) return { ok: false, error: "This invitation is locked.", code: "locked" };
      const afterSnapshot = await dependencies.repository.getResponseSnapshot(event.id);
      if (!afterSnapshot) return { ok: false, error: "Event not found." };
      const afterSummary = summarizeEvent(event, afterSnapshot.responses);

      await capture("invite_response_saved", event.id, { response_count: afterSummary.responseCount });
      if (!beforeSummary.quorumReached && afterSummary.quorumReached) {
        await capture("invite_quorum_reached", event.id, {
          response_count: afterSummary.responseCount,
          quorum: event.quorum,
        });
      }

      return {
        ok: true,
        value: { response: guestResponse(response), summary: publicSummary(event, afterSummary) },
      };
    },

    async lockEvent(rawManagementToken: string, input: unknown): Promise<LockEventResult> {
      const event = await dependencies.repository.findEventByManagementHash(await hashSecret(rawManagementToken));
      if (!event) return { ok: false, error: "Event not found." };
      const parsed = parseLockInput(input);
      if (!parsed.ok) return parsed;
      const snapshot = await dependencies.repository.getResponseSnapshot(event.id);
      if (!snapshot) return { ok: false, error: "Event not found." };
      const decision = validateLock(event, snapshot.responses, parsed.value);
      if (!decision.ok) {
        return event.status === "locked" ? { ...decision, code: "locked" } : decision;
      }

      const locked = await dependencies.repository.lockEvent(
        event.id,
        decision.value.startAt,
        decision.value.endAt,
        now(),
        snapshot.revision,
      );
      if (!locked) {
        const current = await dependencies.repository.findEventByManagementHash(await hashSecret(rawManagementToken));
        if (current?.status === "locked") {
          return { ok: false, error: "This invitation is already locked.", code: "locked" };
        }
        return {
          ok: false,
          error: "Responses changed while locking. Review the latest responses and try again.",
          code: "conflict",
        };
      }
      const summary = summarizeEvent(locked, snapshot.responses);
      await capture("invite_locked", locked.id);
      return {
        ok: true,
        value: {
          event: managedEvent(locked),
          summary,
          recommendation: recommendWindow(locked, snapshot.responses),
        },
      };
    },

    async requestRecovery(input: unknown, origin: string): Promise<{ accepted: true }> {
      const parsed = parseRecoveryInput(input);
      if (!parsed) return { accepted: true };

      try {
        const event = await dependencies.repository.findEventBySlug(parsed.publicSlug);
        if (!event || event.hostEmail?.trim().toLowerCase() !== parsed.email) return { accepted: true };

        const rawManagementToken = createSecret();
        const rotated = await dependencies.repository.replaceManagementHash(
          event.id,
          parsed.email,
          await hashSecret(rawManagementToken),
          now(),
        );
        if (rotated) {
          await sendManagementLink(
            event,
            pathUrl(origin, `/manage/${encodeURIComponent(rawManagementToken)}`),
          );
        }
      } catch {
        diagnose("recovery.rotate", { classification: "repository_failure" });
      }
      return { accepted: true };
    },
  };
}

export type EventService = ReturnType<typeof createEventService>;
