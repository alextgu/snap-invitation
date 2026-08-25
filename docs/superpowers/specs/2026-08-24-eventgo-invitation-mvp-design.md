# EventGo Invitation MVP — Design Specification

Date: 2026-08-24
Status: Approved for implementation planning

## 1. Product decision

Build a standalone, link-first EventGo invitation product in this repository.
It turns a tentative small-group plan into a private group decision:

1. A host creates an invitation without an account.
2. Guests privately indicate interest and availability.
3. The host sees overlap and locks the final time.
4. The locked plan can be carried into EventGo for publishing, deposits, or
   paid tickets.

The invitation and coordination loop stays free. EventGo earns money when a
locked plan becomes a paid EventGo event, using EventGo's existing checkout and
platform-fee model. The MVP must be useful even when the host does not convert.

This specification supersedes the Vercel KV suggestion in
`docs/brainstorm-directions.md`. The approved implementation uses a
Cloudflare-compatible application with D1 and Drizzle so it can reuse the
proven coordination patterns from `ignition-hacks` and align with EventGo's
infrastructure.

## 2. Product principles

- **Private by default.** Individual answers are visible to the host, not to
  other guests.
- **Five-second guest action.** Opening, understanding, and responding must be
  possible on a phone without an account.
- **Quiet decline.** Guests never see who selected `Out`; peer-facing progress
  does not distinguish a decline from an unanswered invitation.
- **One link creates a loop.** Every shared EventGo card brings potential new
  hosts into the product.
- **Free until value becomes transactional.** Coordination has no paywall.
- **Company-shaped MVP.** Durable storage, analytics, abuse controls, privacy,
  and a future ownership path are part of the foundation.
- **Growth without spectacle.** The event may gain lightweight visual warmth as
  responses arrive, but photo uploads and the photo cloud are deferred.

## 3. Users and permissions

### Host

The host creates an event and receives an unguessable management URL. No
EventGo account is required. The management URL authorizes access to individual
responses, invitation creation, the recommendation, and locking.

The host may optionally provide an email address. When present, the system sends
the management URL after creation and can rotate and resend the management token
through a rate-limited recovery flow. Recovery responses never reveal whether
an email address exists.

### Guest

A guest enters through either:

- the generic event URL, with a persistent anonymous browser identity; or
- a named invitation URL, whose token supplies a stable identity across
  browsers and may prefill a suggested name.

Guests can read public event details, submit one response, and edit that
response until the event is locked. Guests cannot see individual responses or
the management token.

### EventGo organizer

There is no separate organizer role inside this MVP. After lock-in, the host can
open a prefilled EventGo event-builder handoff. EventGo authentication and paid
ticket setup happen in the main EventGo product.

## 4. MVP user flow

### 4.1 Create

The host enters:

- title;
- emoji or EventGo-provided visual treatment;
- optional short description;
- optional location;
- IANA timezone;
- one to seven candidate local dates;
- a daily earliest and latest time;
- expected event duration in whole hours, from one to four;
- quorum: the desired number of `In` responses, from two to fifty;
- optional recovery email, with explicit consent to receive the management
  link.

Availability uses one-hour cells. The daily time range must contain at least the
selected duration. The earliest hour is inclusive and the latest hour is
exclusive. Candidate slot instants are generated from the event's IANA
timezone, including daylight-saving transitions. Event creation returns:

- public guest URL;
- private management URL;
- optional named invitation URLs created later by the host.

The success screen clearly instructs the host to save the management link.

### 4.2 Respond

The guest page shows the EventGo-branded invitation card and two compact inputs:

1. Overall response: `In`, `Maybe`, or `Out`.
2. Availability grid over the host's candidate dates and one-hour cells.

`In` and `Maybe` require at least one selected cell. `Out` may be submitted
without availability. Touch and pointer dragging paint or erase cells. Keyboard
operation remains available through individual checkboxes.

After submission, the guest sees only:

- confirmation that their answer was saved;
- the total number of responses;
- whether the event has reached quorum;
- an edit action while the event remains open.

The screen never reveals names or the distribution of `In`, `Maybe`, and `Out`.

### 4.3 Review

The host dashboard shows:

- response count and quorum target;
- quorum progress based only on `In` responses;
- individual names, RSVP states, and availability;
- an aggregate heatmap;
- the recommended contiguous window;
- generic sharing URL and one-time named-link creation;
- lock action.

The recommendation evaluates every contiguous window matching the configured
duration. It ranks windows by:

1. number of available `In` guests;
2. number of available `Maybe` guests;
3. earliest candidate date and start time.

This ordering is deterministic. The host may select any valid contiguous
window, including one other than the recommendation.

### 4.4 Lock

The host may lock after at least one `In` guest is available in the selected
window. Quorum is a readiness signal, not a hard authorization rule; below-quorum
locking requires an explicit confirmation in the UI.

Locking records the selected start and end instants and changes the event to
`locked`. Locking is final in the MVP:

- guest responses become read-only;
- guest and host views show the confirmed EventGo card;
- the host sees the EventGo conversion action;
- no unlock or reschedule workflow is provided.

### 4.5 Convert to EventGo

The locked host view presents:

> **Make it official with EventGo**
>
> Add tickets, collect deposits, and publish your event.

The CTA opens the configured EventGo event builder with non-sensitive prefilled
values: title, description, location, timezone, locked start/end, and expected
attendance, where expected attendance is the number of `In` responses at lock
time. It includes campaign/source parameters for attribution. It never
includes guest names, answers, invitation tokens, or the management token.

The standalone MVP does not implement checkout. Free EventGo events remain
free. Paid tickets, deposits, and add-ons use the main EventGo transaction flow
and its platform fee. A future signed claim exchange may replace the initial
prefilled handoff without changing the invitation domain model.

## 5. Event lifecycle

Events have two persisted states:

- `collecting` — responses can be created and edited;
- `locked` — a final window exists and responses are immutable.

The UI derives presentation stages without storing provider-specific state:

- `spark` — created with no responses;
- `gathering` — at least one response but quorum not reached;
- `ready` — quorum reached while still collecting;
- `confirmed` — locked.

These stages leave a stable extension point for the deferred photo cloud. No
World Labs fields, generated-world state, or polling are retained.

## 6. Data model

### Event

- `id`
- `publicSlug`
- `managementTokenHash`
- `title`
- `emoji`
- `description` nullable
- `location` nullable
- `timezone`
- `candidateDatesJson`
- `dailyStartHour`
- `dailyEndHour`
- `durationHours`
- `quorum`
- `status`: `collecting | locked`
- `lockedStartAt` nullable
- `lockedEndAt` nullable
- `hostEmail` nullable
- `eventgoEventId` nullable
- `convertedAt` nullable
- `createdAt`
- `updatedAt`

### Response

- `id`
- `eventId`
- `guestIdentityHash`
- `displayName`
- `rsvp`: `in | maybe | out`
- `availableSlotStartsJson`
- `createdAt`
- `updatedAt`

The database enforces uniqueness for `(eventId, guestIdentityHash)`.

### Invitation

- `id`
- `eventId`
- `tokenHash`
- `guestIdentityHash`
- `suggestedName`
- `createdAt`

Raw management and invitation tokens are shown or sent only when created. The
database stores hashes. Named invitation URLs are therefore one-time outputs;
the host can create replacements but cannot recover an old raw token from the
database.

## 7. Application architecture

The repository becomes one TypeScript application:

- React UI with a Next-compatible App Router running through the same
  Cloudflare/vinext foundation proven in `ignition-hacks`;
- server-rendered public metadata and pages;
- route handlers for JSON APIs;
- D1 persistence through Drizzle ORM;
- domain logic isolated under `src/features`;
- external integrations isolated behind small interfaces;
- PostHog for product analytics;
- a Resend adapter for optional management-link delivery and recovery, matching
  EventGo's current growth-email provider. Local development and tests use a
  deterministic null/capture adapter. Live delivery requires
  `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, and a verified
  `EVENTGO_INVITES_FROM_EMAIL`.

The app is independently deployable and has no runtime import from the EventGo
monorepo. The implementation copies the smallest approved EventGo logo assets
and defines local semantic brand tokens. Asset provenance is documented beside
the copied files.

### Reused patterns from Ignition

Port and adapt:

- D1/Drizzle initialization and repository pattern;
- event service dependency injection;
- public slug and secret-token generation;
- anonymous guest cookie/header resolution;
- idempotent response upsert;
- public guest and private management route separation;
- validation/result contracts;
- deterministic domain and HTTP tests.

Rewrite for this product:

- event and response contracts;
- validation rules;
- availability aggregation and recommendation;
- all application pages and styling;
- event lifecycle and lock semantics;
- analytics events;
- email recovery boundary.

Do not port:

- World Labs, world state, canvases, or prompt mapping;
- ElevenLabs, Twilio, booking calls, transcripts, or webhooks;
- Base44 adapters and cross-origin handoff infrastructure;
- ChatGPT authentication;
- price-comfort voting;
- pipeline/demo routes and hackathon documentation.

## 8. Routes and API contracts

### Pages

- `/` — EventGo introduction and host create form.
- `/e/{publicSlug}` — guest invitation, response, or confirmed card.
- `/manage/{managementToken}` — private host dashboard.
- `/recover` — generic management-link recovery request.

### APIs

- `POST /api/events` — create event and optionally send management email.
- `GET /api/events/{publicSlug}` — public event and aggregate-safe state.
- `GET /api/events/{publicSlug}/rsvp` — read this guest's response.
- `PUT /api/events/{publicSlug}/rsvp` — create or edit this guest's response.
- `GET /api/manage/{managementToken}` — private event, responses, and summary.
- `POST /api/manage/{managementToken}/invitations` — create named links.
- `POST /api/manage/{managementToken}/lock` — validate and lock a window.
- `POST /api/recovery` — rotate and email a management token when matched.

All JSON errors use a stable `{ "error": string }` envelope. Mutation routes
return the current persisted resource so the client can render server truth.

## 9. Security, privacy, and abuse controls

- Management and invitation tokens use cryptographically secure randomness and
  are hashed before persistence.
- Tokens and guest identifiers never enter analytics, logs, or EventGo handoff
  parameters.
- Guest cookies are HTTP-only, `SameSite=Lax`, secure in production, and scoped
  to the application.
- Management and recovery responses use `Cache-Control: no-store`.
- Event creation, RSVP mutation, named-link creation, lock, and recovery are
  rate-limited by route and coarse client identifier at the Cloudflare edge.
- Recovery always returns the same accepted response and rotates the management
  token only after a successful email match.
- The UI states that individual responses are private to the host.
- The application does not collect payment information or guest contact data.
- The MVP retention policy makes locked events eligible for deletion 90 days
  after `lockedEndAt`. Collecting events become eligible after 90 days without
  an update. Operational deletion runs as a scheduled maintenance job rather
  than a user-facing feature.

## 10. Visual system and accessibility

The product uses EventGo's established direction:

- light cream default surface;
- EventGo green as the single hero accent;
- one restrained warm accent;
- one card radius, one shadow depth, and one badge system;
- celebratory event imagery with calm surrounding controls;
- plain language for non-technical organizers.

This is a focused consumer flow, not a miniature admin dashboard. The mobile
experience is primary; desktop uses a centered responsive layout rather than
the prototype's simulated phone frame.

Accessibility requirements:

- complete keyboard operation for the availability grid;
- visible focus states and labeled controls;
- WCAG AA text and control contrast;
- status changes announced through appropriate live regions;
- no meaning conveyed by heatmap color alone;
- reduced-motion behavior for all growth and confirmation animation.

## 11. Analytics and business measurement

PostHog records intent and funnel events without secret or personal values:

- `invite_create_started`
- `invite_created`
- `invite_share_clicked`
- `invite_response_started`
- `invite_response_saved`
- `invite_quorum_reached`
- `invite_locked`
- `eventgo_handoff_viewed`
- `eventgo_handoff_clicked`

The primary product metric is the percentage of created invitations that reach
lock-in. Company metrics are:

- share-to-first-response conversion;
- response completion rate;
- median time to quorum;
- lock-in rate;
- locked invitation to EventGo handoff click rate;
- handoff to EventGo event creation rate;
- paid-ticket setup rate, GMV, and platform-fee revenue in EventGo.

Transaction outcomes remain server-side EventGo facts; the invitation app does
not infer revenue from a click.

## 12. Error handling

- Invalid public, invitation, or management tokens render a neutral not-found
  response without revealing which part was invalid.
- A failed save preserves the guest's local selections and offers retry.
- Repeated response submissions update the same record.
- Attempts to edit a locked event return `409` and the confirmed state.
- Concurrent lock requests use an atomic conditional update from `collecting`
  to `locked`; the first valid update wins and subsequent requests return the
  existing locked event.
- Email failure never rolls back event creation. The host still receives the
  management URL on screen and sees a clear delivery warning.
- Analytics failure never blocks product actions.
- The host dashboard distinguishes no responses from load failure.

## 13. Verification strategy

### Domain tests

- input validation and timezone/date normalization;
- stable slot generation across daylight-saving boundaries;
- response upsert uniqueness;
- invitation identity precedence over browser identity;
- heatmap counts and deterministic recommendation ordering;
- quorum derivation;
- lock validation, immutability, and concurrent lock handling;
- token hashing and recovery rotation.

### HTTP tests

- public/private field redaction;
- create, read, edit, invitation, management, lock, and recovery routes;
- invalid and cross-event invitation rejection;
- locked response conflict;
- cookie security attributes;
- generic recovery responses and rate limits.

### UI tests

- create-to-share happy path;
- touch, pointer, and keyboard availability selection;
- quiet-decline privacy;
- host heatmap and alternate-window selection;
- below-quorum confirmation;
- confirmed card and EventGo handoff;
- mobile viewport, reduced motion, and accessibility smoke checks.

The release gate requires unit/API tests, lint, type checking, production build,
and a browser-level happy-path test using two independent guest identities.

## 14. Explicit non-goals

- Photo uploads, photo cloud, or event recap.
- World generation or 3D scenes.
- Venue discovery or autonomous booking.
- Native ticket checkout inside this repository.
- EventGo organizer accounts inside this repository.
- Calendar provider integrations; downloadable ICS may be a later small slice.
- Notifications or reminder campaigns beyond management-link email.
- Native iMessage, WhatsApp, Discord, Slack, or Telegram integrations.
- Recurring events, teams, CRM synchronization, or advanced analytics UI.
- Unlocking, rescheduling, cancellation, or deleting from the UI.
- Guest accounts or deliberate cross-device duplicate prevention for the
  generic link.

## 15. Acceptance criteria

The MVP is complete when:

1. A host can create an invitation without an account and receives distinct
   guest and management URLs.
2. Optional management-link email delivery does not block creation.
3. Multiple guests can privately submit `In`, `Maybe`, or `Out` plus
   availability.
4. Reopening from the same identity edits rather than duplicates a response.
5. Named invitation links preserve one identity across browsers.
6. Guests cannot inspect individual answers or quiet declines.
7. The host can see the heatmap, deterministic recommendation, and individual
   answers.
8. The host can choose a valid window and lock the event, including an explicit
   below-quorum confirmation path.
9. Locked events are immutable and show the confirmed EventGo card.
10. The EventGo handoff contains only non-sensitive event fields and attribution
    parameters.
11. EventGo visual tokens and approved assets are used consistently on mobile
    and desktop.
12. Security, analytics, test, build, and browser release gates pass.
