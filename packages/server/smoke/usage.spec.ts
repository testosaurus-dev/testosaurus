import { test, expect } from './console-bf-test';
import type { Page } from '@playwright/test';
import { signInThroughUi } from './account-helpers';
import { consoleReady, createApp } from './console-helpers';
import { meterNamed } from './console-billing-helpers';

const LISTED_ORIGIN = 'http://127.0.0.1:8787';

interface UsageDoc {
  period: string;
  plan: string;
  allowance: number;
  submissions: number;
  overageSubmissions: number;
  storage: { usedBytes: number; quotaBytes: number; objectCount: number };
  balanceMicros: number;
  projects: Array<{ name: string; submissions: number }>;
  history: Array<{ period: string }>;
}

function ipFor(email: string): string {
  let h = 0;
  for (const ch of email) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `203.0.113.${2 + (h % 249)}`;
}

async function signIn(page: Page, email: string): Promise<void> {
  await page.setExtraHTTPHeaders({ 'cf-connecting-ip': ipFor(email) });
  await signInThroughUi(page, email);
}

async function getUsageDoc(page: Page): Promise<UsageDoc> {
  const res = await page.request.get('/api/usage');
  expect(res.status()).toBe(200);
  return (await res.json()) as UsageDoc;
}

async function submitRaw(page: Page, token: string, raw: string): Promise<{ status: number; body: { error?: string; code?: string } }> {
  const res = await page.request.post('/api/submit', {
    headers: { 'x-api-key': token, origin: LISTED_ORIGIN },
    data: {
      raw,
      context: {
        url: 'https://app.example.com/usage',
        title: 'Usage',
        userAgent: 'ua',
        viewport: { width: 1440, height: 900 },
        language: 'en',
        console: []
      },
      turnstileToken: 'test-token',
      hp: ''
    }
  });
  let body: { error?: string; code?: string } = {};
  try { body = (await res.json()) as { error?: string; code?: string }; } catch { body = {}; }
  return { status: res.status(), body };
}

async function mintManagementKey(page: Page): Promise<string> {
  const mint = await page.request.post('/api/management/bootstrap', { data: { intent: 'reset usage smoke storage' } });
  expect(mint.status()).toBe(201);
  const { token } = (await mint.json()) as { token: string };
  const boot = await page.request.post('/api/v1/bootstrap', { headers: { authorization: `Bearer ${token}` } });
  expect(boot.status()).toBe(200);
  const { key } = (await boot.json()) as { key: string };
  expect(key).toMatch(/^sk_[0-9a-f]{48}$/);
  return key;
}

test('metered usage stops at the included limit and survives a v1 storage clear', async ({ page }) => {
  const email = 'smoke-usage@testosaurus.local';
  await signIn(page, email);
  const projectName = 'Smoke Usage Project';
  const { token } = await createApp(page, projectName);

  const fresh = await getUsageDoc(page);
  expect(fresh.plan).toBe('free');
  expect(fresh.allowance).toBe(3);
  expect(fresh).toMatchObject({
    submissions: 0,
    overageSubmissions: 0,
    balanceMicros: 5_000_000,
    projects: [],
    history: []
  });
  expect(fresh.storage).toEqual({ usedBytes: 0, quotaBytes: 1073741824, objectCount: 0 });

  for (let i = 0; i < fresh.allowance; i += 1) {
    const res = await submitRaw(page, token, `usage within allowance ${i} ${email}`);
    expect(res.status).toBe(201);
  }
  const atAllowance = await getUsageDoc(page);
  expect(atAllowance.submissions).toBe(fresh.allowance);
  expect(atAllowance.overageSubmissions).toBe(0);
  expect(atAllowance.balanceMicros).toBe(5_000_000);

  const refused = await submitRaw(page, token, 'usage past the included limit');
  expect(refused.status).toBe(429);
  expect(refused.body).toMatchObject({ code: 'balance_exhausted' });
  const crossed = await getUsageDoc(page);
  expect(crossed.submissions).toBe(fresh.allowance);
  expect(crossed.overageSubmissions).toBe(0);
  expect(crossed.projects).toEqual([{ name: projectName, submissions: fresh.allowance }]);
  expect(crossed.balanceMicros).toBe(5_000_000);

  await page.goto('/dashboard/?view=usage');
  await consoleReady(page);
  await expect(page.locator('h1')).toHaveText(/billing & usage/);
  await expect(page.locator('.cxu-bill-status')).toHaveText(/^Free plan · /);
  await expect(meterNamed(page, 'Reports this month').locator('.ui-meter-value')).toHaveText(new RegExp(`^${fresh.allowance} of ${fresh.allowance} · `));
  await expect(meterNamed(page, 'AI-sorted this month').locator('.ui-meter-value')).toContainText('of 100');
  await expect(meterNamed(page, 'AI analysis')).toHaveCount(0);
  await expect(page.locator('.cxu-bill-credit-line')).toHaveText('Prepaid credit: EUR 5.00. It pays for managed coding runs.');
  await expect(page.locator('.cxu-bill .ui-btn-primary')).toHaveCount(1);
  await expect(page.locator('.cxu-bill .ui-btn-primary')).toContainText('Upgrade to Pro: EUR 9 a month, VAT included');
  await expect(page.getByText(/overage|top.?up/i)).toHaveCount(0);
  await page.locator('#cxu-bill-apps summary').click();
  await expect(page.getByRole('table', { name: 'reports by app' }).getByRole('cell', { name: projectName })).toBeVisible();

  const sk = await mintManagementKey(page);
  const clear = await page.request.post('/api/v1/storage/clear', {
    headers: { authorization: `Bearer ${sk}` },
    data: { project: projectName }
  });
  expect(clear.status()).toBe(200);
  const cleared = (await clear.json()) as { ok: boolean; deletedSubmissions: number };
  expect(cleared).toMatchObject({ ok: true, deletedSubmissions: fresh.allowance });

  const after = await getUsageDoc(page);
  expect(after.storage).toEqual({ usedBytes: 0, quotaBytes: 1073741824, objectCount: 0 });
  expect(after.projects).toEqual([]);
  expect(after.submissions).toBe(fresh.allowance);
  expect(after.overageSubmissions).toBe(0);
  expect(after.balanceMicros).toBe(5_000_000);
});

test('a zero-balance account past the allowance is rejected with balance_exhausted', async ({ page }) => {
  const email = 'smoke-usage-hard@testosaurus.local';
  await signIn(page, email);
  const projectName = 'Smoke Usage Hard Project';
  const { token } = await createApp(page, projectName);

  const fresh = await getUsageDoc(page);
  expect(fresh.plan).toBe('free');
  expect(fresh.allowance).toBe(3);
  expect(fresh).toMatchObject({ submissions: 0, balanceMicros: 0 });

  for (let i = 0; i < fresh.allowance; i += 1) {
    const res = await submitRaw(page, token, `usage hard within allowance ${i} ${email}`);
    expect(res.status).toBe(201);
  }
  const exhausted = await submitRaw(page, token, 'usage hard past the allowance');
  expect(exhausted.status).toBe(429);
  expect(exhausted.body).toMatchObject({ code: 'balance_exhausted' });

  const doc = await getUsageDoc(page);
  expect(doc.submissions).toBe(fresh.allowance);
  expect(doc.overageSubmissions).toBe(0);
  expect(doc.balanceMicros).toBe(0);
  expect(doc.projects).toEqual([{ name: projectName, submissions: fresh.allowance }]);

  const sk = await mintManagementKey(page);
  const clear = await page.request.post('/api/v1/storage/clear', {
    headers: { authorization: `Bearer ${sk}` },
    data: { project: projectName }
  });
  expect(clear.status()).toBe(200);
  const after = await getUsageDoc(page);
  expect(after.projects).toEqual([]);
  expect(after.storage.objectCount).toBe(0);
});
