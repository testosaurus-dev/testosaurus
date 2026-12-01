# Testosaurus Update Agent Prompt

One self-contained prompt for an AI coding agent updating an existing Testosaurus integration to the latest SDK. Paste the block below into your AI tool.

---

## UPDATE PROMPT

~~~text
Update the Testosaurus widget to the latest version.

1. Fetch https://testosaurus.dev/testosaurus.version.json and read the `url` field — it contains the current `?v=<hash>` (e.g. `/testosaurus.js?v=<hash>`).
2. Replace the existing <script src=".../testosaurus.js?v=OLD"> reference with the new `?v=` hash, and give it `defer`. Keep the queue stub <script> in place if present (it is unchanged).
   - If this is a bundler app using the testosaurus-sdk npm package: the package is not current yet. Replace it with the queue stub and the deferred script tag in the root HTML template or layout, keep the init call in the browser, and tell the user.
3. Do NOT change the `init({ endpoint, apiKey })` call — the API is unchanged (`endpoint` is optional). Do not touch the apiKey or move it.
4. Check the project's allowed addresses (Testosaurus dashboard → settings → install & domains → Allowed addresses) include the host(s) where this widget runs (e.g. app.example.com; hosts only, one per entry). The latest SDK enforces Turnstile: if the host isn't allowed, the panel shows "Feedback isn't available on this page yet." and can't submit. If it's missing, tell the user to add it — that is a dashboard step, not a code change.
5. If the app sends a Content Security Policy, it needs `script-src`, `connect-src` and `frame-src` for `https://testosaurus.dev`, `style-src 'unsafe-inline'` and `img-src data:` (plus `trusted-types testosaurus html2canvas-pro` under Trusted Types enforcement; without the second name screenshots are skipped). Tell the user if one is missing.
6. Verify in a browser: FAB mounts, panel opens, "Send" is enabled (not "Feedback isn't available on this page yet."), and a submission succeeds.

REPORT BACK (under 8 lines)
- Status: DONE | DONE_WITH_CONCERNS | BLOCKED | NEEDS_CONTEXT
- Old `?v=` hash → new `?v=` hash (or npm version before → after)
- Whether the allowed addresses already included this host
- File(s) changed
- Concerns, if any
~~~

---

What changed for existing integrations (context for the agent):
- The SDK bundle hash changes on every release — that's the only code change (or `npm update` for bundler apps).
- The project's allowed addresses must include the widget's host (hosts only, no port or path); otherwise the panel shows "Feedback isn't available on this page yet." and cannot submit.
- The script tag should carry `defer`, and a Content Security Policy needs all five directives, not just `frame-src`.
- `init` signature, the queue stub, and the security model (public client-side apiKey) are unchanged.

