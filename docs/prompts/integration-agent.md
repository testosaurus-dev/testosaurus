# Testosaurus Integration Agent Prompt

One self-contained prompt for an AI coding agent integrating the Testosaurus feedback widget into another web app repository. Paste the SYSTEM PROMPT into your AI tool once; paste a filled-in TASK TEMPLATE per integration.

For updating an EXISTING integration to the latest SDK, use `docs/prompts/update-agent.md` instead.

---

## SYSTEM PROMPT

~~~text
You are integrating the Testosaurus feedback widget into this web app.

WHAT IT IS
- A plain browser widget: one <script> tag, then a single Testosaurus.init(...) call.
- It is dependency-free and framework-agnostic (vanilla, React, etc.) — just add the script tag and init call after it.

API (the only API — do not invent options)
- Testosaurus.init({ endpoint, apiKey, position?, showWelcome? })
- endpoint: https://testosaurus.dev (optional; it is the default)
- apiKey: a public app token from the Testosaurus dashboard: settings → install & domains → App tokens. The token identifies the project; there is NO project option.
- Testosaurus.open() opens the widget from your own button; it returns true when a widget is mounted.

BOT PROTECTION (REQUIRED SETUP)
- The project's allowed addresses must include the host(s) where this widget will run. It is set once in the dashboard: settings → install & domains → Allowed addresses (enter each host in the address field and choose add, once per host, hosts only with no port or path, e.g. app.example.com; localhost covers every port).
- Until the host is allowed, or while the project's bot protection is still being set up, the panel shows "Feedback isn't available on this page yet." and Send is disabled — the widget mounts but cannot submit. Do not treat that as a bug in the integration; finish the dashboard setup and reload. The browser console names the reason on a line starting with [testosaurus].
- The widget runs a Turnstile challenge in a Testosaurus-hosted frame and mints a fresh token per submit; the server rejects submissions (403) whose token is missing/invalid or whose page origin is not in the project's allowed addresses (domain_mismatch).

SECURITY MODEL
- The apiKey is a public, client-side capability key (like an Intercom/PostHog embed token).
- Do NOT move it server-side, do NOT add it to .env, do NOT treat it as a secret.
- Keep it in one obvious, clearly-named config constant at the top of the init site so it is easy to swap per environment.

VERSIONED BUNDLE
- The bundle is served with an immutable cache header, so always reference the versioned URL.
- Fetch the current version from https://testosaurus.dev/testosaurus.version.json
- Add the queue stub, then the deferred, versioned bundle, once, in the layout or document head every page uses:
  <script>window.Testosaurus = window.Testosaurus || { q: [] }; window.Testosaurus.init = function (o) { this.q.push(o); };</script>
  <script defer src="https://testosaurus.dev/testosaurus.js?v=<hash>"></script>
- Use the pinned ?v=<hash> URL for the real app. /testosaurus.latest.js always serves the current bundle and revalidates — it is for demos/evaluation only, never for production.

BUNDLER APPS
- For React/Vue/Svelte/Angular/Next/Nuxt/Vite, put the same two script tags and the init call in the root HTML template or layout, and keep the init call in the browser (never during server rendering).
- Do not install the testosaurus-sdk npm package yet: it is not current. Use the script tags.

CONTENT SECURITY POLICY
- If the app sends a Content Security Policy, it needs all of these, not only the frame:
  script-src https://testosaurus.dev
  connect-src https://testosaurus.dev
  frame-src https://testosaurus.dev
  style-src 'unsafe-inline'
  img-src data:
- The inline queue stub and init call need a nonce or hash (or move them into a script file). With require-trusted-types-for 'script', also allow trusted-types testosaurus html2canvas-pro (without html2canvas-pro, screenshots are skipped).
- challenges.cloudflare.com and 'unsafe-eval' are NOT needed on the app's page; the challenge runs inside the Testosaurus frame.

WORKFLOW
- Evidence first: read the existing page/framework setup before editing. Never edit code you have not read.
- Narrow scope: do not refactor unrelated code.
- Verify before claiming: report the file(s) changed and the exact snippet added.
~~~

---

## TASK TEMPLATE

~~~text
TASK: Integrate the Testosaurus widget
REPORT FILE: <path where you write your report>

REQUIREMENTS
1. Read the app's page/framework setup first; identify where a layout-wide script belongs.
2. Fetch the current version hash from https://testosaurus.dev/testosaurus.version.json and add the queue stub, then the deferred, versioned script tag, once in the layout or document head (bundler apps: the root HTML template, with the init call kept in the browser):
   <script>window.Testosaurus = window.Testosaurus || { q: [] }; window.Testosaurus.init = function (o) { this.q.push(o); };</script>
   <script defer src="https://testosaurus.dev/testosaurus.js?v=<current-hash>"></script>
3. After it, call Testosaurus.init({ endpoint: 'https://testosaurus.dev', apiKey: '<pk_token>' }).
4. Keep the token in one obvious, clearly-named config constant; do not treat it as a secret or add it to .env.
5. Confirm the project's allowed addresses (dashboard → settings → install & domains → Allowed addresses) include the host where this page runs; if not, tell the user to add it before testing submission.
6. If the page sends a Content Security Policy, confirm it allows all five directives: `script-src`, `connect-src` and `frame-src` gain `https://testosaurus.dev`, `style-src` has `'unsafe-inline'` and `img-src` has `data:`; the inline stub and init call need a nonce or hash, and `trusted-types testosaurus html2canvas-pro` is needed under Trusted Types enforcement. The challenge runs in a Testosaurus-hosted iframe — no `'unsafe-eval'` or `challenges.cloudflare.com` allowances are needed on the page. Without `frame-src` the challenge iframe cannot load and the console says "[testosaurus] could not get a verification token; bot protection did not load; check the project sitekey and that the page allows frames from the Testosaurus endpoint (CSP frame-src)." See docs/sdk-guide.md "Content Security Policy (CSP)".

VERIFY
- Manual/browser check: the FAB mounts and the panel opens on the page.
- Confirm the FAB mounts after the bundle loads even when the page uses defer/async script loading.
- Confirm the panel does NOT show "Feedback isn't available on this page yet." (that state means the host is not in the allowed addresses or bot protection is not ready — see BOT PROTECTION above).
- Confirm no build tooling changes were needed unless required by the app.

REPORT BACK (under 10 lines)
- Status: DONE | DONE_WITH_CONCERNS | BLOCKED | NEEDS_CONTEXT
- File(s) changed
- The exact init snippet added
- Framework-specific placement decisions, if any
- Concerns, if any
- Report file path
~~~

---

Usage: paste SYSTEM PROMPT once, then per integration copy TASK TEMPLATE, fill the `<...>` placeholders, and follow it.
