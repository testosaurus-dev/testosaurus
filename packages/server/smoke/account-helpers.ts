import { randomBytes } from 'node:crypto';
import { expect } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { linkMatching, waitForMail } from './mail';
import type { CapturedMail } from './mail';
import { VERIFICATION_SUBJECT } from './mail-subjects';
import { SERVER_STEP_TIMEOUT_MS } from './timeouts';

export const PASSWORD = 'smoke-pass-1234';
export const VERIFY_LINK = /\/api\/auth\/verify-email\?/;

const RUN_ID = `${Date.now().toString(36)}${randomBytes(2).toString('hex')}`;
let addressCounter = 0;

export interface Visitor {
  context: BrowserContext;
  page: Page;
  address: string;
}

export function uniqueAddress(label: string): string {
  addressCounter += 1;
  return `${label}-${RUN_ID}-${addressCounter}@example.test`;
}

export function clientIpFor(address: string): string {
  let hash = 0x811c9dc5;
  for (const char of address) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0;
  return `10.${hash >>> 24}.${(hash >>> 16) & 255}.${1 + (hash % 254)}`;
}

export async function newVisitor(browser: Browser, address: string, ipKey: string = address): Promise<Visitor> {
  const context = await browser.newContext({ extraHTTPHeaders: { 'cf-connecting-ip': clientIpFor(ipKey) } });
  return { context, page: await context.newPage(), address };
}

export async function attemptSignIn(page: Page, address: string, password: string = PASSWORD): Promise<void> {
  await page.goto('/dashboard/');
  await page.locator('#auth-email').fill(address);
  await page.locator('#auth-password').fill(password);
  await page.locator('#auth-submit').click();
}

export async function signInThroughUi(page: Page, address: string, password: string = PASSWORD): Promise<void> {
  await attemptSignIn(page, address, password);
  await expect(page.locator('#account-trigger')).toBeAttached({ timeout: SERVER_STEP_TIMEOUT_MS });
}

export async function verificationMail(address: string, after: number): Promise<CapturedMail> {
  return waitForMail({ to: address, after, subject: VERIFICATION_SUBJECT });
}

export async function openVerificationLink(page: Page, mail: CapturedMail): Promise<void> {
  await page.goto(linkMatching(mail, VERIFY_LINK));
}

export async function registerVerifiedVisitor(browser: Browser, label: string): Promise<Visitor> {
  const visitor = await newVisitor(browser, uniqueAddress(label));
  const since = Date.now();
  const signUp = await visitor.page.request.post('/api/auth/sign-up/email', {
    data: { email: visitor.address, password: PASSWORD, name: 'Smoke Visitor', callbackURL: '/dashboard/' }
  });
  expect(signUp.status()).toBe(200);
  await openVerificationLink(visitor.page, await verificationMail(visitor.address, since));
  await visitor.page.goto('/dashboard/?view=workspace');
  await expect(visitor.page.locator('#account-trigger')).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
  return visitor;
}

export async function signedInUserEmail(page: Page): Promise<string> {
  const session = await page.request.get('/api/auth/get-session');
  const body = (await session.json()) as { user?: { email: string } } | null;
  return body?.user?.email ?? '';
}
