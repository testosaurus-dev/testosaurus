import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { CHROME_TIMEOUT_MS, gotoConsole, openAccountMenu, palette, registerFreeConsoleVisitor } from './console-helpers';
import type { ConsoleVisitor } from './console-helpers';
import { frontHeading } from './console-auth-helpers';

const APP = 'Report problem smoke';
const REPORT = 'Report problem smoke from the dashboard';
const PLACEHOLDER = 'What happened? What frustrated you?';
const SDK_PATH = '/testosaurus.latest.js';
const SITE_FEEDBACK_KEY = 'pk_5173a0c1e2d4f6089b7a3c5e1d2f4a6b8c0e9d7f1a3b5c7d';
const SHOTS = process.env.REPORT_PROBLEM_SHOTS;

let visitor: ConsoleVisitor;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(170_000);
  visitor = await registerFreeConsoleVisitor(browser, APP);
});

test.afterAll(async () => {
  await visitor?.context.close();
});

async function skipConsent(page: Page): Promise<void> {
  const consentScreen = page.locator('#testosaurus-root #consent-screen');
  if (await consentScreen.isVisible()) {
    await consentScreen.locator('#consent-skip').click();
    return;
  }
  const screenshotConsent = page.locator('#testosaurus-root #consent');
  const replayConsent = page.locator('#testosaurus-root #replay-consent');
  if (await screenshotConsent.isVisible()) await screenshotConsent.getByRole('button', { name: 'No thanks' }).click();
  if (await replayConsent.isVisible()) await replayConsent.getByRole('button', { name: 'No thanks' }).click();
}

async function reachTextarea(page: Page): Promise<void> {
  await expect(page.locator('#testosaurus-root #panel')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await skipConsent(page);
  await expect(page.getByPlaceholder(PLACEHOLDER)).toBeVisible();
}

test('an owner reports a problem from the console, the report lands, and log out leaves no widget', async () => {
  test.setTimeout(120_000);
  const { page } = visitor;
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  let sdkRequests = 0;
  const realAnswers: unknown[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === SDK_PATH) sdkRequests += 1;
  });
  await visitor.context.setExtraHTTPHeaders({});
  await page.route('**/api/account/access', async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as Record<string, unknown>;
    realAnswers.push(Object.prototype.hasOwnProperty.call(body, 'feedbackWidget') ? body.feedbackWidget : 'missing');
    await route.fulfill({ response, json: { ...body, feedbackWidget: { apiKey: visitor.token } } });
  });

  await gotoConsole(page);
  expect(realAnswers[0]).toEqual({ apiKey: SITE_FEEDBACK_KEY });
  await expect(page.locator('testosaurus-widget')).toHaveCount(0);
  expect(sdkRequests).toBe(0);

  const menu = await openAccountMenu(page);
  const labels = await menu.evaluate((node) =>
    Array.from(node.querySelectorAll('a, button'))
      .filter((entry) => !entry.closest('.ui-segmented'))
      .map((entry) => (entry.textContent ?? '').trim())
  );
  const docs = labels.findIndex((label) => label.startsWith('docs'));
  expect(docs).toBeGreaterThan(-1);
  expect(labels[docs + 1]).toBe('report a problem');
  await menu.locator('#account-report-problem').click();
  await expect.poll(() => sdkRequests, { timeout: CHROME_TIMEOUT_MS }).toBe(1);
  await reachTextarea(page);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/report-problem-panel.png` });
  await page.getByPlaceholder(PLACEHOLDER).fill(REPORT);
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Thanks — report sent')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  expect(page.frames().some((frame) => frame.url().includes('turnstile'))).toBe(true);

  await expect
    .poll(
      async () => {
        const list = (await (await page.request.get('/api/submissions')).json()) as { items: Array<{ id: string; project: string }> };
        const item = list.items.find((entry) => entry.project === APP);
        if (!item) return null;
        const detail = (await (await page.request.get(`/api/submissions/${item.id}`)).json()) as { raw: string };
        return detail.raw;
      },
      { timeout: CHROME_TIMEOUT_MS }
    )
    .toBe(REPORT);

  await page.reload();
  await expect(page.locator('#account-trigger')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await expect(page.locator('main#view .cx-frame > *').first()).toBeAttached({ timeout: CHROME_TIMEOUT_MS });
  await page.keyboard.press('Control+k');
  await expect(palette(page)).toBeVisible();
  await page.locator('#search-palette-input').fill('report');
  await palette(page).getByRole('option', { name: /report a problem/ }).click();
  await reachTextarea(page);
  expect(sdkRequests).toBe(2);

  const reloaded = page.waitForEvent('load');
  const accountMenu = await openAccountMenu(page);
  await accountMenu.locator('#account-logout').click();
  await reloaded;
  await expect(frontHeading(page)).toHaveText('›sign in', { timeout: CHROME_TIMEOUT_MS });
  await expect(page.getByText("You're signed out.")).toBeVisible();
  await expect(page.locator('#testosaurus-root')).toHaveCount(0);
  expect(await page.evaluate(() => 'Testosaurus' in window)).toBe(false);
  expect(sdkRequests).toBe(2);

  expect(pageErrors).toEqual([]);
  expect(consoleErrors.filter((text) => text.includes('Content Security Policy'))).toEqual([]);
});
