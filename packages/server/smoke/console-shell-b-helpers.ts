import { expect } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { registerVerifiedVisitor } from './account-helpers';
import type { Visitor } from './account-helpers';
import { CHROME_TIMEOUT_MS, boxOf, noHorizontalOverflow } from './console-helpers';
import { steppedUpOperator } from './operator-step-up';

export const DESKTOP = { width: 1280, height: 800 };
export const PHONE = { width: 390, height: 844 };

export function params(page: Page): URLSearchParams {
  return new URL(page.url()).searchParams;
}

export async function registerOwnerWithoutApp(browser: Browser): Promise<Visitor> {
  return registerVerifiedVisitor(browser, 'console-shell-b');
}

export async function signInOperator(browser: Browser): Promise<Visitor> {
  return steppedUpOperator(browser);
}

export async function expectChromeGone(page: Page, size: { width: number; height: number }): Promise<void> {
  await expect(page.locator('.cx-shell')).toHaveAttribute('data-takeover', '', { timeout: CHROME_TIMEOUT_MS });
  await expect(page.locator('main#view > .cx-frame.cx-takeover')).toHaveCount(1);
  await expect(page.locator('footer.status-bar')).toBeAttached({ timeout: CHROME_TIMEOUT_MS });
  for (const selector of ['header.cx-topbar', '.cx-tabbar', 'footer.status-bar', '.cx-status-button']) {
    const box = await boxOf(page.locator(selector).first());
    expect(box.height, `${selector} at ${size.width}px`).toBe(0);
  }
  const main = await boxOf(page.locator('main#view'));
  expect(main.top).toBe(0);
  expect(main.height).toBeGreaterThanOrEqual(size.height);
  expect(await noHorizontalOverflow(page)).toBe(true);
}
