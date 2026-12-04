<p align="center">
  <a href="https://testosaurus.dev">
    <img src=".github/assets/readme-banner.png" width="100%" alt="Testosaurus. An example bug report, “Checkout button does nothing”, with its console error, next to Testo, the green dinosaur.">
  </a>
</p>

<p align="center">
  <a href="LICENSE"><img alt="Licence: AGPL-3.0-only" src="https://img.shields.io/badge/licence-AGPL--3.0--only-17794e?style=flat-square&labelColor=081e17"></a>
  <a href="packages/sdk/LICENSE"><img alt="SDK licence: MIT" src="https://img.shields.io/badge/SDK-MIT-17794e?style=flat-square&labelColor=081e17"></a>
  <a href="docs/self-hosting.md"><img alt="Runs on Cloudflare Workers" src="https://img.shields.io/badge/runs%20on-Cloudflare%20Workers-17794e?style=flat-square&labelColor=081e17&logo=cloudflare&logoColor=white"></a>
  <a href="CONTRIBUTING.md"><img alt="Pull requests welcome" src="https://img.shields.io/badge/PRs-welcome-17794e?style=flat-square&labelColor=081e17"></a>
</p>

<p align="center">
  <a href="https://testosaurus.dev"><b>Website</b></a> ·
  <a href="https://testosaurus.dev/docs/"><b>Docs</b></a> ·
  <a href="docs/self-hosting.md"><b>Self-hosting</b></a> ·
  <a href="docs/mcp.md"><b>MCP server</b></a> ·
  <a href="CONTRIBUTING.md"><b>Contributing</b></a>
</p>

<br>

The report-a-problem button that gets bugs fixed. Every report is grouped and counted, and the coding agent you already use fixes it. Flat price, AI sorting included, open source, made in the EU.

- Your users report through a “Report a problem” button that you add with one script tag. Each report carries the console, and optionally a screenshot and a session replay, so you see what they saw.
- AI sorts the reports into issues. Reports about the same problem are grouped and counted, and each issue gets a title, a category, a severity and steps.
- An MCP server and a Claude Code plugin let your coding agent read the issues, fix them on a branch and record the fix back.
- Reporters can ask to hear back. They get a confirmation, your reply, and a note when it’s fixed.

The hosted service runs at https://testosaurus.dev. You can also run it yourself: see [docs/self-hosting.md](docs/self-hosting.md).

<p align="center">
  <img src=".github/assets/widget-walkthrough.gif" width="760" alt="The widget on an example checkout page: the user opens it from the Testo launcher, chooses to share a screenshot only, types “I click Pay and nothing happens.” and previews the report.">
  <br>
  <sub>The widget on an example checkout page, from the illustrative walkthrough on testosaurus.dev. Nothing is sent.</sub>
</p>

## How it works

1. A user clicks the launcher in your app and describes the problem. The widget adds the URL, console errors and viewport. A screenshot and a session replay are optional and need the user's consent.
2. The server stores the report and analyzes it in the background. Reports about the same problem become one shared issue.
3. You sort through them in the dashboard at `/dashboard/`, or your coding agent reads the issues over MCP. The agent shows you the evidence, fixes on a branch, runs your tests and records the fix.

<table>
  <tr>
    <td width="50%" valign="top">
      <img src=".github/assets/example-report.png" alt="An example report: “Checkout button does nothing”, the user's words, the page and browser, and tabs for the screenshot, replay, console and AI summary.">
      <p><b>One report, with its evidence.</b> The user's words next to the screenshot, the replay, the console and an AI summary.</p>
    </td>
    <td width="50%" valign="top">
      <img src=".github/assets/agent-session.png" alt="An example coding agent session over MCP: list_issues ranks the issues, get_issue reads the evidence and record_fix records the fix.">
      <p><b>Your agent works the inbox.</b> Over MCP it ranks the issues, reads the evidence and records the fix.</p>
    </td>
  </tr>
</table>

Guides: [architecture](docs/architecture.md) · [data flow](docs/data-flow.md) · [SDK integration](docs/sdk-guide.md) · [MCP server](docs/mcp.md) · [testing](docs/testing.md)

## Architecture

```mermaid
flowchart TB
    user(["Your user"]) --> widget["Widget<br/>packages/sdk"]
    widget -- "report and evidence" --> worker["Worker API<br/>packages/server"]
    worker --> dashboard["Dashboard"]
    worker <--> store[("D1 and R2")]
    worker -- "queue" --> analysis["AI analysis<br/>groups reports into issues"]
    analysis --> store
    worker --> mcp["MCP server"]
    mcp <--> agent(["Your coding agent"])
```

One Cloudflare Worker serves the API, the dashboard, the docs and the MCP server, and analyzes reports from a queue. Reports and issues live in D1; screenshots and replays live in R2. The [architecture guide](docs/architecture.md) maps every module.

## Repository layout

This repository is an npm workspaces monorepo with five packages.

```text
packages/
  sdk/        the browser widget (vanilla TypeScript, built to dist/testosaurus.js); published to npm as testosaurus-sdk
  server/     the Cloudflare Worker (Hono, D1, R2, Queues): API, analysis queue, coding runs, billing, the MCP server, the dashboard and the docs site
  shared/     zod schemas, the model catalog and types shared by the SDK and the server
  marketing/  the Astro marketing site that the Worker serves at /
  watchdog/   a separate Worker that polls the main Worker's health and sends an email when it is down
docs/         architecture, data flow, SDK guide, MCP reference, testing guide
res/          the Testo mascot art that the product ships
scripts/      the root dev runner
```

`packages/server` holds both the Worker code (`src/`) and the browser UI of the dashboard (`src/dashboard-app/`). The dashboard has its own `tsconfig.dashboard.json`. `packages/marketing` builds the landing page into the server's public folder, and `packages/watchdog` deploys on its own.

## Hosted service or self-hosted

The hosted service at https://testosaurus.dev is the quickest way to start: create a project, add your site's address, copy the app token and add the script tag. The Free plan covers one app and needs no card. Pro is €9 a month, VAT included.

Self-hosting means deploying the Worker to your own Cloudflare account. The setup, every variable and secret, and the limits of a self-hosted install are in [docs/self-hosting.md](docs/self-hosting.md).

The script tag for the hosted service looks like this:

```html
<script>window.Testosaurus = window.Testosaurus || { q: [] }; window.Testosaurus.init = function (o) { this.q.push(o); };</script>
<script defer src="https://testosaurus.dev/testosaurus.js?v=<version>"></script>
<script>
  Testosaurus.init({ endpoint: 'https://testosaurus.dev', apiKey: 'pk_your_app_token' });
</script>
```

Take the current `?v=` value from the install snippet in the dashboard. See the [SDK guide](docs/sdk-guide.md) for options and the Content Security Policy.

To connect a coding agent over MCP, see the [MCP reference](docs/mcp.md). The Claude Code plugin installs from inside Claude Code:

```text
/plugin marketplace add testosaurus-dev/testosaurus-plugin
/plugin install testosaurus@testosaurus
```

## Development quick start

You need Node.js 20 or newer.

```bash
npm ci
```

Create `packages/server/.dev.vars` (git-ignored) with two lines:

```text
AUTH_SECRET=<a random string of 32 or more characters>
APP_BASE_URL=http://127.0.0.1:8787
```

`AUTH_SECRET` is required: the server throws without it. `APP_BASE_URL` must be set for plain `wrangler dev` on `127.0.0.1`, because without it the server falls back to `http://localhost:8787` and a dashboard sign-in from any other address answers 403.

Apply the local D1 migrations once, then start everything:

```bash
npx wrangler d1 migrations apply DB --config packages/server/wrangler.toml --local
npm run dev
```

- Worker API and dashboard: `http://localhost:8787`
- Demo page: `http://localhost:5173/demo.html?endpoint=http://localhost:8787`

Local dev has no mail delivery. Sign in with the verified seed users from `packages/server/scripts/seed-user.mjs`. These are local-only test accounts that the smoke seed script creates with a fixed test password, and they are used nowhere else. They live in the smoke environment's local database: run `node packages/server/scripts/seed.mjs`, then `npm run dev -w @testosaurus/server -- --env smoke`. The password is set in `seed-user.mjs`.

Testing rules:

- Run pointed tests while you work: `npm test -w @testosaurus/server -- <file-pattern>`, or `npm run test:changed` for what your last commit and edits affect. The full suite takes about 20 minutes.
- Run the full gate once before you open a pull request: `npm run build && npm test && npm run typecheck`. On Windows, add `-- --maxWorkers=2` to the server suite.
- Smoke tests: `npm run smoke -w @testosaurus/server` (Playwright against `wrangler dev` on port 8787, which must be free) and `npm run smoke -w testosaurus-sdk` (Playwright against the demo server on port 5173).
- A build rewrites tracked files in `packages/server/public`. Restore them before you commit: `git restore packages/server/public`.

[AGENTS.md](AGENTS.md) has the full rules for people and coding agents, and [docs/testing.md](docs/testing.md) explains the four test layers.

## Licences

The repository is licensed under the GNU Affero General Public License, version 3 only (AGPL-3.0-only). See [LICENSE](LICENSE) and [NOTICE](NOTICE).

Two packages are licensed under the MIT licence so that you can embed them in your own app: `packages/sdk` and `packages/shared`. The SDK bundles the shared package. Each folder has its own licence file.

The Testosaurus name, logo and the Testo mascot are not licensed under either licence. See [TRADEMARKS.md](TRADEMARKS.md).

Goose Data S.R.L. holds the copyright.

## Contributing

<img src="res/testo/poses/testo-celebrate.png" width="120" align="right" alt="">

Read [CONTRIBUTING.md](CONTRIBUTING.md) first. Open an issue before you start on anything larger than a small fix. On your first pull request, CLA Assistant asks you to sign the contributor licence agreement in [CLA.md](CLA.md). Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

## Security

Report vulnerabilities privately. Do not open a public issue. [SECURITY.md](SECURITY.md) explains how.

## Support

- Hosted service customers: support@testosaurus.dev
- Self-hosted installs: community support through GitHub issues, on a best-effort basis.

<br>

<p align="center">
  <a href="https://testosaurus.dev"><img src="res/testo/icon/testo-wave-bust.png" width="88" alt="Testo waving goodbye"></a>
  <br>
  <sub>The report-a-problem button that gets bugs fixed.</sub>
</p>
