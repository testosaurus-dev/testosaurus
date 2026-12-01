import { expect } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { clientIpFor, uniqueAddress } from './account-helpers';
import { boxOf } from './console-helpers';

export const SHORT_WINDOW = { width: 720, height: 450 };
export const DESKTOP = { width: 1440, height: 900 };
export const REFERRAL_CODE = 'a1'.repeat(32);

export interface Window {
  context: BrowserContext;
  page: Page;
}

export async function newWindow(browser: Browser, size: { width: number; height: number }, options: { scale?: number; reduced?: boolean; scheme?: 'light' | 'dark' } = {}): Promise<Window> {
  const context = await browser.newContext({
    viewport: size,
    deviceScaleFactor: options.scale ?? 1,
    colorScheme: options.scheme ?? 'light',
    ...(options.reduced ? { reducedMotion: 'reduce' as const } : {}),
    extraHTTPHeaders: { 'cf-connecting-ip': clientIpFor(uniqueAddress('bgf-a')) }
  });
  return { context, page: await context.newPage() };
}

export async function mockReferral(page: Page): Promise<void> {
  const program = {
    termsVersion: 'smoke-terms',
    referralProgram: 'beta',
    admissionCap: 20,
    admitted: 0,
    placesRemaining: 20,
    rewardMicros: 3_000_000,
    friendRewardMicros: 10_000_000,
    rewardsPerMonth: 5,
    promoExpiryDays: 180,
    discountPercent: 30,
    discountMonths: 12,
    paidProgramEnabled: false,
    referralsEnabled: true,
    month: '2026-10'
  };
  await page.route('**/api/referrals/inspect', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ available: true, displayName: 'Pocket Recipes', program }) })
  );
}

export async function bottomOf(page: Page, selector: string): Promise<number> {
  return (await boxOf(page.locator(selector).first())).bottom;
}

export async function expectInView(page: Page, selector: string, label: string): Promise<void> {
  const viewport = page.viewportSize();
  expect(viewport).not.toBeNull();
  const box = await boxOf(page.locator(selector).first());
  expect(box.top, `${label} top ${box.top}`).toBeGreaterThanOrEqual(-0.5);
  expect(box.bottom, `${label} bottom ${box.bottom} of ${viewport!.height}`).toBeLessThanOrEqual(viewport!.height + 0.5);
}
