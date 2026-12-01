import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { CHROME_TIMEOUT_MS, openAccountMenu } from './console-helpers';

const LISTED_ORIGIN = 'http://127.0.0.1:8787';

export const EVIDENCE_REPORT = 'Saving a recipe fails with a server error and the recipe is lost';

export const CONSOLE_ENTRIES = [
  { level: 'warn', text: 'slow request /api/recipes', time: '2026-10-16T14:02:10.000Z' },
  { level: 'error', text: 'Uncaught (in promise) Error: save failed', time: '2026-10-16T14:02:11.000Z' }
];

export async function seedEvidenceReport(page: Page, token: string, raw: string = EVIDENCE_REPORT): Promise<string> {
  const submitted = await page.request.post('/api/submit', {
    headers: { 'x-api-key': token, origin: LISTED_ORIGIN },
    data: {
      raw,
      context: {
        url: 'https://app.example.com/recipes/new',
        title: 'New recipe',
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36',
        viewport: { width: 1440, height: 900 },
        language: 'en-US',
        console: CONSOLE_ENTRIES
      },
      turnstileToken: 'test-token',
      hp: ''
    }
  });
  expect(submitted.status()).toBe(201);
  const body = (await submitted.json()) as { id: string };
  return body.id;
}

export function evidence(page: Page): Locator {
  return page.locator('section.cxe-evidence');
}

export function consoleBlock(page: Page): Locator {
  return evidence(page).locator('.cxe-console');
}

export async function openEvidenceTab(page: Page, name: RegExp): Promise<void> {
  await expect(evidence(page)).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await evidence(page).getByRole('tab', { name }).click();
}

export function moreButton(page: Page): Locator {
  return page.getByRole('button', { name: 'more', exact: true });
}

export async function openMoreMenu(page: Page): Promise<Locator> {
  await expect(moreButton(page)).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await moreButton(page).click();
  const menu = page.getByRole('menu', { name: 'more', exact: true });
  await expect(menu).toBeVisible();
  return menu;
}

export async function setAppearance(page: Page, appearance: 'light' | 'dark'): Promise<void> {
  const menu = await openAccountMenu(page);
  await menu.getByRole('group', { name: 'appearance' }).getByRole('button', { name: appearance, exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', appearance);
  await page.keyboard.press('Escape');
}
