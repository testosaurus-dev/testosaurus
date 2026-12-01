# Testosaurus — Agent Guide

Rules for AI coding agents and people working in this repository.

## Production data policy (maintainer decision 2026-10-10)

Production D1 holds real data: prepaid balances and their ledger, and testers' reports. It is durable. This replaces the 2026-09-12 directive that production D1 is disposable.

- Never wipe, rebase or restore production D1 without the maintainers' explicit approval and a fresh export.
- Applied migrations (0000_baseline and 0050-0061) are frozen: never edit, squash or delete them. Schema changes are new, append-only migrations numbered from 0062 that keep existing rows valid.
- Maintainers apply migrations to production right before the deploy that needs them, only through `npm run db:migrate:remote` (packages/server): it refuses a dirty tree, HEAD other than origin/master, an edited applied migration or a misnumbered new one before touching production, then records a Time Travel bookmark, stores a verified full export in the private testosaurus-backups R2 bucket, applies the migrations and appends them to `packages/server/migrations.lock.json`.
- Local and smoke D1 stay disposable.

## Velocity policy (code)

Development speed still wins for code:

- Never add compat shims, dual-reads or version branches in code paths.
- Delete dead code and superseded tests on sight; don't preserve behavior just because a test once asserted it.

## Engineer rules

- Never run remote D1, R2, deploy, secret or other production commands; maintainers do those.
- Never commit generated outputs: everything `npm run build` writes under packages/server/public, and the marketing build. Restore packages/server/public before committing and keep only hand edits to files your package lists.
- Treat src/test-env.ts and src/test-members.ts as read-only unless your package lists them.
- Every work package passes a review before it is merged.

## Workflow

- **Evidence first:** read the relevant code, check the file, then propose changes. Do not propose edits to code you have not read.
- **Narrow scope:** make narrowly scoped changes. Do not refactor adjacent code unless asked.
- **Verify before claiming:** don't claim something works without running it.

## Testing / TDD

- Write a failing test first, then implement, then make it pass.
- **Run pointed tests while working — never the full suite per change.** The full
  run takes ~20 minutes and starves the machine.
  - One workspace, matching test files: `npm test -w @testosaurus/server -- usage-view`
  - Everything affected by your last commit plus uncommitted edits:
    `npm run test:changed` (wraps `vitest run --changed HEAD~1`; pass a wider
    base with `npm run test:changed -w @testosaurus/server -- HEAD~3`). Note a
    dirty `package.json` forces a full run — keep it clean while iterating.
  - Tests that import a specific file: `npx vitest related src/dashboard-app/views-usage.ts`
  - Typecheck one workspace in seconds: `npm run typecheck -w @testosaurus/shared`
- Full gate **once, before release/deploy** — not per push:
  `npm run build && npm test && npm run typecheck`.
- CI (`.github/workflows/ci.yml`) runs **only on manual dispatch** — pushes and
  PRs trigger nothing. The local full gate before pushing is mandatory; trigger
  a remote run only when wanted: `gh workflow run ci.yml`.
- On Windows, vitest at default parallelism makes Miniflare's D1 proxy fail
  with `EADDRINUSE`; run the server suite with `-- --maxWorkers=2` for a clean
  signal.
- Smoke tests:
  - `npm run smoke -w @testosaurus/server` (Playwright against `wrangler dev`, port 8787)
  - `npm run smoke:local -w @testosaurus/server` (the same suite with `/usr/bin/chromium`; run it before every deploy)
  - `npm run smoke -w testosaurus-sdk` (Playwright against the demo server, port 5173)
- Local D1 comes in two separate stores, because wrangler keys local D1 by database_id:
  - plain `npm run dev` / `wrangler dev` uses the top-level binding; migrate it with `npx wrangler d1 migrations apply DB --config packages/server/wrangler.toml --local`;
  - the server smoke suite uses `[env.smoke]`, which has its own local D1 (`smoke-local`), bucket and queues and no crons. `scripts/seed.mjs` migrates and seeds it; to migrate it by hand: `npx wrangler d1 migrations apply DB --config packages/server/wrangler.toml --env smoke --local`.
- Playwright starts its own seeded smoke server (`scripts/smoke-server.mjs`, which seeds, runs `npm run dev -- --env smoke --port 8787` and tees its output into `packages/server/.wrangler/smoke-server.log`; it refuses to restart a crashed wrangler while an orphaned workerd still holds 8787) and fails fast when port 8787 is taken, unless `PLAYWRIGHT_REUSE_SERVER=1` is set. A reused server skips the seed, and the mail-capture and `account-*` specs read the log, so a server you start by hand (`node packages/server/scripts/seed.mjs`, then `npm run dev -w @testosaurus/server -- --env smoke`) must tee its output into that file. A plain `npm run dev` server on 8787 serves the unseeded default store.
- `wrangler dev` (and `wrangler deploy --dry-run`) runs `npm run build` first (`wrangler.toml [build]`) and reruns it when `packages/server/docs-src` or `packages/marketing/src` change. Edits under `packages/server/src` do not rerun it; the root `npm run dev` watches the dashboard and the SDK. Every build rewrites tracked files in `packages/server/public`: run `git restore packages/server/public` and `git clean -fdq -- packages/server/public/dashboard/chunks` before committing (unless you mean to commit a rebuild) and before deploying; a build leaves untracked chunk files that a restore does not remove.
- If Playwright cannot launch a browser because the installed Chromium revision does not match the repo's `@playwright/test`, install the matching one with the repo's CLI from the repo root: `npx playwright install chromium chromium-headless-shell`.
- `src/test-env.ts` applies every `migrations/*.sql` in filename order, so a new migration applies in all tests without editing it. `seedUser` seeds a verified user; pass `{ verified: false }` when a test needs an unverified one.
- `src/deploy-guard-lib.test.ts` fails when a locked (applied) migration is edited or deleted, or a new one is numbered at or below the highest locked number. A new unlocked migration numbered above it passes.

## Conventions

- **No code comments** (project rule) — code must be self-documenting with clear names.
- TypeScript strict is on. The server package typechecks with `@cloudflare/workers-types`; the browser UI (`src/dashboard-app/`) has its own DOM-only config (`tsconfig.dashboard.json`) because workers-types globals break DOM typing — do not merge those configs.

## Monorepo layout

- `packages/sdk` — browser feedback widget. Vanilla TS, bundled by esbuild (`scripts/build.mjs`) to `dist/testosaurus.js` (IIFE, global `Testosaurus`) plus `dist/testosaurus-screenshot.js` and `dist/testosaurus-replay.js`, which the script loads from its own address only when a screenshot is taken or replay starts. Shadow DOM UI. Tests: Vitest + happy-dom. The bundle is served with an immutable cache header, so SDK changes need a `?v=` version bump (see `docs/sdk-guide.md`).
- `packages/server` — Cloudflare Worker (Hono + D1 + R2 + Queues). Routes, middleware, async LLM distillation, admin dashboard. Tests: Vitest (node env).
- `packages/shared` — zod schemas + types shared by sdk and server.
- `packages/sdk/demo-server.mjs` — serves the SDK demo page and the verification frame for `npm run demo -w testosaurus-sdk` and for Playwright (the smoke config builds the SDK first).

## Guides

- Maintainers keep internal plans in a private repository.
- Read the relevant guide before implementing a feature: `docs/architecture.md`, `docs/data-flow.md`, `docs/sdk-guide.md`, `docs/mcp.md`, `docs/testing.md`, `docs/deployment.md`.
- Portable agent prompt (integrate the widget into another app): `docs/prompts/integration-agent.md`.

## Windows quirks

- When launching the dev server from a script, use `npm.cmd` (not `npm`) with `Start-Process`.
- Git reports LF→CRLF warnings on Windows — cosmetic, ignore.
- `wrangler dev` runs on `http://127.0.0.1:8787`; the demo page on `http://localhost:5173`.
- Local D1 needs a migration before the first submit (see Testing section).
- Local `wrangler dev` and the smoke tests need a `packages/server/.dev.vars` file with `AUTH_SECRET=<random 32+ chars>` — the server's `createAuth` throws without it, and the dashboard signs in with Better Auth. Plain `wrangler dev` (not `--env smoke`) also needs `APP_BASE_URL=http://127.0.0.1:8787` there: the top-level `[vars]` value is the production URL, Better Auth trusts only the host of `APP_BASE_URL`, and without the override every dashboard sign-in answers 403. Since P39 the same value also decides the confirmation-link origin allowlist and the verify-binding cookie (`__Host-` prefix on https), so a wrong value breaks sign-up confirmation too. `.dev.vars` is git-ignored (see `docs/deployment.md`).

## Deployment guard

- `npm run deploy` (in `packages/server`) runs `scripts/deploy.mjs`: `node scripts/check-app-config.mjs` (the deploy guard), `npm run typecheck`, `npm run build -w testosaurus-sdk` (a fresh SDK build into its git-ignored dist), `node scripts/check-sdk-synced.mjs`, `node scripts/check-npm-sdk.mjs --warn` (warns while npm testosaurus-sdk lags packages/sdk), then `wrangler deploy`, stopping at the first failure. It refuses any argument (`npm run deploy -- --var ...` would otherwise override what the guard checked). `wrangler.toml [build]` runs `npm run build` before every `wrangler deploy` and `wrangler dev`.
- The guard prints every problem with its fix and has no override flag. It refuses:
  - a dirty working tree, git-ignored files under `packages/server/public` (wrangler uploads every file there), or HEAD different from origin/master after `git fetch origin master`;
  - an edited or deleted migration listed in `packages/server/migrations.lock.json`, or a new migration numbered at or below the highest locked one;
  - any migration not yet in the lock, or still pending in `wrangler d1 migrations list DB --remote` (code that needs an unapplied migration never ships first);
  - an `[env.smoke]` that reuses a production D1 database, bucket, queue or route, or lacks `[env.smoke.triggers] crons = []`;
  - missing `"0 3 * * *"` or `"*/5 * * * *"` crons, or a missing or localhost `APP_BASE_URL` in `wrangler.toml [vars]`. The Worker reads `APP_BASE_URL` from `[vars]` (a shell variable never reaches the deployed Worker), so commit the real URL there.
- Migrations reach production only through `npm run db:migrate:remote` (maintainers only): `check-app-config.mjs --preflight` (clean tree at origin/master, locked migrations unchanged, new ones numbered above the lock), then `db:backup`, then `wrangler d1 migrations apply DB --remote`, then `check-app-config.mjs --lock`, which appends the applied files to the lock. It stops before applying anything when the preflight or the backup fails. Commit and push the updated lock, then deploy.
- `npm run db:backup` records the Time Travel bookmark, exports production D1 to `~/testosaurus-backups` (mode 0600, never inside the repo), uploads it to the private, Worker-unbound R2 bucket `testosaurus-backups`, verifies the upload, deletes the local copy and logs `{bookmark, object, gitSha, time}` to `~/testosaurus-backups/backups.jsonl`. It hides wrangler's one-hour download URL for the export and keeps wrangler from writing it to its debug log. Restore steps: `docs/deployment.md` "Backup, rollback and restore".
- `npm run check:built` (after `npm run build`) fails when `packages/server/public` differs from git. Resolve conflicts in generated files by rebuilding, never by hand-merging.
- `AUTH_SECRET` is a required secret for the account system: set it with `npx wrangler secret put AUTH_SECRET` — `createAuth` throws whenever it's unset (dev and prod).
- Full deploy checklist: `docs/deployment.md`.
