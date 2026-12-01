# Free-tier abuse protection

How Testosaurus keeps the free tier's AI analysis from being turned into a free LLM farm. This doc lists every protection layer, where it is enforced, and what is deliberately left out.

## Why free analyses need protection

Every AI analysis calls an LLM and costs real money, on every plan. It is the only free-tier resource with a marginal cost per call: submissions, storage, and rows are cheap to serve, but each analysis is an API call the operator pays for. A single abusive account (or a hundred fake ones) can therefore burn real budget without ever becoming a paying customer.

The other free-tier limits exist for capacity planning. The AI guards exist for cost survival.

## Threat model

| # | Vector | What it costs us |
|---|---|---|
| 1 | Multi-accounting: one attacker, many free accounts | Multiplies the per-account monthly AI credit |
| 2 | Disposable/throwaway emails | Makes vector 1 cheap: burned accounts cost nothing to replace |
| 3 | Burst: one account hammering analyses as fast as submissions arrive | Front-loads LLM spend within a single day, before any human notices |
| 4 | Scripted junk submissions | Fills the monthly credit with noise, so legit feedback never gets analyzed and the spend still happens |
| 5 | Invite or referral farming | Upstream enabler for vectors 1 and 2 if codes grant credit |

## Protection layers

| Layer | Vectors | Enforced in | Status |
|---|---|---|---|
| Verified email before the dashboard | 1, 2 | `src/auth.ts` (`requireEmailVerification`, capped verification mail) | Live |
| Disposable-email signup block (40 known domains, exact + subdomain, case-insensitive) | 2 | `src/auth.ts` (`isDisposableEmail` in the `/sign-up/email` before hook) | Live |
| Per-IP signup throttle via the `RATE_LIMITER` Worker binding, plus Better Auth's own database-backed rules (5 sign-ups an hour per IP, 5 sign-ins a minute, 5 reset requests an hour) | 1, 3 | `src/auth.ts` (before hook, key `signup:<ip>`; `rateLimit.customRules`) | Live |
| Optional, single-use invite codes with expiry; referral links and discount invitations are paused | 5 | `src/auth.ts` (`assertValidInviteCode`, consumed in the `user.create.before` hook) | Live |
| Monthly AI credit (Free €1.00), then a hard stop: Free is excluded from the plans that can buy overage | 1, 4 | Catalog in `src/monetization.ts` (`ai`, `overagePlans`), metered in `src/distill-pipeline.ts` (`resolveAiMetering`) | Live |
| Per-project analysis toggle (`distillEnabled` in the config API) | 4 | `src/distill-pipeline.ts`, checked first | Live |
| Daily limit on failed AI calls the house pays for, every plan (€0.50 per workspace per UTC day at their upper-bound estimate; internal workspaces exempt) | 3 | `src/distill-pipeline.ts` (`dailyAiCapReached`), `AI_UNBILLED_DAILY_CAP_MICROS` | Live |
| Daily AI spend cap, every plan (€2.00 per workspace per UTC day; internal workspaces are exempt) | 3 | `src/distill-pipeline.ts` (`dailyAiCapReached`), `AI_DAILY_CAP_MICROS` | Live |
| Turnstile, the `Origin` check against the project's allowed addresses, honeypot and link-only filters on `/api/submit` | 4 | `src/routes-submit.ts` | Live |
| Per-token and per-visitor limiters, the burst cap and the per-token daily cap | 3, 4 | `src/routes-submit.ts`: `RATE_LIMITER` (`token:<id>`), `SUBMIT_LIMITER` (token and client address), `SPAM_BURST_LIMIT` / `SPAM_BURST_WINDOW`, `TOKEN_DAILY_SUBMIT_LIMIT` | Live |
| Idempotent submits: a repeated `clientSubmissionId` is answered with the first copy and nothing is counted or analyzed twice | 4 | `src/routes-submit.ts`, `src/db/submissions.ts` | Live |
| Upload limits: single-use upload tickets from a Turnstile-verified report grant, PNG and JSON type checks, size caps, a budget for unattached uploads (30 objects or 30 MiB per visitor and 300 objects or 300 MiB per project, counted over the last hour; the project figure applies only to projects on Turnstile test keys), `UPLOAD_LIMITER` | 4 | `src/routes-submit.ts` (`handleUpload`) | Live |
| Per-visitor share of the monthly allowance and AI credit | 4 | Not built yet | Deferred past the alpha |
| Payment method hold on free tier | 1 | Considered and rejected: card friction at signup kills the top of the funnel, which the free tier exists to feed | Rejected |
| Device fingerprinting | 1 | Considered and rejected: weak against a determined attacker and a privacy liability in the EU | Rejected |

### What a blocked analysis does

Every analysis guard (AI credit used up, daily cap or failed-call limit reached, per-project toggle off, no gateway key) goes through the same skip path in `runDistillation`: the report and its issue are marked `skipped` with the reason (`ai_credit_exhausted`, `ai_daily_cap`, `ai_disabled`, `ai_gateway_missing`), and the raw, unanalyzed report is still announced once by the project webhook with `distilled: null`. A guarded analysis never fails or retries a submission; feedback capture is never blocked because AI spend is capped. Skips caused by the daily cap are queued again by the daily cron after the cap resets, skips caused by used-up credit right after credit is added or on the next daily run once the owner has funds, and the owner can always choose Re-analyze.

### Signup throttle details

`RATE_LIMITER` is the Worker's simple rate limiter binding configured in `wrangler.toml` (`namespace_id = "1001"`): **60 requests per 60 seconds per key**. The signup guard keys on `signup:` plus the client IP (`cf-connecting-ip`, IPv6 reduced to its /64), so it blunts signup floods from one address. It is deliberately blunt; the tighter per-IP control is Better Auth's built-in rule in `src/auth.ts`: `/sign-up/email` allows 5 sign-ups per 3600-second window, stored in D1. Because the Worker binding limits cannot be changed per route, tightening the flood guard means switching the signup path to a dedicated `[[ratelimits]]` binding with its own namespace (a `wrangler.toml` change, not done).

## Operator runbook

### Environment variables

| Var | Where | Default | Meaning |
|---|---|---|---|
| `AI_DAILY_CAP_MICROS` | Worker var (`wrangler.toml [vars]`) | `2000000` (€2.00) | Daily AI spend cap per workspace per UTC day, one value for every plan; internal workspaces are exempt. Must be a positive number; invalid values fall back to the default. |
| `AI_UNBILLED_DAILY_CAP_MICROS` | Worker var (`wrangler.toml [vars]`) | `500000` (€0.50) | Daily limit per workspace per UTC day on AI calls that failed without an answer, counted at their upper-bound estimate; one value for every plan; internal workspaces are exempt. Must be a positive number; invalid values fall back to the default. |
| `AI_CREDIT_FREE_MICROS` | Worker var | catalog value (€1.00) | Overrides the monthly AI credit included in Free. |
| `RESOURCE_INCLUDED_AI_FREE` | Worker var | catalog value | Catalog-structured override for the same allowance; wins over the legacy var. |
| `AI_PRICE_MULTIPLIER` | Worker var | `1.05` | Platform fee on catalog token rates. |
| `SPAM_BURST_LIMIT`, `SPAM_BURST_WINDOW`, `TOKEN_DAILY_SUBMIT_LIMIT` | Worker vars | `10`, `60`, `500` | Per-token burst and daily caps on `/api/submit`; `0` disables a cap. |

### Tightening

Lower the daily cap by setting `AI_DAILY_CAP_MICROS` in `wrangler.toml [vars]` and deploying. The cap counts the workspace's metered AI spend for the UTC day, including prepaid overage draws on paid plans, plus failed calls at their upper-bound estimate. Lower `AI_UNBILLED_DAILY_CAP_MICROS` the same way to limit what failed calls can cost the house. To tighten the free monthly credit, set `AI_CREDIT_FREE_MICROS` (or the catalog default in `src/monetization.ts`). The disposable-domain list is a static set in `src/auth.ts` (`DISPOSABLE_EMAIL_DOMAINS`); extend it by adding domains.

### Auditing suspected abusers

```sql
-- AI spend (micro-EUR) per account today (UTC). Healthy accounts sit well below the cap.
SELECT owner_id, SUM(CAST(units AS REAL)) AS micros
FROM usage_events
WHERE resource = 'ai' AND created_at >= '2026-10-10T00:00:00.000Z'
GROUP BY owner_id
ORDER BY micros DESC
LIMIT 25;

-- Same, per day, for one suspect
SELECT substr(created_at, 1, 10) AS day, SUM(CAST(units AS REAL)) AS micros
FROM usage_events
WHERE resource = 'ai' AND owner_id = '<user_id>'
GROUP BY day ORDER BY day DESC LIMIT 30;

-- Rate-limit rejections logged by the submit and signup limiters
SELECT created_at, scope, key FROM rate_limit_events
ORDER BY created_at DESC LIMIT 50;
```

`rate_limit_events` keeps at most one row per scope and key per minute and is purged after 7 days. Abuser pattern to look for: an account whose daily AI spend sits exactly at the cap every day, combined with few dashboard views or webhook deliveries. For scripted-junk accounts, compare `usage_events` counts against the number of accepted submissions and the rejections in `rate_limit_events`.

### Metrics to watch

- **AI spend per account per day.** The median should stay far below the cap; accounts pinned at it are either power users (upgrade candidates) or bots (audit them with the SQL above).
- **Skipped-analysis ratio** (`distill_state = 'skipped'` over total submissions): a rising ratio on free accounts means the credit or cap is binding; a spike means an abuse wave.
- **Signup rejection rate**: 400s from the disposable-email block and 429s from the signup throttle. A sudden jump means the list needs extending or someone is rotating IPs.
- **Overage draw volume from young accounts**: a new Pro account immediately drawing AI overage is worth a manual look.

## Related docs

- Server module map and routes: `docs/architecture.md`
- Deployment (env vars and secrets): `docs/deployment.md`
