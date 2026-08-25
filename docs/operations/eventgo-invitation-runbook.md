# EventGo Invitation production runbook

## Release contract

Operate this service with Node.js `>=22.13.0`, lockfile-installed dependencies, Cloudflare Workers, and one D1 database bound as `DB`. The free service ends at a locked plan. EventGo owns tickets, deposits, paid checkout, publishing, and the platform fee. Photo upload/cloud and growing-event behavior are deferred.

The handoff producer emits the strict `https://eventgo.ai/eventgo-event-builder` contract. The current EventGo route redirects to `/design` and does not consume those canonical prefill keys. That consumer remains external work in the EventGo repository on a separate `codex/...` branch/worktree; prefill is not working end-to-end today.

## Bindings and environment

| Name | Kind | Required | Contract |
| --- | --- | --- | --- |
| `DB` | D1 binding | Yes | Event, hashed capability, invitation, private response, and rate-limit persistence. |
| `EMAIL_PROVIDER` | Plain var | No | Exactly `resend` enables Resend when both email settings are present; any other value uses the null mailer. |
| `RESEND_API_KEY` | Secret | Production email only | Resend credential; never commit or log. |
| `EVENTGO_INVITES_FROM_EMAIL` | Plain var | Production email only | Verified Resend-domain sender, for example `EventGo <invitations@notify.eventgo.ai>`. |
| `POSTHOG_KEY` | Secret | Production analytics only | Server-side project key. Blank means no-op analytics. |
| `POSTHOG_HOST` | Plain var | With PostHog | PostHog ingest origin. |
| `NEXT_PUBLIC_POSTHOG_KEY` | Build-time public var | Client analytics only | Public browser project key; blank disables client analytics. |
| `NEXT_PUBLIC_POSTHOG_HOST` | Build-time public var | Client analytics only | Browser ingest origin. |
| `EVENTGO_BUILDER_URL` | Plain var | Yes for handoff | Must be exactly `https://eventgo.ai/eventgo-event-builder`; runtime validation rejects other origins/paths. |

Local null-adapter setup:

```bash
cp .env.example .dev.vars
npm install
npm run dev
```

Keep `EMAIL_PROVIDER=disabled`, `RESEND_API_KEY`, `POSTHOG_KEY`, and `NEXT_PUBLIC_POSTHOG_KEY` blank. vinext uses project-local `.wrangler/` D1 state. The API runtime calls the idempotent bundled initializer, so a new local database is usable on first request.

## D1 creation and migrations

Authenticate, create D1, and copy the returned ID into `d1_databases[0].database_id` in `wrangler.jsonc`:

```bash
npx wrangler login
npx wrangler d1 create eventgo-invitation
```

`drizzle.config.ts` reads `db/schema.ts` and writes SQL to `drizzle/`; `wrangler.jsonc` points `migrations_dir` there. Generate and inspect the migration before applying it:

```bash
npm run db:generate
git diff -- drizzle db/schema.ts
npx wrangler d1 migrations apply DB --local --config wrangler.jsonc
npx wrangler d1 migrations apply DB --remote --config wrangler.jsonc
```

Apply remote migrations before deploying code that requires them. Wrangler captures a backup before each applied migration and rolls back a failed migration transaction. Never edit an already-applied migration; add a forward migration. Before a destructive migration, record Time Travel availability:

```bash
npx wrangler d1 time-travel info eventgo-invitation
```

## Resend modes

Disabled/local mode requires no network: use `EMAIL_PROVIDER=disabled` or leave the API key blank. Production mode requires all of the following:

1. Verify the sender domain and required DNS records in Resend.
2. Set `EVENTGO_INVITES_FROM_EMAIL` to an address on that verified domain.
3. Store the key as a Worker secret: `npx wrangler secret put RESEND_API_KEY`.
4. Set `EMAIL_PROVIDER` to `resend` in the target Wrangler environment.

After deployment, send a recovery request to a controlled account, verify delivery, and confirm neither the raw management URL nor email address appears in Worker logs.

## PostHog modes

Blank server/client keys disable PostHog. For production, store the server key as a secret and provide the browser key only at build time:

```bash
npx wrangler secret put POSTHOG_KEY
NEXT_PUBLIC_POSTHOG_KEY=phc_replace NEXT_PUBLIC_POSTHOG_HOST=https://us.i.posthog.com npx @vinext/cloudflare deploy
```

Server analytics allowlist event names and numeric/boolean funnel properties, generate opaque scoped identities, and never send event titles, guest names, email addresses, URLs, tokens, or availability. Browser analytics disables autocapture, page views, persistence, recordings, surveys, flags, and external dependency loading. Inspect a controlled production capture before enabling broad traffic.

## Secret and privacy handling

- Management and named-invitation tokens are generated once; only hashes are persisted. The raw management URL appears only in the create response and optional recovery email.
- The management URL is a bearer capability. Do not paste it into tickets, logs, analytics, screenshots, chat, or shell history.
- Browser guest identity is an opaque `HttpOnly`, `SameSite=Lax` cookie. Named invitation identity takes precedence and raw browser identity is never persisted.
- Collecting public reads exclude individual responses and In counts. Locked public reads expose only the confirmed window and approved In count. Individual names/availability are private to the matching guest and host management view.
- Guest-page server rendering calls the internal event service with the D1 binding. It must not construct a self-fetch origin from `Host`, `Forwarded`, or `X-Forwarded-*` request headers.
- Retention logs exactly `{ deletedCount }`; never add event IDs, slugs, capabilities, names, or addresses.

Rotate Resend/PostHog secrets by creating the replacement upstream, running `npx wrangler secret put <NAME>`, verifying production, then revoking the old credential. A host capability rotates only through `/recover` after matching the stored host email; responses remain neutral to prevent enumeration.

## Retention

Cloudflare invokes the Worker cron `0 8 * * *` daily at `08:00 UTC`. The scheduled controller time is the injected clock. The service subtracts exactly 90 days and deletes repository rows whose:

- `status = locked` and `lockedEndAt <= cutoff`, or
- `status = collecting` and `updatedAt <= cutoff`.

The exact boundary is eligible; one millisecond inside the 90-day window is retained. Foreign-key cascades delete associated private responses and invitations. HTTP `fetch` behavior is unchanged. Verify logic and the D1 contract without touching production data:

```bash
npx tsx --test tests/domain/retention.test.ts
```

Tail scheduled invocations and confirm only the deletion count is emitted:

```bash
npx wrangler tail eventgo-invitation --format pretty
```

## Release and deployment

Do not deploy or merge without separate authorization. From a clean release commit:

```bash
node --version
npm ci
npm run test
npm run lint
npm run typecheck
npm run build
npm run test:e2e
git diff --check
git status --short
```

Confirm Node is at least `22.13.0`, every command exits zero, only reviewed files are present, the D1 ID is real, remote migrations are applied, Resend/PostHog modes are intentional, and `EVENTGO_BUILDER_URL` is exact. Then deploy through vinext:

```bash
npx @vinext/cloudflare deploy
```

Post-deploy checks:

1. Create an invitation through `/` without a recovery email.
2. Open the guest link in two separate private browser contexts; submit two different names.
3. Confirm the public guest view shows neither name; confirm `/manage/:token` shows both and the aggregate.
4. Lock the recommended window; confirm guests become read-only and the host sees the EventGo CTA.
5. Do not claim EventGo prefill works; validate only that the emitted URL has the canonical approved keys.
6. Tail errors: `npx wrangler tail eventgo-invitation --status error --format pretty`.

## Incident checks

At the first broken boundary, stop and preserve the failing request time, Worker version, status, and redacted route. Never preserve a raw capability. Check in order:

1. Browser render: home/guest/manage page loads without hydration, console, focus, or overflow errors. Treat any reintroduction of header-derived guest-page self-fetch as a security regression.
2. Client to API: expected request method/path/status appears; no rate-limit or validation envelope.
3. API runtime: `DB` binding exists and schema initialization/migration succeeded.
4. D1 write/read: a response written by one guest appears only to that guest and the host; public reads remain redacted.
5. Response to UI: lock returns `200`/approved conflict behavior and both host/guest render confirmed state.
6. Adapters: Resend/PostHog errors occur only after the domain mutation and contain no raw secret.

Useful read-only commands:

```bash
npx wrangler secret list
npx wrangler tail eventgo-invitation --format json
npx wrangler d1 migrations list DB --remote --config wrangler.jsonc
```

## Rollback and recovery

Application rollback does not reverse D1 schema or data. Roll back the Worker to a known version, then verify public redaction and private management reads:

```bash
npx wrangler rollback <known-good-version-id> --name eventgo-invitation --message "incident rollback"
```

For accidental D1 data/schema damage, first stop writes, obtain the restore bookmark, and inspect Time Travel availability. Restore only with incident-owner approval because it replaces current database state:

```bash
npx wrangler d1 time-travel info eventgo-invitation
npx wrangler d1 time-travel restore eventgo-invitation --timestamp=<RFC3339-time>
```

After recovery, rerun the post-deploy privacy story and check cron status. For one lost host link, use `/recover` instead of database inspection: matching and non-matching submissions return the same accepted response, and a match rotates the management capability before Resend delivers the replacement.
