# Testosaurus Data Flow

This guide walks one feedback submission end to end: from the browser widget to D1, through the queue, to the shared issue and analysis a human or an agent sees.

## 1. Browser → submit

`Testosaurus.init({ endpoint, apiKey })` loads the project's widget settings (`GET /api/config`) and mounts a launcher in a Shadow DOM. On submit the SDK:

1. Captures a context snapshot (`src/context.ts`): `url`, `title`, `userAgent`, `viewport`, `language`, and recent `console` entries (error/warn, capped at 20). Secrets are redacted in the browser before anything is stored or sent.
2. If consent is granted, captures a screenshot (`html2canvas`, typed values masked) and keeps it in memory. A failed capture is recorded in `context.screenshotStatus`; the report goes through without it.
3. If replay consent is granted and the replay buffer is non-empty, picks the replay to upload.
4. Mints a fresh Turnstile token in the challenge frame (`/turnstile`, which renders only with the project id as cdata). With no attachments it POSTs `{ raw, context, clientSubmissionId, turnstileToken }` with the `x-api-key` header. With attachments it first POSTs the token, the `clientSubmissionId` and the attachment kinds to `POST /api/report-grant`, uploads each attachment with its ticket via `PUT /api/screenshot?ticket=` and `PUT /api/replay?ticket=` (setting `context.screenshotRef` and `context.replayRef` to the returned R2 keys; a failed upload is left out and recorded), and POSTs the report with `grant` in place of the token, so one challenge covers the whole report. On a network failure, a timeout, a `408` or a `5xx` the payload is queued in `localStorage` (at most five) without any grant and flushed when the connection returns with a fresh token; the same `clientSubmissionId` makes a resend safe and keeps its uploaded refs attached.

```json
{
  "raw": "The onboarding wizard stuck on step 3 and the progress bar never moved.",
  "context": {
    "url": "https://app.example.com/onboarding",
    "title": "Onboarding",
    "userAgent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) ...",
    "viewport": { "width": 1440, "height": 900 },
    "language": "en-US",
    "console": [
      { "level": "error", "text": "Failed to load resource: 500", "time": "2026-08-05T10:12:03.000Z" }
    ],
    "screenshotRef": "shots/<project>/9f1c2f4a-....png",
    "replayRef": "replays/<project>/9f1c2f4a-....json"
  },
  "clientSubmissionId": "0b2c61f0-3c1d-4f6e-9a55-6d2f6f1b7a10",
  "turnstileToken": "..."
}
```

## 2. Worker stores + enqueues

`POST /api/submit` (`src/routes-submit.ts`) resolves the `x-api-key` header to a project through the D1-backed app-token lookup (`tokenAuth` in `src/tokens.ts`), then runs these steps in order, each refusal carrying a machine-readable `code`:

1. Size (100 KB → `413 too_large`) and shape against `submitPayloadSchema` (`400 invalid_payload`); the schema also redacts secrets and shortens text again on the server.
2. A report that is only a link (`400 link_only`) and the honeypot field (`400 honeypot`).
3. The request `Origin` against the project's allowed addresses (`403 domain_mismatch`), then the credential: the Turnstile token, whose cdata must be the project id, or a report grant for this project and `clientSubmissionId` (`403 verification_required` / `verification_failed`).
4. A known `clientSubmissionId` answers `200` with the id of the first copy; nothing is stored, counted, queued or announced twice.
5. The per-token limit, the per-visitor limit, the burst cap and the daily cap (`429 rate_limited` / `daily_limit`).
6. The monthly allowance (`429 balance_exhausted` unless the owner opted in to paid overage), enforced inside the insert.
7. One atomic insert writes the row (`distilled = NULL`) and counts it against the meter; unclaimed uploads referenced by the report are attached to it.
8. `DISTILL_QUEUE.send({ id, raw, context })` enqueues analysis, with one retry. If the queue refuses both attempts the report is marked failed with `Could not queue analysis` so it can be re-analyzed.
9. Returns `201 { "id": "<uuid>", "ok": true }`.

A payload with `reporter: { email, consent: true, consentVersion: 1 }` also stores a contact right after step 7 when the app turned reporter emails on (`GET /api/config` offers `reporterContact: { appName, privacyUrl }` only then) and the address is not suppressed, then sends the acknowledgement after the response. Resends of the same `clientSubmissionId` stop at step 4, so they never add a second contact or acknowledgement. The response is the same whether the contact was stored, dropped or capped.

No LLM work happens on the request path — the client gets a fast 201 and analysis happens asynchronously.

`DistillMessage` is `{ id, raw, context, attempt?, reason? }`; `reason: 'refresh'` marks an explicit Re-analyze.

## 3. Queue consumer analyzes

`queueHandler` (`src/queue.ts`) runs for each batch from `testosaurus-distill`, and `runDistillation` (`src/distill-pipeline.ts`) handles each message:

1. It reads the project's settings and refuses to spend when analysis cannot run: AI disabled for the project, no gateway key (`gatewayApiKey(env)`), the workspace's daily AI cap reached, the failed-call limit reached, or AI credit that cannot cover the call's upper bound. The report is then marked `skipped` with that reason, the alert and the webhook still go out, and Re-analyze works later.
2. If `context.screenshotRef` is set and the selected model is vision-capable, the screenshot is fetched from R2 and sent as a `data:image/png;base64,…` part; otherwise the request is text-only.
3. Stage 1 asks the project's Default model (or the server default) through the Vercel AI Gateway (`src/distill.ts`) with fenced prompts and a severity rubric. The request asks for `response_format` `json_schema` (`json_object` when `DISTILL_JSON_SCHEMA=off`) and is retried once plain on a 400. The first balanced `{…}` block is parsed against `distilledReportSchema`.
4. The report is grouped into a shared issue (`issue-grouping.ts`): an exact repeat reuses the existing analysis, a differently worded one on the same page can be compared by the model, and an uncertain match stays separate. A deeper analysis role runs for a new issue the router sends to one and for an explicit Re-analyze; stage 2 never raises the severity above stage 1.
5. Every answered call's tokens are metered in micro-EUR against the AI credit and the prepaid balance (`recordAiUsage`), unusable answers included; a call that fails without an answer is recorded unbilled at its upper bound.
6. The shared analysis is written. The alert email goes out on the first analysis or a severity rise, and the webhook is delivered last, at most once.

## 4. Failure semantics

- **A failing attempt** is re-enqueued with exponential backoff (5 and 15 minutes), three attempts in total. The last failure marks the report or issue `failed`, records the error and sends `submission.distill_failed` once.
- **A message the consumer cannot process** falls back to the queue's own retries (`max_retries: 3`, `retry_delay: 60`), then the dead-letter queue `testosaurus-distill-dlq`, where the report is marked failed and the operator is emailed.
- **A null report** (a valid LLM response that fails the schema) gets one metered stage-1 retry, then counts as a failed attempt.
- **Text-only analysis** when there is no `screenshotRef` (or no consent). A screenshot that cannot be fetched from R2 fails the attempt instead of silently analyzing without it.
- Every failure is a structured JSON log line (`src/log.ts`).

## 5. Distilled report shape

```json
{
  "title": "Onboarding wizard hangs on step 3",
  "category": "bug",
  "severity": "high",
  "summary": "Step 3 of the onboarding wizard never advances; the progress bar stays at 0%.",
  "suggested_cause": "The API call to /api/onboarding/step returns a 500 that isn't handled.",
  "steps": ["Open the onboarding wizard", "Complete step 1 and 2", "Observe step 3 never loads"],
  "provider": "openai/gpt-4o-mini"
}
```

`category` is one of `bug | confusing | idea | other`; `severity` is one of `low | medium | high | critical`. `suggested_cause` and `provider` are optional. The text is derived from visitor input, so every consumer (the dashboard, webhooks, MCP tools) treats it as untrusted.

## 5b. The reporter hears back

Each new report ends with `announceNewReport`: the signed webhook, then (when the app's every-report toggle is on and the owner's address is verified) one email to the owner, capped at 20 an hour per app. Reporters who left an address get three kinds of mail, all without reporter-supplied text except a console reply written by the team: the acknowledgement at submit time, replies sent from the console (`POST /api/issues/:id/reporter-replies`, `Reply-To` is the replying team member), and one "fixed" email. The fixed email is sent by the five-minute cron when the report's issue family (an issue plus the issues merged into it) is resolved or has a shipped fix, the app still allows it, and the state held for ten minutes (`fixed_seen_at`; reopening clears it). Every email links `/reporter/stop?t=…`: stop emails about this report, or suppress the address for the whole platform. The daily cron erases contacts that stopped, that were fixed more than 30 days ago or that are older than 180 days; deleting a report, app or account erases them at once.

## 6. Dashboard read

The dashboard is a session-based view over the same D1 rows (all routes guarded by the Better Auth session cookie and scoped to the signed-in workspace):

- **`GET /api/issues`** — the paginated inbox of shared issues and pending reports with filters (`project`, `status`, `category`, `severity`, text) and stats; **`GET /api/issues/:id`** — one issue with its analysis, revision, tracker links and original occurrences. Merge, split, status and Re-analyze are `POST`/`PATCH` calls on the same path and take the current revision.
- **`GET /api/submissions`** and **`GET /api/submissions/:id`** — individual reports: `raw`, parsed `context`, parsed `distilled` (or `null`), `status`, `created_at`.
- **`GET /api/screenshot/:id`** and **`GET /api/replay/:id`** — look up `context.screenshotRef` / `context.replayRef` in D1 and stream the object from R2.
- **`GET /api/projects/:id/export`** — a portable JSON copy of the project: settings, every report with its context and distillation, and a manifest of the stored screenshots and replays (not the files).

Agents read the same data through the MCP server (`docs/mcp.md`), which wraps visitor text in `untrusted_visitor_content`.

## 7. Account flow: projects and app tokens

The account system (Better Auth + projects + tokens) runs alongside the submission path:

1. **Sign up / verify / sign in** — the dashboard posts to `/api/auth/sign-up/email`. Better Auth writes the `user`/`account` rows and emails a confirmation link, but returns no session until the address is verified; opening the link marks the address verified. It starts the session, and redirects to the link's `callbackURL`, only in the browser that signed up or that signed in with the password within the hour (the verify-binding cookie); anywhere else it shows "Email confirmed. Sign in to continue.". Every mailed confirmation and reset link is rebuilt from an allowlist (`safeEmailCallback`): `/dashboard/` plus a validated `betaInvite`, `discountInvite` or workspace `invite`. Links mailed by sign-up and by a sign-in with an unconfirmed address also keep a valid `connect` code and `agent`, so the browser that holds the binding lands on the approval screen; resend and reset links never keep them. So a workspace invitee who confirms in the browser they signed up in lands on the join screen. `/api/auth/sign-in/email` answers `403 EMAIL_NOT_VERIFIED` (and mails a new link) for an unverified address. `sessionGuard` on every `/api/*` dashboard and project route refuses a session whose user is not verified. Local `wrangler dev` runs have no mail delivery, so they use the verified seed users from `packages/server/scripts/seed-user.mjs`; the smoke environment captures every mail locally through a `send_email` binding and the account specs read it.
2. **Create a project** — `POST /api/projects { name }` inserts a row owned by the workspace. Every project query is scoped by the workspace owner, so account B can never read, rename, delete, or issue tokens for account A's projects. Workspace members can view and triage; only the owner changes settings.
3. **Add allowed addresses** — hosts only (`app.example.com`, `localhost`), one per entry, under **settings → install & domains → Allowed addresses**. The submit `Origin` check and CORS read them.
4. **Issue an app token** — `POST /api/projects/:id/tokens` generates `pk_<48 hex>` (`src/tokens.ts`) and stores it in plaintext: it is a publishable key, so the dashboard keeps it listed with a `copy token` button. `GET /api/projects/:id/tokens` returns the list (`{ items }`), and deleting a token makes it stop working immediately.

The submit data path (`POST /api/submit`, `POST /api/report-grant`, `PUT /api/screenshot`, `PUT /api/replay`) validates the `x-api-key` header by looking up the D1-backed app token (see `src/tokens.ts`). There is no static key mapping.
