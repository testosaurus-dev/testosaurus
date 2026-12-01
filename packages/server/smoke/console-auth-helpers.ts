import { expect } from '@playwright/test';
import type { Browser, Locator, Page } from '@playwright/test';
import { newVisitor, uniqueAddress } from './account-helpers';
import type { Visitor } from './account-helpers';
import { CHROME_TIMEOUT_MS } from './console-helpers';
import { steppedUpOperator } from './operator-step-up';

export function frontDoorUrl(params: Record<string, string | null | undefined> = {}): string {
  const query = new URLSearchParams({ ui: 'console' });
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined) query.set(key, value);
  }
  return `/dashboard/?${query.toString()}`;
}

export function frontHeading(page: Page): Locator {
  return page.locator('.cxc-paper h1');
}

export function frontNote(page: Page): Locator {
  return page.locator('.cxc-note[role="status"]');
}

export function frontAlert(page: Page): Locator {
  return page.locator('.cxc-paper .form-alert');
}

export function emailField(page: Page): Locator {
  return page.getByLabel('email', { exact: true });
}

export function passwordField(page: Page): Locator {
  return page.getByLabel('password', { exact: true });
}

export function nameField(page: Page): Locator {
  return page.getByLabel('name', { exact: true });
}

export function primary(page: Page): Locator {
  return page.locator('.cxc-paper #auth-submit');
}

export async function openFrontDoor(page: Page, params: Record<string, string | null | undefined> = {}): Promise<void> {
  await page.goto(frontDoorUrl(params));
  await expect(page.locator('.cxc-canvas')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await expect(frontHeading(page)).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
}

export async function fillSignIn(page: Page, address: string, password: string): Promise<void> {
  await emailField(page).fill(address);
  await passwordField(page).fill(password);
  await primary(page).click();
}

export async function fillSignUpCanvas(page: Page, name: string, address: string, password: string): Promise<void> {
  await nameField(page).fill(name);
  await emailField(page).fill(address);
  await passwordField(page).fill(password);
  await primary(page).click();
}

export async function signedOutVisitor(browser: Browser, label: string, address: string = uniqueAddress(label)): Promise<Visitor> {
  return newVisitor(browser, address, uniqueAddress(`${label}-ip`));
}

export async function operatorInvite(browser: Browser, address: string): Promise<string> {
  const operator = await steppedUpOperator(browser);
  try {
    const invited = await operator.page.request.post('/api/operator/beta/invites', { data: { email: address } });
    expect(invited.status()).toBe(201);
    const { claimUrl } = (await invited.json()) as { claimUrl: string };
    const token = new URL(claimUrl).searchParams.get('betaInvite') ?? '';
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    return token;
  } finally {
    await operator.context.close();
  }
}

export async function noVerticalScroll(page: Page): Promise<boolean> {
  return page.evaluate(() => (document.scrollingElement?.scrollHeight ?? 0) <= window.innerHeight);
}
