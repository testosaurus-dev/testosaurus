# Testosaurus Deployment

A step-by-step checklist for deploying the Testosaurus Worker (D1 + R2 + Queues) to Cloudflare, plus the reference an operator needs to rebuild or run it: every variable, secret and binding, the billing switches, and the checks that prove a deploy. Run the commands from the repo root unless noted.

## Prerequisites

- **Node.js ≥ 20**
- A **Cloudflare account** with the Worker, D1, R2, Queues and Email products available
- `packages/server/wrangler.toml` configured with a **real `database_id`** (see step 3)
- `npx wrangler` available (it's a dev dependency of `packages/server`)
- A **Vercel AI Gateway** key for analysis and coding runs (see [AI gateway](#ai-gateway))

## Ordered checklist

```bash
npm install
npm run build
npx wrangler d1 create testosaurus        # paste the returned database_id into packages/server/wrangler.toml
npx wrangler r2 bucket create testosaurus-screenshots
npx wrangler queues create testosaurus-distill
npx wrangler queues create testosaurus-distill-dlq
npx wrangler r2 bucket create testosaurus-backups
npx wrangler d1 migrations apply DB --remote --config packages/server/wrangler.toml
cd packages/server
npx wrangler secret put LLM_GATEWAY_KEY    # the Vercel AI Gateway key
npx wrangler secret put AUTH_SECRET        # Better Auth session signing secret (required before deploy)
npx wrangler secret put TURNSTILE_PLATFORM_WIDGETS # JSON with the two platform Turnstile widgets (required before deploy)
npx wrangler secret put OPERATOR_TOTP_SECRET # base32 TOTP seed for the operator step-up (required before deploy while OPERATOR_USER_IDS lists anyone)
npm run deploy
```

Step by step:

1. `npm install` — install all workspaces.
2. `npm run build` — build the Astro marketing site, SDK bundle, dashboard, and docs (writes `packages/server/public/`; the landing page at `/` is the Astro marketing site). The build ends with `check-public-integrity --links`, which fails on a leaked key, a dead host or a documentation link that does not resolve.
3. `npx wrangler d1 create testosaurus` — create the database. **Paste the returned `database_id` into `packages/server/wrangler.toml`** (replacing `<REPLACE-WITH-REAL-ID>`). Verify it's set with `npx wrangler d1 list` (do not re-run `d1 create` — the database already exists and the command will error).
4. `npx wrangler r2 bucket create testosaurus-screenshots` — create the screenshot bucket (binding `SCREENSHOTS`).
5. `npx wrangler queues create testosaurus-distill` — the analysis queue (binding `DISTILL_QUEUE`).
6. `npx wrangler queues create testosaurus-distill-dlq` — the dead-letter queue for failed analyses.
   `npx wrangler r2 bucket create testosaurus-backups` — the private backup bucket. Never bind it to the Worker; see [Backup, rollback and restore](#backup-rollback-and-restore) for its 30-day expiry rule.
7. `npx wrangler d1 migrations apply DB --remote --config packages/server/wrangler.toml` — apply schema migrations to a brand-new, empty remote D1 database (first setup only). Once the database holds data, migrations go through `npm run db:migrate:remote` only. `0000_baseline` and `0050` upwards are applied and frozen: never edit, squash or delete them; a schema change is a new append-only migration numbered above the highest locked one (the rule started at `0062`) that keeps existing rows valid.
8. `cd packages/server` — the remaining commands run from the server package.
9. `npx wrangler secret put LLM_GATEWAY_KEY` — the Vercel AI Gateway key (`LLM_KEY_VERCEL` is still read as a fallback name). Skip it and analysis is skipped with the reason `ai_gateway_missing`; submissions are still stored.
10. `npx wrangler secret put AUTH_SECRET` — the Better Auth session signing secret. **Required**: the Worker's `createAuth` throws at request time if `AUTH_SECRET` is unset (it never falls back to a default secret in Workers), so login fails until this is set. Generate one with `openssl rand -base64 32`.
11. Set `APP_BASE_URL` in `packages/server/wrangler.toml [vars]` to the Worker's public base URL (production: `https://testosaurus.dev`) and commit it. The Worker reads this value from `[vars]`, so a URL set in your shell never reaches the deployed Worker — the committed value is what ships. The deploy guard (below) fails the deploy while it is missing or points at localhost.
12. `npx wrangler secret put TURNSTILE_PLATFORM_WIDGETS` — the two platform Turnstile widgets every auto project shares, as JSON. **Required**: the deploy guard refuses a production deploy without it. See [Turnstile bot protection](#turnstile-bot-protection) for the format and how to create the widgets. `TURNSTILE_API_TOKEN` is optional and only serves the one-time cleanup of legacy per-project widgets.
13. `npx wrangler secret put OPERATOR_TOTP_SECRET` — the base32 seed for the platform operator step-up. **Required** while `OPERATOR_USER_IDS` lists anyone: the deploy guard refuses a production deploy without it, and every operator tool answers `403 operator_step_up_unavailable`. See [Platform operator step-up](#platform-operator-step-up) to generate it and add it to your authenticator.
14. If you are updating an **existing deployment** that used the old static key: replace it with a dashboard-issued app token — create a token under **settings → install & domains → App tokens** (see `docs/sdk-guide.md`), then update your page's `apiKey` to that token. The submit path only accepts dashboard-issued D1-backed tokens.
15. `npm run deploy` (no arguments) — guard-check, typecheck, a fresh SDK build and the sync checks, then the full build (through `wrangler.toml [build]`) and publish (see below).

Maintainers keep their own list of personal markers (names, addresses, internal hostnames) outside the repository, so that the repository never names them. `check-public-integrity` reads it from the file named by `TESTOSAURUS_PUBLIC_DENY_FILE`, or from `~/.config/testosaurus/public-deny.txt`: one case-insensitive literal per line, lines starting with `#` ignored. When the file exists, the check fails if any entry appears in the public files it scans, in the non-test sources under `packages/server/src`, in `packages/server/docs-src` or in `packages/marketing/src`, and reports the file, the line and `deny-list entry N` (the line number in the deny-list file) without printing the literal. Without the file the check prints one line saying it skipped the personal-marker check and passes.

## Environment variables, secrets and bindings

Every key of the `Env` interface in `packages/server/src/types.ts`, every key the Worker reads through `secretsOf` in `src/config.ts`, and every variable and binding in `wrangler.toml` has a row below. `node packages/server/scripts/check-env-docs.mjs` fails when one is missing, so a new key cannot ship undocumented. Kind: `var` is a plain value in `wrangler.toml [vars]`, `secret` is set with `npx wrangler secret put` (or `.dev.vars` locally), `binding` is a Cloudflare resource. Amounts named *micros* are micro-EUR (1 EUR = 1,000,000).

### Bindings

| Key | Kind | Default | Required | Purpose |
| --- | --- | --- | --- | --- |
| `DB` | binding (D1 `testosaurus`) | none | yes | The application database. Migrations live in `packages/server/migrations`. |
| `SCREENSHOTS` | binding (R2 `testosaurus-screenshots`) | none | yes | Screenshots under `shots/<project>/<id>.png` and replays under `replays/<project>/<id>.json`. |
| `ASSETS` | binding (static assets, `./public`) | none | yes | Serves the marketing site, docs, dashboard bundle and SDK. |
| `DISTILL_QUEUE` | binding (queue `testosaurus-distill`) | none | yes | Analysis jobs. Consumer: `max_batch_size` 10, `max_retries` 3, `retry_delay` 60 s, dead-letter queue `testosaurus-distill-dlq`. |
| `EMAIL` | binding (`send_email`) | none | no | Cloudflare Email Service: alerts, verification, password reset, billing and beta notices. Without it every send is logged as `email.failed` with the code `unbound`. |
| `RATE_LIMITER` | binding (rate limit, 60 per 60 s) | none | yes | Per-IP limit on `/api/submit`, `/api/report-grant`, `/api/screenshot` and `/api/replay`, the per-token submit limit (key `token:<id>`) and the sign-up throttle. The connect flow also spends it on polls (key `connect-poll:<device code hash>`, answered with `slow_down`), on unknown device codes (key `connect-miss:<ip>`, answered with 429) and on the approval screen's status poll (key `connect-status:<user id>`). |
| `SUBMIT_LIMITER` | binding (rate limit, 5 per 60 s) | none | no | Per-visitor limit on `POST /api/submit`, keyed by token and client address (IPv6 per /64). Required: without the binding `POST /api/submit` returns 500 and stores nothing. |
| `UPLOAD_LIMITER` | binding (rate limit, 30 per 60 s) | none | yes | Upload limit, spent per visitor and then on the shared `token:<id>` key. |
| `MINT_LIMITER` | binding (rate limit, 5 per 60 s) | none | yes | Minting access keys, per user. The connect approval screen also spends it per user: lookup, Allow and Deny each look a code up, so all three are charged to `connect-lookup:<user id>`, which keeps an account to 5 guesses a minute in total, and Allow and Deny are charged to `connect-decide:<user id>` as well. |
| `BOOTSTRAP_LIMITER` | binding (rate limit, 5 per 60 s) | none | yes | `POST /api/v1/bootstrap`, per account, and `POST /api/v1/connect`, per client address (IPv6 reduced to its /64, key `connect-start:<ip>`). |
| `API_V1_LIMITER` | binding (rate limit, 60 per 60 s) | none | yes | `/api/v1/*`, per access key. |
| `MCP_LIMITER` | binding (rate limit, 120 per 60 s) | none | yes | `/mcp`, per access key. |
| `BILLING_LIMITER` | binding (rate limit, 5 per 60 s) | none | yes | Checkout, top-up, portal and account-deletion billing calls, per user. |

### Core, gateway and AI

| Key | Kind | Default | Required | Purpose |
| --- | --- | --- | --- | --- |
| `AUTH_SECRET` | secret | none | yes | Better Auth session signing; also derives the key that encrypts stored GitHub and Linear tokens and signs asset links. Rotating it signs everyone out and invalidates the stored tokens. |
| `APP_BASE_URL` | var | `http://localhost:8787` when unset | yes | Public base URL for cookies, OAuth redirects, email links and asset links. The deploy guard rejects a missing or localhost value. Better Auth answers only to this host (and to `localhost` and `127.0.0.1` on the same port when it is a loopback address), ignores `X-Forwarded-Host` and `X-Forwarded-Proto`, and, when it is https, names its cookies with the `__Host-` prefix (`__Host-better-auth.session_token`), so a sibling subdomain cannot plant a session cookie. A plain `wrangler dev` run uses the production value, so set `APP_BASE_URL=http://127.0.0.1:8787` in `.dev.vars` for it; the smoke environment already does. |
| `ALLOWED_ORIGINS` | var | `*` when unset; committed: the production origin plus two local dev origins | no | Platform-wide CORS allow-list. Integrators do not need to be added here: each project's **allowed addresses** are honoured per token. Extra platform origins can also be added by an operator in the dashboard. |
| `LLM_GATEWAY_KEY` | secret | none | for analysis | Vercel AI Gateway key. |
| `LLM_KEY_VERCEL` | secret | none | no | Fallback name for the gateway key; production still uses it. |
| `LLM_GATEWAY_BASE_URL` | var | `https://ai-gateway.vercel.sh/v1` | no | OpenAI-compatible gateway base URL. |
| `LLM_DEFAULT_MODEL` | var | `openai/gpt-4o-mini` | no | Model used when a project leaves its Default role unset. It must stay in the model catalog. |
| `AI_PRICE_MULTIPLIER` | var | `1.05` | no | Platform fee multiplier applied to catalog token rates. |
| `AI_DAILY_CAP_MICROS` | var | `250000` (€0.25) | no | Daily AI spend cap per workspace per UTC day; internal workspaces are exempt. One value for every plan. |
| `AI_UNBILLED_DAILY_CAP_MICROS` | var | `100000` (€0.10) | no | Daily limit per workspace per UTC day on AI calls that failed without an answer; recorded unbilled at their upper bound (prompt estimate plus max_tokens); reaching it skips analysis with ai_daily_cap until 00:00 UTC; internal workspaces exempt. |
| `AI_CREDIT_FREE_MICROS` | var | catalog value (€1.00) | no | Overrides Free's monthly AI cost safety limit (internal, never sold or shown as a price). |
| `AI_CREDIT_PRO_MICROS` | var | catalog value (€5.00) | no | Overrides Pro's monthly AI cost safety limit (internal, never sold or shown as a price). |
| `DISTILL_JSON_SCHEMA` | var | unset (committed: `off`) | no | `off` makes the analysis request ask for `json_object` instead of a JSON schema. A model that answers 400 is retried once without `response_format` either way. |
| `OPERATOR_EMAIL` | var | none | no | Receives the Monday metrics digest, billing alerts, beta-expiry notices and dead-letter notices. Use a role mailbox, never a personal address: the value is public in `wrangler.toml` (production: `ops@testosaurus.dev`, delivered through Cloudflare Email Routing). |
| `OPERATOR_USER_IDS` | var | none | no | Comma-separated user ids of platform operators (beta access, offers, platform origins). Each session also needs the authenticator step-up before any operator tool answers; see [Platform operator step-up](#platform-operator-step-up). |
| `OPERATOR_TOTP_SECRET` | secret | none | yes while `OPERATOR_USER_IDS` lists anyone | Base32 TOTP seed (at least 16 bytes) for the operator step-up. Without a usable value every operator tool answers `403 operator_step_up_unavailable`. Never put it in `[vars]`: the deploy guard refuses that, and it refuses a deploy without the secret while operators are listed. The smoke environment sets the public RFC 6238 test seed in `[env.smoke.vars]`. |
| `DASHBOARD_FEEDBACK_PROJECT_ID` | var | none | no | Id of the project (app) that receives "Report a problem" reports from the console and from the public site. When set, every signed-in console user sees "report a problem" in the account menu and palette (with their address pre-filled for the optional "Email me about this report", never pre-ticked), and `GET /api/site-feedback-key` hands the public pages the project's oldest standard (passive) app token. That key is public by design, like any widget key; the docs' live demo keeps its own demo key. Screenshot and replay uploads for that project are refused (`captures_off`) and `/api/config` answers `captures: false`, because console screens show customers' data. Unset in local dev, smoke and unit tests, which keeps the feature off. |

### Limits, abuse and usage

| Key | Kind | Default | Required | Purpose |
| --- | --- | --- | --- | --- |
| `TOKEN_DAILY_SUBMIT_LIMIT` | var | `500` | no | Reports per token per UTC day; `0` disables. Answers 429 `daily_limit`. |
| `SPAM_BURST_LIMIT` | var | `10` | no | Reports per token per window; `0` disables. Answers 429 `rate_limited`. |
| `SPAM_BURST_WINDOW` | var | `60` | no | Burst window in seconds. |
| `PLAN_SUBMISSION_LIMIT_FREE` | var | catalog value (100) | no | Overrides the monthly submission allowance of Free; empty keeps the default. |
| `PLAN_SUBMISSION_LIMIT_PRO` | var | catalog value (10,000) | no | The same for Pro. |
| `PLAN_SUBMISSION_LIMIT_ENTERPRISE` | var | catalog value (100,000) | no | The same for Enterprise. |
| `OVERAGE_MICROS_PER_SUBMISSION` | var | `1000` (€0.001) | no | Overage rate per submission. |
| `OVERAGE_MICROS_PER_GB` | var | `200000` (€0.20) | no | Overage rate per GB-month of storage. |
| `BALANCE_WARN_MICROS` | var | `2000000` (€2.00) | no | Managed-run credit balance (past top-ups or granted credit) below which the low-credit email is sent. |
| `CONNECT_FLOW` | var | unset (committed: `on`) | no | Kill switch for connecting a coding agent with one approval (see "Connect a coding agent" below). `on` serves the connect routes. Any other value makes `POST /api/v1/connect`, `POST /api/v1/connect/token` and `/api/connect/*` answer 404 `{"error":"not found"}` and sends `GET /connect` to `/docs/agents`. The same one-line commit in `[vars]` and `[env.smoke.vars]` flips it. |
| `FREE_PROJECT_LIMIT` | var | unused | no | Declared in the `Env` type but no longer read; use `PLAN_PROJECT_LIMIT_<PLAN>`. |
| `STORAGE_QUOTA_BYTES` | var | unused | no | Declared in the `Env` type but no longer read; use `RESOURCE_INCLUDED_STORAGE_<PLAN>`. |
| `STORAGE_OBJECT_LIMIT` | var | unused | no | Declared in the `Env` type but no longer read; use `RESOURCE_HARDCAP_STORAGE_<PLAN>`. |

Four more families are read by computed name, so they have no row of their own: `PLAN_PROJECT_LIMIT_<PLAN>` overrides the project limit, `RESOURCE_INCLUDED_<RESOURCE>_<PLAN>` the included allowance, `RESOURCE_HARDCAP_<RESOURCE>_<PLAN>` the hard cap and `RESOURCE_RATE_MICROS_<RESOURCE>` the overage rate, where `<PLAN>` is `FREE`, `PRO` or `ENTERPRISE` and `<RESOURCE>` is `SUBMISSIONS`, `STORAGE`, `AI`, `SEATS` or `RETENTION`.

### Integrations and bot protection

| Key | Kind | Default | Required | Purpose |
| --- | --- | --- | --- | --- |
| `GH_CLIENT_ID` | var or secret | none | for GitHub | GitHub OAuth app client id. |
| `GH_CLIENT_SECRET` | secret | none | for GitHub | GitHub OAuth app secret. |
| `LIN_CLIENT_ID` | var or secret | none | for Linear | Linear OAuth app client id. |
| `LIN_CLIENT_SECRET` | secret | none | for Linear | Linear OAuth app secret. |
| `TURNSTILE_PLATFORM_WIDGETS` | secret | none | yes | JSON with the platform `invisible` and `managed` widgets (`sitekey` and `secret` each). Not part of the `Env` type; read through `secretsOf`. The deploy guard refuses a deploy without it. |
| `TURNSTILE_API_TOKEN` | secret | none | no | Cloudflare token (Turnstile edit) for the one-time cleanup of legacy per-project widgets. |
| `TURNSTILE_ACCOUNT_ID` | var | none | with the token | Cloudflare account that owns those widgets. |

### Billing

| Key | Kind | Default | Required | Purpose |
| --- | --- | --- | --- | --- |
| `BILLING_MODE` | var | `beta` | yes | `live` or `sandbox` enable Stripe purchases (with a matching `rk_live_`/`sk_live_` or `rk_test_`/`sk_test_` key); anything else is `beta`, which turns every Stripe call and webhook off: purchases answer 503 and no payment is required. |
| `STRIPE_SECRET_KEY` | secret | none | yes while `BILLING_MODE` is `live` or `sandbox` (the deploy guard refuses a deploy without it) | Restricted Stripe key (`rk_live_…`) with the permissions listed under Stripe billing. |
| `STRIPE_WEBHOOK_SECRET` | secret | none | yes while `BILLING_MODE` is `live` or `sandbox` (the deploy guard refuses a deploy without it) | Signing secret of the webhook endpoint. Until set the webhook answers 503. |
| `STRIPE_PRODUCT_PRO` | var | none | for billing | Stripe product id of Pro; paid invoices must match it. |
| `STRIPE_PRICE_PRO` | var | none | for billing | Stripe price id of the monthly Pro subscription. |

## GitHub integration (optional)

Raising feedback as GitHub issues, and running coding runs, needs a GitHub OAuth App:

1. Register an OAuth App on GitHub (Settings → Developer settings → OAuth Apps → **New OAuth App**). Set the **Authorization callback URL** to `{APP_BASE_URL}/api/integrations/github/callback`. The dashboard asks for the `repo` scope when raising issues, and for `repo workflow` when a project owner connects for coding runs (workflow install, dispatch and draft pull requests).
2. Set the client credentials as secrets:

   ```bash
   npx wrangler secret put GH_CLIENT_ID
   npx wrangler secret put GH_CLIENT_SECRET
   ```

3. `APP_BASE_URL` must be the real public URL (step 11) — it builds the OAuth `redirect_uri`, so without it the authorization callback is invalid.

Until the credentials exist, **settings → integrations** answers "GitHub OAuth is not configured" (503) when you click Connect. GitHub tokens are encrypted with a key derived from `AUTH_SECRET`, so rotating `AUTH_SECRET` invalidates stored GitHub tokens — reconnect from **settings → integrations** afterwards.

## Linear integration (optional)

Raising feedback as Linear issues needs a Linear OAuth application:

1. Register an OAuth application in Linear (Settings → Workspace → Security → OAuth applications). Set the **Redirect URI** to `{APP_BASE_URL}/api/integrations/linear/callback` and request the `read` and `issues:create` scopes.
2. Set the client credentials as secrets:

   ```bash
   npx wrangler secret put LIN_CLIENT_ID
   npx wrangler secret put LIN_CLIENT_SECRET
   ```

3. `APP_BASE_URL` must be the real public URL (step 11) — it builds the OAuth `redirect_uri`, so without it the authorization callback is invalid.

Note: Linear access tokens expire after 24 hours; the stored refresh token is used to refresh at raise time. Tokens are encrypted with a key derived from `AUTH_SECRET`, so rotating `AUTH_SECRET` invalidates stored Linear tokens — reconnect from **settings → integrations** afterwards.

## Abuse-prevention config (all in `packages/server/wrangler.toml [vars]`)

The order on `POST /api/submit` is: payload size (100 KB) and shape, link-only and honeypot checks, the request `Origin` against the project's allowed addresses (`403 domain_mismatch`), the Turnstile token or report grant, a known `clientSubmissionId` (answers `200` with the first id, nothing counted twice), the per-token and per-visitor limiters, the burst cap, the daily cap, the monthly allowance, then one atomic insert.

- `ALLOWED_ORIGINS` — platform-wide CORS allow-list. A browser origin is also allowed when it matches the allowed addresses of the project that owns the `apiKey`, so integrators are added per project in **settings → install & domains**, not here. CORS only constrains browser clients — a stolen token used from a non-browser client (curl, a server) isn't limited by it; the per-token and per-visitor limits and the storage quota are the real abuse defenses.
- `TOKEN_DAILY_SUBMIT_LIMIT` — per-token daily cap (D1 count by UTC day), `0` disables, default 500. Answers `429 daily_limit`. Independent of the monthly meter; the daily cap applies first.
- `SPAM_BURST_LIMIT` / `SPAM_BURST_WINDOW` — per-token burst cap (default 10 reports per 60 s). `0` disables it. Answers `429 rate_limited`. Exact duplicates are not rejected: a resend carries the same `clientSubmissionId` and is answered with the first copy, and repeated honest reports are grouped into one issue without an AI call.
- `SUBMIT_LIMITER` — 5 reports per 60 s per token and client address (IPv6 reduced to its /64), `429 rate_limited`. `RATE_LIMITER` also spends one unit per token on `token:<id>`.
- `UPLOAD_LIMITER` — an upload needs a valid, unexpired single-use ticket from `POST /api/report-grant` (`403 ticket_invalid`), and a ticket that was already used answers `409 ticket_used` before any limiter is spent. Uploads then spend it per visitor first and the shared `token:<id>` key only after the empty, size and type checks and the visitor's unattached-upload budget pass and the ticket's upload row is claimed (30 objects or 30 MiB per visitor and 300 objects or 300 MiB per project, counted over the last hour; the project figure applies only to projects on Turnstile test keys). Screenshots must be PNG (2 MB), replays a JSON array (10 MB).
- `PLAN_SUBMISSION_LIMIT_<PLAN>` — per-plan monthly submission allowances (defaults 100 / 10,000 / 100,000). Empty keeps the plan default.
- `OVERAGE_MICROS_PER_SUBMISSION` — overage price per submission above the allowance, default 1000 (€0.001). `OVERAGE_MICROS_PER_GB` — per GB-month of storage above the allowance, default 200000 (€0.20).
- Unattached uploads older than 48 hours, reports and uploads older than the plan's retention, and `rate_limit_events` and `email_sends` rows older than 7 days are deleted by the daily cron. The daily `purgeConnectRequests` task deletes pending connect requests an hour after they expired and every other connect request a little under six days after it expired.

## Management API (agent-native configuration)

The management API lets an AI agent (or curl) read and converge account configuration declaratively. Three credential classes:

- **`pk_…` app tokens** — publishable embed keys that collect reports; stored in plaintext so the dashboard can list and copy them. Read-only for configuration.
- **`sk_…` access keys** — minted in the dashboard under **settings → agent access → Access keys** (or through **Connect a coding agent**). The plaintext is shown **exactly once** and never stored (only a SHA-256 hash and an 8-character prefix). Revoke from the same view. Sent as `Authorization: Bearer sk_…`.
- **`st_…` bootstrap tokens** — single-use, 30-minute TTL, minted by the **Connect a coding agent** card (settings → agent access) and embedded in a copyable prompt. They can only mint one `sk_` key via `POST /api/v1/bootstrap` (no config read/write power). A prompt made without an intent mints a Triage key (`readonly` 1, `scope` `triage`, named `agent triage <date>`: it reads reports and records fixes with `record_fix`, and every other write answers `readonly key`); with an intent it mints a full key (`agent setup <date>`, `scope` `full`). Reuse after success → 401.

### Routes

| Route | Auth | Purpose |
|---|---|---|
| `POST /api/v1/bootstrap` | `Bearer st_…` | consume a bootstrap token, mint exactly one `sk_` key, return `{key, readonly, scope, account}` |
| `POST /api/v1/connect` | none | start a connect request (device flow, RFC 8628 semantics): returns `{device_code, user_code, verification_uri, verification_uri_complete, expires_in, interval}`; 400 `invalid_request`, 429 `rate_limited`, 503 `temporarily_unavailable` |
| `POST /api/v1/connect/token` | `device_code` in the body | poll: `authorization_pending`, `slow_down`, `access_denied`, `expired_token`, `invalid_grant`, `invalid_request` (400) or 429 `rate_limited`; the first poll after the owner approved mints one Triage `sk_` key and returns the project, the public app token, the widget snippet and the key, once |
| `GET /connect` | none | redirect to `/dashboard/?connect=<code>&agent=<client>` (an invalid code goes to `/dashboard/?connect=`), or to `/docs/agents` while the flag is off |
| `POST /api/connect/lookup`, `POST /api/connect/approve`, `POST /api/connect/deny`, `GET /api/connect/requests/:id` | session (verified owner), same-origin JSON on POST | the approval screen: show a request, allow or deny it, and follow an approval until the agent collects it |
| `GET /api/v1/config` | `Bearer sk_…` | full config document (projects with ids, domains and tokens) + `ETag` (SHA-256) |
| `PUT /api/v1/config` | `Bearer sk_…` | converge server state to the posted document, returns `{diff, document}` |
| `GET /api/v1/storage` | `Bearer sk_…` | storage usage + quota + owner-scoped object list (size DESC, ≤500 rows, `truncated` flag) |
| `DELETE /api/v1/storage/objects/:ref` | `Bearer sk_…` | delete one R2 object + its `uploads` row; 404 on unknown/foreign refs |
| `POST /api/v1/storage/clear` | `Bearer sk_…` | `{"project": "<name>"}` — clear one named project's storage + submissions, returns `{deletedObjects, deletedSubmissions}` |
| `/mcp` (POST, JSON-RPC) | `Bearer sk_…` | remote MCP server (streamable HTTP) with 31 tools, listed in `docs/mcp.md` |

`/api/v1/*` and `/mcp` send **no CORS headers** and require no session cookie. They are rate limited by the Cloudflare rate-limit bindings: 60/min per `sk_` key (`API_V1_LIMITER`), 5/min per account on bootstrap (`BOOTSTRAP_LIMITER`), 120/min per key on `/mcp` (`MCP_LIMITER`). `POST /api/v1/connect` and `POST /api/v1/connect/token` are rate limited per client address and per device code (see the limiter rows above). The full agent playbook (auth model, bootstrap exchange, Claude Code + Codex registration, curl fallback, config schema, error table) is the [agent skill](../packages/server/public/docs/agent-skill.md) served from the Worker at `/docs/agent-skill.md`.

**`sk_` secrets guidance:** access keys are server-side only — never put one in a client bundle or page source. Rotate a compromised key by revoking it (**settings → agent access → Access keys**) and minting a replacement; revocation is immediate. Every change, every report and attachment read through `list_reports`, `get_report` and `get_asset`, and every denied write is recorded in `management_audit` against the key; there is no viewer for it yet.

### Connect a coding agent (device flow)

A coding agent starts a request with `POST /api/v1/connect` (`client`, `device_name`, `app.name`, `app.framework`, `app.domains`; bodies are limited to 4 KB) and polls `POST /api/v1/connect/token` every 5 seconds. The human opens `GET /connect?code=…`, which redirects to the dashboard approval screen, and signs up or in, checks the code and clicks **Allow** or **Deny**. **Allow** runs one atomic D1 batch that creates a project within the plan limit (or reuses a chosen project), merges the requested hosts into its allowed addresses (at most 20; a `*` among the requested hosts is refused, but a `*` the project already has stays and the hosts are appended to it) and reuses its oldest live public app token or creates one. The first successful poll mints one Triage key in a second atomic batch and returns everything in one compact JSON line, once; a second poll answers `invalid_grant`.

- **Codes.** The device code is `dc_` plus 48 hex characters and is stored as a SHA-256 hash. The user code is 8 consonants shown as `XXXX-XXXX`, stored as an HMAC keyed by `AUTH_SECRET`. No table holds a plaintext code or an `sk_` key. A request lasts 900 seconds, and an approval gives the agent at least 120 more seconds.
- **Table.** `connect_requests` (migration `0068`). Pending rows are deleted an hour after they expire and every other row a little under six days after (seven days, less the day between two daily runs, an hour of slack and the 17 minutes a request can live), by a cleanup after each start and by the daily `purgeConnectRequests` task. The table keeps the approximate city and country of the requesting agent, the approver and the collector for that time, so none of them is kept longer than seven days from the start of the request, which is the period the privacy policy states.
- **Answers the approval screen must handle.** In a pending lookup, `requester` and `viewer` hold a `country` and a `city` that can each be `null`, and a `country` can be `T1` (Tor). `plan.projectLimit` is `9007199254740991` (`Number.MAX_SAFE_INTEGER`) for a plan without a project limit. `projects` never holds an archived project, and a project's `domains` can hold `*`. `suggested` is `null` when the plan has no room and every project is archived. An approved or consumed lookup answers `project: null` when the project has been deleted since. `GET /api/connect/requests/:id` answers 404 for a pending or denied request, because only approved, consumed and expired requests have a status to follow.
- **Location.** The country and city come from Cloudflare's `request.cf` and are stored as sent, except that `XX` (unknown) and anything that is not two capital letters are stored as no country. `T1`, Cloudflare's code for Tor, is kept as a country of its own, so a request started over Tor differs from every real country and the approver must confirm it, and the email names it as the Tor network.
- **Limits.** At most 5,000 live pending requests exist at once (503 beyond that). The per-key limiter uses are in the `RATE_LIMITER`, `MINT_LIMITER` and `BOOTSTRAP_LIMITER` rows above.
- **Trail.** The audit rows are `connect.approved`, `connect.denied`, `connect.consumed` and `key.minted` (with `via: connect`). The activation events are `connect_started`, `connect_approved`, `connect_denied`, `agent_connected`, `mcp_key_created`, plus `project_created` and `token_minted` when the approval created a project. The owner gets an `agent_connected` email (at most 10 a day per address) when the key is minted.
- **Kill switch.** `CONNECT_FLOW` (variables table above).

### Document semantics (v1)

```jsonc
{
  "version": 1,
  "projects": [
    {
      "id": "…",                    // optional; matched before the name
      "name": "my-app",             // must exist; add "create": true to auto-create (plan project limit capped)
      "domains": ["app.example.com"],  // the project's allowed addresses (hosts only)
      "distillEnabled": true,
      "fixMerges": { "detect": true, "markShipped": false },
      "tokens": [ { "name": "prod", "mode": "active" } ],
      "pruneTokens": false
    }
  ]
}
```

- **Reconciliation, not replacement of the whole DB.** A project's `domains` list replaces its allowed addresses, so a PUT keeps the ones it already has. `tokens` converge additively: missing names are created, listed modes are applied, and live tokens that are not listed stay (the widget token installed on a site survives) unless the project sets `"pruneTokens": true`. An entry with a `tokenId` from the GET renames that token in place.
- **`fixMerges`.** `fixMerges` is optional; an entry without it keeps the stored values, and `markShipped: true` needs `detect: true`: any change that would leave `markShipped` on with `detect` off is refused with 422, including `detect: false` while `markShipped` is stored on.
- **There is no account-wide origin list.** A non-empty `account.origins` is rejected with **422**: allow a site by adding its hostname to the project's `domains`. Platform-wide extra origins are an operator action in the dashboard and `ALLOWED_ORIGINS`.
- **Empty array = no change at every level.** Omitted keys are untouched. Explicit `null`: `tokens: null` deletes every live token in the project, `domains: null` clears its domains. `projects: null` (or a `null` entry) is rejected with **422** — project deletion is not supported via the API.
- **Domain strings** are stored as normalised hostnames (`https://app.example.com/path` → `app.example.com`); `*` and `localhost` are kept so a GET → PUT round-trip never 422s. Whitespace-only strings and control characters are rejected (422); an explicit non-http(s) scheme gets **403**.
- **Token `pk_` values never appear in GET responses or audit rows.** When an apply creates a token, the plaintext is returned exactly once in `minted: [{name, token}]`; re-applying is a no-op.
- **Idempotent:** re-applying the same document returns a zero diff. Send the `ETag` from GET as `If-Match` on PUT for optimistic concurrency — mismatch → **412**. Last-write-wins without it.

### Errors

Uniform `{"error": "<message>"}`: `401` bad/unknown/revoked key, `403` invalid domain scheme (or project limit), `404` unknown project, token or storage ref, `409` duplicate token name within a project, `422` schema or size violations (max 50 projects, 10 tokens per project), unparseable JSON, a non-empty `account.origins`, `429` rate limited. Every apply — accepted or rejected — writes a `management_audit` row (`config.apply` / `apply.rejected`).

## Platform operator step-up

A platform operator is a verified account listed in `OPERATOR_USER_IDS`. The password alone no longer opens operator tools: each browser session also enters a code from an authenticator app (TOTP) once, and that step-up lasts 12 hours.

**Gated (powers).** Without a step-up these answer `403` with the code `operator_step_up_required`, and while the server has no usable `OPERATOR_TOTP_SECRET` they answer `403` with `operator_step_up_unavailable`. Either way they read and change nothing.

- `GET /api/operator/beta` and every `POST /api/operator/beta/*` (invitations, revocations, extend, grants, end, internal access)
- `POST /api/operator/accounts/confirm-email`
- `GET /api/operator/offers` and every `POST /api/operator/offers/*` (settings, discount links, referral reviews)
- `GET`, `POST` and `DELETE /api/origins*` (platform origins)
- `GET /api/ops/rate-limits` and `GET /api/ops/metrics`
- `POST /api/operator/turnstile/cleanup`

**Not gated (hints).** `GET /api/account/access` still reports `operator: true` and the operator's own `feedbackWidget`, the console still shows the operator menu entries and the platform origins card, the dashboard report-a-problem widget still refuses captures, and operator mail still goes to `OPERATOR_EMAIL`. None of these reads or changes platform data.

**Set it up.** Generate a seed of 20 random bytes (32 base32 characters; anything under 26 characters, which is 16 bytes, is refused):

```
python3 -c "import base64,os;print(base64.b32encode(os.urandom(20)).decode())"
```

Store it with `npx wrangler secret put OPERATOR_TOTP_SECRET` in `packages/server`, then add the same seed to your authenticator, by hand or as this URI (a QR code of it works too):

```
otpauth://totp/Testosaurus:operator?secret=<SECRET>&issuer=Testosaurus&algorithm=SHA1&digits=6&period=30
```

**Step up.** The console asks for the code when an operator tool needs it (`Enter your authenticator code`). Underneath it calls `POST /api/operator/step-up` with `{"code":"123456"}`, which answers `200 {"steppedUp": true, "expiresAt": "..."}` and stores the step-up in D1 (`operator_step_ups`) against the session. It lasts 12 hours for that session only. Signing out, signing out other sessions, a password reset and account deletion clear it, and a new sign-in needs a new code.

**Codes.** RFC 6238 with SHA-1, 6 digits and 30-second steps. The current step and one either side are accepted, and each step is accepted only once across the whole platform, so a code cannot be replayed, not even by another session.

**Limits.** Every attempt counts, per operator account: at most 5 per 60 seconds and at most 20 per 24 hours. A success resets both. Over the limit the route answers `429` with the code `rate_limited` and a `Retry-After` header (60 seconds, or the rest of the 24-hour window). The trade-off: someone who has the password can spend the 20 attempts and keep the real operator out for up to 24 hours. To recover, reset the operator password (which ends that person's sessions), then clear the counter:

```
npx wrangler d1 execute DB --remote --command "DELETE FROM operator_step_up_attempts"
```

**Answers of `POST /api/operator/step-up`.**

| Status | `code` | Meaning |
| --- | --- | --- |
| `200` | none | Stepped up for 12 hours. |
| `400` | `operator_step_up_invalid` | Wrong, expired or already used code. |
| `429` | `rate_limited` | Too many attempts; wait for `Retry-After`. |
| `403` | `operator_step_up_unavailable` | `OPERATOR_TOTP_SECRET` is unset, not base32 or shorter than 16 bytes. The Worker logs `operator_step_up.secret_invalid` when it is set but unusable. |
| `403` | none | Not a platform operator (`Platform operator access required`). |

**Local use.** The smoke environment sets the public RFC 6238 seed `GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ` in `[env.smoke.vars]`, and the smoke helpers compute codes from it. A plain `wrangler dev` needs `OPERATOR_TOTP_SECRET` in `.dev.vars` to use operator tools. `.dev.vars` overrides `[env.smoke.vars]`, so never keep a different `OPERATOR_TOTP_SECRET` there while running the smoke suite.

## The deploy guard

`npm run deploy` in `packages/server` runs `scripts/deploy.mjs`, which runs these steps in order and stops at the first failure:

```
node scripts/check-app-config.mjs
npm run typecheck
npm run build -w testosaurus-sdk
node scripts/check-sdk-synced.mjs
node scripts/check-npm-sdk.mjs --warn
wrangler deploy
```

It refuses any argument: npm appends `npm run deploy -- ...` arguments to the last command, so `--triggers`, `--var`, `--routes` or `--config` would otherwise override what the guard just checked. Change `wrangler.toml`, commit, push and deploy instead.

`wrangler.toml [build]` runs `npm run build` inside `wrangler deploy` (and before `wrangler dev` and `wrangler deploy --dry-run`), so a deploy never serves a stale committed bundle. The SDK build step writes only the git-ignored `packages/sdk/dist`, so the guard's clean-tree check is unaffected.

`scripts/check-app-config.mjs` is the deploy guard. It checks everything at once, prints every problem with its fix, and has no override flag. It blocks the deploy when:

- `git status --porcelain` is not empty, `git fetch origin master` fails, or HEAD is not origin/master. Deploy only pushed master from a clean checkout.
- A git-ignored file sits under `packages/server/public` (for example `data-store.json` or `settings.json`). `wrangler deploy` uploads every file in the assets directory except those in `.assetsignore`, so it would ship.
- A migration listed in `packages/server/migrations.lock.json` changed (SHA-256, line endings ignored) or disappeared. Wrangler tracks migrations by file name, so production would silently skip an edited applied migration.
- A new migration is numbered at or below the highest locked one.
- A migration is not yet in the lock, `wrangler d1 migrations list DB --remote` still lists it as pending, or that command fails. Code that needs an unapplied migration never ships first: run `npm run db:migrate:remote` and commit the lock.
- `[env.smoke]` reuses a production D1 database id or name, R2 bucket, queue or route, or lacks `[env.smoke.triggers] crons = []`. Environments inherit triggers, so a smoke Worker would otherwise run the production crons against whatever it binds.
- `[triggers] crons` lacks `"0 3 * * *"` or `"*/5 * * * *"`.
- `wrangler secret list --format json` fails, or production lacks `AUTH_SECRET` or `TURNSTILE_PLATFORM_WIDGETS`. Without the first, asset links and stored integration tokens would use an empty key; without the second, auto projects would refuse every report, or accept any token once `TURNSTILE_API_TOKEN` is gone too.
- `BILLING_MODE` in `wrangler.toml [vars]` is `live` or `sandbox` and production lacks `STRIPE_SECRET_KEY` or `STRIPE_WEBHOOK_SECRET` (without the first every checkout and subscription read would fail; without the second every Stripe webhook would be rejected and no payment would be credited). The message names the missing secret and the `npx wrangler secret put` command. `beta` needs neither.
- `OPERATOR_USER_IDS` in `wrangler.toml [vars]` lists anyone and production lacks the `OPERATOR_TOTP_SECRET` secret (every operator tool would answer `403 operator_step_up_unavailable`), or `[vars]` sets `OPERATOR_TOTP_SECRET` (that would publish the operator second factor with the code).
- `APP_BASE_URL` in `packages/server/wrangler.toml [vars]` (the value that actually ships to the Worker) is missing or a localhost URL (`localhost` or `127.0.0.1`). Better Auth signs cookies and runs trusted-origin checks against it, so cookie-bearing requests (e.g. sign-out) would fail in production. A URL set in your shell never reaches the deployed Worker; set the real public URL in `wrangler.toml [vars]` and commit it.

The other deploy steps: `npm run build -w testosaurus-sdk` builds the SDK from the committed source, `check-sdk-synced.mjs` then fails when the committed SDK bundle differs from that fresh build, and `check-npm-sdk.mjs --warn` prints a warning while npm `testosaurus-sdk` is older than `packages/sdk` (without `--warn` it fails).

After `npm run build`, `npm run check:built` fails when `packages/server/public` differs from git, which proves the committed generated outputs match a fresh build. Resolve merge conflicts in generated files by rebuilding, never by hand-merging.

The guard checks that the required secrets exist, not their values: a wrong `AUTH_SECRET` or a widget JSON the Worker cannot parse still passes it. After `wrangler secret put TURNSTILE_PLATFORM_WIDGETS`, check that **settings → install & domains** shows bot protection as `on · Turnstile checks each report`.

## Backup, rollback and restore

Production D1 holds customer, billing and accounting records. It is never wiped or rebased, and every schema change starts with a backup.

### Applying migrations

```bash
cd packages/server
npm run db:migrate:remote
git add migrations.lock.json && git commit -m "chore: lock applied migrations" && git push origin master
npm run deploy
```

`db:migrate:remote` runs four steps and stops at the first failure:

1. `node scripts/check-app-config.mjs --preflight` refuses a dirty tree, a failed `git fetch origin master`, HEAD other than origin/master, an edited or deleted locked migration and a new migration numbered at or below the highest locked one. These checks run before anything reaches production: an edited migration that production already applied would be skipped silently, and a misnumbered one could never be locked afterwards.
2. `npm run db:backup` (`scripts/backup-d1.mjs`) records the current Time Travel bookmark (`wrangler d1 time-travel info testosaurus --json`) and exports the database (`wrangler d1 export testosaurus --remote`) to `~/testosaurus-backups/<UTC timestamp>-<bookmark>.sql` with mode 0600. It uploads the export to the private R2 bucket `testosaurus-backups` (`wrangler r2 object put ... --remote`), reads it back to verify its SHA-256, deletes the local copy and appends `{bookmark, object, gitSha, time}` to `~/testosaurus-backups/backups.jsonl`. It refuses any export path inside the repository. If any step fails, nothing is applied.
3. `wrangler d1 migrations apply DB --remote`.
4. `node scripts/check-app-config.mjs --lock` appends every migration that production has applied to `migrations.lock.json`. If production still lists a pending migration, commit and push the lock before rerunning, because the preflight needs a clean tree.

`npm run db:backup` also runs on its own. The export makes D1 unavailable to queries while it runs (wrangler warns and proceeds); at today's size that takes seconds.

The `testosaurus-backups` bucket is never bound to the Worker and expires objects after 30 days:

```bash
npx wrangler r2 bucket lifecycle add testosaurus-backups expire-30d --expire-days 30
```

Exports hold personal data, encrypted OAuth tokens and accounting records. Keep them only in that bucket, never on disk or in the repository. `wrangler d1 export` prints a one-hour download URL for the full export; `db:backup` drops that line from the output it shows and runs wrangler with `WRANGLER_WRITE_LOGS=false`, so the URL reaches neither the terminal nor wrangler's debug log. Time Travel keeps 30 days of history on Workers Paid.

### Restore drill (scratch database)

Rehearse restores into a scratch database, never into production. Use the scratch database's name in every command; the `DB` binding and the name `testosaurus` point at production.

```bash
cd packages/server
npx wrangler d1 create testosaurus-restore-check
npx wrangler r2 object get testosaurus-backups/<object> --remote --file ~/testosaurus-backups/restore-check.sql
node scripts/restore-prep.mjs ~/testosaurus-backups/restore-check.sql ~/testosaurus-backups/restore-check-ordered.sql
npx wrangler d1 execute testosaurus-restore-check --remote --file ~/testosaurus-backups/restore-check-ordered.sql
```

Import the ordered file, never the raw export: D1 checks deferred foreign keys per import batch, and the raw export lists tables alphabetically, each followed by its rows, so child rows such as `account` arrive before the `user` table they reference and the import fails. `scripts/restore-prep.mjs` rewrites the export as every table, then the rows parents-first, then `sqlite_sequence`, then the indexes; it writes the file with mode 0600, refuses a relative path or one inside the repository, stops on any statement it does not recognise or a foreign-key cycle, and prints the table, row and index counts.

Compare row counts between the scratch copy and production:

```bash
npx wrangler d1 execute testosaurus-restore-check --remote --command "SELECT (SELECT COUNT(*) FROM user) AS user, (SELECT COUNT(*) FROM projects) AS projects, (SELECT COUNT(*) FROM submissions) AS submissions, (SELECT COUNT(*) FROM issue_groups) AS issue_groups, (SELECT COUNT(*) FROM billing_state) AS billing_state, (SELECT COUNT(*) FROM accounting_credit_journal) AS accounting_credit_journal"
npx wrangler d1 execute testosaurus --remote --command "<the same SELECT>"
```

Every difference must be explained by rows written after the backup's `time`. Then delete the scratch database and both local copies:

```bash
npx wrangler d1 delete testosaurus-restore-check
rm ~/testosaurus-backups/restore-check.sql ~/testosaurus-backups/restore-check-ordered.sql
```

Drill record: 2026-10-10. Export testosaurus-backups/20261010T101500Z-00002af4-00000000-00005100-46c609399773013fa83b992fe711131c.sql (bookmark 00002af4-00000000-00005100-46c609399773013fa83b992fe711131c, git 9a521e2). The raw export failed to import (foreign keys checked per batch); after ordering it parents-first it restored with every row count matching production (user 1, projects 2, submissions 19, issue_groups 10, billing_state 1, accounting_credit_journal 0; 49 indexes). The scratch database and local copies were deleted.

### Restoring production

Only with the maintainers' explicit approval, and only after a fresh `npm run db:backup`, whose bookmark is the undo point:

```bash
npx wrangler d1 time-travel restore testosaurus --bookmark=<bookmark>
```

A Time Travel restore rewinds the whole database for every tenant at once: submissions and issues, projects and tokens, prepaid balances (`billing_state`), top-ups, referral, offer and beta grants, coding-run reservations, and the wallet ledger (`accounting_credit_journal`). Prefer restoring into a scratch database and copying back only the rows you need.

What happened outside D1 after the bookmark still happened, so reconcile it separately after any restore or wipe:

- **Stripe:** payments, refunds, disputes and subscriptions after the bookmark stay real. Re-apply them from Stripe (the webhook credits a payment again and takes back a refund); never overwrite balances by hand.
- **R2:** Time Travel does not cover `testosaurus-screenshots`. Objects deleted after the bookmark are gone for good, and objects uploaded after it become orphans.
- **Turnstile:** widgets provisioned or deleted after the bookmark exist, or are gone, in Cloudflare regardless of D1. Reconcile each project's widget with the Turnstile API.

## Custom domain

The Worker deploys to `https://testosaurus.dev/` (a `custom_domain` route in `wrangler.toml`) and serves everything from there, including the marketing landing page at `/`. Cloudflare adds the apex record and manages its edge certificate when the route is attached. `workers_dev` and `preview_urls` are off, so the Worker has no Workers-subdomain address to use or document.

`www.testosaurus.dev` is not configured: the name does not resolve. To serve it, add a proxied `AAAA` record for `www` pointing at `100::` in the Cloudflare DNS of the zone, and a Single Redirect rule from `www.testosaurus.dev` to `https://testosaurus.dev`, status 301, preserving path and query. This is a maintainer step in the Cloudflare dashboard (open item `oa-www-dns`); until it is done, do not link to `www`.

## Local dev

`wrangler dev` and the smoke tests read local secrets from `packages/server/.dev.vars` (git-ignored). Because `createAuth` throws without `AUTH_SECRET`, `.dev.vars` is **required** for local dev and the smoke suite. Create it with:

```
AUTH_SECRET=<random string at least 32 chars>
APP_BASE_URL=http://127.0.0.1:8787
```

`AUTH_SECRET` is a secret, not a `[vars]` entry, so it must come from `.dev.vars` locally (or `wrangler secret put AUTH_SECRET` for production). `APP_BASE_URL` in `.dev.vars` overrides the production value in `wrangler.toml [vars]`: Better Auth answers only to the host of `APP_BASE_URL`, so a plain `wrangler dev` without this line mails production links and answers `403` to every dashboard sign-in. The smoke environment sets it itself. Because `.dev.vars` is git-ignored, every new clone must recreate it before `wrangler dev` or the smoke tests will fail to start.

`wrangler dev` runs `npm run build` first (`wrangler.toml [build]`) and reruns it when `packages/server/docs-src` or `packages/marketing/src` change (`watch_dir`). Saves under `packages/server/src` do not rerun it; the root `npm run dev` watches the dashboard and the SDK. Every build rewrites tracked files in `packages/server/public`, so run `git restore packages/server/public` and `git clean -fdq -- packages/server/public/dashboard/chunks` after `wrangler dev` or `wrangler deploy --dry-run` unless you mean to commit a rebuild, and always before `npm run deploy`; a build leaves untracked chunk files that a restore does not remove.

Wrangler keys local D1 by database_id, so there are two local stores:

- Plain `wrangler dev` / `npm run dev` uses the top-level binding. Migrate it with `npx wrangler d1 migrations apply DB --config packages/server/wrangler.toml --local`.
- The server smoke suite runs `wrangler dev --env smoke`. `[env.smoke]` has its own local D1 (`smoke-local`), R2 bucket and queues and no crons, so it can never touch production data. `scripts/seed.mjs` migrates and seeds that local D1 before each smoke run; to migrate it by hand, run `npx wrangler d1 migrations apply DB --config packages/server/wrangler.toml --env smoke --local`.

Playwright starts its own seeded smoke server and fails fast when 8787 is taken, unless `PLAYWRIGHT_REUSE_SERVER=1` is set; a reused server skips `seed.mjs`, and a hand-started one (`node packages/server/scripts/seed.mjs`, then `npm run dev -w @testosaurus/server -- --env smoke`) must tee its output into `packages/server/.wrangler/smoke-server.log` for the mail-capture and account specs.

## Stripe billing

Self-serve Pro subscriptions run through Stripe Checkout with Managed Payments; the Worker only talks to Stripe server-side (REST via `fetch`, no SDK). Currency is EUR only; the internal balance ledger is in **micro-EUR** (1 EUR = 1,000,000 micros). `BILLING_MODE` decides whether purchases exist at all: `beta` (the default) turns every Stripe call and webhook off and refuses purchases with 503, `sandbox` accepts only test keys and `live` only live keys, and a webhook from the other environment is refused.

Who sells what, and who owes the tax:

- Where Stripe Managed Payments covers the tax, Link (Sold through Link, LLC) is the merchant of record: it charges the buyer, calculates and pays the VAT, and emails the receipts and tax invoices. Pro costs EUR 9 a month with VAT included. Prepaid credit is no longer sold; balances bought before the flat plan stay usable for AI and managed coding runs, and their refunds and disputes are still handled below.
- **No country block.** The maintainers decided on 2026-11-26 to sell everywhere Stripe allows. Outside Managed Payments' tax-covered locations, Goose Data S.R.L. is the tax-liable seller, and Stripe invoices in its name.
- Goose Data S.R.L. is the seller of the service everywhere. Testosaurus issues no invoices of its own (no TESTO series), and the code sends no receipt, invoice or customer-invoice request to Stripe.

### Managed Payments setup

Dashboard, not code, one-time. A maintainer accepts Stripe's terms; keys and webhook secrets are pasted by maintainers only.

1. **Managed Payments:** in Stripe, Settings → Managed Payments is "Ready to use" and on for Checkout. The product **Testosaurus Pro** has the tax code `txcd_10103001`. The Pro price is `price_1UivPXAohu96XBgtw4BDX7pu`: EUR 9 a month, tax behaviour **inclusive** (the EUR 29 prices are not used; checkout rejects any other amount). Commit the product id and the price id in `packages/server/wrangler.toml [vars]` as `STRIPE_PRODUCT_PRO` and `STRIPE_PRICE_PRO` (non-secret, account-scoped ids) and deploy. Enterprise has **no** price var: it is sales-assisted, and the operator sets it; the subscription webhooks and the daily reconcile manage only Free and Pro and never change an Enterprise account's plan.
2. **Business details:** support email `support@testosaurus.dev`, statement descriptor `TESTOSAURUS` (the card statement reads `LINK.COM* TESTOSAURUS`), settlement in EUR.
3. **Refund approval:** "Email me for approval". Answer Stripe within 48 hours, or it may refund anyway.
4. **Webhook endpoint:** `{APP_BASE_URL}/api/billing/webhook`, API version `2026-07-29.dahlia`, subscribed to these 10 events and no others:
   - `checkout.session.completed`
   - `checkout.session.async_payment_succeeded`
   - `checkout.session.async_payment_failed`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
   - `invoice.paid`
   - `charge.refunded`
   - `charge.dispute.created`
   - `charge.dispute.closed`
   - `customer.deleted`

   Stripe signs every delivery with the endpoint's signing secret; the Worker verifies the signature (HMAC-SHA256 over `t=…,v1=…`, 5-minute timestamp tolerance) before touching any data, so the route needs no session/auth.
5. **The restricted key** (`rk_live_`) has these permissions and no others:
   - Customers: write
   - Checkout Sessions: write
   - Customer portal: write
   - Subscriptions: write
   - Prices: read
   - Products: read
   - Coupons: read
   - Invoices: read (with invoice payments)
   - PaymentIntents: read
   - Charges: read

   Account deletion cancels every live subscription and lists and expires open Checkout sessions, which is why Subscriptions and Checkout Sessions need write. Without them, account deletion answers 502 and keeps the account. Checkout completion and the daily reconcile read subscriptions (covered by Subscriptions: write).
6. **The secrets** (they have no committed defaults): `STRIPE_SECRET_KEY` (restricted, `rk_live_`) and `STRIPE_WEBHOOK_SECRET`. Set both before the deploy, while purchases are still off; a secret change is refused after a rollback.

   ```bash
   npx wrangler secret put STRIPE_SECRET_KEY      # rk_live_…; see the permissions above
   npx wrangler secret put STRIPE_WEBHOOK_SECRET  # whsec_… from the webhook endpoint
   ```

7. **The Customer Portal** (Billing → Customer portal): on are **cancellation at period end**, **payment-method updates** and **invoice history**; off are **plan switching** and **customer-information updates**. The dashboard button `manage card and invoices in Stripe` (settings → billing & usage → invoices and history) opens a portal session for the account's Stripe customer; cancellations and card changes made there flow back through the subscription webhooks (`customer.subscription.updated` and `customer.subscription.deleted` set the plan from the subscription status: `active`, `trialing` and `past_due` keep Pro; `unpaid`, `paused`, `incomplete`, `incomplete_expired` and `canceled` mean Free). Receipts and tax invoices are emailed by Link where it is the merchant of record, and by Stripe in Goose Data's name elsewhere.
8. **Failed payments** (Billing settings, failed-payment retries): keep Smart Retries on and set **If all retries for a payment fail** to **cancel the subscription**. Never leave the subscription past due: a `past_due` subscription keeps Pro while Stripe retries.

The checkout and portal routes (`POST /api/billing/checkout`, `POST /api/billing/portal`) are session-guarded and rate-limited at 5 requests/minute per user (`BILLING_LIMITER`); Checkout success/cancel redirect back to the dashboard (`{APP_BASE_URL}/dashboard/?billing=checkout|cancel`) and the dashboard polls `GET /api/billing/state` until the webhook lands. Webhook handling is idempotent: every processed event id is stored in the `billing_audit` table (`action = 'stripe.event'`, payload carries `eventId`) and duplicate deliveries are no-ops; failed handling returns non-2xx so Stripe retries. A completed subscription checkout reads the subscription from Stripe and grants Pro only when it is `active` or `trialing` and one of its items uses `STRIPE_PRICE_PRO`; when Stripe cannot be read the webhook answers 503 so Stripe retries. Every subscription event writes an audit row, including events for a subscription that is not the account's current one. In `live` and `sandbox` mode the daily cron task `reconcileSubscriptions` re-reads up to 50 held subscriptions a day, new grants and the oldest checks first, applies the same mapping and emails `OPERATOR_EMAIL` when a plan changed or a read failed. A subscription Stripe does not know drops the account to Free and is forgotten after 7 days. Change `STRIPE_PRICE_PRO` only after every open Checkout Session on the old price has expired or been expired, or those purchases complete without Pro. There are no top-ups, no coupons and no overage.

### Refunds, disputes and hand corrections

- **Refund in the Stripe Dashboard; the webhook takes the credit back, even below zero.** The same holds for a refund by Link and for a dispute: `charge.refunded` and `charge.dispute.created` remove the credit the payment bought, including credit already used, and `charge.dispute.closed` gives it back when the dispute is won or was only an inquiry. A negative balance stops paid usage that draws on it.
- **Hand corrections** are for a refund that later fails (the wallet stays debited). Write a `correction` row in `accounting_credit_journal` with `source_key` NULL and a reference of the form `manual:<PaymentIntent>:<n>`. Write it together with `UPDATE billing_state SET balance_micros = balance_micros + <delta>` for that owner, where `<delta>` is the row's `available_delta_micros`, in one D1 batch, as the code does: a journal row alone does not change the balance. **Never set `source_key` to the PaymentIntent.** The reversal formula sums every row with that `source_key`, so the next refund or dispute event would undo a hand row that carries it.
- **Never credit by hand** in any other way.

### Rollback runbook

1. `wrangler rollback <the version before the deploy>`. No secret is changed after a rollback.
2. In Stripe, expire every open Checkout Session created since the deploy.
3. List the sessions completed since the deploy and check each one's audit row in `billing_audit`.
4. Within 72 hours, either redeploy (Stripe's retries then credit the payment) or refund the payment in the Dashboard.

Never credit by hand. Stripe retries events that got 503 while rolled back for up to 3 days.

## Metered submissions and overage enforcement

Accepted submissions (`POST /api/submit` answering 201) are metered per account per calendar month (UTC): `usage_periods`, period `YYYY-MM`. The counter is incremented inside the same atomic insert that stores the report, so concurrent submits cannot exceed an allowance.

- **Allowance:** each plan has a monthly allowance of stored reports (`free` 100, `pro` 10,000, `enterprise` 100,000; override with `PLAN_SUBMISSION_LIMIT_<PLAN>` or `RESOURCE_INCLUDED_SUBMISSIONS_<PLAN>`).
- **Stop at limit, always.** No plan has overage (`overagePlans` is empty for every resource). Past the allowance the answer is `429 {"error", "code": "balance_exhausted"}` and nothing is written.
- **AI-sorted reports:** a separate monthly count (`ai_reports`: `free` 100, `pro` 1,000, `enterprise` 20,000). Past it, a report is stored and grouped but not sorted (`distill_error` `ai_report_cap`); the monthly requeue sorts those reports from the 1st of the next month, paging through all of them.
- **Storage:** uploads attached to reports count against the plan's storage; over it, an upload is refused with 413. The object-count hard cap (`RESOURCE_HARDCAP_STORAGE_<PLAN>`) stays a hard stop.
- **AI** is metered in micro-EUR at catalog token rates × `AI_PRICE_MULTIPLIER` against an internal monthly safety limit (Free €1, Pro €5; never sold or shown as a price). Reaching it skips sorting with `ai_credit_exhausted` until next month. `AI_DAILY_CAP_MICROS` (€0.25) caps a workspace per UTC day. Free and Pro always sort with `LLM_DEFAULT_MODEL`: the project settings route answers 422 to another sorting model, and a stored choice is ignored at sort time; internal and Enterprise accounts may pick any catalog model.
- **Sampling and settlement:** the daily cron (`0 3 * * *`) samples every workspace's stored bytes and seat count, then `settleResourcePeriods` closes every open period older than the current month. With no overage on any plan it charges nothing; closing is idempotent per owner and period.
- **Usage visibility:** `GET /api/usage` feeds the **settings → billing & usage** page: the live meters, per-project counts and the last closed periods. Alert emails fire at the owner's threshold per resource.

## Turnstile bot protection

Every submission to `POST /api/submit` must carry a Turnstile token minted in the SDK's challenge frame, or a report grant that `POST /api/report-grant` issued for one verified token. The challenge always runs on the platform host: the SDK embeds the platform's `/turnstile` page in an iframe, so Cloudflare reports `testosaurus.dev` as the token's hostname whatever site the widget sits on. The flow:

1. A project's **allowed addresses** (settings → install & domains → Allowed addresses) are hosts only (`app.example.com, localhost`): no scheme, port or path. The dashboard and the Management API store the normalised host and name any entry they refuse.
2. `GET /api/config` returns, among the widget settings, `turnstileSiteKey` and `turnstileCData`. The sitekey is the platform widget for the project's mode (invisible or managed) or the project's own BYOK sitekey; `turnstileCData` is the project id.
3. The SDK opens the challenge frame with that sitekey and cdata and mints a **fresh token per submit** (`action: submit_feedback`). The frame posts the token to the origin in its `parent` parameter, else to the referrer's origin.
4. The server first checks the request's `Origin` header against the project's allowed addresses (exact host, any port, http or https) or the `APP_BASE_URL` origin, and answers `403 domain_mismatch` without calling Cloudflare when it does not match. It then verifies the token with `siteverify` and requires success, the `submit_feedback` action, the platform hostname and the project's id as the token's cdata; a token without cdata is refused. A report with attachments sends its token to `/api/report-grant` once, which answers a grant and one upload ticket per attachment (valid for 15 minutes), and then submits the grant instead of the token; the grant creates at most one report. Each refusal from the submit handler carries a `code` (`verification_required`, `verification_failed`, `domain_mismatch`, `honeypot`, and so on).

The platform widgets:

- Create two widgets in the Cloudflare dashboard (Turnstile, Add widget): one in **Invisible** mode and one in **Managed** mode, each with `testosaurus.dev` as its only hostname.
- Store both as one secret: `npx wrangler secret put TURNSTILE_PLATFORM_WIDGETS` with the value `{"invisible":{"sitekey":"0x…","secret":"0x…"},"managed":{"sitekey":"0x…","secret":"0x…"}}`.
- The Worker refuses a malformed entry, and a Cloudflare test secret (`1x…`, `2x…`, `3x…`) stored with a real sitekey; such projects get `403 verification_required` until the secret is fixed (fail closed).
- **Test keys:** only when both `TURNSTILE_PLATFORM_WIDGETS` and `TURNSTILE_API_TOKEN` are unset (local `wrangler dev`, the smoke suite, unit tests) does the Worker hand out Cloudflare's public test keys (sitekey `1x00000000000000000000AA`); `siteverify` then short-circuits on the test secret and returns the project id as cdata. The deploy guard keeps production from ever reaching that state.
- **BYOK:** a project can use its own sitekey and secret (`turnstileSiteKey` + `turnstileSecret` together in the project PATCH). Its widget must list `testosaurus.dev` as a hostname, because the challenge runs there.
- **Legacy per-project widgets:** projects created before the platform widgets may still store an auto widget; it is ignored. A platform operator who has entered an authenticator code (see [Platform operator step-up](#platform-operator-step-up)) can list them with `POST /api/operator/turnstile/cleanup` (`{"dryRun": true}` is the default) and delete them with `{"dryRun": false}`. The route needs `TURNSTILE_API_TOKEN` (Turnstile edit on the `TURNSTILE_ACCOUNT_ID` account) and refuses until both platform widgets are configured. It never touches BYOK, platform or other products' widgets.

## Email

The Worker sends mail through the `send_email` binding (`EMAIL`): sign-up and email-change verification, password reset, high-severity report alerts (from `reports@testosaurus.dev`), usage, balance, beta and billing notices and the Monday digest (from `alerts@testosaurus.dev`). Replies go to `support@testosaurus.dev`.

- The `from` domain must be onboarded to Email Sending: `npx wrangler email sending enable testosaurus.dev` (adds SPF/DKIM/DMARC records on the domain; propagates in ~5-15 min on Cloudflare DNS). Email Sending requires the Workers **paid** plan.
- Verification and reset mail are capped per address per day and recorded in `email_sends`; a send that fails is refunded from the cap and logged as `{"event":"email.failed","kind":"…","code":"…"}` (code `unbound` when the binding is missing). The accounts that need the mail cannot sign in without it, so check delivery with a real inbox before enabling sign-ups.
- Email delivery check (open item `oa-email-delivery-check`): create an account with an inbox you control, confirm that the verification mail arrives, that Reply-To and List-Unsubscribe headers are accepted, and note the date, the inbox provider and the daily quota here. Not yet recorded. The code always requires a verified email, so sign-ups cannot complete in production until delivery works.

## Logs and failures

Failures that used to vanish are written as one structured JSON line each: `logFailure(event, fields)` and `logError(event, err, fields)` in `src/log.ts` print `{"event":"<area>.<what>", …fields}` with `console.error`, and `errorText` strips emails, `sk_`/`pk_`/`whsec_` keys, bearer tokens, URL paths and control characters from the error text. Examples: `email.failed`, `cron.stale`, `submit.queue_failed`, `billing.webhook_environment_mismatch`, `account_delete.billing_stop_failed`, `beta_notice.failed`. Workers Observability is on (`[observability]`, invocation logs at a sampling rate of 1), so search the Workers logs in the Cloudflare dashboard for the event name. `GET /health` answers `{"ok":true}` when D1 responds, and `GET /health/cron` answers 503 with the number of stale jobs when a scheduled job has not succeeded within its window (26 hours for the daily jobs, 20 minutes for the five-minute ones). The watchdog Worker (`packages/watchdog`) polls `/health` every five minutes through a service binding, confirms a failure over three checks and 10 minutes before it emails one DOWN notice per run, and emails one RECOVERED notice after an announced outage.

## AI gateway

Analysis, issue matching and coding runs call one OpenAI-compatible endpoint, the Vercel AI Gateway. There is no provider registry to configure:

- `LLM_GATEWAY_KEY` (secret; `LLM_KEY_VERCEL` is the fallback name) is the gateway key. Without it analysis is skipped with the reason `ai_gateway_missing`.
- `LLM_GATEWAY_BASE_URL` defaults to `https://ai-gateway.vercel.sh/v1`.
- `LLM_DEFAULT_MODEL` defaults to `openai/gpt-4o-mini` and must stay in the model catalog. Projects choose their own models per role in **settings → ai analysis**.
- `AI_PRICE_MULTIPLIER` (default `1.05`), `AI_DAILY_CAP_MICROS` (default `2000000`) and `AI_UNBILLED_DAILY_CAP_MICROS` (default `500000`) set the platform fee, the daily cap and the daily limit on failed calls.
- Every answered AI call is charged, unusable answers and the stage-1 retry included; a call starts only when funding and the daily cap cover its upper bound at the dearest model of its fallback chain.
- `DISTILL_JSON_SCHEMA`: by default the analysis request asks for a JSON schema. With `DISTILL_JSON_SCHEMA=off` it asks for `response_format` `json_object` instead. Either way, a model that answers 400 is retried once without `response_format`, and the usage record notes that the retry was schemaless. Production commits `off`.
- A failing call to a project's own model is retried on `LLM_DEFAULT_MODEL`. A failed attempt is re-enqueued with exponential backoff (5, then 15 minutes), three attempts in total; an analysis that still fails ends as failed, sends one `submission.distill_failed` webhook and shows Re-analyze in the dashboard. A message the consumer itself cannot process falls back to the queue's retries (`max_retries` 3, 60 s apart) and then the dead-letter queue, which marks the report failed and emails the operator. Without a gateway key, or with a daily cap or credit limit reached, the report is skipped instead, with the reason shown in the dashboard.

### Model catalog refresh

The catalog behind **ai analysis** and billing is `packages/shared/src/model-catalog.generated.json`: the chat models Testosaurus offers, with their prices converted to micro-EUR per token. It keeps only chat models with correct vision and structured-output flags and drops the free-tier models. Refresh it when gateway prices or models change:

```bash
cd packages/server
node scripts/generate-model-catalog.mjs --dry-run --in-use <file with the model ids projects use>
node scripts/generate-model-catalog.mjs --in-use <file>
```

`--in-use` is a text file of model ids that projects have selected (read them from `projects.ai_settings`); the script refuses to write a catalog that drops the default model or any listed id, and prints the price changes for models in use, because those change billing. `EUR_RATE` (default `0.92`) is baked into the file at generation time. Commit the regenerated JSON.

## Verification

After a successful deploy, confirm everything is live:

```bash
curl https://testosaurus.dev/health
# {"ok":true}

curl https://testosaurus.dev/health/cron
# {"ok":true,"staleCount":0}

curl https://testosaurus.dev/testosaurus.js
# the SDK JS bundle

curl https://testosaurus.dev/testosaurus.version.json
# {"hash":"...","url":"/testosaurus.js?v=<hash>"} — the versioned SDK URL to reference in integrations
```

The SDK artifacts are build-committed and CI-gated: `scripts/check-sdk-synced.mjs` runs after `npm run build` in CI and fails the pipeline if the committed `public/testosaurus.js` is stale, any page still carries the `@SDK_VERSION@` marker, or a page's `?v=` hash differs from `testosaurus.version.json`. Always commit the rebuilt bundle, `version.json`, and stamped pages together.

- Submit a test report from the integration playground (`https://testosaurus.dev/integration.html?token=<app token>`) or from a page on an Allowed domain → expect `201`. Put verification reports into a dedicated project so they never touch a customer's allowances.
- Open `https://testosaurus.dev/dashboard/` and sign up (Better Auth). Sign-up emails a confirmation link and the session starts when it is opened in the same browser, so the `EMAIL` binding must deliver (check it with a real inbox first). Then create a project and open **settings → install & domains** to confirm an app token is listed and bot protection reads `on · Turnstile checks each report`.
- Spot-check `https://testosaurus.dev/docs/quickstart` (the Content Security Policy section), `https://testosaurus.dev/docs/changelog` and `https://testosaurus.dev/llms-full.txt` after the build.

## Releases

Releases are created with a single script. First, tag the baseline once:

```bash
git tag v0.1.0
```

Then create each release (infers the version from conventional commits; override with `--major`/`--minor`/`--patch`):

```bash
node packages/server/scripts/release.mjs [--minor|--patch|--major]
```

The script bumps all workspace versions and `package-lock.json` and runs `npm run build` (stamping the SDK hash). It then runs the release gate: `npm run typecheck`, `npm test`, `check-sdk-synced.mjs` and `check-testo-synced.mjs`. It stops at the first failure without committing or tagging. When the gate passes, it moves the curated **Unreleased** list in `packages/server/public/docs/changelog.html` under the new dated version heading (the release fails without that list), commits, and tags. Preview first with `--dry-run`.

Finally it compares npm `testosaurus-sdk` with the new version and, when npm lags, prints the publish step for the maintainers: `npm pack --dry-run -w testosaurus-sdk` (check that the tarball has `dist/testosaurus.esm.js`, `index.d.ts` and `README.md`), then `npm publish -w testosaurus-sdk`. `node packages/server/scripts/check-npm-sdk.mjs` checks the registry at any time.

Push, then deploy after the tag:

```bash
git push origin master --follow-tags
cd packages/server && npm run deploy
```

## Static assets and headers (public/)

The worker serves `public/` via the static-assets binding (`[assets]` in
wrangler.toml). Three behaviors cost real debugging time; know them:

- **`_headers` rules MERGE across matching paths.** A request matching both a global
  rule and a path rule inherits both header sets. To remove a header from a path, use
  the detach syntax — a line with the header name prefixed by `!` (e.g.
  `! X-Frame-Options` under `/turnstile*` to allow framing that page).
- **The platform canonicalizes `.html` URLs.** `/file.html` 307s to `/file`
  (query preserved), and browsers ignore CSP delivered on a 3xx — so header rules must
  match the canonical path too (e.g. both `/integration.html` and `/integration`,
  or a glob like `/turnstile*`).
- **The edge caches assets.** Pages without an explicit `Cache-Control` can serve
  stale content after deploys. Mutable pages (the turnstile sandbox, the versionless
  SDK bundle) set `Cache-Control: no-cache` in their `_headers` rule. Verify
  post-deploy with `curl -sL` (follow the canonical redirect — a bare `curl -s`
  on a `.html` path returns the redirect body, not the page).
