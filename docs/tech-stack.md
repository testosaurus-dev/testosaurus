# Tech Stack & Architecture

## Domain concepts

- **Submission** — a piece of user feedback (raw text + context snapshot) submitted
  via the widget. Lives in the `submissions` table.
- **Submission status** — the triage state of a submission: `new` / `resolved` /
  `dismissed` / `raised`. A **raised** submission carries an external issue
  `raised_ref` (http(s) URL). Transition rules (valid statuses, raised-ref
  validation, preserve-on-resolve / clear-on-reopen) live in the deep
  `submission-status` module (`applyStatusTransition`); the route is a thin adapter.
- **Distillation** — the async LLM pass that turns a raw submission into a
  `DistilledReport` (title, category, severity, summary, steps). Provider selection,
  fallback, vision gating, and JSON-schema validation live in the deep `distill`
  module.
- **Distillation pipeline** — the end-to-end flow for a queued message: dedupe
  (reuse an existing report), process (fetch screenshot + distill), persist
  (`updateDistilled`/`markDistillFailed`), notify (webhook + high-severity alert),
  and the retry/backoff policy. Lives in the deep `distill-pipeline` module
  (`runDistillation` → `ack`/`re-enqueue`/`retry` outcome); the queue handler is a
  thin adapter that maps the outcome to queue actions.
- **Project** — an owned container for submissions, tokens, and integrations.
  Supports archive (soft-hide) and purge (hard-delete submissions + objects).
- **Project settings** — the mutable fields on a project (name, domains, Turnstile
  BYOK keys, archived). Validation + normalization (BYOK pairing, name/archived/
  domains rules) live in the deep `project-settings` module
  (`parseProjectSettings`); the route builds the SQL `UPDATE` and is a thin adapter.
- **Gateway** — the single LLM backend, the Vercel AI Gateway, configured via
  `LLM_GATEWAY_KEY` (fallback `LLM_KEY_VERCEL`), `LLM_GATEWAY_BASE_URL` and
  `LLM_DEFAULT_MODEL`. Each project picks catalog models per role; the catalog
  (`model-catalog.generated.json`) carries the vision and structured-output
  capabilities and the per-token prices.

## Architecture notes

- Server is a Cloudflare Worker (Hono + D1 + R2 + Queues). Routes are thin adapters
  over deep modules where the domain logic concentrates.
- Dashboard is vanilla TS in a Shadow DOM; views are thin renderers over the API
  client (`dashboard-app/api.ts`).
