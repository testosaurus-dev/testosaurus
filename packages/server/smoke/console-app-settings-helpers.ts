import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { CHROME_TIMEOUT_MS, gotoConsole } from './console-helpers';
import type { ConsoleVisitor } from './console-helpers';

export const APP = 'Pocket Recipes';

export type AppSection = 'general' | 'install' | 'alerts' | 'data';

export const APP_SECTIONS: ReadonlyArray<{ section: AppSection; title: string }> = [
  { section: 'general', title: 'general' },
  { section: 'install', title: 'install & domains' },
  { section: 'alerts', title: 'alerts' },
  { section: 'data', title: 'data' }
];

export async function gotoAppSettings(page: Page, visitor: ConsoleVisitor, section: AppSection): Promise<void> {
  await gotoConsole(page, { view: 'settings', section, project: visitor.projectId });
  await expect(page.locator('h1.ui-page-title')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
}

export async function postBlockedReport(page: Page, visitor: ConsoleVisitor, origin: string): Promise<number> {
  const response = await page.request.post('/api/submit', {
    headers: { 'x-api-key': visitor.token, origin },
    data: {
      raw: 'Checkout button does nothing',
      context: { url: `${origin}/checkout`, title: 'Checkout', userAgent: 'ua', viewport: { width: 1440, height: 900 }, language: 'en', console: [] },
      turnstileToken: 'test-token',
      hp: ''
    }
  });
  return response.status();
}

export const SECRET_HEX = /^[0-9a-f]{64}$/;
export const SELF_HOOK = 'http://127.0.0.1:8787/api/auth/sign-out';
export const SELF_MISSING = 'http://127.0.0.1:8787/no-such-hook';

export function webhookCard(page: Page): Locator {
  return page.locator('.cxk-card').filter({ has: page.getByRole('heading', { name: 'Webhook', exact: true }) });
}

export async function saveWebhookUrl(page: Page, url: string): Promise<void> {
  await page.locator('#cxa-webhook-url').fill(url);
  await webhookCard(page).getByRole('button', { name: 'save', exact: true }).click();
  await expect(webhookCard(page).locator('.form-status')).toHaveText('✓ saved', { timeout: CHROME_TIMEOUT_MS });
}

export async function sendWebhookTest(page: Page): Promise<string> {
  const line = page.locator('.cxa-webhook-test-status');
  await webhookCard(page).getByRole('button', { name: 'send test', exact: true }).click();
  await expect(line).toHaveText(/^(✓|✗) /, { timeout: CHROME_TIMEOUT_MS });
  return (await line.textContent()) ?? '';
}
