"use client";

import { useState, type FormEvent } from "react";
import { EventGoLogo } from "../components/eventgo-logo";

export type RecoveryFetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

const SUCCESS_COPY = "If those details match an invitation, a fresh management link is on its way.";

function decodedSlug(value: string): string | null {
  try {
    const decoded = decodeURIComponent(value);
    return decoded && !decoded.includes("/") ? decoded : null;
  } catch {
    return null;
  }
}

function normalizedSlug(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    const match = url.pathname.match(/^\/e\/([^/]+)\/?$/);
    return match ? decodedSlug(match[1]) : null;
  } catch {
    const match = trimmed.match(/^(?:e\/)?([^/?#]+)\/?$/);
    return match ? decodedSlug(match[1]) : null;
  }
}

export default function RecoverPage({ fetcher = fetch }: { fetcher?: RecoveryFetcher }) {
  const [invitation, setInvitation] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [accepted, setAccepted] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setAccepted(false);
    const publicSlug = normalizedSlug(invitation);
    if (!publicSlug) {
      setError("Enter a guest invitation URL or slug.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Enter a valid recovery email.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await fetcher("/api/recovery", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ publicSlug, email }),
      });
    } catch {
      // Recovery never discloses a match or transport outcome in app copy.
    } finally {
      setSubmitting(false);
      setAccepted(true);
    }
  }

  return (
    <main className="guest-shell">
      <header className="site-header">
        <EventGoLogo />
        <p>Private link recovery</p>
      </header>
      <form className="rsvp-form" onSubmit={submit} noValidate>
        <div className="form-intro">
          <p className="eyebrow">Host recovery</p>
          <h1>Request a fresh management link</h1>
          <p>Use the guest invitation and the recovery email entered when the event was created.</p>
        </div>
        {error ? <p className="form-alert" role="alert">{error}</p> : null}
        {accepted ? <p role="status">{SUCCESS_COPY}</p> : null}
        <fieldset disabled={submitting}>
          <label>
            <span>Guest invitation URL or slug</span>
            <input value={invitation} onChange={(event) => setInvitation(event.target.value)} autoComplete="url" required />
          </label>
          <label>
            <span>Recovery email</span>
            <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required />
          </label>
        </fieldset>
        <button className="primary-button" type="submit" disabled={submitting}>
          {submitting ? "Sending request…" : "Send a fresh management link"}
        </button>
      </form>
    </main>
  );
}
