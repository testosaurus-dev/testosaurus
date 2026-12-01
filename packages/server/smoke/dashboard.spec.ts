import { test, expect } from './console-bf-test';
import type { Page } from '@playwright/test';
import { signInThroughUi } from './account-helpers';
import { CHROME_TIMEOUT_MS, createApp, gotoConsole, palette } from './console-helpers';
import { inboxReady, inboxRows } from './console-inbox-helpers';
import { uploadWithTickets } from './upload-ticket-helpers';

const LISTED_ORIGIN = 'http://127.0.0.1:8787';

function ipFor(email: string): string {
  let h = 0;
  for (const ch of email) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `203.0.113.${2 + (h % 249)}`;
}

async function signIn(page: Page, email: string): Promise<void> {
  await page.setExtraHTTPHeaders({ 'cf-connecting-ip': ipFor(email) });
  await signInThroughUi(page, email);
}

async function submitReport(
  page: Page,
  token: string,
  raw: string,
  context: Record<string, unknown> = {},
  extraFields: Record<string, unknown> = {}
): Promise<string> {
  const res = await page.request.post('/api/submit', {
    headers: { 'x-api-key': token, origin: LISTED_ORIGIN },
    data: {
      raw,
      context: {
        url: 'https://app.example.com/checkout',
        title: 'Checkout',
        userAgent: 'ua',
        viewport: { width: 1440, height: 900 },
        language: 'en',
        console: [{ level: 'error', text: 'boom', time: '2026-01-01T00:00:00Z' }],
        ...context
      },
      turnstileToken: 'test-token',
      hp: '',
      ...extraFields
    }
  });
  expect(res.status()).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

test('exporting downloads the owner submissions as ndjson', async ({ page }) => {
  await signIn(page, 'smoke-export@testosaurus.local');
  const { token } = await createApp(page, 'Smoke Export Project');
  await submitReport(page, token, 'export this report');

  const exportRes = await page.request.get('/api/export');
  expect(exportRes.status()).toBe(200);
  expect(exportRes.headers()['content-type']).toContain('application/x-ndjson');
  expect(await exportRes.text()).toContain('export this report');
});

test('the admin token login is gone; sign-in is email and password only', async ({ page }) => {
  await page.goto('/dashboard/?ui=legacy');
  await expect(page.locator('.cxc-canvas')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await expect(page.locator('#auth-email')).toBeVisible();
  await expect(page.locator('#auth-password')).toBeVisible();
  await expect(page.getByPlaceholder('Admin token')).toHaveCount(0);
  await expect(page.getByLabel('Admin token')).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get('ui')).toBe('legacy');
  const res = await page.request.post('/api/admin/login', { data: { token: 'dev-admin-token' } });
  expect(res.status()).toBeGreaterThanOrEqual(400);
});

test('a submission without a turnstile token is rejected by the gate', async ({ page }) => {
  await signIn(page, 'smoke-gate@testosaurus.local');
  const { token } = await createApp(page, 'Smoke Gate Project');
  const res = await page.request.post('/api/submit', {
    headers: { 'x-api-key': token, origin: LISTED_ORIGIN },
    data: {
      raw: 'no token here',
      context: {
        url: 'https://app.example.com/checkout',
        title: 'Checkout',
        userAgent: 'ua',
        viewport: { width: 1440, height: 900 },
        language: 'en',
        console: []
      }
    }
  });
  expect(res.status()).toBe(403);
  expect(await res.json()).toMatchObject({ code: 'verification_required' });
});

test('billing and settings stay available without creating an app', async ({ page }) => {
  await signIn(page, 'smoke-workspace@testosaurus.local');
  const none = (await (await page.request.get('/api/projects')).json()) as { items: unknown[] };
  expect(none.items).toHaveLength(0);
  await page.getByRole('link', { name: /finish later/ }).click();

  await gotoConsole(page, { view: 'usage' });
  await expect(page.getByRole('heading', { level: 1, name: 'billing & usage' })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });

  await gotoConsole(page, { view: 'settings', section: 'team' });
  await expect(page.getByRole('heading', { level: 1, name: 'team', exact: true })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });

  const after = (await (await page.request.get('/api/projects')).json()) as { items: unknown[] };
  expect(after.items).toHaveLength(0);
});

test('searching finds a report by its text in the inbox filter and in the palette', async ({ page }) => {
  await signIn(page, 'smoke-search@testosaurus.local');
  const { id, token } = await createApp(page, 'Smoke Search Project');
  await submitReport(page, token, 'unique checkout button bug');
  await submitReport(page, token, 'a completely different report');

  await gotoConsole(page, { view: 'inbox', project: id });
  await inboxReady(page, 2);
  await page.locator('#inbox-search').fill('unique checkout');
  await page.keyboard.press('Enter');
  await expect(inboxRows(page)).toHaveCount(1, { timeout: CHROME_TIMEOUT_MS });
  await expect(inboxRows(page).first()).toContainText('unique checkout button bug');
  await page.locator('#inbox-search').fill('zzz-no-match');
  await page.keyboard.press('Enter');
  await expect(inboxRows(page)).toHaveCount(0, { timeout: CHROME_TIMEOUT_MS });

  await gotoConsole(page, { view: 'inbox', project: id });
  await inboxReady(page, 2);
  await page.keyboard.press('Control+k');
  const dialog = palette(page);
  await dialog.getByRole('combobox').fill('unique checkout');
  const option = dialog.getByRole('option', { name: /unique checkout button bug/ });
  await expect(option).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await option.click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => new URL(page.url()).searchParams.get('id'), { timeout: CHROME_TIMEOUT_MS }).toBeTruthy();
});

test('a report with a replay shows the session replay in its evidence', async ({ page }) => {
  await signIn(page, 'smoke-replay@testosaurus.local');
  const { id: projectId, token } = await createApp(page, 'Smoke Replay Project');

  const uploaded = await uploadWithTickets(page, token, LISTED_ORIGIN, {
    replay: [
      { type: 4, data: { href: 'https://app.example.com/', width: 1440, height: 900 }, timestamp: 1704067200000 },
      {
        type: 2,
        data: {
          node: {
            type: 0,
            childNodes: [
              {
                type: 2,
                tagName: 'html',
                childNodes: [
                  { type: 2, tagName: 'head', childNodes: [] },
                  { type: 2, tagName: 'body', childNodes: [] }
                ]
              }
            ]
          },
          initialOffset: { top: 0, left: 0 }
        },
        timestamp: 1704067200001
      }
    ]
  });

  const reportId = await submitReport(page, token, 'The checkout button does nothing', { replayRef: uploaded.replayRef }, {
    clientSubmissionId: uploaded.clientSubmissionId,
    grant: uploaded.grant,
    turnstileToken: undefined
  });

  await gotoConsole(page, { view: 'inbox', project: projectId, id: reportId });
  const evidence = page.locator('section.cxe-evidence');
  await expect(evidence).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await evidence.getByRole('tab', { name: /^replay/ }).click();
  await expect(evidence.locator('.cxe-replay-panel .cxe-replay')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await expect(evidence.getByText("Couldn't load the session replay.")).toHaveCount(0);
  await expect(evidence.getByText('This report has no session replay.')).toBeHidden();
  await expect(evidence.getByText('This session replay has no recorded activity.')).toHaveCount(0);
});
