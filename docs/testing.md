# Testosaurus Testing Guide

The test surface in four layers, what each proves, and how to run it. CI runs all of
them (see .github/workflows/ci.yml).

## 1. Unit suites (Vitest)

- SDK (happy-dom): `npm test -w testosaurus-sdk` — widget logic, consent, context,
  queue, turnstile iframe bridge (111 tests).
- Server (node): `npm test -w @testosaurus/server` — routes, gates, queue, auth,
  notify (263 tests).
- Shared (zod schemas): `npm test -w @testosaurus/shared`.

## 2. SDK smoke (Playwright, demo page)

`npm run smoke -w testosaurus-sdk` — the widget UI flow on the demo page
(localhost:5173). Everything is stubbed (route-mocked API + an init-script
window.turnstile stub); it verifies the panel/consent/submit UI, not the backend.

## 3. Server smoke (Playwright, wrangler dev)

`npm run smoke -w @testosaurus/server` — landing + dashboard flows against the real
worker (localhost:8787) with a seeded local D1. Submits go through the API directly.

`npm run smoke:local -w @testosaurus/server` runs the whole suite with the system Chromium at `/usr/bin/chromium` (it sets `PLAYWRIGHT_CHROMIUM_EXECUTABLE`) and needs port 8787 free, because Playwright starts its own seeded smoke server through `scripts/smoke-server.mjs` and refuses to reuse a running one unless `PLAYWRIGHT_REUSE_SERVER=1`. The `smoke/account-*.spec.ts` specs walk the account flows (sign-up, verification, password reset, team invites, beta invitations, email change, account deletion) through the dashboard and read the mails the smoke server's local `send_email` binding captures from `packages/server/.wrangler/smoke-server.log`, so a hand-started server must tee its output into that file; real-inbox deliverability stays a manual check. A `[smoke-server] wrangler dev exited` line in that log means wrangler restarted during the run and a failure near it may be the restart, so rerun the suite. The smoke server pins wrangler to port 8787 (`--port 8787`), refuses to start while something already listens there, and restarts a crashed wrangler only after the port is free again: a crash can leave workerd running as an orphan that keeps serving 8787, and a restart would then drift to port 8788 while the suite keeps talking to the orphan, so the script stops with a `[smoke-server] ... still taken` line instead. Kill the leftover workerd (`ss -ltnp | grep 8787`) and rerun.

The specs never sleep for a fixed time: they wait for the element, response or captured mail they depend on, and the shared limits live in `packages/server/smoke/timeouts.ts`. A step that waits on the server (password hashing after a sign-in or sign-up, an outbound mail, a verification link landing on a cold dashboard, the widget's submit round trip) passes `SERVER_STEP_TIMEOUT_MS` (15 s, three times the 5 s default) explicitly; `waitForMail` gives a captured mail `MAIL_TIMEOUT_MS` (30 s) before it fails with the list of mails it did see; the per-test limit is `TEST_TIMEOUT_MS` (60 s) so that a mail timeout reports its own message instead of the generic test timeout. Do not add Playwright retries: a retry would hide a real race.

## 4. Integration playground e2e (the real integration story)

`packages/server/smoke/integration.spec.ts` — the page that mimics a developer
embedding the widget exactly like the guide: versioned script tag + a real app
token, under a strict CSP (`default-src 'self'` — no unsafe-eval, no
challenges.cloudflare.com in the host). The e2e submits through the widget and
asserts the whole loop: the turnstile sandbox iframe loads, "Thanks — report
sent" appears, and the submission lands in /api/submissions. A negative case
(frame-src 'none') asserts the clear "turnstile iframe did not load (CSP?)" error
and no submit call.

The page is also a manual playground:
`https://testosaurus.dev/integration.html?token=<app token>`

This is the only surface that exercises the real api.js (the mocked unit tests and
the stubbed SDK smoke cannot) — it caught a production bug the others missed.

## Running everything

```bash
npm run typecheck && npm test
npm run smoke -w testosaurus-sdk
npm run smoke -w @testosaurus/server   # leave 8787 free: Playwright starts its own seeded smoke server
# or run one yourself: node packages/server/scripts/seed.mjs && npm run dev -w @testosaurus/server -- --env smoke
```

CI: the build/test job runs typecheck + unit + SDK-artifact sync; the smoke job runs
both Playwright suites on a fresh seed. CI is the authoritative gate for the smokes.
