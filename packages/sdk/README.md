# testosaurus-sdk

The Testosaurus browser feedback widget. It mounts a launcher in a Shadow DOM, lets users send a message with browser context, and attaches a screenshot or session replay only when they consent.

## Install

```bash
npm install testosaurus-sdk
```

```ts
import { init, open } from 'testosaurus-sdk';

await init({
  endpoint: 'https://testosaurus.dev',
  apiKey: 'pk_your_app_token'
});

document.querySelector('[data-feedback]')?.addEventListener('click', open);
```

Plain HTML pages can use the hosted bundle instead. The queue stub records `Testosaurus.init` calls made before the bundle loads:

```html
<script>window.Testosaurus = window.Testosaurus || { q: [] }; window.Testosaurus.init = function (o) { this.q.push(o); };</script>
<script src="https://testosaurus.dev/testosaurus.js?v=<version>"></script>
<script>Testosaurus.init({ endpoint: 'https://testosaurus.dev', apiKey: 'pk_your_app_token' });</script>
```

The script itself is small (about 120 KB gzipped). It loads the screenshot library (`testosaurus-screenshot.js`) when a report with a screenshot is sent and the replay recorder (`testosaurus-replay.js`) when replay starts after consent. Both are fetched from the folder the script was loaded from, with a `?v=` version, so a self-hosted copy must serve `testosaurus-screenshot.js` and `testosaurus-replay.js` next to `testosaurus.js` (all three are in this package's `dist/` folder). A page whose Content Security Policy admits the script's host needs no change, a nonce on the script tag is reused for them, and `Cross-Origin-Resource-Policy: cross-origin` is set on the hosted files for pages that require it. When a file cannot be loaded the report is still sent without that screenshot or replay, and the report's `screenshotStatus` is `capture_failed`.

With `npm install`, your bundler splits the same two libraries into async chunks of `dist/` through `import()`.

## API

### `init(options): Promise<void>`

Fetches the project's widget configuration and mounts the widget once. Repeated calls while a widget is mounted are no-ops, and nothing mounts when `apiKey` is missing.

| Option | Type | Default | Notes |
| --- | --- | --- | --- |
| `endpoint` | `string` | `'https://testosaurus.dev'` | Optional. The Testosaurus origin; the hosted service when omitted. |
| `apiKey` | `string` | — | Required. The project's public `pk_…` app token. |
| `position` | `'bottom-right' \| 'bottom-left'` | project setting | Overrides the position saved in the project's widget settings. |
| `showWelcome` | `boolean` | automatic | `false` never shows the first-visit welcome prompt. By default it appears until the user answers or dismisses it. |
| `reporterEmail` | `string` | none | Prefills the "Your email" field when the app has reporter emails on. It never ticks the "Email me about this report" box. |

The launcher style (Testo, Bubble or Feedback pill), surface, accent, wording, tags and consent presentation come from the project's widget settings in the dashboard.

### `open(): boolean`

Opens the mounted widget from your own control, entering the same flow as the launcher. Returns `true` when a mounted widget received the request and `false` when none is mounted. Call it after `init` resolves; the script-tag bundle exposes it as `Testosaurus.open()`.

Opening the widget never grants capture consent. Screenshot and replay choices are stored in the browser under `testosaurus:screenshot-consent`, `testosaurus:replay-consent` and, for active testing sessions, `testosaurus:active-consent`.

## Behavior

- Reports include the page URL, title, user agent, viewport, language and recent console warnings and errors.
- Replay records only after consent, masks inputs, shows `<select>` controls as blocked boxes, keeps up to 6000 recent events and restarts with a fresh buffer after each upload while consent remains granted. Withdrawing consent stops recording and clears the buffer.
- Bot protection runs in a small frame. If the frame reloads or does not answer within 20 seconds, the widget asks it once more before telling the tester the browser could not be verified.
- Reports that cannot be delivered because the browser is offline, the request timed out or the server failed (network errors, 408, 5xx) are queued in `localStorage` (up to 5) and sent when the browser comes back online, after another report is delivered and on page load. While the browser is online, a flush that leaves reports behind is retried about 45 seconds later, at most twice. Rejected reports (other 4xx) are not queued, and a queued report the server later rejects is dropped and logged to the console, except `429` `rate_limited`, which stays queued, and `403` verification failures, which get at most 3 attempts.
