import { expect } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { clientIpFor, uniqueAddress } from './account-helpers';
import { CHROME_TIMEOUT_MS, consoleUrl } from './console-helpers';
import { linkMatching, waitForMail } from './mail';
import type { CapturedMail } from './mail';
import { RESET_SUBJECT } from './mail-subjects';

export const RESET_LINK = /\/api\/auth\/reset-password\//;
export const NEW_PASSWORD = 'smoke-new-pass-5678';

export const DEAD_RESET_PATH = '/api/auth/reset-password/not-a-real-token?callbackURL=%2Fdashboard%2F';
export const DEAD_VERIFY_PATH = '/api/auth/verify-email?token=not-a-real-token&callbackURL=%2Fdashboard%2F';

export interface Viewport {
  width: number;
  height: number;
}

export interface Door {
  context: BrowserContext;
  page: Page;
}

export async function newDoor(browser: Browser, viewport?: Viewport): Promise<Door> {
  const context = await browser.newContext({
    extraHTTPHeaders: { 'cf-connecting-ip': clientIpFor(uniqueAddress('door')) },
    ...(viewport ? { viewport } : {})
  });
  return { context, page: await context.newPage() };
}

export async function openSignedOutDoor(page: Page): Promise<void> {
  await page.goto(consoleUrl());
  await expect(page.locator('.cxc-canvas')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
}

export async function enterRecoveryAt(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.locator('.cxc-canvas')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
}

export async function openForgot(page: Page): Promise<void> {
  await page.getByText('forgot password?', { exact: true }).first().click();
  await expect(page.locator('.cxc-title')).toContainText('reset password');
}

export async function askForReset(page: Page, address: string): Promise<void> {
  await openForgot(page);
  await submitForgot(page, address);
}

export async function submitForgot(page: Page, address: string): Promise<void> {
  await page.locator('#cxr-email').fill(address);
  await page.locator('#cxr-submit').click();
  await expect(page.locator('#cxr-sent-body')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
}

export function resetMail(address: string, after: number): Promise<CapturedMail> {
  return waitForMail({ to: address, after, subject: RESET_SUBJECT });
}

export function resetLinkOf(mail: CapturedMail): string {
  return linkMatching(mail, RESET_LINK);
}

export function alteredToken(link: string): string {
  const url = new URL(link);
  const token = url.searchParams.get('token') ?? '';
  const changed = token.slice(0, -2) + (token.endsWith('ab') ? 'cd' : 'ab');
  url.searchParams.set('token', changed);
  return url.toString();
}

export function clockCandidates(fromMs: number, spanMs: number): string[] {
  const format = new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const seen = new Set<string>();
  for (let at = fromMs; at <= fromMs + spanMs; at += 10_000) seen.add(format.format(new Date(at)));
  return [...seen];
}

export async function shoot(page: Page, name: string): Promise<void> {
  const dir = process.env.RECOVERY_SHOTS;
  if (dir) await page.screenshot({ path: `${dir}/${name}.png` });
}
