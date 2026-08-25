"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ConfirmedCard } from "../../components/confirmed-card";
import { Heatmap } from "../../components/heatmap";
import { approvedEventGoHandoffUrl } from "../../../src/integrations/eventgo/handoff";
import type { AvailabilitySlot } from "../../../src/features/events/availability";
import type { EventSummary } from "../../../src/features/events/summary";
import type { RecommendedWindow } from "../../../src/features/events/recommendation";
import type { EventStatus, PresentationStage, Rsvp } from "../../../src/features/events/contracts";

type ManagedDashboardEvent = {
  publicSlug: string;
  title: string;
  emoji: string;
  timezone: string;
  quorum: number;
  status: EventStatus;
  lockedStartAt: string | null;
  lockedEndAt: string | null;
};

type PrivateResponse = {
  displayName: string;
  rsvp: Rsvp;
  availableSlotStarts: string[];
};

export type ManagedDashboardPayload = {
  event: ManagedDashboardEvent;
  responses: PrivateResponse[];
  summary: EventSummary;
  recommendation: RecommendedWindow | null;
};

export type LockWindowOption = { startAt: string; endAt: string };
export type ManageDashboardFetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

type NamedInvitation = { suggestedName: string; invitationUrl: string };

type ManageDashboardProps = {
  initialPayload: ManagedDashboardPayload | null;
  slots: readonly AvailabilitySlot[];
  lockWindows: readonly LockWindowOption[];
  fetcher?: ManageDashboardFetcher;
  navigate?: (url: string) => void;
};

const BELOW_QUORUM_ERROR = "Confirm that you want to lock before quorum.";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function dashboardSummary(value: unknown): EventSummary | null {
  if (!isRecord(value) || !Array.isArray(value.slots)) return null;
  const stages: PresentationStage[] = ["spark", "gathering", "ready", "confirmed"];
  if (
    typeof value.responseCount !== "number"
    || typeof value.inCount !== "number"
    || typeof value.maybeCount !== "number"
    || typeof value.outCount !== "number"
    || typeof value.quorumReached !== "boolean"
    || !stages.includes(value.presentationStage as PresentationStage)
    || value.slots.some((slot) => !isRecord(slot)
      || typeof slot.startAt !== "string"
      || typeof slot.inCount !== "number"
      || typeof slot.maybeCount !== "number"
      || typeof slot.availableCount !== "number")
  ) return null;
  return {
    responseCount: value.responseCount,
    inCount: value.inCount,
    maybeCount: value.maybeCount,
    outCount: value.outCount,
    quorumReached: value.quorumReached,
    presentationStage: value.presentationStage as PresentationStage,
    slots: value.slots.map((slot) => {
      const source = slot as Record<string, unknown>;
      return {
        startAt: source.startAt as string,
        inCount: source.inCount as number,
        maybeCount: source.maybeCount as number,
        availableCount: source.availableCount as number,
      };
    }),
  };
}

function dashboardRecommendation(value: unknown): RecommendedWindow | null | undefined {
  if (value === null) return null;
  return isRecord(value)
    && typeof value.startAt === "string"
    && typeof value.endAt === "string"
    && typeof value.inCount === "number"
    && typeof value.maybeCount === "number"
    ? {
      startAt: value.startAt,
      endAt: value.endAt,
      inCount: value.inCount,
      maybeCount: value.maybeCount,
    }
    : undefined;
}

function privateManageEndpoint(): string {
  const pathname = window.location.pathname.replace(/\/+$/, "");
  if (!/^\/manage\/[^/]+$/.test(pathname)) throw new Error("Invalid private management route.");
  return `/api${pathname}`;
}

function navigateTo(url: string): void {
  window.location.assign(url);
}

function managedPayload(value: unknown): ManagedDashboardPayload | null {
  if (!isRecord(value) || !isRecord(value.event) || !isRecord(value.summary) || !Array.isArray(value.responses)) return null;
  const event = value.event;
  const summary = dashboardSummary(value.summary);
  const recommendation = dashboardRecommendation(value.recommendation);
  if (
    typeof event.publicSlug !== "string"
    || typeof event.title !== "string"
    || typeof event.emoji !== "string"
    || typeof event.timezone !== "string"
    || typeof event.quorum !== "number"
    || (event.status !== "collecting" && event.status !== "locked")
    || (event.lockedStartAt !== null && typeof event.lockedStartAt !== "string")
    || (event.lockedEndAt !== null && typeof event.lockedEndAt !== "string")
    || !summary
    || recommendation === undefined
  ) return null;

  const responses = value.responses.flatMap((response): PrivateResponse[] => {
    if (!isRecord(response)
      || typeof response.displayName !== "string"
      || (response.rsvp !== "in" && response.rsvp !== "maybe" && response.rsvp !== "out")
      || !Array.isArray(response.availableSlotStarts)
      || response.availableSlotStarts.some((start) => typeof start !== "string")) return [];
    return [{
      displayName: response.displayName,
      rsvp: response.rsvp,
      availableSlotStarts: [...response.availableSlotStarts] as string[],
    }];
  });
  if (responses.length !== value.responses.length) return null;

  return {
    event: {
      publicSlug: event.publicSlug,
      title: event.title,
      emoji: event.emoji,
      timezone: event.timezone,
      quorum: event.quorum,
      status: event.status,
      lockedStartAt: event.lockedStartAt as string | null,
      lockedEndAt: event.lockedEndAt as string | null,
    },
    responses,
    summary,
    recommendation,
  };
}

function errorMessage(value: unknown, fallback: string): string {
  return isRecord(value) && typeof value.error === "string" ? value.error : fallback;
}

function formatInstant(instant: string, timezone: string): string {
  return new Intl.DateTimeFormat(undefined, {
    timeZone: timezone,
    weekday: "long",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(instant));
}

function formatWindow(window: LockWindowOption, timezone: string): string {
  return `${formatInstant(window.startAt, timezone)} – ${new Intl.DateTimeFormat(undefined, {
    timeZone: timezone,
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(window.endAt))}`;
}

function slotName(startAt: string, slots: readonly AvailabilitySlot[]): string {
  const slot = slots.find((candidate) => candidate.startAt === startAt);
  if (!slot) return formatInstant(startAt, "UTC");
  const [year, month, day] = slot.localDate.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, {
    timeZone: "UTC",
    weekday: "long",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(Date.UTC(year, month - 1, day, slot.localHour)));
}

function rsvpLabel(rsvp: Rsvp): string {
  return rsvp === "in" ? "In" : rsvp === "maybe" ? "Maybe" : "Out";
}

function lockedEvent(value: unknown): ManagedDashboardEvent | null {
  if (!isRecord(value) || !isRecord(value.event) || value.event.status !== "locked") return null;
  const event = value.event;
  return typeof event.publicSlug === "string"
    && typeof event.title === "string"
    && typeof event.emoji === "string"
    && typeof event.timezone === "string"
    && typeof event.quorum === "number"
    && typeof event.lockedStartAt === "string"
    && typeof event.lockedEndAt === "string"
    ? event as ManagedDashboardEvent
    : null;
}

function invitationResults(value: unknown): NamedInvitation[] | null {
  if (!isRecord(value) || !Array.isArray(value.invitations)) return null;
  const invitations = value.invitations.flatMap((invitation): NamedInvitation[] => {
    if (!isRecord(invitation)
      || typeof invitation.suggestedName !== "string"
      || typeof invitation.invitationUrl !== "string") return [];
    return [{ suggestedName: invitation.suggestedName, invitationUrl: invitation.invitationUrl }];
  });
  return invitations.length === value.invitations.length ? invitations : null;
}

type NamedLinkResultsProps = {
  eventSlug: string;
  invitations: readonly NamedInvitation[];
  copyStatus: string | null;
  onCopy(invitation: NamedInvitation): Promise<void>;
};

function NamedLinkResults({ eventSlug, invitations, copyStatus, onCopy }: NamedLinkResultsProps) {
  if (invitations.length === 0) return null;
  const downloadText = invitations.map((invitation) => `${invitation.suggestedName}\t${invitation.invitationUrl}`).join("\n");
  const downloadHref = `data:text/plain;charset=utf-8,${encodeURIComponent(downloadText)}`;
  return (
    <div className="named-link-results" aria-labelledby="named-links-heading">
      <h3 id="named-links-heading">One-time named links</h3>
      <p className="private-warning">Copy or download these links now. They stay here only until you navigate away and cannot be recovered.</p>
      <ul>
        {invitations.map((invitation) => (
          <li key={invitation.invitationUrl}>
            <label className="link-field"><span>{invitation.suggestedName}</span><input readOnly value={invitation.invitationUrl} /></label>
            <button className="secondary-button" type="button" onClick={() => void onCopy(invitation)}>Copy {invitation.suggestedName}’s link</button>
          </li>
        ))}
      </ul>
      <a className="secondary-link" href={downloadHref} download={`${eventSlug}-named-links.txt`}>Download named links</a>
      {copyStatus ? <p role="status">{copyStatus}</p> : null}
    </div>
  );
}

export function ManageDashboard({
  initialPayload,
  slots,
  lockWindows,
  fetcher = fetch,
  navigate = navigateTo,
}: ManageDashboardProps) {
  const [payload, setPayload] = useState(initialPayload);
  const [selectedStartAt, setSelectedStartAt] = useState(
    initialPayload?.recommendation?.startAt ?? lockWindows[0]?.startAt ?? "",
  );
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"lock" | "invitations" | null>(null);
  const [confirmBelowQuorum, setConfirmBelowQuorum] = useState(false);
  const [invitationNames, setInvitationNames] = useState("");
  const [invitations, setInvitations] = useState<NamedInvitation[]>([]);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const confirmButtonRef = useRef<HTMLButtonElement>(null);
  const confirmDialogRef = useRef<HTMLDialogElement>(null);
  const refreshSequenceRef = useRef(0);
  const refreshControllerRef = useRef<AbortController | null>(null);
  const selectedWindow = lockWindows.find((window) => window.startAt === selectedStartAt) ?? null;

  const invalidateRefresh = useCallback(() => {
    refreshSequenceRef.current += 1;
    refreshControllerRef.current?.abort();
    refreshControllerRef.current = null;
  }, []);

  const refresh = useCallback(async () => {
    const sequence = refreshSequenceRef.current + 1;
    refreshSequenceRef.current = sequence;
    refreshControllerRef.current?.abort();
    const controller = new AbortController();
    refreshControllerRef.current = controller;
    try {
      const response = await fetcher(privateManageEndpoint(), { cache: "no-store", signal: controller.signal });
      const body: unknown = await response.json().catch(() => null);
      const next = response.ok ? managedPayload(body) : null;
      if (!next) throw new Error("refresh failed");
      if (controller.signal.aborted || sequence !== refreshSequenceRef.current) return;
      setPayload((current) => current?.event.status === "locked" && next.event.status === "collecting"
        ? current
        : next);
      setRefreshError(null);
    } catch {
      if (controller.signal.aborted || sequence !== refreshSequenceRef.current) return;
      setRefreshError("We couldn’t refresh the private responses. Your last update is still shown.");
    } finally {
      if (refreshControllerRef.current === controller) refreshControllerRef.current = null;
    }
  }, [fetcher]);

  useEffect(() => () => invalidateRefresh(), [invalidateRefresh]);

  useEffect(() => {
    if (payload?.event.status !== "collecting") return;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;
    const schedule = () => {
      if (timeout) clearTimeout(timeout);
      if (disposed || document.visibilityState !== "visible") return;
      timeout = setTimeout(async () => {
        await refresh();
        if (!disposed) schedule();
      }, 15_000);
    };
    const handleVisibility = () => schedule();
    document.addEventListener("visibilitychange", handleVisibility);
    schedule();
    return () => {
      disposed = true;
      if (timeout) clearTimeout(timeout);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [payload?.event.status, refresh]);

  useEffect(() => {
    if (!confirmBelowQuorum) return;
    const dialog = confirmDialogRef.current;
    if (dialog && !dialog.open) {
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    }
    confirmButtonRef.current?.focus();
  }, [confirmBelowQuorum]);

  function applyLockedState(value: unknown): boolean {
    const event = lockedEvent(value);
    if (!event) return false;
    invalidateRefresh();
    const nextSummary = isRecord(value) ? dashboardSummary(value.summary) : null;
    const nextRecommendation = isRecord(value) ? dashboardRecommendation(value.recommendation) : undefined;
    setPayload((current) => current ? {
      ...current,
      event,
      summary: nextSummary ?? { ...current.summary, presentationStage: "confirmed" },
      recommendation: nextRecommendation === undefined ? current.recommendation : nextRecommendation,
    } : current);
    setConfirmBelowQuorum(false);
    return true;
  }

  async function submitLock(confirmed: boolean): Promise<void> {
    if (!selectedWindow || busy || payload?.event.status !== "collecting") return;
    setBusy("lock");
    setActionError(null);
    try {
      const response = await fetcher(`${privateManageEndpoint()}/lock`, {
        method: "POST",
        cache: "no-store",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          startAt: selectedWindow.startAt,
          endAt: selectedWindow.endAt,
          confirmBelowQuorum: confirmed,
        }),
      });
      const body: unknown = await response.json().catch(() => null);
      if (response.ok && applyLockedState(body)) return;
      const message = errorMessage(body, "We couldn’t lock this time. Try again.");
      if (message === BELOW_QUORUM_ERROR && !confirmed) {
        setConfirmBelowQuorum(true);
        return;
      }
      if (response.status === 409 && applyLockedState(body)) return;
      if (response.status === 409) await refresh();
      setActionError(message);
    } catch {
      setActionError("We couldn’t lock this time. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function createNamedInvitations(): Promise<void> {
    if (busy || payload?.event.status !== "collecting") return;
    const names = invitationNames.split(/\r?\n|,/).map((name) => name.trim()).filter(Boolean);
    if (names.length === 0) {
      setActionError("Enter at least one guest name.");
      return;
    }
    setBusy("invitations");
    setActionError(null);
    try {
      const response = await fetcher(`${privateManageEndpoint()}/invitations`, {
        method: "POST",
        cache: "no-store",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ names }),
      });
      const body: unknown = await response.json().catch(() => null);
      const results = response.ok ? invitationResults(body) : null;
      if (results) {
        setInvitations((current) => [...current, ...results]);
        setInvitationNames("");
        return;
      }
      if (response.status === 409 && applyLockedState(body)) return;
      setActionError(errorMessage(body, "We couldn’t create named links. Try again."));
    } catch {
      setActionError("We couldn’t create named links. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function copyInvitation(invitation: NamedInvitation): Promise<void> {
    try {
      await navigator.clipboard.writeText(invitation.invitationUrl);
      setCopyStatus(`${invitation.suggestedName}’s link copied.`);
    } catch {
      setCopyStatus("Copy failed. Select and copy the link manually.");
    }
  }

  async function handoffToEventGo(): Promise<void> {
    const response = await fetcher(`${privateManageEndpoint()}/handoff`, {
      method: "POST",
      cache: "no-store",
    });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok || !isRecord(body) || typeof body.url !== "string") {
      throw new Error("handoff failed");
    }
    const url = approvedEventGoHandoffUrl(body.url);
    navigate(url.toString());
  }

  if (!payload) {
    return (
      <section className="manage-card" aria-labelledby="private-dashboard-heading">
        <p className="eyebrow">Private host dashboard</p>
        <h1 id="private-dashboard-heading">We couldn’t load this invitation.</h1>
        <p role="alert">The private dashboard is temporarily unavailable. Reload to try again.</p>
        <button className="secondary-button" type="button" onClick={() => window.location.reload()}>Retry private dashboard</button>
      </section>
    );
  }

  const { event, responses, summary, recommendation } = payload;
  const counts = Object.fromEntries(summary.slots.map((slot) => [slot.startAt, slot.availableCount]));
  const shareUrl = `/e/${encodeURIComponent(event.publicSlug)}`;

  if (event.status === "locked" && event.lockedStartAt && event.lockedEndAt) {
    return (
      <div className="manage-dashboard">
        <ConfirmedCard
          event={{
            title: event.title,
            emoji: event.emoji,
            timezone: event.timezone,
            lockedStartAt: event.lockedStartAt,
            lockedEndAt: event.lockedEndAt,
          }}
          inCount={summary.inCount}
          onHandoff={handoffToEventGo}
        />
        {invitations.length > 0 ? (
          <section className="manage-panel" aria-label="Saved named links">
            <NamedLinkResults eventSlug={event.publicSlug} invitations={invitations} copyStatus={copyStatus} onCopy={copyInvitation} />
          </section>
        ) : null}
      </div>
    );
  }

  return (
    <div className="manage-dashboard">
      <section className="manage-hero" aria-labelledby="manage-heading">
        <p className="eyebrow">Private host dashboard</p>
        <h1 id="manage-heading"><span aria-hidden="true">{event.emoji}</span> {event.title}</h1>
        <p className="private-notice">Individual answers are visible only through this private host link.</p>
        <div className="progress-card">
          <p><strong>{summary.responseCount}</strong> total responses</p>
          <label htmlFor="quorum-progress">{summary.inCount} of {event.quorum} In responses toward quorum</label>
          <progress id="quorum-progress" max={event.quorum} value={Math.min(summary.inCount, event.quorum)} />
        </div>
        <div className="dashboard-actions">
          <button className="secondary-button" type="button" onClick={() => void refresh()}>Refresh responses</button>
        </div>
        {refreshError ? (
          <div className="refresh-alert" role="alert">
            <p>{refreshError}</p>
            <button className="secondary-button" type="button" onClick={() => void refresh()}>Retry refresh</button>
          </div>
        ) : null}
      </section>

      <Heatmap slots={slots} counts={counts} responseCount={summary.responseCount} recommendation={recommendation} />

      <section className="manage-panel" aria-labelledby="lock-heading">
        <p className="eyebrow">Choose the final time</p>
        <h2 id="lock-heading">Lock the plan</h2>
        {recommendation ? (
          <p><strong>Best overlap:</strong> {formatWindow(recommendation, event.timezone)} · {recommendation.inCount} In{recommendation.maybeCount > 0 ? ` + ${recommendation.maybeCount} Maybe` : ""}</p>
        ) : <p>No lockable overlap is available yet.</p>}
        {lockWindows.length > 0 ? (
          <label className="window-select">
            <span>Window to lock</span>
            <select value={selectedStartAt} onChange={(input) => setSelectedStartAt(input.target.value)}>
              {lockWindows.map((window) => <option value={window.startAt} key={window.startAt}>{formatWindow(window, event.timezone)}</option>)}
            </select>
          </label>
        ) : null}
        <p className="irreversible-warning">Locking is final. Responses become read-only and this time cannot be changed.</p>
        {actionError ? <p className="form-alert" role="alert">{actionError}</p> : null}
        <button className="primary-button" type="button" disabled={!selectedWindow || busy !== null} onClick={() => void submitLock(false)}>
          {busy === "lock" ? "Locking…" : "Lock this time"}
        </button>
      </section>

      <section className="manage-panel" aria-labelledby="responses-heading">
        <p className="eyebrow">Host only</p>
        <h2 id="responses-heading">Private responses</h2>
        {responses.length === 0 ? <p className="empty-state">No private responses yet</p> : (
          <div className="response-table-wrap">
            <table className="response-table">
              <caption className="sr-only">Individual private guest responses</caption>
              <thead><tr><th scope="col">Guest</th><th scope="col">RSVP</th><th scope="col">Available times</th></tr></thead>
              <tbody>
                {responses.map((response, index) => (
                  <tr key={`${response.displayName}-${index}`}>
                    <th scope="row">{response.displayName}</th>
                    <td><span className="rsvp-badge" data-rsvp={response.rsvp}>{rsvpLabel(response.rsvp)}</span></td>
                    <td>{response.availableSlotStarts.length > 0
                      ? response.availableSlotStarts.map((start) => slotName(start, slots)).join(", ")
                      : "No times selected"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="manage-panel" aria-labelledby="share-heading">
        <p className="eyebrow">Invite guests</p>
        <h2 id="share-heading">Share this invitation</h2>
        <label className="link-field"><span>Guest invitation link</span><input readOnly value={shareUrl} /></label>
        <form onSubmit={(event) => { event.preventDefault(); void createNamedInvitations(); }}>
          <label className="named-link-field">
            <span>Guest names</span>
            <textarea value={invitationNames} onChange={(input) => setInvitationNames(input.target.value)} placeholder="One name per line" />
          </label>
          <button className="secondary-button" type="submit" disabled={busy !== null}>{busy === "invitations" ? "Creating…" : "Create named links"}</button>
        </form>
        <NamedLinkResults eventSlug={event.publicSlug} invitations={invitations} copyStatus={copyStatus} onCopy={copyInvitation} />
      </section>

      {confirmBelowQuorum ? (
        <dialog ref={confirmDialogRef} className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="confirm-heading" aria-describedby="confirm-description" onCancel={() => setConfirmBelowQuorum(false)}>
          <h2 id="confirm-heading">Lock before quorum?</h2>
          <p id="confirm-description">Not enough In guests can make this window yet. Locking is final and responses will become read-only.</p>
          <div className="dialog-actions">
            <button className="secondary-button" type="button" onClick={() => setConfirmBelowQuorum(false)}>Keep collecting</button>
            <button ref={confirmButtonRef} className="primary-button" type="button" disabled={busy !== null} onClick={() => void submitLock(true)}>Lock anyway</button>
          </div>
        </dialog>
      ) : null}
    </div>
  );
}
