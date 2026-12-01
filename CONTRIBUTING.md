# Contributing to Testosaurus

Thank you for helping. This page explains how to contribute and what we expect in a pull request.

By taking part, you agree to follow the [code of conduct](CODE_OF_CONDUCT.md).

## Before you start

- For a small fix (a typo, a clear bug with an obvious cause), open a pull request directly.
- For anything larger, open an issue first and describe the problem. Wait for a maintainer to agree on the direction before you write code.
- Features may be declined to keep the product focused. A declined feature is not a judgement on your idea, and an issue first saves you from unused work.
- Search the existing issues before you open a new one.

## The contributor licence agreement

CLA Assistant asks you to sign the agreement on your first pull request. It is a short check on the pull request page. You sign once, for all later contributions. The text is in [CLA.md](CLA.md).

Why we ask: Goose Data S.R.L. runs the hosted service and may also offer the code under other licences. Every contribution stays available under an open source licence. A pull request cannot be merged until the agreement is signed.

## Licence of your contribution

Your contribution is licensed like the folder it changes: AGPL-3.0-only for everything except `packages/sdk` and `packages/shared`, which are MIT. See [LICENSE](LICENSE) and [NOTICE](NOTICE).

Through the CLA, Goose Data also receives the rights that [CLA.md](CLA.md) describes, including the right to offer the code under other licences. Your contribution stays available under the project's open source licence.

## Development setup

You need Node.js 20 or newer.

```bash
npm ci
```

Create `packages/server/.dev.vars` (it is git-ignored):

```text
AUTH_SECRET=<a random string of 32 or more characters>
APP_BASE_URL=http://127.0.0.1:8787
```

Apply the local D1 migrations once, then start the dev servers:

```bash
npx wrangler d1 migrations apply DB --config packages/server/wrangler.toml --local
npm run dev
```

The Worker listens on `http://localhost:8787` and the demo page on `http://localhost:5173`. The README and [AGENTS.md](AGENTS.md) have the details, including the local D1 stores and the smoke server.

## Testing rules

- Write a failing test first, then make it pass.
- Run pointed tests while you work. Do not run the full suite after every change: it takes about 20 minutes.
  - One workspace, matching files: `npm test -w @testosaurus/server -- usage-view`
  - What your last commit and edits affect: `npm run test:changed`
  - Typecheck one workspace: `npm run typecheck -w @testosaurus/shared`
- Run the full gate once, before you ask for a review: `npm run build && npm test && npm run typecheck`. On Windows, run the server suite with `-- --maxWorkers=2`.
- For UI and account changes, run the smoke tests: `npm run smoke -w @testosaurus/server` (port 8787 must be free) and `npm run smoke -w testosaurus-sdk`.
- Do not add Playwright retries or fixed sleeps. Wait for the element, response or mail that the step depends on.

[docs/testing.md](docs/testing.md) explains what each test layer proves.

## Repository rules

- No code comments. Code must explain itself through clear names.
- TypeScript strict is on. Do not merge `tsconfig.dashboard.json` into the server config.
- Never commit generated files. Everything `npm run build` writes under `packages/server/public` is generated. Run `git restore packages/server/public` and `git clean -fdq -- packages/server/public/dashboard/chunks` before you commit.
- Migrations are append-only. Never edit, squash or delete an applied migration. A schema change is a new migration, numbered above the highest locked one, that keeps existing rows valid. Maintainers apply migrations to production.
- No compatibility shims, dual reads or version branches in code paths. Delete dead code and superseded tests.
- Keep the change narrow. Do not refactor code next to your change.
- Do not commit secrets, real tokens, real customer data or personal addresses.

## Pull request checklist

- [ ] The pull request links an issue, or is a small fix.
- [ ] I signed the CLA when CLA Assistant asked.
- [ ] A test failed first and passes now.
- [ ] I ran the pointed tests for my change, and the full gate once.
- [ ] Typecheck passes.
- [ ] No code comments were added.
- [ ] No generated files are in the diff, in particular nothing under `packages/server/public`.
- [ ] Applied migrations are untouched, and a new migration is numbered above the lock.
- [ ] Docs changed where behaviour changed.

## Support policy

Self-hosted installs get community support only: open a GitHub issue and we answer on a best-effort basis. Customers of the hosted service at https://testosaurus.dev write to support@testosaurus.dev.

Do not report security problems in public issues. See [SECURITY.md](SECURITY.md).
