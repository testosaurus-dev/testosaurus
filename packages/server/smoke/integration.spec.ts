import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { signInThroughUi } from './account-helpers';
import { createApp } from './console-helpers';
import { SERVER_STEP_TIMEOUT_MS } from './timeouts';
import { openFeedbackPanel } from './widget-helpers';

const STRICT_CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'";

function ipFor(email: string): string {
  let h = 0;
  for (const ch of email) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `203.0.113.${2 + (h % 249)}`;
}

async function signIn(page: Page, email: string): Promise<void> {
  await page.setExtraHTTPHeaders({ 'cf-connecting-ip': ipFor(email) });
  await signInThroughUi(page, email);
}

async function submitThroughWidget(page: Page, raw: string): Promise<void> {
  await openFeedbackPanel(page);
  await page.getByPlaceholder('What happened? What frustrated you?').fill(raw);
  await page.getByRole('button', { name: 'Send' }).click();
}

test('submitting through the widget on the playground page lands the report', async ({ page }) => {
  await signIn(page, 'smoke-integration@testosaurus.local');
  const { token } = await createApp(page, 'Smoke Integration Project');

  await page.setExtraHTTPHeaders({});
  await page.goto('/integration.html?token=' + token);
  const csp = (await (await page.request.get('/integration.html')).headers())['content-security-policy'] ?? '';
  expect(csp).toContain("default-src 'self'");
  await submitThroughWidget(page, 'Integration playground widget report');

  await expect(page.getByText('Thanks \u2014 report sent')).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
  const frameUrls = page.frames().map((f) => f.url());
  expect(frameUrls.some((u) => u.includes('turnstile'))).toBe(true);

  const list = (await (await page.request.get('/api/submissions')).json()) as { items: Array<{ id: string; project: string }> };
  const item = list.items.find((i) => i.project === 'Smoke Integration Project');
  expect(item).toBeDefined();
  const detail = (await (await page.request.get(`/api/submissions/${item!.id}`)).json()) as { raw: string };
  expect(detail.raw).toBe('Integration playground widget report');
});

test('a frame-src none CSP blocks the sandbox and no submit is sent', async ({ page }) => {
  await signIn(page, 'smoke-integration-csp@testosaurus.local');
  const { token } = await createApp(page, 'Smoke Integration CSP Project');

  let submitCalls = 0;
  page.on('request', (req) => {
    if (req.url().includes('/api/submit')) submitCalls += 1;
  });
  const warnings: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'warning') warnings.push(message.text());
  });

  await page.route('**/integration*', async (route) => {
    if (route.request().url().includes('/integration.js')) {
      await route.continue();
      return;
    }
    const res = await route.fetch();
    await route.fulfill({ response: res, headers: { ...res.headers(), 'content-security-policy': `${STRICT_CSP}; frame-src 'none'` } });
  });

  await page.setExtraHTTPHeaders({});
  await page.goto('/integration.html?token=' + token);
  await submitThroughWidget(page, 'CSP blocked widget report');

  await expect(page.getByText("We couldn't verify this browser. Please try again.")).toBeVisible({
    timeout: SERVER_STEP_TIMEOUT_MS
  });
  expect(submitCalls).toBe(0);
  expect(warnings.some((text) => text.includes('[testosaurus] could not get a verification token') && text.includes('CSP frame-src'))).toBe(true);
});
