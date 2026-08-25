# EventGo Invitation MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a production-shaped, EventGo-branded invitation MVP where an accountless host collects private availability, locks a time, and hands the confirmed plan into EventGo.

**Architecture:** Create one React/TypeScript vinext application deployed on Cloudflare with D1 persistence through Drizzle. Keep domain logic, persistence, HTTP handlers, and external adapters behind explicit interfaces; render a mobile-first create/guest/manage flow over those contracts. Reuse proven patterns from `ignition-hacks`, but rewrite the data model, recommendation logic, UI, and product integrations for EventGo.

**Tech Stack:** Node.js 22.13+, TypeScript 5.9, React 19.2, vinext 1.0 beta, Vite 8, Cloudflare Workers/D1, Drizzle ORM, plain CSS Modules, PostHog, Resend, Vitest/Testing Library, Node test runner, and Playwright.

**Spec:** `docs/superpowers/specs/2026-08-24-eventgo-invitation-mvp-design.md`

## Global Constraints

- Invitation creation, private RSVP, availability overlap, and lock-in remain free.
- Hosts and guests do not need EventGo accounts.
- Individual responses are visible only through the private management URL.
- One-hour availability cells; one to seven dates; one-to-four-hour event duration; quorum from two to fifty.
- Persist only `collecting` and `locked`; derive `spark`, `gathering`, `ready`, and `confirmed` presentation stages.
- Hash management, invitation, and guest identity secrets before persistence; never log or analyze raw values.
- A named invitation identity takes precedence over the anonymous browser identity.
- Locking is immutable and uses an atomic conditional update; below-quorum lock requires explicit confirmation.
- The EventGo handoff includes no guest or secret data and does not implement checkout in this repository.
- Photo uploads, photo cloud, World Labs, ElevenLabs, Base44, native chat integrations, reminders, recurring events, and calendar-provider APIs remain out of scope.
- Use EventGo semantic colors: cream `#f7f1e7`, bright green `#9fe870`, dark ink `#070807`, deep green `#0b3218`, and one warm accent `#f2a66f`.
- Copy only `eventgo-logo-new.svg`, `eventgo-logo-icon.svg`, and `brand/eventgo-social-default.png` from EventGo public assets; document their source in `public/brand/README.md`.
- Every task follows red-green-refactor, ends with its focused checks, and commits only its own files.

## Planned File Structure

```text
app/
  api/events/route.ts
  api/events/handler.ts
  api/events/[slug]/route.ts
  api/events/[slug]/rsvp/route.ts
  api/events/[slug]/rsvp/handler.ts
  api/manage/[token]/route.ts
  api/manage/[token]/handler.ts
  api/manage/[token]/invitations/route.ts
  api/manage/[token]/lock/route.ts
  api/recovery/route.ts
  e/[slug]/page.tsx
  e/[slug]/rsvp-form.tsx
  manage/[token]/page.tsx
  manage/[token]/manage-dashboard.tsx
  recover/page.tsx
  components/availability-grid.tsx
  components/confirmed-card.tsx
  components/event-card.tsx
  components/eventgo-logo.tsx
  components/heatmap.tsx
  components/share-button.tsx
  create-event-form.tsx
  globals.css
  layout.tsx
  page.tsx
db/
  index.ts
  initialize.ts
  schema.ts
drizzle/
src/features/events/
  availability.ts
  contracts.ts
  ids.ts
  recommendation.ts
  repository.ts
  service.ts
  summary.ts
  validation.ts
src/features/guests/identity.ts
src/features/http/rate-limit.ts
src/features/retention/service.ts
src/integrations/analytics/client.ts
src/integrations/analytics/server.ts
src/integrations/email/index.ts
src/integrations/email/resend.ts
src/integrations/email/types.ts
src/integrations/eventgo/handoff.ts
tests/domain/
tests/http/
tests/ui/
tests/e2e/
tests/helpers/
worker/index.ts
```

---

### Task 1: Application Foundation and EventGo Brand Shell

**Files:**
- Create: `package.json`
- Create: `package-lock.json`
- Create: `tsconfig.json`
- Create: `next-env.d.ts`
- Create: `next.config.ts`
- Create: `vite.config.ts`
- Create: `wrangler.jsonc`
- Create: `drizzle.config.ts`
- Create: `eslint.config.mjs`
- Create: `.gitignore`
- Create: `.env.example`
- Create: `worker/index.ts`
- Create: `app/layout.tsx`
- Create: `app/page.tsx`
- Create: `app/globals.css`
- Create: `app/components/eventgo-logo.tsx`
- Create: `public/brand/eventgo-logo-new.svg`
- Create: `public/brand/eventgo-logo-icon.svg`
- Create: `public/brand/eventgo-social-default.png`
- Create: `public/brand/README.md`
- Test: `tests/ui/brand-shell.test.tsx`

**Interfaces:**
- Consumes: EventGo assets at `/Users/agu/Desktop/eventgo/eventgo-ca/packages/eventgo-public-assets/public/`.
- Produces: a buildable vinext app, semantic CSS tokens, `EventGoLogo`, Worker bindings `DB`, `POSTHOG_KEY`, `POSTHOG_HOST`, `EMAIL_PROVIDER`, `RESEND_API_KEY`, `EVENTGO_INVITES_FROM_EMAIL`, and `EVENTGO_BUILDER_URL`.

- [ ] **Step 1: Write the failing brand-shell test**

```tsx
// tests/ui/brand-shell.test.tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import HomePage from "../../app/page";

describe("EventGo invitation shell", () => {
  test("introduces the free private planning loop", () => {
    render(<HomePage />);
    expect(screen.getByRole("img", { name: "EventGo" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /find the plan everyone can make/i })).toBeInTheDocument();
    expect(screen.getByText(/private answers/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the test and verify the project is not scaffolded**

Run: `npx vitest run tests/ui/brand-shell.test.tsx`

Expected: FAIL because `package.json`, Vitest, and `app/page.tsx` do not exist.

- [ ] **Step 3: Scaffold the pinned runtime and test dependencies**

Create `package.json` with these scripts and core versions copied from the proven Ignition app:

```json
{
  "name": "eventgo-invitation",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "engines": { "node": ">=22.13.0" },
  "scripts": {
    "dev": "vinext dev",
    "build": "vinext build",
    "start": "vinext start",
    "lint": "eslint . --ignore-pattern dist --ignore-pattern .next",
    "typecheck": "tsc --noEmit",
    "test:domain": "tsx --test tests/domain/*.test.ts",
    "test:http": "tsx --test tests/http/*.test.ts",
    "test:ui": "vitest run tests/ui",
    "test:e2e": "playwright test",
    "test": "npm run test:domain && npm run test:http && npm run test:ui",
    "db:generate": "drizzle-kit generate"
  },
  "dependencies": {
    "drizzle-orm": "0.45.2",
    "posthog-js": "^1.292.0",
    "react": "19.2.6",
    "react-dom": "19.2.6"
  },
  "devDependencies": {
    "@cloudflare/vite-plugin": "1.37.1",
    "@eslint/js": "9.39.4",
    "@next/eslint-plugin-next": "16.2.6",
    "@types/node": "22.19.19",
    "@types/react": "19.2.14",
    "@types/react-dom": "19.2.3",
    "@vitejs/plugin-react": "6.0.2",
    "@vitejs/plugin-rsc": "0.5.26",
    "drizzle-kit": "0.31.10",
    "eslint": "9.39.4",
    "eslint-plugin-jsx-a11y": "6.10.2",
    "eslint-plugin-react": "7.37.5",
    "eslint-plugin-react-hooks": "7.1.1",
    "globals": "16.4.0",
    "jsdom": "^26.0.0",
    "tsx": "^4.23.12",
    "typescript": "5.9.3",
    "typescript-eslint": "8.59.3",
    "vinext": "1.0.0-beta.2",
    "vite": "8.0.13",
    "vitest": "^3.0.0",
    "@testing-library/jest-dom": "^6.0.0",
    "@testing-library/react": "^16.0.0",
    "@testing-library/user-event": "^14.0.0",
    "@playwright/test": "^1.50.0",
    "wrangler": "4.92.0"
  }
}
```

Run `npm install`, then copy the three approved public assets and record each source path and copy date in `public/brand/README.md`.

- [ ] **Step 4: Implement the Worker and brand shell**

Define the CSS tokens at the top of `app/globals.css`:

```css
:root {
  --eg-cream: #f7f1e7;
  --eg-green: #9fe870;
  --eg-ink: #070807;
  --eg-deep-green: #0b3218;
  --eg-warm: #f2a66f;
  --eg-card-radius: 24px;
  --eg-shadow: 0 24px 70px rgba(7, 8, 7, 0.12);
}
```

Make `worker/index.ts` delegate `fetch` to `vinext/server/app-router-entry`, expose the D1 binding type, and omit the Ignition CORS and image-provider code. Make `EventGoLogo` render `/brand/eventgo-logo-new.svg` with `alt="EventGo"`. Build a responsive home shell with the tested headline, private-answer copy, and a placeholder region for `CreateEventForm` added in Task 7.

- [ ] **Step 5: Run the foundation checks**

Run:

```bash
npx vitest run tests/ui/brand-shell.test.tsx
npm run typecheck
npm run lint
npm run build
```

Expected: all four commands exit 0.

- [ ] **Step 6: Commit the foundation**

```bash
git add package.json package-lock.json tsconfig.json next-env.d.ts next.config.ts vite.config.ts wrangler.jsonc drizzle.config.ts eslint.config.mjs .gitignore .env.example worker app public/brand tests/ui/brand-shell.test.tsx
git commit -m "chore: scaffold EventGo invitation app"
```

---

### Task 2: Event Contracts, Validation, and Time-Slot Generation

**Files:**
- Create: `src/features/events/contracts.ts`
- Create: `src/features/events/availability.ts`
- Create: `src/features/events/validation.ts`
- Test: `tests/domain/events-validation.test.ts`
- Test: `tests/domain/availability.test.ts`

**Interfaces:**
- Consumes: no application services.
- Produces: `CreateEventInput`, `EventRecord`, `ResponseRecord`, `InvitationRecord`, `parseCreateEventInput()`, `parseResponseInput()`, `generateSlots()`, and `isValidLockWindow()`.

- [ ] **Step 1: Write failing validation tests**

```ts
// tests/domain/events-validation.test.ts
import assert from "node:assert/strict";
import test from "node:test";
import { parseCreateEventInput, parseResponseInput } from "../../src/features/events/validation";

const validEvent = {
  title: "Lake hike",
  emoji: "🥾",
  timezone: "America/Toronto",
  candidateDates: ["2026-09-05", "2026-09-06"],
  dailyStartHour: 9,
  dailyEndHour: 17,
  durationHours: 2,
  quorum: 4,
};

test("accepts a bounded EventGo invitation", () => {
  const result = parseCreateEventInput(validEvent);
  assert.equal(result.ok, true);
});

test("rejects a daily range shorter than the event duration", () => {
  const result = parseCreateEventInput({ ...validEvent, dailyStartHour: 16, dailyEndHour: 17, durationHours: 2 });
  assert.deepEqual(result, { ok: false, error: "The daily window must fit the event duration." });
});

test("out may omit availability while in may not", () => {
  assert.equal(parseResponseInput({ displayName: "Ari", rsvp: "out", availableSlotStarts: [] }).ok, true);
  assert.deepEqual(
    parseResponseInput({ displayName: "Ari", rsvp: "in", availableSlotStarts: [] }),
    { ok: false, error: "Choose at least one time that works." },
  );
});
```

- [ ] **Step 2: Write failing slot and daylight-saving tests**

```ts
// tests/domain/availability.test.ts
import assert from "node:assert/strict";
import test from "node:test";
import { generateSlots, isValidLockWindow } from "../../src/features/events/availability";

test("generates inclusive start and exclusive end one-hour cells", () => {
  const slots = generateSlots({
    timezone: "America/Toronto",
    candidateDates: ["2026-09-05"],
    dailyStartHour: 9,
    dailyEndHour: 12,
  });
  assert.equal(slots.length, 3);
  assert.deepEqual(slots.map((slot) => slot.localHour), [9, 10, 11]);
});

test("validates only contiguous candidate windows", () => {
  const starts = ["2026-09-05T13:00:00.000Z", "2026-09-05T14:00:00.000Z"];
  assert.equal(isValidLockWindow(starts, "2026-09-05T13:00:00.000Z", 2), true);
  assert.equal(isValidLockWindow(starts, "2026-09-05T14:00:00.000Z", 2), false);
});
```

- [ ] **Step 3: Run the tests and verify missing modules fail**

Run: `npx tsx --test tests/domain/events-validation.test.ts tests/domain/availability.test.ts`

Expected: FAIL with module-not-found errors for the new domain files.

- [ ] **Step 4: Implement exact contracts and parsers**

Define these central unions and inputs in `contracts.ts`:

```ts
export type EventStatus = "collecting" | "locked";
export type Rsvp = "in" | "maybe" | "out";
export type PresentationStage = "spark" | "gathering" | "ready" | "confirmed";

export type CreateEventInput = {
  title: string;
  emoji: string;
  description: string | null;
  location: string | null;
  timezone: string;
  candidateDates: string[];
  dailyStartHour: number;
  dailyEndHour: number;
  durationHours: number;
  quorum: number;
  hostEmail: string | null;
};

export type UpsertResponseInput = {
  displayName: string;
  rsvp: Rsvp;
  availableSlotStarts: string[];
};
```

Use `Intl.DateTimeFormat` with the requested IANA zone to reject invalid zones. Deduplicate dates and slots. Enforce all numeric and length limits from the spec. Implement timezone conversion with a tested offset-correction helper rather than parsing local dates as server-local time.

- [ ] **Step 5: Run focused domain checks**

Run:

```bash
npx tsx --test tests/domain/events-validation.test.ts tests/domain/availability.test.ts
npm run typecheck
```

Expected: all tests pass and type checking exits 0.

- [ ] **Step 6: Commit the event contracts**

```bash
git add src/features/events/contracts.ts src/features/events/availability.ts src/features/events/validation.ts tests/domain/events-validation.test.ts tests/domain/availability.test.ts
git commit -m "feat: define invitation event domain"
```

---

### Task 3: Heatmap, Quorum, Recommendation, and Lock Rules

**Files:**
- Create: `src/features/events/summary.ts`
- Create: `src/features/events/recommendation.ts`
- Create: `tests/helpers/fixtures.ts`
- Test: `tests/domain/summary.test.ts`
- Test: `tests/domain/recommendation.test.ts`

**Interfaces:**
- Consumes: `EventRecord`, `ResponseRecord`, `generateSlots()` from Task 2.
- Produces: `summarizeEvent(event, responses): EventSummary`, `recommendWindow(event, responses): RecommendedWindow | null`, and `validateLock(event, responses, input): ParseResult<LockDecision>`.

- [ ] **Step 1: Write failing summary and privacy-safe stage tests**

```ts
// tests/domain/summary.test.ts
import assert from "node:assert/strict";
import test from "node:test";
import { summarizeEvent } from "../../src/features/events/summary";
import { eventFixture, responseFixture } from "../helpers/fixtures";

test("quorum counts only in responses", () => {
  const event = eventFixture({ quorum: 2 });
  const responses = [responseFixture({ rsvp: "in" }), responseFixture({ rsvp: "maybe" })];
  const summary = summarizeEvent(event, responses);
  assert.equal(summary.inCount, 1);
  assert.equal(summary.quorumReached, false);
  assert.equal(summary.presentationStage, "gathering");
});
```

Create `tests/helpers/fixtures.ts` with deterministic complete records used by every later domain and HTTP test.

- [ ] **Step 2: Write failing recommendation and lock tests**

```ts
// tests/domain/recommendation.test.ts
test("ranks in count, then maybe count, then earliest start", () => {
  const recommendation = recommendWindow(eventFixture(), [
    responseFixture({ rsvp: "in", availableSlotStarts: ["2026-09-05T13:00:00.000Z", "2026-09-05T14:00:00.000Z"] }),
    responseFixture({ rsvp: "maybe", availableSlotStarts: ["2026-09-05T13:00:00.000Z", "2026-09-05T14:00:00.000Z"] }),
  ]);
  assert.deepEqual(recommendation, {
    startAt: "2026-09-05T13:00:00.000Z",
    endAt: "2026-09-05T15:00:00.000Z",
    inCount: 1,
    maybeCount: 1,
  });
});

test("below-quorum lock requires explicit confirmation", () => {
  const result = validateLock(eventFixture({ quorum: 4 }), [responseFixture({ rsvp: "in" })], {
    startAt: "2026-09-05T13:00:00.000Z",
    confirmBelowQuorum: false,
  });
  assert.deepEqual(result, { ok: false, error: "Confirm that you want to lock before quorum." });
});
```

- [ ] **Step 3: Run the tests and verify missing behavior fails**

Run: `npx tsx --test tests/domain/summary.test.ts tests/domain/recommendation.test.ts`

Expected: FAIL because summary and recommendation modules do not exist.

- [ ] **Step 4: Implement deterministic aggregation and selection**

`EventSummary` must contain response count, `inCount`, `maybeCount`, `outCount`, quorum state, derived presentation stage, and a count for every generated slot. Recommendation enumerates every duration-sized contiguous window, takes the minimum availability across its cells for each response, and sorts by `inCount desc`, `maybeCount desc`, then `startAt asc`.

`validateLock()` rejects locked events, invalid cells, windows with zero available `In` guests, and below-quorum attempts without confirmation. It returns the exact end instant computed from `durationHours`.

- [ ] **Step 5: Run all domain tests**

Run: `npm run test:domain`

Expected: all Task 2 and Task 3 domain tests pass.

- [ ] **Step 6: Commit decision logic**

```bash
git add src/features/events/summary.ts src/features/events/recommendation.ts tests/helpers/fixtures.ts tests/domain/summary.test.ts tests/domain/recommendation.test.ts
git commit -m "feat: calculate invitation consensus"
```

---

### Task 4: D1 Schema, Repository, and Secret Hashing

**Files:**
- Create: `db/schema.ts`
- Create: `db/index.ts`
- Create: `db/initialize.ts`
- Create: `src/features/events/ids.ts`
- Create: `src/features/events/repository.ts`
- Create: `tests/helpers/memory-repository.ts`
- Test: `tests/domain/ids.test.ts`
- Test: `tests/domain/database-initialize.test.ts`
- Test: `tests/domain/repository-contract.test.ts`
- Generate: `drizzle/0000_eventgo_invitation.sql`
- Generate: `drizzle/meta/`

**Interfaces:**
- Consumes: records from Task 2.
- Produces: `newSecret()`, `hashSecret()`, `EventsRepository`, `createD1EventsRepository()`, `createMemoryEventsRepository()`, `getDb()`, and `ensureDatabase()`.

- [ ] **Step 1: Write failing secret and repository-contract tests**

```ts
// tests/domain/ids.test.ts
test("hashes a secret without retaining the raw value", async () => {
  const raw = newSecret();
  const hash = await hashSecret(raw);
  assert.notEqual(hash, raw);
  assert.equal(hash, await hashSecret(raw));
  assert.match(raw, /^[A-Za-z0-9_-]{40,}$/);
});

// tests/domain/repository-contract.test.ts
test("upserts one response per event and identity hash", async () => {
  const repository = createMemoryEventsRepository();
  await repository.insertEvent(eventFixture());
  await repository.upsertResponse(responseFixture({ displayName: "First" }));
  await repository.upsertResponse(responseFixture({ displayName: "Edited" }));
  assert.equal((await repository.listResponses("event-1")).length, 1);
  assert.equal((await repository.listResponses("event-1"))[0]?.displayName, "Edited");
});
```

- [ ] **Step 2: Write the failing initializer test**

Adapt the fake D1 binding pattern from `/Users/agu/Desktop/ignition-hacks/tests/database-initialize.test.ts` and assert that initialization creates `events`, `responses`, `invitations`, and `rate_limit_windows` plus unique indexes for public slug, token hashes, and `(event_id, guest_identity_hash)`.

- [ ] **Step 3: Run focused tests and verify failures**

Run: `npx tsx --test tests/domain/ids.test.ts tests/domain/database-initialize.test.ts tests/domain/repository-contract.test.ts`

Expected: FAIL because the persistence modules do not exist.

- [ ] **Step 4: Implement schema and repository**

Define `EventsRepository` with these exact methods:

```ts
export interface EventsRepository {
  insertEvent(event: EventRecord): Promise<EventRecord>;
  findEventBySlug(slug: string): Promise<EventRecord | null>;
  findEventByManagementHash(hash: string): Promise<EventRecord | null>;
  replaceManagementHash(eventId: string, expectedEmail: string, nextHash: string, updatedAt: string): Promise<boolean>;
  insertInvitations(records: InvitationRecord[]): Promise<InvitationRecord[]>;
  findInvitation(eventId: string, tokenHash: string): Promise<InvitationRecord | null>;
  findResponse(eventId: string, guestIdentityHash: string): Promise<ResponseRecord | null>;
  listResponses(eventId: string): Promise<ResponseRecord[]>;
  upsertResponse(response: ResponseRecord): Promise<ResponseRecord>;
  lockEvent(eventId: string, startAt: string, endAt: string, updatedAt: string): Promise<EventRecord | null>;
  consumeRateLimit(bucket: string, keyHash: string, windowStart: string, windowEnd: string, limit: number): Promise<boolean>;
  deleteEligibleEvents(now: string): Promise<number>;
}
```

Store JSON arrays as text and map them only in the repository. `lockEvent()` performs `UPDATE ... WHERE id = ? AND status = 'collecting'`, then re-reads the event. `replaceManagementHash()` matches normalized email and rotates only the requested public event.

- [ ] **Step 5: Generate and inspect the migration**

Run:

```bash
npm run db:generate
rg -n "CREATE TABLE|CREATE UNIQUE INDEX" drizzle/0000_eventgo_invitation.sql
```

Expected: four tables and all specified indexes are present; no world, booking, price, or Base44 columns appear.

- [ ] **Step 6: Run persistence checks**

Run:

```bash
npx tsx --test tests/domain/ids.test.ts tests/domain/database-initialize.test.ts tests/domain/repository-contract.test.ts
npm run typecheck
```

Expected: all tests and type checking pass.

- [ ] **Step 7: Commit persistence**

```bash
git add db drizzle src/features/events/ids.ts src/features/events/repository.ts tests/helpers/memory-repository.ts tests/domain/ids.test.ts tests/domain/database-initialize.test.ts tests/domain/repository-contract.test.ts
git commit -m "feat: persist private invitation state"
```

---

### Task 5: Event Service, Guest Identity, Email, Analytics, and Rate Limits

**Files:**
- Create: `src/features/events/service.ts`
- Create: `src/features/guests/identity.ts`
- Create: `src/features/http/rate-limit.ts`
- Create: `src/integrations/email/types.ts`
- Create: `src/integrations/email/resend.ts`
- Create: `src/integrations/email/index.ts`
- Create: `src/integrations/analytics/server.ts`
- Test: `tests/domain/events-service.test.ts`
- Test: `tests/domain/guest-identity.test.ts`
- Test: `tests/domain/rate-limit.test.ts`
- Test: `tests/domain/email.test.ts`

**Interfaces:**
- Consumes: repository, validation, summary, recommendation, lock rules, and secret helpers from Tasks 2–4.
- Produces: `createEventService()`, `resolveGuestIdentity()`, `RateLimiter`, `HostLinkMailer`, and `ServerAnalytics`.

- [ ] **Step 1: Write failing service tests for create, invitation, edit, lock, and recovery**

Use injected deterministic IDs, clock, repository, mailer, and analytics. Assert:

```ts
test("creation persists token hashes but returns raw URLs", async () => {
  const result = await service.createEvent(validCreateInput, "https://invite.eventgo.ai");
  assert.equal(result.ok, true);
  assert.match(result.value.manageUrl, /\/manage\/manage-raw$/);
  const stored = await repository.findEventBySlug(result.value.event.publicSlug);
  assert.equal(stored?.managementTokenHash, await hashSecret("manage-raw"));
});

test("named invitation identity overrides a browser identity", async () => {
  const response = await service.upsertGuestResponse("lake-hike", {
    browserGuestId: "browser-a",
    invitationToken: "named-raw",
  }, validResponseInput);
  assert.equal(response.ok, true);
  assert.equal(response.value.response.guestIdentityHash, await hashSecret("invite-guest-raw"));
});

test("recovery rotates only a matching event token and always reports accepted", async () => {
  const result = await service.requestRecovery({ publicSlug: "lake-hike", email: "host@example.com" });
  assert.deepEqual(result, { accepted: true });
  assert.equal(mailer.messages.length, 1);
});
```

- [ ] **Step 2: Write failing identity and adapter tests**

Port the cookie/header precedence tests from Ignition and rename the cookie to `eventgo_invite_guest`. Add tests that Resend receives only host email, event title, and management URL, while the null mailer captures messages without network calls. Add a rate-limit test proving the configured sixth recovery attempt in one hour is rejected.

- [ ] **Step 3: Run the focused tests and verify failures**

Run: `npx tsx --test tests/domain/events-service.test.ts tests/domain/guest-identity.test.ts tests/domain/rate-limit.test.ts tests/domain/email.test.ts`

Expected: FAIL because service and adapter modules do not exist.

- [ ] **Step 4: Implement the service boundary**

Expose these methods from `createEventService()`:

```ts
createEvent(input: unknown, origin: string): Promise<CreateEventResult>;
getPublicEvent(slug: string): Promise<PublicEventPayload | null>;
getManagedEvent(rawManagementToken: string): Promise<ManagedEventPayload | null>;
createInvitations(rawManagementToken: string, names: unknown, origin: string): Promise<CreateInvitationsResult>;
getGuestResponse(slug: string, identity: GuestIdentityInput): Promise<GuestResponsePayload | null>;
upsertGuestResponse(slug: string, identity: GuestIdentityInput, input: unknown): Promise<UpsertResponseResult>;
lockEvent(rawManagementToken: string, input: unknown): Promise<LockEventResult>;
requestRecovery(input: unknown, origin: string): Promise<{ accepted: true }>;
```

Normalize host email to lowercase. On recovery, accept `{ publicSlug, email }`, generate a new management token, atomically replace its hash only on slug/email match, and send the new URL. Return `{ accepted: true }` for every path. Mail and analytics failures are caught and reported through injected diagnostics without changing the successful domain mutation.

Capture `invite_created`, `invite_response_saved`, `invite_quorum_reached`, and `invite_locked` in the service after their corresponding successful mutations. Detect the quorum transition by comparing the pre-upsert and post-upsert summaries so ordinary edits above quorum do not emit repeated milestone events.

- [ ] **Step 5: Implement company adapters**

`HostLinkMailer.sendManagementLink()` accepts `{ to, eventTitle, manageUrl }`. The Resend adapter POSTs to `https://api.resend.com/emails` with bearer authorization and both plain-text and minimal branded HTML bodies. `ServerAnalytics.capture()` POSTs to `${POSTHOG_HOST}/capture/` only when a key exists; its payload uses a random event/host-scoped opaque distinct ID, never a raw token or email.

Implement a repository-backed fixed-window `RateLimiter.consume({ bucket, keyHash, limit, windowSeconds })`. Route limits are configured in Task 6; the limiter itself never receives raw IP or token values.

- [ ] **Step 6: Run service and adapter checks**

Run:

```bash
npx tsx --test tests/domain/events-service.test.ts tests/domain/guest-identity.test.ts tests/domain/rate-limit.test.ts tests/domain/email.test.ts
npm run test:domain
npm run typecheck
```

Expected: all commands pass.

- [ ] **Step 7: Commit service boundaries**

```bash
git add src/features/events/service.ts src/features/guests src/features/http src/integrations/email src/integrations/analytics/server.ts tests/domain/events-service.test.ts tests/domain/guest-identity.test.ts tests/domain/rate-limit.test.ts tests/domain/email.test.ts
git commit -m "feat: coordinate secure invitation lifecycle"
```

---

### Task 6: HTTP API Surface and Privacy Redaction

**Files:**
- Create: `app/api/events/handler.ts`
- Create: `app/api/events/route.ts`
- Create: `app/api/events/[slug]/handler.ts`
- Create: `app/api/events/[slug]/route.ts`
- Create: `app/api/events/[slug]/rsvp/handler.ts`
- Create: `app/api/events/[slug]/rsvp/route.ts`
- Create: `app/api/manage/[token]/handler.ts`
- Create: `app/api/manage/[token]/route.ts`
- Create: `app/api/manage/[token]/invitations/handler.ts`
- Create: `app/api/manage/[token]/invitations/route.ts`
- Create: `app/api/manage/[token]/lock/handler.ts`
- Create: `app/api/manage/[token]/lock/route.ts`
- Create: `app/api/manage/[token]/handoff/handler.ts`
- Create: `app/api/manage/[token]/handoff/route.ts`
- Create: `app/api/recovery/handler.ts`
- Create: `app/api/recovery/route.ts`
- Test: `tests/http/event-api.test.ts`
- Test: `tests/http/rsvp-api.test.ts`
- Test: `tests/http/manage-api.test.ts`
- Test: `tests/http/recovery-api.test.ts`

**Interfaces:**
- Consumes: `EventService`, `resolveGuestIdentity()`, and `RateLimiter` from Task 5.
- Produces: stable JSON routes with `{ error: string }` failures, guest cookies, private redaction, lock conflicts, and server-side handoff-click analytics.

- [ ] **Step 1: Write failing event and RSVP handler tests**

```ts
test("public payload excludes secrets and individual answers", async () => {
  const response = await getPublicEventHandler(new Request("https://app.test/api/events/lake-hike"), { service, slug: "lake-hike" });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal("managementTokenHash" in body.event, false);
  assert.equal("responses" in body, false);
});

test("locked RSVP mutation returns 409 with confirmed state", async () => {
  const response = await putRsvpHandler(lockedRequest, handlerDependencies);
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { error: "This event is already locked.", event: lockedPublicEvent });
});
```

- [ ] **Step 2: Write failing management, recovery, and rate-limit tests**

Assert invalid secrets return the same `404` shape, management responses include individual answers but not the raw management token, recovery always returns `202 { accepted: true }`, mutation limit failures return `429`, and management/recovery responses set `Cache-Control: no-store`.

- [ ] **Step 3: Run HTTP tests and verify failures**

Run: `npm run test:http`

Expected: FAIL because the route handlers do not exist.

- [ ] **Step 4: Implement testable handlers and thin route wrappers**

Keep Cloudflare `env` access in `route.ts` files and pure request/response orchestration in `handler.ts` files. Use this route limit table:

```ts
export const mutationLimits = {
  create: { limit: 10, windowSeconds: 3600 },
  rsvp: { limit: 60, windowSeconds: 3600 },
  invitations: { limit: 20, windowSeconds: 3600 },
  lock: { limit: 10, windowSeconds: 3600 },
  recovery: { limit: 5, windowSeconds: 3600 },
} as const;
```

Hash `CF-Connecting-IP` plus route bucket before passing it to the limiter. Use the event service as the only source of response payloads. Set the anonymous guest cookie only when a new browser identity is created.

- [ ] **Step 5: Run HTTP and full non-browser checks**

Run:

```bash
npm run test:http
npm run test:domain
npm run typecheck
npm run lint
```

Expected: all commands exit 0.

- [ ] **Step 6: Commit the API slice**

```bash
git add app/api tests/http
git commit -m "feat: expose private invitation APIs"
```

---

### Task 7: Host Creation and Sharing Experience

**Files:**
- Create: `app/create-event-form.tsx`
- Create: `app/components/event-card.tsx`
- Create: `app/components/share-button.tsx`
- Modify: `app/page.tsx`
- Modify: `app/globals.css`
- Create: `src/integrations/analytics/client.ts`
- Test: `tests/ui/create-event-form.test.tsx`
- Test: `tests/ui/share-button.test.tsx`

**Interfaces:**
- Consumes: `POST /api/events`, semantic CSS tokens, and EventGo logo from Tasks 1 and 6.
- Produces: mobile-first create form, success card, copy/share behavior, and client analytics `invite_create_started`, `invite_created`, and `invite_share_clicked`.

- [ ] **Step 1: Write failing create-flow tests**

```tsx
test("submits the bounded event shape and reveals both links", async () => {
  const user = userEvent.setup();
  render(<CreateEventForm fetcher={fetcherReturningCreatedEvent} />);
  await user.type(screen.getByLabelText("Event title"), "Lake hike");
  await user.click(screen.getByRole("button", { name: "Saturday, September 5" }));
  await user.click(screen.getByRole("button", { name: /create private invite/i }));
  expect(await screen.findByLabelText("Guest link")).toHaveValue("https://invite.eventgo.ai/e/lake-hike");
  expect(screen.getByLabelText("Private management link")).toHaveValue("https://invite.eventgo.ai/manage/secret");
});

test("keeps entered values when the server rejects creation", async () => {
  render(<CreateEventForm fetcher={fetcherReturningError} />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Unable to create the invitation.");
  expect(screen.getByLabelText("Event title")).toHaveValue("Lake hike");
});
```

- [ ] **Step 2: Run the UI tests and verify missing components fail**

Run: `npx vitest run tests/ui/create-event-form.test.tsx tests/ui/share-button.test.tsx`

Expected: FAIL because the form and sharing components do not exist.

- [ ] **Step 3: Implement the create form**

Use progressive sections: idea, possible dates, daily window/duration, quorum, optional recovery. Default timezone comes from `Intl.DateTimeFormat().resolvedOptions().timeZone`; date buttons cover the next fourteen days and allow at most seven selections. Use native selects for hours/duration and a numeric stepper for quorum.

Each date toggle keeps its human-readable accessible name and exposes `data-testid="candidate-date"` for the browser happy-path test.

The success state renders an `EventCard`, copy buttons for both URLs, `navigator.share()` when available, and the warning: “Save your private management link. Anyone with it can manage this plan.” Email delivery warning is secondary and never hides the on-screen URL.

- [ ] **Step 4: Implement client analytics without blocking actions**

`captureClientEvent(name, properties)` initializes PostHog only when public key/host values exist. Wrap capture in `try/catch`; never pass form title, description, location, email, slugs, or URLs.

- [ ] **Step 5: Verify create UI and build**

Run:

```bash
npx vitest run tests/ui/create-event-form.test.tsx tests/ui/share-button.test.tsx
npm run test:ui
npm run build
```

Expected: all commands pass.

- [ ] **Step 6: Commit host creation UI**

```bash
git add app/page.tsx app/create-event-form.tsx app/components/event-card.tsx app/components/share-button.tsx app/globals.css src/integrations/analytics/client.ts tests/ui/create-event-form.test.tsx tests/ui/share-button.test.tsx
git commit -m "feat: create and share EventGo invitations"
```

---

### Task 8: Guest Invitation and Accessible Availability Painting

**Files:**
- Create: `app/e/[slug]/page.tsx`
- Create: `app/e/[slug]/rsvp-form.tsx`
- Create: `app/components/availability-grid.tsx`
- Test: `tests/ui/availability-grid.test.tsx`
- Test: `tests/ui/rsvp-form.test.tsx`

**Interfaces:**
- Consumes: public event payload and `GET|PUT /api/events/{slug}/rsvp` from Task 6.
- Produces: public invitation, `In|Maybe|Out`, pointer/touch/keyboard grid, save/edit state, quiet-decline-safe confirmation, and locked read-only state.

- [ ] **Step 1: Write failing availability-grid interaction tests**

```tsx
test("pointer painting selects consecutive cells", async () => {
  const onChange = vi.fn();
  render(<AvailabilityGrid slots={slotFixtures} selected={[]} onChange={onChange} />);
  fireEvent.pointerDown(screen.getByRole("checkbox", { name: "Saturday 9:00 AM" }));
  fireEvent.pointerEnter(screen.getByRole("checkbox", { name: "Saturday 10:00 AM" }), { buttons: 1 });
  fireEvent.pointerUp(window);
  expect(onChange).toHaveBeenLastCalledWith([slotFixtures[0].startAt, slotFixtures[1].startAt]);
});

test("keyboard users can toggle every cell", async () => {
  const user = userEvent.setup();
  render(<AvailabilityGrid slots={slotFixtures} selected={[]} onChange={() => undefined} />);
  await user.tab();
  expect(screen.getByRole("checkbox", { name: "Saturday 9:00 AM" })).toHaveFocus();
});
```

- [ ] **Step 2: Write failing privacy and edit tests**

Assert `Out` submits with zero cells, `In` displays the validation message when no cell is selected, a returned existing response pre-fills the form, and the confirmation shows only response count/quorum—not RSVP distribution or names.

- [ ] **Step 3: Run tests and verify missing UI fails**

Run: `npx vitest run tests/ui/availability-grid.test.tsx tests/ui/rsvp-form.test.tsx`

Expected: FAIL because guest components do not exist.

- [ ] **Step 4: Implement guest page and grid**

Server-render event title, description, location, dates, and EventGo card. Pass only public payload plus optional `invite` query token to the client form. The form loads its own response, paints selection state locally, retains state on failure, and switches to read-only confirmation on a `409` locked response.

Use actual checkbox inputs visually styled as cells. Add per-cell text such as “Available”/“Not selected” for assistive technology. On pointer drag, derive paint mode from the first cell and update a `Set<string>` without duplicate calls.

Capture `invite_response_started` on the guest's first form interaction. The service owns `invite_response_saved`, so the client does not duplicate the completion event.

- [ ] **Step 5: Verify guest UI**

Run:

```bash
npx vitest run tests/ui/availability-grid.test.tsx tests/ui/rsvp-form.test.tsx
npm run test:ui
npm run lint
npm run build
```

Expected: all commands pass.

- [ ] **Step 6: Commit guest flow**

```bash
git add app/e app/components/availability-grid.tsx tests/ui/availability-grid.test.tsx tests/ui/rsvp-form.test.tsx
git commit -m "feat: collect private guest availability"
```

---

### Task 9: Host Heatmap, Named Links, and Immutable Locking

**Files:**
- Create: `app/manage/[token]/page.tsx`
- Create: `app/manage/[token]/manage-dashboard.tsx`
- Create: `app/components/heatmap.tsx`
- Test: `tests/ui/heatmap.test.tsx`
- Test: `tests/ui/manage-dashboard.test.tsx`

**Interfaces:**
- Consumes: managed payload, invitations API, and lock API from Task 6.
- Produces: private host dashboard, accessible heatmap, recommended/alternate lock selection, below-quorum confirmation, and one-time named link results.

- [ ] **Step 1: Write failing heatmap tests**

```tsx
test("renders counts and text labels in addition to color", () => {
  render(<Heatmap slots={slotFixtures} counts={{ [slotFixtures[0].startAt]: 3 }} responseCount={4} />);
  expect(screen.getByRole("gridcell", { name: "Saturday 9:00 AM, 3 of 4 available" })).toBeVisible();
});

test("marks the recommended duration-sized window", () => {
  render(<Heatmap slots={slotFixtures} recommendation={recommendedWindow} counts={counts} responseCount={4} />);
  expect(screen.getByText("Best overlap")).toBeVisible();
});
```

- [ ] **Step 2: Write failing lock and named-link tests**

Assert individual names/RSVPs appear only in `ManageDashboard`, the selected alternate window is sent to `/lock`, below-quorum response opens a confirmation dialog and retries with `confirmBelowQuorum: true`, and raw named URLs remain on screen with a download/copy warning until navigation.

- [ ] **Step 3: Run tests and verify missing UI fails**

Run: `npx vitest run tests/ui/heatmap.test.tsx tests/ui/manage-dashboard.test.tsx`

Expected: FAIL because host components do not exist.

- [ ] **Step 4: Implement management dashboard**

Server-render the initial private payload with `no-store`. Poll every fifteen seconds only while the document is visible and the event is collecting; preserve the last good payload on refresh errors. Render response/quorum progress, recommendation, accessible heatmap, individual response list, share URL, and named-link creation.

Render a distinct “No private responses yet” empty state for a successful zero-response payload and a retryable alert for initial or refresh failures.

Lock selection is constrained to valid duration-sized starts returned by the server. After a successful lock, replace the collecting dashboard with the confirmed state instead of continuing to poll.

- [ ] **Step 5: Verify host UI**

Run:

```bash
npx vitest run tests/ui/heatmap.test.tsx tests/ui/manage-dashboard.test.tsx
npm run test:ui
npm run build
```

Expected: all commands pass.

- [ ] **Step 6: Commit host coordination UI**

```bash
git add app/manage app/components/heatmap.tsx tests/ui/heatmap.test.tsx tests/ui/manage-dashboard.test.tsx
git commit -m "feat: review and lock group consensus"
```

---

### Task 10: Confirmed Card, EventGo Handoff, Metadata, and Recovery

**Files:**
- Create: `app/components/confirmed-card.tsx`
- Create: `src/integrations/eventgo/handoff.ts`
- Create: `app/recover/page.tsx`
- Modify: `app/e/[slug]/page.tsx`
- Modify: `app/manage/[token]/manage-dashboard.tsx`
- Modify: `app/api/manage/[token]/handoff/route.ts`
- Test: `tests/domain/handoff.test.ts`
- Test: `tests/ui/confirmed-card.test.tsx`
- Test: `tests/ui/recovery.test.tsx`
- Test: `tests/http/metadata-redaction.test.ts`

**Interfaces:**
- Consumes: locked payload, recovery API, handoff tracking route, and EventGo builder URL.
- Produces: shared confirmed card, `buildEventGoHandoffUrl(event, builderBaseUrl): URL`, dynamic Open Graph metadata, and neutral recovery form.

- [ ] **Step 1: Write failing handoff/redaction tests**

```ts
test("handoff contains only approved event fields and attribution", () => {
  const url = buildEventGoHandoffUrl(lockedEventFixture(), "https://eventgo.ai/eventgo-event-builder");
  assert.equal(url.searchParams.get("title"), "Lake hike");
  assert.equal(url.searchParams.get("utm_source"), "eventgo_invitation");
  assert.equal(url.searchParams.has("guest"), false);
  assert.equal(url.toString().includes("management"), false);
});
```

Add metadata tests proving guest names, invitation tokens, management tokens, and RSVP distributions never appear in title, description, image URL, or serialized page props.

- [ ] **Step 2: Write failing confirmed-card and recovery tests**

Assert the confirmed card renders localized locked start/end, `In` count, and EventGo branding. Assert recovery asks for both guest URL and email, submits `{ publicSlug, email }`, and displays the same success copy for matched and unmatched responses.

- [ ] **Step 3: Run focused tests and verify failures**

Run:

```bash
npx tsx --test tests/domain/handoff.test.ts tests/http/metadata-redaction.test.ts
npx vitest run tests/ui/confirmed-card.test.tsx tests/ui/recovery.test.tsx
```

Expected: FAIL because handoff and final-state components do not exist.

- [ ] **Step 4: Implement confirmed and conversion states**

Use `ConfirmedCard` on both guest and management pages. The host version adds a button that first POSTs to `/api/manage/{token}/handoff` for server-side PostHog capture, then navigates to the URL returned by the server. The guest version has no conversion CTA.

Capture `eventgo_handoff_viewed` once when the locked host view mounts and `eventgo_handoff_clicked` in the server handler immediately before it returns the safe EventGo URL.

Generate dynamic metadata from public event fields. Use `/brand/eventgo-social-default.png` as the image until a future dynamic OG renderer is approved. Copy must describe response progress generically before lock and the confirmed date after lock.

- [ ] **Step 5: Implement recovery UI**

Accept a full guest URL or raw public slug, normalize it client-side, and send only the normalized slug and email. Always show: “If those details match an invitation, a fresh management link is on its way.” Do not vary timing or copy based on the result body.

- [ ] **Step 6: Verify final user states**

Run:

```bash
npx tsx --test tests/domain/handoff.test.ts tests/http/metadata-redaction.test.ts
npx vitest run tests/ui/confirmed-card.test.tsx tests/ui/recovery.test.tsx
npm run test
npm run build
```

Expected: all commands pass.

- [ ] **Step 7: Commit confirmation and handoff**

```bash
git add app/components/confirmed-card.tsx app/e app/manage app/recover app/api/manage src/integrations/eventgo tests/domain/handoff.test.ts tests/http/metadata-redaction.test.ts tests/ui/confirmed-card.test.tsx tests/ui/recovery.test.tsx
git commit -m "feat: hand locked plans into EventGo"
```

---

### Task 11: Retention, Browser Verification, and Production Runbook

**Files:**
- Create: `src/features/retention/service.ts`
- Modify: `worker/index.ts`
- Modify: `wrangler.jsonc`
- Create: `playwright.config.ts`
- Create: `tests/e2e/invitation-flow.spec.ts`
- Create: `tests/e2e/accessibility.spec.ts`
- Rewrite: `README.md`
- Modify: `.env.example`
- Create: `docs/operations/eventgo-invitation-runbook.md`
- Test: `tests/domain/retention.test.ts`

**Interfaces:**
- Consumes: repository deletion contract, complete UI/API, local D1 binding, and environment contracts.
- Produces: daily retention job, two-identity browser proof, deployment/configuration documentation, and final release gate.

- [ ] **Step 1: Write failing retention tests**

```ts
test("deletes locked events ninety days after their end", async () => {
  const repository = createMemoryEventsRepository({
    events: [lockedEventFixture({ lockedEndAt: "2026-01-01T15:00:00.000Z" })],
  });
  const deleted = await runRetention(repository, "2026-04-02T15:00:00.000Z");
  assert.equal(deleted, 1);
});

test("deletes collecting events after ninety days without updates", async () => {
  const repository = createMemoryEventsRepository({
    events: [eventFixture({ status: "collecting", updatedAt: "2026-01-01T00:00:00.000Z" })],
  });
  assert.equal(await runRetention(repository, "2026-04-02T00:00:00.000Z"), 1);
});
```

- [ ] **Step 2: Write the browser-level two-identity flow**

```ts
test("host collects two private responses and locks a plan", async ({ browser }) => {
  const host = await browser.newContext();
  const guestA = await browser.newContext();
  const guestB = await browser.newContext();
  const hostPage = await host.newPage();
  await hostPage.goto("/");
  await hostPage.getByLabel("Event title").fill("Lake hike");
  await hostPage.getByTestId("candidate-date").first().click();
  await hostPage.getByLabel("Quorum").fill("2");
  await hostPage.getByRole("button", { name: /create private invite/i }).click();
  const guestUrl = await hostPage.getByLabel("Guest link").inputValue();
  const manageUrl = await hostPage.getByLabel("Private management link").inputValue();

  for (const [context, name] of [[guestA, "Ari"], [guestB, "Bea"]] as const) {
    const page = await context.newPage();
    await page.goto(guestUrl);
    await page.getByLabel("Name").fill(name);
    await page.getByRole("button", { name: "In" }).click();
    await page.getByRole("checkbox").nth(0).check();
    await page.getByRole("checkbox").nth(1).check();
    await page.getByRole("button", { name: /save my private answer/i }).click();
  }

  await hostPage.goto(manageUrl);
  await expect(hostPage.getByText("2 responses")).toBeVisible();
  await hostPage.getByRole("button", { name: /lock this time/i }).click();
  await expect(hostPage.getByText(/make it official with eventgo/i)).toBeVisible();
});
```

- [ ] **Step 3: Run tests and verify missing retention/browser setup fails**

Run:

```bash
npx tsx --test tests/domain/retention.test.ts
npx playwright test tests/e2e/invitation-flow.spec.ts
```

Expected: FAIL because retention and Playwright configuration do not exist.

- [ ] **Step 4: Implement daily retention and Playwright configuration**

Add `scheduled()` to the Worker and a daily cron trigger `0 8 * * *` to `wrangler.jsonc`. `runRetention()` delegates to `deleteEligibleEvents(nowIso)` and logs only the deletion count. Configure Playwright with a single Chromium project, mobile viewport first, `baseURL: http://127.0.0.1:3000`, and a web server command that runs the vinext dev server against project-local Wrangler state.

The accessibility E2E test checks keyboard completion of one guest response, reduced-motion rendering, focus visibility, and absence of horizontal overflow at 390px width.

- [ ] **Step 5: Write operating documentation**

Rewrite `README.md` with product purpose, architecture, commands, routes, and the free-to-paid EventGo handoff. Document D1 creation/migrations, Worker bindings, Resend domain verification, PostHog configuration, EventGo builder URL, retention cron, local null adapters, secret rotation, and rollback steps in `docs/operations/eventgo-invitation-runbook.md`.

- [ ] **Step 6: Run the complete release gate**

Run:

```bash
npm run test
npm run lint
npm run typecheck
npm run build
npm run test:e2e
git diff --check
```

Expected: domain, HTTP, UI, and browser tests all pass; lint/typecheck/build exit 0; diff check prints nothing.

- [ ] **Step 7: Confirm scope exclusions**

Run:

```bash
rg -n "worldlabs|elevenlabs|twilio|base44|photo cloud|photo upload|booking agent" app src db package.json
```

Expected: no matches.

Run:

```bash
git status --short
```

Expected: only Task 11 files are modified or untracked.

- [ ] **Step 8: Commit the release-ready MVP**

```bash
git add src/features/retention worker/index.ts wrangler.jsonc playwright.config.ts tests/e2e tests/domain/retention.test.ts README.md .env.example docs/operations/eventgo-invitation-runbook.md
git commit -m "test: verify EventGo invitation MVP"
```

---

## Execution Checkpoints

- After Task 4: domain and persistence review; no UI beyond the brand shell.
- After Task 6: API privacy/security review using handler tests.
- After Task 8: guest usability review on a real mobile viewport.
- After Task 10: complete product-flow review including monetization handoff.
- After Task 11: release-gate review; do not deploy or merge without separate user authorization.

## Spec Coverage Map

- Product decision, free core, and monetization handoff: Tasks 7, 9, and 10.
- Host, guest, and organizer boundaries: Tasks 5, 6, 8, 9, and 10.
- Create, respond, review, lock, and convert flows: Tasks 7 through 10.
- Event lifecycle and deterministic recommendation: Tasks 2, 3, 5, and 9.
- Data model, secret hashing, identity precedence, and D1 persistence: Task 4.
- APIs, redaction, rate limits, recovery, and immutable conflict behavior: Tasks 5 and 6.
- EventGo branding, mobile-first UI, keyboard access, contrast, and reduced motion: Tasks 1, 7, 8, 9, 10, and 11.
- Analytics and company funnel metrics: Tasks 5, 6, 7, 8, 9, and 10.
- Retention, browser proof, operations, and release gates: Task 11.
- Explicit exclusions are enforced globally and checked again in Task 11.
