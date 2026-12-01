import { expect } from '@playwright/test';
import type { Browser, Locator, Page } from '@playwright/test';
import { PASSWORD, VERIFY_LINK, clientIpFor } from './account-helpers';
import type { Visitor } from './account-helpers';
import { boxOf, consoleUrl } from './console-helpers';
import { linkMatching, waitForMail } from './mail';
import { VERIFICATION_SUBJECT } from './mail-subjects';
import { SERVER_STEP_TIMEOUT_MS } from './timeouts';

export const POLL_WINDOW_MS = 7_000;

export function limitSentence(address: string): string {
  return `You've reached today's limit of 3 confirmation emails for ${address}. Check spam, try again tomorrow, or write to support@127.0.0.1.`;
}

export function inboxHeading(page: Page): Locator {
  return page.getByRole('heading', { name: 'check your inbox' });
}

export function resendButton(page: Page): Locator {
  return page.locator('#inbox-resend');
}

export function statusLine(page: Page): Locator {
  return page.locator('.cxv-status');
}

export interface ViewportOptions {
  width: number;
  height: number;
  touch: boolean;
}

export async function newViewportVisitor(browser: Browser, address: string, viewport: ViewportOptions): Promise<Visitor> {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    hasTouch: viewport.touch,
    extraHTTPHeaders: { 'cf-connecting-ip': clientIpFor(address) }
  });
  return { context, page: await context.newPage(), address };
}

export async function newMobileVisitor(browser: Browser, address: string): Promise<Visitor> {
  return newViewportVisitor(browser, address, { width: 390, height: 844, touch: true });
}

export async function expectInsidePaper(page: Page, selectors: string[]): Promise<void> {
  const paper = await boxOf(page.locator('.cxc-paper'));
  for (const selector of selectors) {
    const target = page.locator(selector);
    await target.scrollIntoViewIfNeeded();
    await expect(target).toBeVisible();
    const box = await boxOf(target);
    expect(box.left).toBeGreaterThanOrEqual(paper.left - 0.5);
    expect(box.right).toBeLessThanOrEqual(paper.right + 0.5);
  }
}

export async function signUpUnderFlag(page: Page, address: string, name: string): Promise<void> {
  await page.goto(consoleUrl());
  await page.getByRole('link', { name: /start free/i }).or(page.getByRole('button', { name: /start free/i })).first().click({ timeout: SERVER_STEP_TIMEOUT_MS });
  await page.getByLabel('name', { exact: true }).fill(name);
  await page.getByLabel('email', { exact: true }).fill(address);
  await page.getByLabel('password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: /^Start free/ }).click();
  await expect(inboxHeading(page)).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
}

export async function latestVerificationLink(address: string, after: number): Promise<string> {
  const mail = await waitForMail({ to: address, after, subject: VERIFICATION_SUBJECT });
  return linkMatching(mail, VERIFY_LINK);
}

export async function resendAfterCooldown(page: Page): Promise<void> {
  await page.clock.fastForward(61_000);
  await expect(resendButton(page)).not.toHaveAttribute('aria-disabled', 'true');
  await resendButton(page).click();
}
