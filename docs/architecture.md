# Testosaurus Architecture

Testosaurus is a drop-in feedback SDK for alpha/beta web apps. This guide maps the server internals: packages, modules, routes, data and Worker bindings. Every environment variable, secret and binding is tabled in `docs/deployment.md`.

## Packages

Testosaurus is split into five npm workspaces:

- **`packages/sdk`** — the browser widget. Vanilla TypeScript bundled by esbuild (`scripts/build.mjs`) to `dist/testosaurus.js` (an IIFE exposing the global `Testosaurus`) and an ESM build for the `testosaurus-sdk` npm package. Renders a launcher in a Shadow DOM, captures context (URL, title, user agent, viewport, console), and optionally a screenshot and a session replay. Runs in the browser, so it has no access to D1, R2, or secrets.
- **`packages/server`** — the Cloudflare Worker (Hono + D1 + R2 + Queues). Owns all storage and compute: accepts submissions, uploads screenshots and replays to R2, analyzes each report asynchronously through a queue, groups reports into issues, runs coding runs, meters usage and billing, serves the dashboard, the docs and the MCP server. Runs in the Worker runtime.
- **`packages/marketing`** — the marketing site (Astro). `npm run build` (in the marketing package) runs `astro build` into `packages/server/.marketing-build/` (git-ignored staging), then copies the output into `packages/server/public/` so the Worker serves the landing page at `/`. The landing content lives in `src/pages/index.astro` (using `src/layouts/Base.astro`).
- **`packages/shared`** — zod schemas, the generated model catalog and shared TypeScript types (`SubmitPayload`, `ContextSnapshot`, `DistilledReport`, ...). Imported by both the SDK and the server so the request/response contracts and the distilled-report shape stay in one place.
- **`packages/watchdog`** — a separate Worker (its own failure domain) that polls the main Worker's `/health` through a service binding every five minutes, confirms a failure over three checks and 10 minutes, and emails one DOWN notice per run and one RECOVERED notice after an announced outage.

Splitting browser code from Worker code keeps the SDK dependency-light and small, keeps server secrets out of the browser bundle, and lets both sides agree on payload shapes through `shared`.

The server build (`packages/server/scripts/build-marketing.mjs` → `build-dashboard.mjs` → `copy-sdk.mjs` → `build-docs.mjs` → `copy-testo.mjs` → `check-public-integrity.mjs`, in that order) first builds the Astro marketing site into `public/`, then the dashboard bundle, copies the SDK to `public/testosaurus.js` and `public/testosaurus.latest.js` (stamping the `?v=` hash into every existing `testosaurus.js?v=` reference under `public/`), builds the docs pages, copies the Testo artwork and finally checks the result: one demo key, no dead hosts, every `/docs/` link resolves. The marketing pages deliberately reference the unversioned `/testosaurus.latest.js` instead — served `Cache-Control: no-cache` via `public/_headers`, so the marketing site always serves the current bundle.

## Server module map

Everything below lives in `packages/server/src` and typechecks with `@cloudflare/workers-types` (the dashboard UI is separate; see `dashboard-app/`).

**Entry and plumbing**

- **`index.ts`** — the Hono app. `edgePolicy` adds the security headers, redirects plain `http` to `https` for GET and HEAD and refuses credentialed plain-`http` requests, and marks `/api` and `/mcp` responses `no-store`. `mountMiddleware` attaches the Better Auth session to dashboard routes, CORS to `/api/*` (not `/api/v1`) and the per-IP `RATE_LIMITER` to the submit, report-grant, screenshot and replay routes and to the invite preview (`GET /api/members/invite`). It mounts every router, serves `GET /health` and `GET /health/cron`, serves the `GET /connect` redirect, and exports `{ fetch, queue, scheduled }`. `scheduled` runs two cron schedules: daily (`0 3 * * *`: period close, resource settlement, storage and seat sampling, retention purge, the purge of old connect requests, usage and balance alerts, beta notices, re-queue of skipped analyses, the Stripe subscription reconcile, the Monday digest) and every five minutes (`*/5 * * * *`: coding-run expiry, object-delete retries, referral reconciliation, paid-referral reconciliation, fix-merge checks). `cron-health.ts` records each job so `/health/cron` can report a stale one.
- **`auth.ts`** — the Better Auth instance (`createAuth(env)`): email + password with a verified address required, the sign-up throttle and disposable-email block, optional invite codes, password-reset and email-change mail, confirmation links sign in only the browser that asked for them (verify-binding cookie), `secret` from `AUTH_SECRET`. Mounted at `/api/auth/*`; the session cookie guards every dashboard route.
- **`config.ts`** — gateway settings (`gatewayBaseUrl`, `gatewayApiKey`, `defaultModelId`, `aiPriceMultiplier`, `aiDailyCapMicros`), domain normalisation (`parseDomains`, `originMatchesDomains`) and the platform Turnstile widgets. **`middleware-cors.ts`** allows an origin when it is in `ALLOWED_ORIGINS`, in the operator-managed origin table, or in the allowed addresses of the project the `apiKey` belongs to. **`middleware-ratelimit.ts`** wraps the rate-limit bindings and logs at most one `rate_limit_events` row per scope and key per minute.
- **`log.ts`** — `logFailure` and `logError` print one structured JSON line per failure with redacted error text.
- **`tokens.ts`** — app-token helpers: `generateToken()` (`pk_` + 24 random bytes as hex) and `tokenAuth()`, which resolves the `x-api-key` header against the `app_tokens` table. Tokens are stored in plaintext because they are publishable keys; the dashboard lists and copies them.

**Data in**

- **`routes-submit.ts`** — `POST /api/submit`, `POST /api/report-grant`, `PUT /api/screenshot`, `PUT /api/replay`, `GET /api/config`. The submit order is: size and shape, link-only and honeypot, `Origin` against the project's allowed addresses (`domain_mismatch`), Turnstile, a known `clientSubmissionId`, the per-token and per-visitor limiters, the burst and daily caps, the monthly meter, then one atomic insert that also counts the report. Uploads need a single-use ticket from `report-grant` (signed with `AUTH_SECRET`, bound to the project, the upload kind and the report's `clientSubmissionId`) and enforce type, size, a budget for unattached uploads (30 objects or 30 MiB per visitor and 300 objects or 300 MiB per project, counted over the last hour; the project figure applies only to projects on Turnstile test keys) and the storage allowance. **`report-grants.ts`** signs and reads the grants and tickets.
- **`provision.ts`** — platform Turnstile widgets and BYOK keys; **`projects.ts`**, **`project-settings.ts`**, **`projects-tokens.ts`**, **`projects-webhook.ts`**, **`projects-github.ts`**, **`projects-export.ts`** — the project/token/settings/webhook/export routes behind the session guard and the owner or member role.

**Analysis**

- **`queue.ts`** — the consumer for `testosaurus-distill` and its dead-letter queue; dead letters end the report as failed and notify.
- **`distill-pipeline.ts`** — `runDistillation`: resolves the project's models, checks before each model call that the AI credit and the daily cap cover the call's upper bound and that the day's failed-call cost is under `AI_UNBILLED_DAILY_CAP_MICROS`, runs stage 1 (and a deeper role when routed or refreshed), groups the report into an issue (`issue-grouping.ts`, `db/issue-groups.ts`), writes the shared analysis, then sends the alert email and last the webhook (`notify.ts`). **`distill.ts`** is the gateway client: fenced prompts with a severity rubric, `response_format` `json_schema` (or `json_object` when `DISTILL_JSON_SCHEMA=off`) with one plain retry on a 400, and a balanced-brace parser. **`issue-surface.ts`** and **`routes-issues.ts`** hold the issue inbox, detail, merge, split and status operations with revision checks.
- **`retention.ts`** — the daily purge of reports and uploads past the plan's retention (90, 365, 3,650 days) and of unattached uploads older than 48 hours.

**Money**

- **`monetization.ts`** and **`plans.ts`** — the resource catalog (submissions, storage, AI, seats, retention, customization), included allowances and rates, and per-plan limits. **`usage-service.ts`**, **`usage-routes.ts`**, **`db/metering.ts`**, **`settle.ts`**, **`sampling.ts`** — live meters and period close (no plan has overage, so settlement charges nothing). **`alerts.ts`** and **`balance-alerts.ts`** send the usage and low managed-run credit emails.
- **`billing.ts`**, **`billing-routes.ts`**, **`billing-mode.ts`**, **`subscription-sync.ts`**, **`ai-funding.ts`**, **`community-billing.ts`**, **`paid-invoices.ts`**, **`paid-referrals.ts`**, **`wallet-reversals.ts`** — Stripe Checkout with Managed Payments (Link is the merchant of record where Stripe covers the tax; elsewhere Goose Data S.R.L. is the tax-liable seller and Stripe invoices in its name), the webhook, refunds and disputes of past top-ups back to the wallet, activation of community discounts already redeemed, and Pro following the Stripe subscription status (checkout read, subscription webhooks, daily reconcile).
- **`account.ts`**, **`account-access.ts`**, **`beta-expiry-notices.ts`**, **`offers-routes.ts`**, **`db/offers.ts`**, **`db/referrals.ts`** — account deletion (cancels billing, then removes the data), plan access (internal, sponsored, beta), beta expiry and the offers and referrals.
- **`operator-step-up.ts`** and **`totp.ts`** — the authenticator step-up every platform operator tool needs: RFC 6238 codes checked against the `OPERATOR_TOTP_SECRET` Worker secret, each step accepted once, 5 attempts a minute and 20 a day per operator, and a 12-hour step-up stored in D1 against the session (`operator_step_ups`), so sign-out clears it.

**Agents**

- **`mcp-server.ts`**, **`mcp-issue-operations.ts`**, **`mcp-agent-operations.ts`** — the remote MCP server with 31 tools (see `docs/mcp.md`). **`management-keys.ts`**, **`management-bootstrap.ts`**, **`management-config.ts`**, **`asset-tokens.ts`** — `sk_` keys, `st_` bootstrap tokens (a prompt without an intent mints a Triage key), the config API and short-lived asset links.
- **`connect.ts`**, **`connect-codes.ts`**, **`connect-notice.ts`**, **`db/connect-requests.ts`** — the device flow that connects a coding agent with one approval, behind the `CONNECT_FLOW` switch: `POST /api/v1/connect` and `POST /api/v1/connect/token` for the agent, `/api/connect/*` (lookup, approve, deny, status) for the signed-in owner, and the `GET /connect` redirect. Codes are stored hashed, `approveConnectRequest` and `consumeConnectRequest` are single atomic batches, and `connect-notice.ts` emails the owner when the key is minted. `packages/shared/src/install-snippet.ts` builds the widget snippet that both this flow and the dashboard's install step show.
- **`coding-runs.ts`**, **`coding-workflow.ts`**, **`coding-runner.ts`**, **`coding-gateway.ts`**, **`coding-publish.ts`**, **`coding-revisions.ts`**, **`coding-common.ts`**, **`issue-workflows.ts`** — coding roles, the GitHub Actions workflow and the pinned, checksum-verified runner, the gateway the runner calls, draft-pull-request publication and revisions, with the prepaid reservation and settlement of each run. **`integrations*.ts`**, **`issue-links.ts`**, **`issue-guidance.ts`** — GitHub and Linear OAuth, raising issues and tracker links, developer guidance.

**Teams**

- **`routes-members.ts`**, **`invites.ts`**, **`db/members.ts`** — workspace members, roles and invitations. Members view and triage; only the owner changes settings, connections, tokens and billing.

**Reporter loop**

- **`reporter-contacts.ts`** and **`db/reporter-contacts.ts`** — the address a reporter leaves with a report (`reporter` on `POST /api/submit`, only when the app turned reporter emails on and the address is not on the suppression list). The address is stored in `reporter_contacts` next to its report and nowhere else: it never reaches webhooks, MCP tools, logs, console list endpoints or AI prompts; the console shows it masked (`a***@domain`) and the project export returns it to the customer. `email_hash` and the suppression hashes are HMAC-SHA256 keyed with `AUTH_SECRET` over `reporter-email:<address>`. The stop link token is an HMAC of the contact id under `AUTH_SECRET`, so every later email can carry the same link; only its SHA-256 is stored.
- **`reporter-email.ts`** — the acknowledgement, console reply and fixed emails (from `reports@<host>`, named "{App} via Testosaurus", with `List-Unsubscribe` one-click headers) and their caps: per address 3 acknowledgements a day and 6 a week, per app 20 a day on Free and 300 otherwise, 10 replies per address and 100 per app a day. Suppression and the stopped flag are re-checked before every send. A capped acknowledgement sets `ack_skipped` and the contact stays usable.
- **`reporter-routes.ts`** — `GET /api/issues/:id/reporters`, `POST /api/issues/:id/reporter-replies` (workspace members and owners) and `PUT /api/projects/:id/reporter-contact` (owner only).
- **`reporter-stop-routes.ts`** and **`reporter-stop-page.ts`** — the public `/reporter/stop?t=` page (GET shows two buttons, POST stops one report or suppresses the address; RFC 8058 one-click POST stops the report).
- **`reporter-lifecycle.ts`** — the `sendReporterFixedNotices` task of the five-minute cron (one email per contact, ten minutes after the issue family first counts as resolved or shipped) and the `eraseReporterContacts` task of the daily cron (stopped contacts, contacts fixed more than 30 days ago, contacts older than 180 days).
- **`notify.ts`** — `announceNewReport` delivers the webhook and then the owner's "New report on {App}" email (per-app toggle `notify_every_report`, 20 an hour then one overflow note); while the toggle is on it replaces the separate high-severity email.

**Browser UI**

- **`dashboard-app/`** — the dashboard (its own DOM-only `tsconfig.dashboard.json`, bundled by `scripts/build-dashboard.mjs` to the entry `public/dashboard/app.js` and its `chunks/`): sign-in and sign-up through Better Auth, then the console: top bar pages (inbox, insights, overview, settings) and a settings sub-nav in three groups, this app (general, install & domains, widget, ai analysis, alerts, data), account (agent access, integrations, team, billing & usage) and you (account & security).

## Routes

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/health` | none | liveness (D1 answers) |
| GET | `/health/cron` | none | 503 when a scheduled job is stale |
| POST | `/api/submit` | `x-api-key` | store + enqueue analysis (requires a verified Turnstile token or a report grant) |
| POST | `/api/report-grant` | `x-api-key` | verify one Turnstile token and return a report grant plus one upload ticket per requested attachment |
| PUT | `/api/screenshot` | `x-api-key` + ticket | upload a PNG to R2 |
| PUT | `/api/replay` | `x-api-key` + ticket | upload session-replay JSON to R2 |
| GET | `/api/config` | `x-api-key` | `{ mode, turnstileSiteKey, turnstileCData, showBranding, theme }` for the SDK |
| POST/GET | `/api/auth/*` | none / cookie | Better Auth sign-up, sign-in, session, sign-out, reset, verification |
| GET | `/api/issues`, `/api/issues/:id` | session | the grouped inbox and one issue with its occurrences |
| GET | `/api/submissions`, `/api/submissions/:id` | session | individual reports |
| GET | `/api/screenshot/:id`, `/api/replay/:id` | session | stream the attachment from R2 |
| POST/GET/PATCH/DELETE | `/api/projects`, `/api/projects/:id` | session | projects, domains, settings, notifications, webhook, export (`/export`) |
| POST/GET | `/api/projects/:id/tokens` | session (owner) | issue and list app tokens |
| GET/POST/DELETE | `/api/billing/*`, `/api/usage`, `/api/members`, `/api/account/*` | session | billing, usage, team, account access and deletion |
| GET | `/api/members/invite?token=` | invite token (no session), IP rate-limited | the invite preview a signed-out invitee sees: `{ ownerEmail, email }`, plus `joinBlocked` when the caller has a verified session; an unknown, revoked, expired or used token gets the same 404 |
| POST | `/api/billing/webhook` | Stripe signature | Stripe events: checkout sessions, subscription changes, paid invoices, refunds, disputes and customer deletion |
| POST | `/api/v1/bootstrap` | `Bearer st_…` | mint one access key |
| POST | `/api/v1/connect`, `/api/v1/connect/token` | none / `device_code` in the body | start a connect request and collect its result once (project, public token, snippet, Triage key) |
| GET | `/connect` | none | redirect to the dashboard approval screen |
| POST/GET | `/api/connect/*` | session (owner), same-origin JSON | lookup, approve, deny and follow a connect request |
| GET/PUT | `/api/v1/config`, `/api/v1/storage*` | `Bearer sk_…` | configuration and storage |
| POST | `/mcp` | `Bearer sk_…` | remote MCP server |
| GET | `/dashboard` | cookie/redirect | UI shell |

The public submission routes are authenticated with `x-api-key`, looked up as a D1-backed app token. The dashboard and project routes are guarded by the Better Auth session cookie and scoped to the signed-in workspace and role; the one exception is the invite preview, which the token alone opens (accepting an invite, `POST /api/members/accept`, still needs the session, and listing, inviting and removing members stay owner-only). `POST /api/submit` is also rate-limited and size-capped, and requires a Turnstile token (see [Turnstile bot protection](#turnstile-bot-protection)).

## Data model

D1 (migrations in `packages/server/migrations/`, applied ones frozen, new ones append-only from `0062`):

- `submissions` — the feedback rows; `issue_groups` — the shared issues they are grouped into, with the shared analysis, revision and tracker links.
- `user`, `session`, `account`, `verification` — Better Auth's tables.
- `projects` — `owner_id` references `user.id`; rows are queried through the workspace owner. Stores the allowed hosts (`domains`), the Turnstile settings and the AI settings (models and roles).
- `reporter_contacts`, `reporter_messages`, `reporter_suppressions` — reporter emails (see the reporter loop above); contacts and messages are removed with their report, app or account. `projects` also carries `notify_every_report`, `reporter_contact_enabled`, `reporter_privacy_url` and `reporter_fixed_notice`.
- `app_tokens` — per-project tokens; the raw `pk_…` value is stored (`token`) because it is a publishable key, so it stays visible and copyable in the dashboard; a deleted token is gone.
- `uploads` — the R2 objects and which report claims them; `usage_periods`, `resource_usage`, `resource_samples`, `usage_events`, `resource_settings` — metering; `billing_state`, `billing_topups`, `billing_audit` and `accounting_credit_journal` (the wallet ledger) — money; the funding tables and the other `accounting_*` tables have no writer and stay until a cleanup migration; `coding_runs`, `coding_calls` — coding runs; `management_keys`, `management_audit`, `connect_requests` — agent access; `cron_job_runs`, `email_sends`, `rate_limit_events` — operations.

## Turnstile bot protection

Submissions are gated by Cloudflare Turnstile. The challenge always runs on the platform host so that Cloudflare reports `testosaurus.dev` as the token's hostname whatever site hosts the widget:

1. `GET /api/config` returns the sitekey of the platform widget for the project's mode (invisible or managed, from the `TURNSTILE_PLATFORM_WIDGETS` secret) or the project's own BYOK sitekey, plus `turnstileCData` (the project id).
2. The SDK embeds `/turnstile` in an iframe (only when the config carries both the sitekey and the cdata), requests a fresh token per report (`action: submit_feedback`) and posts it with the report. A report with attachments sends the token to `POST /api/report-grant` instead and submits the returned grant.
3. `POST /api/submit` first checks the request `Origin` against the project's allowed addresses, then verifies the token with `siteverify` and requires success, the action, the platform hostname and the project id in `cdata`; a token without that cdata is refused. A report grant is the alternative credential: `/api/submit` accepts `grant` in place of the token and checks it against the project and the `clientSubmissionId`, without calling `siteverify`. Failures return `403` with a `code`; a non-empty `hp` honeypot field returns `400`.

Without `TURNSTILE_PLATFORM_WIDGETS` and `TURNSTILE_API_TOKEN` (local dev, tests) the Worker hands out Cloudflare's public test keys.

## Bindings & env

The bindings are `DB` (D1), `SCREENSHOTS` (R2), `ASSETS` (static assets), `DISTILL_QUEUE` (queue with a dead-letter queue), `EMAIL` (send_email) and eight rate-limit bindings. The complete table of bindings, `[vars]` and secrets — with defaults, which are required and what each one gates — is [Environment variables, secrets and bindings](deployment.md#environment-variables-secrets-and-bindings) in `docs/deployment.md`, enforced by `packages/server/scripts/check-env-docs.mjs`. Analysis uses one gateway: `LLM_GATEWAY_KEY` (fallback `LLM_KEY_VERCEL`), `LLM_GATEWAY_BASE_URL` and `LLM_DEFAULT_MODEL`; there is no provider registry.

## Serving the SDK bundle

`GET /testosaurus.js` is a static asset (`[assets]` → `./public`, in `wrangler.toml`), not a Worker route. It is served from the CDN edge cache with an **immutable** `Cache-Control: public, max-age=31556952, immutable` header (set by `public/_headers`), so a visitor's browser downloads the bundle at most once per version.

Because the bundle is cached immutably, the URL must be versioned or browsers keep the old bundle after an SDK update. Public HTML pages are authored with the marker `testosaurus.js?v=@SDK_VERSION@`. `packages/server/scripts/copy-sdk.mjs` copies the built SDK from `packages/sdk/dist/testosaurus.js` to `public/testosaurus.js` together with the on-demand chunks `testosaurus-screenshot.js` and `testosaurus-replay.js` (removing stale ones), writes `public/testosaurus.version.json` with the bundle's SHA-256 hash (`{ "hash", "url": "/testosaurus.js?v=<hash>" }`), and stamps the hash into every `testosaurus.js?v=` reference under `public/`. Integrations reference `testosaurus.js?v=<hash>`; the CI guard `scripts/check-sdk-synced.mjs` fails when the committed bundle or a chunk is stale, missing or untracked, a marker is un-stamped, or a page's `?v=` disagrees with `version.json`.

For local development, `npm run dev` (repo root) starts esbuild watch mode for the SDK (`packages/sdk/dist/`) and the dashboard (the entry `public/dashboard/app.js` and its `chunks/`) alongside `wrangler dev` (:8787) and the demo server (:5173), with no upfront full build. The watch loop does NOT run `copy-sdk.mjs` — stamping into `public/` happens only via `npm run build` at release/commit time.

The public docs pages (`public/docs/*.html`) and `public/docs/search-index.json` are generated by `packages/server/scripts/build-docs.mjs` from `packages/server/docs-src/` (a shared `skeleton.html`, a `manifest.json` listing pages/groups/excerpts, and per-page `article/*.html` fragments) as part of `npm run build` (the docs build stamps the current `?v=` hash into the pages it writes). Add or rename a page by editing the manifest and a fragment — the sidebar and search index update automatically. `changelog.html` is `preserveArticle`, so release entries injected by `release.mjs` survive regeneration.

## How the dashboard, queue and cron extend the base Worker

- **Dashboard + projects mount** — `createApp()` mounts every router under `/api/` (and `/mcp`) on the same Hono app, sharing the `Env` bindings. Better Auth is mounted the same way at `/api/auth/*`.
- **Queue consumer** — the default export is a single object: `fetch` forwards requests to the Hono app, `queue` forwards batches to `queueHandler`, and `scheduled` runs the two cron schedules. Cloudflare invokes the same module for HTTP, queue and cron events; the consumer is wired to `testosaurus-distill` in `wrangler.toml`.
