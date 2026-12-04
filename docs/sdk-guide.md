# Testosaurus SDK Integration

The Testosaurus SDK is a dependency-light browser widget: a launcher in a Shadow DOM that captures feedback, context, and (with consent) a screenshot and a session replay. It has two ingestion modes — **passive** (always-on, unobtrusive) and **active** (an explicit, prominent consent flow for testing sessions). This guide covers embedding it, both modes, and how consent, the offline queue, and tags behave. The public pages (`/docs/quickstart`, `/docs/api`, `/docs/troubleshooting`) say the same for customers; this file is the repo-side reference.

## Install

Add the script tags to the layout or page head that every page uses, pointing at the deployed SDK bundle:

```html
<script>window.Testosaurus = window.Testosaurus || { q: [] }; window.Testosaurus.init = function (o) { this.q.push(o); };</script>
<script defer src="https://testosaurus.dev/testosaurus.js?v=<version>"></script>
```

Replace `<version>` with the current SDK version hash. The bundle is served as a static asset by the Worker with an immutable cache header, so it is downloaded by a visitor's browser at most once per version. The `?v=` hash changes only when the SDK is rebuilt — copy the snippet from **settings → install & domains** or read `https://testosaurus.dev/testosaurus.version.json` for the current `hash`. Using the versioned URL is strongly recommended: a version-less `testosaurus.js` reference would be cached immutably too, so browsers would keep serving the old bundle after an SDK update until you bump `?v=`.

The first, tiny inline script queues any `Testosaurus.init` calls that run before the bundle loads, and `defer` lets the page render while the second one downloads. This makes the widget robust to `defer`/`async`/`type="module"` script loading and to pages that call `init` in an early lifecycle hook — a call made before the bundle executes is replayed automatically when it loads. Two copies of the bundle on one page still give one widget.

For demos and evaluation only, `https://testosaurus.dev/testosaurus.latest.js` always serves the current bundle and revalidates on every load (not cached immutably), so you never bump `?v=`. Production integrations must keep the pinned `?v=<hash>` URL so deploys are reproducible and rollbacks are clean — `latest` can change under you silently.

## Init

Call `Testosaurus.init` once, after the script tags, with a public app token from **settings → install & domains → App tokens**. The token identifies the project — a token is always tied to exactly one project, so there is no separate project name:

```js
Testosaurus.init({
  endpoint: 'https://testosaurus.dev',
  apiKey: 'pk_...'
});
```

| Option | Type | Default | Notes |
| --- | --- | --- | --- |
| `endpoint` | string | `https://testosaurus.dev` | optional — the Testosaurus origin |
| `apiKey` | string | — | required — the project's public app token (`pk_…`) |
| `position` | `'bottom-right' \| 'bottom-left'` | the project's widget setting | where the launcher sits; overrides the server-side theme position (see [Customization](#customization-widget-theme)) |
| `showWelcome` | boolean | automatic | `false` never shows the first-visit welcome bubble |
| `reporterEmail` | string | none | prefills the "Your email" field when reporter emails are on (see [Reporter emails](#reporter-emails)); it never ticks the box |

If `apiKey` is missing or empty, `init` logs `[testosaurus] init requires an apiKey; widget not mounted` and returns without mounting the widget. Other console lines (`could not load the project config`, `bot protection is still being set up for this project`, `report rejected`, `queued report dropped`, ...) are listed with their fixes in the public Troubleshooting page.

The SDK sends the apiKey as `?apiKey=<key>` on every request in addition to the `x-api-key` header, so the server can resolve the project when it answers CORS preflights; the key is a public embed key.

`init` is idempotent: calling it again while a widget is mounted is a no-op. The widget attaches to `<body>`, or to `<html>` when `<body>` has a `transform`, `filter`, `contain` or similar style that would pin a fixed launcher to the body, and it moves into an open modal `<dialog>` so it stays usable there. If a React 18 app hydrates the whole document (`hydrateRoot(document`), React can remove the widget as foreign markup; the widget re-attaches itself, then gives up after ten removals in a second and logs `[testosaurus] widget was removed by the page; not re-attaching`. Call `init` after hydration and keep those styles off `<body>`.

## Modes

The SDK has two ingestion modes, configured per token in **settings → install & domains → App tokens**, from the token's `more` menu (`standard` is the API value `passive`, `test session` is `active`). The SDK automatically applies the token's mode — it fetches the mode at init, so there is no `mode` init option. Active mode shows the full-screen consent overlay; passive shows the capture choices in the panel.

| Mode | Use case | Consent UX |
| --- | --- | --- |
| `passive` (default) | Always-available feedback collection | The project's consent presentation (wizard, inline checkboxes or separate prompts) the first time the panel opens |
| `active` | Deliberate testing sessions where the user's explicit consent matters | A **full-screen consent overlay** on page load explaining what will be captured |

### Active mode

On mount, an active-mode widget shows a full-screen overlay — "Help us test this app" — explaining that the session may capture screenshots, a short video replay, and page context (URL, viewport, console messages), stored privately. The user chooses:

- **Accept** → screenshots and replay capture are enabled; the widget then behaves like passive mode.
- **Decline** → the widget stays available for text feedback, but screenshots and replay are never captured.

The choice persists in `localStorage['testosaurus:active-consent']` as `'true'` or `'false'`. On later loads, a prior choice is honored without re-asking: accepted sessions skip the overlay, declined sessions stay text-only. In active mode the passive consent presentation is never shown — the full-screen overlay is the only consent surface.

## API keys

App tokens (`pk_...`) are issued per project from **settings → install & domains → App tokens**. Tokens are stored server-side in plaintext, because they are publishable keys: they stay visible in the app's token list, where each row has a `copy token` button you can use at any time. Deleting a token from the same list invalidates it immediately — the SDK can no longer authenticate with it — and creating a new one is how you get a fresh key.

The submit path (`POST /api/submit` plus the screenshot/replay uploads) looks the `x-api-key` header up against these D1-backed app tokens. There is no static key mapping — an app token from the dashboard is the only accepted SDK key.

To verify an integration end to end without touching your app, open the integration playground at `https://testosaurus.dev/integration.html?token=<app token>`. It embeds the widget like the [Install](#install) section — queue stub, versioned script tag, init call — and its submissions land in the token's project.

## Bot protection (Turnstile) and allowed addresses

The SDK protects submissions with Cloudflare Turnstile. Two things must be true before the widget can send a report:

- **The page's host must be in the project's allowed addresses.** In **settings → install & domains → Allowed addresses**, enter each host in the `address` field and choose `add` once for every host where you embed the widget (`app.example.com`, `www.example.com`, `localhost`). Hosts only: no scheme, port or path; `localhost` covers every port. The server checks the request `Origin` against this list and answers `403 domain_mismatch` otherwise.
- **The project's bot protection must be ready.** New projects use the platform's invisible Turnstile widget with nothing to provision; a project can switch mode or bring its own widget under **Advanced bot protection**. A bring-your-own widget must list `testosaurus.dev` in its hostnames, because the challenge runs there.

Until both hold, `GET /api/config` returns no sitekey or the config call fails, and the panel shows **"Feedback isn't available on this page yet."** with the Send button disabled — the widget mounts and collects context, but cannot submit. The console line names the reason. Fix it and reload the page.

When configured, the SDK embeds `https://testosaurus.dev/turnstile` in an iframe and mints a **fresh token per submit** (`action: submit_feedback`). The frame only renders when the config carries both the sitekey and the project's cdata, and the server verifies the token via `siteverify` and returns `403` for missing, invalid or other-project tokens. A report with attachments costs one challenge: the SDK sends the token to `POST /api/report-grant`, uploads each attachment with the ticket it returns and submits the returned grant in place of the token. The token is minted at submit time only, so a queued offline payload never carries a stale token or grant — the queue mints a new token when it flushes.

### Content Security Policy (CSP)

A page that sends a Content Security Policy must allow Testosaurus in five directives, not just the frame:

```text
script-src https://testosaurus.dev
connect-src https://testosaurus.dev
frame-src https://testosaurus.dev
style-src 'unsafe-inline'
img-src data:
```

- `script-src` loads the bundle; the inline queue stub and `init` call need a nonce or hash (or a script file of your own).
- `connect-src` lets the widget read its settings and send reports and uploads.
- `frame-src` loads the challenge frame. The Turnstile challenge runs inside that Testosaurus-hosted page, so the embedding page does not need `challenges.cloudflare.com` or `'unsafe-eval'`. Without it the SDK logs "[testosaurus] could not get a verification token; bot protection did not load; check the project sitekey and that the page allows frames from the Testosaurus endpoint (CSP frame-src)."
- `style-src 'unsafe-inline'` covers the `<style>` element in the widget's shadow root and a few `style` attributes; a nonce or hash cannot cover attributes.
- `img-src data:` covers the launcher and result artwork, which the bundle embeds as data URIs.

With `require-trusted-types-for 'script'`, also allow the two policies the widget creates: `trusted-types testosaurus html2canvas-pro`. `testosaurus` builds the panel; `html2canvas-pro` comes from the screenshot library when it clones the page. Without `html2canvas-pro` in the list, screenshots are skipped and the report is sent without them. A browser extension that injects CSP headers can still break the widget — an incognito window rules that out. The `/integration.html` playground passes under its own strict policy only because it is same-origin, so it does not prove a third-party page's policy; test your own.

## Consent

This section describes **passive mode**. In **active mode**, consent is handled by the single full-screen overlay (see [Modes](#modes)).

The project chooses how the capture choices are presented (wizard, inline checkboxes or separate prompts); none of them is granted by opening the widget. The screenshot choice persists in `localStorage['testosaurus:screenshot-consent']`:

| Stored value | Meaning |
| --- | --- |
| `true` | granted |
| `false` | denied |
| (absent) | pending — the choice is offered again on the next launch |

If the browser blocks site storage, the widget still honors the choice for the current page and asks again on the next visit.

- **Denied or pending** → no screenshot is captured, but the text context (URL, title, user agent, viewport, console entries), cleaned of secrets, is still sent with the report.
- **Granted** → the widget captures a screenshot (`html2canvas`) and uploads it via `PUT /api/screenshot?ticket=` with a ticket from `POST /api/report-grant`, setting `context.screenshotRef` to the returned R2 key. Values typed into inputs, textareas, selects and editable regions are masked, the widget itself is left out, and `data-testosaurus-mask` / `data-testosaurus-block` mark other elements. A capture or upload failure is left out — the report still goes through, and `context.screenshotStatus` records why.

## Session replay

Session replay is a separate, opt-in capture of recent page activity, recorded with `rrweb` while the widget is mounted.

- **Consent** — the choice persists in `localStorage['testosaurus:replay-consent']` as `true`/`false`; when pending, the choice is offered again on the next launch. In active mode, replay consent is covered by the full-screen overlay (Accept enables it, Decline disables it and stops recording).
- **Masking** — input, textarea and select values and text typed in rich-text editors are masked, hidden inputs are left out, and `data-testosaurus-mask` / `data-testosaurus-block` (or the `rr-mask` / `rr-block` classes) mask or remove other elements. A masked select shows its first option, not the chosen one. The widget itself is never recorded.
- **Buffer** — a fresh full snapshot every 60 seconds and after every 3,000 events; the buffer keeps the previous and current snapshot, is bounded to about 8 MB or 6,000 events, and is dropped on unload.
- **Upload on submit** — if replay consent is granted and the buffer is non-empty, the events are uploaded via `PUT /api/replay?ticket=` with a ticket from `POST /api/report-grant` (10 MB limit; a larger buffer sends only the latest snapshot) and `context.replayRef` is set to the returned R2 key. An upload failure is left out — the report still goes through without a replay.

The dashboard renders the replay with `rrweb-player` when a submission's `context.replayRef` is present.

## Reporter emails

An app owner can turn on reporter emails (off by default) and must give a privacy-policy URL. `GET /api/config` then returns `reporterContact: { appName, privacyUrl }`; otherwise it is `null` (a missing field counts as `null`). `GET /api/config` also returns `captures`; when it is `false` the widget hides the screenshot and replay options (no capture button, consent prompts or uploads) and the context note drops them.

When `reporterContact` is set, the panel shows an unticked checkbox, **Email me about this report**, on every new report. Ticking it reveals **Your email** (prefilled from the `reporterEmail` init option, or from an address typed earlier on the same page; memory only, never `localStorage`) and a note: the app gets the address to reply about this report and to tell the reporter when it is fixed, every email has a link to stop them, and a **Privacy** link opens the app's privacy URL. A ticked box with an invalid address keeps **Send** disabled and says why.

The submit payload gains an optional field, sent only when the box is ticked and the address is valid:

```json
{ "reporter": { "email": "ada@example.com", "consent": true, "consentVersion": 1 } }
```

`consentVersion` identifies the wording the reporter saw (currently `1`); the server rejects any other value, `consent: false` and extra keys. The address is never part of `raw` or `context`, and is stored only for that report. After a successful send the widget says "Sent. Check your inbox for a confirmation." and unticks the box. A report that is queued offline keeps its `reporter` field in the queue until it is delivered or dropped.

## Offline queue

Reports are delivered over the network; when they can't be, they queue locally:

- Each report gets a random `clientSubmissionId` when it is created and keeps it in the queue, so the server recognises a retry of a report it already received (`200` with the first id).
- Pending payloads are stored in `localStorage['testosaurus:pending']` (a report with reporter emails on keeps its `reporter` field there until it is delivered or dropped); the queue holds **at most 5** items and the oldest is dropped when a 6th is enqueued.
- A **network failure**, a timeout (30 s for a report), a `408` or a `5xx` queues the payload; it is flushed when the browser comes back online, after another report is delivered, and on the next page load.
- A rejection that retrying cannot fix (`400`, `401`, `404`, `413`, `422`, `403 domain_mismatch`) logs `[testosaurus] report rejected` with the status, the code and a hint and is not queued; a saved report that is later refused is dropped with `[testosaurus] queued report dropped`. A `429 rate_limited` is retried, a quota refusal is dropped, and a failed bot-protection check is kept for at most three attempts.

## Tags

The panel has three tag toggles — **Bug**, **Confusing**, and **Idea**. Selected tags are appended to the report text, e.g.:

```
The onboarding wizard stuck on step 3.

[tags: bug, confusing]
```

The tags are part of `raw`, so they reach the analysis prompt and the dashboard like any other report text. Pro projects can replace these defaults with up to 6 custom tags through the widget theme (see [Customization](#customization-widget-theme)).

## Branding

By default the panel shows a small **Powered by Testosaurus** badge linking to testosaurus.dev. Projects on a paid plan can turn it off: the server resolves the owner's plan in `GET /api/config`, which returns `showBranding: false` only when the plan includes the **Unlimited customization** entitlement **and** the project's `showBranding` setting is off — free plans always get the badge regardless of the setting. The SDK hides the badge whenever the config sends `false`.

Unlimited customization also covers the [widget theme](#customization-widget-theme) — your accent color, your wording, and your own tags — so the Pro entitlement is what makes the widget fully yours, badge and all.

## Customization (widget theme)

Every project has a server-driven widget theme: accent color, launcher position, launcher style, dark or light surface, how capture consent is presented, the panel wording, and the tag chips. You edit it in the dashboard under **settings → widget** (per app, with a live preview) — there is no SDK-side theme config to wire up. On page load the widget fetches the theme along with the rest of its boot config (`GET /api/config`) and applies it via CSS custom properties, so a theme change goes live for every visitor on their next page load without touching your integration.

| Field | Free | Pro |
| --- | --- | --- |
| `position` (`bottom-right` / `bottom-left`) | savable | savable |
| `surface` (`dark` / `light`) | savable | savable |
| `launcher` (`dino` — the peeking Testo / `bubble` — a compact round button / `pill` — an icon with a label) | savable | savable |
| `consentStyle` (`wizard` / `checkboxes` / `prompts`) | savable | savable |
| `accentColor` (any hex) | preview only (default `#4ade80`) | savable |
| Wording: `title`, `placeholder`, `welcomeMessage`, `buttonLabel` | preview only | savable |
| `tags` (up to 6 custom tags) | preview only | savable |

On Free you can apply the basics — position, surface, launcher, and consent style — and preview the rest in the customizer, which marks the Pro fields and offers the upgrade from its save flow. The server enforces the tier on both ends: saving a theme with Pro fields on a free plan is rejected with `403` (`upgrade_required`), and the config endpoint serves Pro fields stripped back to defaults for free plans, so a downgrade reverts the look instead of breaking the widget.

`Testosaurus.init({ position })` still wins: the init option overrides the theme's position when both are set. If the config fetch fails, the widget mounts with its built-in defaults but cannot submit.

## Welcome bubble

The first time a visitor sees the widget on a passive token, a welcome bubble appears after about two seconds. Choosing **Not now** shrinks the launcher to a peek tab for the rest of that browser tab session. The widget remembers that the bubble was answered in `localStorage['testosaurus:welcome-seen']` and that it was dismissed for this tab in `sessionStorage['testosaurus:welcome-ducked']`. `showWelcome: false` skips the bubble entirely.

## npm

The SDK is also published as the npm package `testosaurus-sdk` for bundler-based apps, under the MIT licence from version 0.7.0. The published version lags this repository until the maintainers publish the next release, so until **settings → install & domains → other ways** offers the npm install snippet, use the script tags above — the quickstart says the same.

```js
import { init, open } from 'testosaurus-sdk';

await init({ apiKey: 'pk_...' });
```

Call `init` in the browser only: in Next, from a `useEffect` or a dynamically imported client component (or `next/script` with `strategy="afterInteractive"`), in Nuxt from a `.client` plugin. Importing the package on the server has no side effects, but there is no window to mount into. `open()` returns `true` when a mounted widget received the request.

## Reading reports from an agent

Reports reach an agent through the MCP server (`docs/mcp.md`). Visitor text there comes back under an `untrusted_visitor_content` key, including from `list_issues`, which also reports `projectId` and puts the raw preview, page URL and title under it. The tools that change an issue (`merge_issues`, `split_issue`, `update_issue_status`, `redistill_issue`) no longer return its analysis text; read it with `get_issue`. Coding-run tools return a run's tests as `{command, exitCode, outputBytes}`, with each test's output tail only from `get_coding_run`. The configuration document returned by `get_config` carries each project's `id`, and its tokens are additive unless a project sets `pruneTokens`.

## Build before publish

The bundle served to browsers is committed at `packages/server/public/testosaurus.js`. It is produced from `packages/sdk` by the build:

```bash
npm run build
```

`npm run build` (at the repo root) builds the SDK, then `packages/server/scripts/copy-sdk.mjs` copies `packages/sdk/dist/testosaurus.js` into `packages/server/public/testosaurus.js` together with the on-demand chunks `testosaurus-screenshot.js` and `testosaurus-replay.js`, writes `testosaurus.version.json` with the content hash, and stamps that hash into every `testosaurus.js?v=` reference in `public/` (pages are authored with the `@SDK_VERSION@` marker, which the build replaces). Commit the rebuilt bundle, `version.json`, and stamped pages together. CI's `scripts/check-sdk-synced.mjs` fails the build if the committed bundle or a chunk is stale, missing or untracked, a marker is left un-stamped, or a page references a different hash than `version.json`.
