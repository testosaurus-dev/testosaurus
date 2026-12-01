import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { signInThroughUi } from './account-helpers';
import { CLOUDFLARE_RENDER_TIMEOUT_MS, CLOUDFLARE_VERIFY_TIMEOUT_MS, SERVER_STEP_TIMEOUT_MS } from './timeouts';
import { openFeedbackPanel } from './widget-helpers';

const ALWAYS_PASS_SITEKEY = '1x00000000000000000000AA';
const ALWAYS_PASS_BYPASS_SECRET = '1x0000000000000000000000000000000AA';
const INTERACTIVE_SITEKEY = '3x00000000000000000000FF';
const INTERACTIVE_SECRET = '3x00000000000000000000FF';

const STUB_TURNSTILE_API = `(function () {
  var opts = null;
  var frame = null;
  var pendingResolve = null;
  window.turnstile = {
    render: function (container, options) {
      opts = options;
      frame = document.createElement('iframe');
      frame.src = 'https://challenges.cloudflare.com/turnstile/v0/stub-challenge.html';
      frame.style.width = '300px';
      frame.style.height = '0px';
      frame.style.border = '0';
      container.appendChild(frame);
      return 'w1';
    },
    execute: function () {
      frame.style.height = '65px';
      return new Promise(function (resolve) { pendingResolve = resolve; });
    },
    reset: function () {
      if (frame) frame.style.height = '0px';
    }
  };
  window.addEventListener('message', function (event) {
    if (!event.data || event.data.type !== 'stub-solve') return;
    if (frame) frame.style.height = '0px';
    var resolve = pendingResolve;
    pendingResolve = null;
    if (opts && opts.callback) opts.callback('stub-interactive-token');
    if (resolve) resolve('stub-interactive-token');
  });
})();`;

const STUB_CHALLENGE_HTML = `<!doctype html><html><body style="margin:0">
<button id="solve" style="width:280px;height:60px">Verify you are human</button>
<script>
document.getElementById('solve').onclick = function () { parent.postMessage({ type: 'stub-solve' }, '*'); };
</script>
</body></html>`;

function ipFor(email: string): string {
  let h = 0;
  for (const ch of email) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `203.0.113.${2 + (h % 249)}`;
}

async function signIn(page: Page, email: string): Promise<void> {
  await page.setExtraHTTPHeaders({ 'cf-connecting-ip': ipFor(email) });
  await signInThroughUi(page, email);
}

async function setupProject(page: Page, email: string, name: string, sitekey: string, secret: string): Promise<{ token: string; projectId: string }> {
  await signIn(page, email);
  const created = await page.request.post('/api/projects', { data: { name } });
  expect(created.status()).toBe(201);
  const project = (await created.json()) as { id: string };
  const minted = await page.request.post(`/api/projects/${project.id}/tokens`, { data: { name: 'smoke' } });
  expect(minted.status()).toBe(201);
  const { token } = (await minted.json()) as { token: string };
  const patched = await page.request.patch(`/api/projects/${project.id}`, {
    data: { domains: 'localhost, 127.0.0.1', turnstileSiteKey: sitekey, turnstileSecret: secret }
  });
  expect(patched.status()).toBe(200);
  return { token, projectId: project.id };
}

async function openIntegrationPanel(page: Page, token: string): Promise<void> {
  await page.setExtraHTTPHeaders({});
  await page.goto('/integration.html?token=' + token);
  await openFeedbackPanel(page);
}

test('an interactive challenge engages the collapsed turnstile host, stays clickable, and collapses after solving', async ({ page }) => {
  test.setTimeout(120_000);
  await page.route('**/challenges.cloudflare.com/turnstile/v0/api.js*', (route) =>
    route.fulfill({ contentType: 'application/javascript', body: STUB_TURNSTILE_API })
  );
  await page.route('**/challenges.cloudflare.com/turnstile/v0/stub-challenge.html*', (route) =>
    route.fulfill({ contentType: 'text/html', body: STUB_CHALLENGE_HTML })
  );

  const { token } = await setupProject(
    page,
    'smoke-turnstile-engage@testosaurus.local',
    'Smoke Turnstile Engage Project',
    ALWAYS_PASS_SITEKEY,
    ALWAYS_PASS_BYPASS_SECRET
  );
  await openIntegrationPanel(page, token);

  const host = page.locator('#testosaurus-root #turnstile-host');
  const hostIframe = host.locator('iframe');
  await expect(hostIframe).toBeAttached();
  await expect(host).not.toHaveClass(/engaged/);
  await expect(host).toHaveCSS('height', '0px');
  await expect(hostIframe).toHaveCSS('pointer-events', 'none');
  const idleBox = await host.boundingBox();
  expect(idleBox).not.toBeNull();
  expect(Math.round(idleBox!.height)).toBe(0);

  await page.getByPlaceholder('What happened? What frustrated you?').fill('Turnstile engagement smoke report');
  await page.getByRole('button', { name: 'Send' }).click();

  await expect(host).toHaveClass(/engaged/, { timeout: SERVER_STEP_TIMEOUT_MS });
  await expect(host).toHaveCSS('height', '65px');
  await expect(hostIframe).toHaveCSS('pointer-events', 'auto');

  const solveButton = hostIframe
    .contentFrame()
    .locator('#turnstile-slot iframe')
    .contentFrame()
    .getByRole('button', { name: 'Verify you are human' });
  await solveButton.click({ timeout: SERVER_STEP_TIMEOUT_MS });

  await expect(page.getByText('Thanks — report sent')).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
  await expect(host).not.toHaveClass(/engaged/, { timeout: SERVER_STEP_TIMEOUT_MS });
  await expect(host).toHaveCSS('height', '0px');
  await expect(hostIframe).toHaveCSS('pointer-events', 'none');

  const list = (await (await page.request.get('/api/submissions')).json()) as { items: Array<{ id: string; project: string }> };
  const item = list.items.find((i) => i.project === 'Smoke Turnstile Engage Project');
  expect(item).toBeDefined();
  const detail = (await (await page.request.get(`/api/submissions/${item!.id}`)).json()) as { raw: string };
  expect(detail.raw).toBe('Turnstile engagement smoke report');
});

test('the real forced-interactive Cloudflare key engages the host when the challenge renders', async ({ page }) => {
  test.setTimeout(120_000);
  const { token } = await setupProject(
    page,
    'smoke-turnstile-real@testosaurus.local',
    'Smoke Turnstile Real Key Project',
    INTERACTIVE_SITEKEY,
    INTERACTIVE_SECRET
  );
  await openIntegrationPanel(page, token);

  const host = page.locator('#testosaurus-root #turnstile-host');
  const hostIframe = host.locator('iframe');
  await expect(hostIframe).toBeAttached();
  await expect(host).not.toHaveClass(/engaged/);
  await expect(host).toHaveCSS('height', '0px');
  await expect(hostIframe).toHaveCSS('pointer-events', 'none');
  const idleBox = await host.boundingBox();
  expect(idleBox).not.toBeNull();
  expect(Math.round(idleBox!.height)).toBe(0);

  await page.getByPlaceholder('What happened? What frustrated you?').fill('Real interactive key smoke report');
  await page.getByRole('button', { name: 'Send' }).click();

  const engaged = await host
    .waitFor({ state: 'attached' })
    .then(() => page.locator('#testosaurus-root #turnstile-host.engaged').waitFor({ timeout: CLOUDFLARE_RENDER_TIMEOUT_MS }))
    .then(() => true)
    .catch(() => false);
  test.skip(
    !engaged,
    "Cloudflare does not render the interactive challenge to automated browsers (the challenge frame stays stuck on 'Checking your Browser…', observed headless and headed), so engagement cannot be driven deterministically here"
  );

  await expect(host).toHaveCSS('height', '65px');
  await expect(hostIframe).toHaveCSS('pointer-events', 'auto');

  const challengeFrame = () => page.frames().find((f) => f.url().includes('challenges.cloudflare.com') && f.parentFrame() !== page.mainFrame());
  await expect.poll(challengeFrame, { timeout: CLOUDFLARE_RENDER_TIMEOUT_MS }).toBeDefined();
  const checkbox = challengeFrame()!.locator('input[type="checkbox"]');
  await checkbox.click({ timeout: SERVER_STEP_TIMEOUT_MS });

  await expect(page.getByText('Thanks — report sent')).toBeVisible({ timeout: CLOUDFLARE_VERIFY_TIMEOUT_MS });
  await expect(host).not.toHaveClass(/engaged/, { timeout: SERVER_STEP_TIMEOUT_MS });
  await expect(host).toHaveCSS('height', '0px');
  await expect(hostIframe).toHaveCSS('pointer-events', 'none');
});
