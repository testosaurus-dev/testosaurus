import { expect } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { clientIpFor } from './account-helpers';
import type { Visitor } from './account-helpers';
import { consoleUrl } from './console-helpers';

export const MANUAL_APP = 'Smoke Manual';
export const ALLOWED_ORIGIN = 'http://localhost:5174';
export const BLOCKED_ORIGIN = 'http://127.0.0.1:5174';
export const MOBILE = { width: 390, height: 844 };
export const ZOOMED = { width: 720, height: 450 };
export const TOUCH = 43.99;

export async function openPhone(browser: Browser, visitor: Visitor): Promise<{ context: BrowserContext; page: Page }> {
  const storageState = await visitor.context.storageState();
  const context = await browser.newContext({
    storageState,
    viewport: MOBILE,
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    extraHTTPHeaders: { 'cf-connecting-ip': clientIpFor(visitor.address) }
  });
  return { context, page: await context.newPage() };
}

export async function openSetup(page: Page): Promise<void> {
  await page.goto(consoleUrl({ view: 'setup' }));
  await expect(page.getByRole('button', { name: /set it up myself/i })).toBeVisible();
}

export async function stepHeading(page: Page, title: string): Promise<void> {
  const heading = page.locator('.cxq-manual h1');
  await expect(heading).toContainText(title);
  await expect(heading).toBeFocused();
}

export async function loadWidget(page: Page, token: string, origin: string): Promise<void> {
  const loaded = await page.request.get(`/api/config?apiKey=${encodeURIComponent(token)}`, { headers: { 'x-api-key': token, origin } });
  expect(loaded.status()).toBe(200);
}

export async function rejectedReport(page: Page, token: string, origin: string): Promise<void> {
  const submitted = await page.request.post('/api/submit', {
    headers: { 'x-api-key': token, origin },
    data: {
      raw: 'smoke manual blocked origin report',
      context: { url: `${origin}/checkout`, title: 'Checkout', userAgent: 'ua', viewport: { width: 390, height: 844 }, language: 'en', console: [] },
      turnstileToken: 'test-token',
      hp: ''
    }
  });
  expect(submitted.status()).toBeGreaterThanOrEqual(400);
}

export async function createManualApp(page: Page): Promise<string> {
  await openSetup(page);
  await page.getByRole('button', { name: /set it up myself/i }).click();
  await stepHeading(page, 'name your app');
  await page.getByLabel('app name').fill(MANUAL_APP);
  await page.getByLabel('where it runs').fill(`${ALLOWED_ORIGIN}/path`);
  await page.getByRole('button', { name: /^Create app/ }).click();
  await stepHeading(page, 'add the widget');
  return page.locator('#cxq-token').inputValue();
}
