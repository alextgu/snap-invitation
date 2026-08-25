# EventGo Invitation

EventGo Invitation is the free planning layer before a paid event. A host creates a private invitation, guests share RSVP and hourly availability under separate browser identities, and the host reviews private answers and locks one final time.

This repository owns free invitation creation, private availability collection, organizer review, and the irreversible lock. The EventGo builder owns tickets, deposits, paid checkout, publishing, and the platform fee. Photo upload, photo cloud, and the growing-event experience are deferred and out of scope, as are reminders, calendars, and booking agents.

## Current EventGo handoff status

After lock, the private host view emits a strict canonical URL for `https://eventgo.ai/eventgo-event-builder` with only the approved event fields and attribution keys. The current EventGo application redirects that route to `/design` and does **not** consume the canonical prefill keys yet. The producer contract in this repository is complete; the EventGo consumer must be implemented later in its own `codex/...` branch and worktree. Do not represent prefill as working today.

## Architecture

- vinext/React App Router renders the host, guest, recovery, and private management views. Guest server rendering reads through the internal event service and D1 binding; it never derives a fetch origin from request headers.
- Route handlers expose the public and private HTTP contracts.
- Domain services enforce validation, identity precedence, privacy redaction, quorum, recommendation, and immutable lock behavior.
- Cloudflare D1 stores events, hashed capabilities, invitations, private responses, and rate-limit windows.
- The Worker preserves vinext HTTP `fetch` behavior and runs daily retention from its `scheduled` handler.
- Resend and PostHog use explicit adapters and remain disabled when their keys are absent.

The runtime requires Node.js `>=22.13.0` (see `package.json`).

## Local setup

```bash
cp .env.example .dev.vars
npm install
npm run dev
```

Open `http://127.0.0.1:3000`. vinext uses the `DB` binding from `wrangler.jsonc` and project-local `.wrangler/` state. The runtime initializes the bundled schema idempotently; no cloud account, Resend request, or PostHog request is needed for local development. Keep `EMAIL_PROVIDER=disabled` and both PostHog keys blank for null-adapter mode.

## Commands

```bash
npm run dev
npm run test
npm run lint
npm run typecheck
npm run build
npm run test:e2e
npm run db:generate
git diff --check
```

Playwright runs one mobile-first Chromium project against a real vinext server and its local D1 binding. It proves two isolated guest contexts, private host-only aggregation, lock/confirmation, keyboard completion, reduced motion, visible focus, and 390px overflow. Failure traces/screenshots are written to the operating-system temp directory, outside the repository.

## Routes

| Route | Audience | Purpose |
| --- | --- | --- |
| `/` | Host | Create a free private invitation. |
| `/e/:slug` | Guest | Read the invitation and save one private response per identity; locked events are read-only. |
| `/manage/:token` | Host only | Review aggregate and individual answers, create named links, lock, and see the EventGo CTA. |
| `/recover` | Host | Request a neutral management-link recovery response. |
| `/api/events` | Public mutation | Create an invitation and return the one-time guest/manage URLs. |
| `/api/events/:slug` | Public read | Return aggregate-only collecting data or the safe confirmed result. |
| `/api/events/:slug/rsvp` | Guest-private | Read or upsert only the resolved guest identity's response. |
| `/api/manage/:token` and subroutes | Host capability | Private dashboard, invitations, lock, and handoff. |
| `/api/recovery` | Public mutation | Rate-limited, non-enumerating recovery request. |

## D1 and production operations

Create the database, replace `replace-with-d1-database-id` in `wrangler.jsonc`, generate/apply migrations, configure secrets, and deploy only after the release gate. Daily retention runs at `08:00 UTC`: locked events are deleted at `lockedEndAt + 90 days`; collecting events at `updatedAt + 90 days`; D1 cascades their private invitations and responses.

The complete binding, migration, email/analytics, privacy, deployment, rollback, incident, and recovery procedure is in [docs/operations/eventgo-invitation-runbook.md](docs/operations/eventgo-invitation-runbook.md).
