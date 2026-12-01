import { expect } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import type { Visitor } from './account-helpers';
import { CHROME_TIMEOUT_MS } from './console-helpers';
import { steppedUpOperator } from './operator-step-up';

export async function signInOperator(browser: Browser): Promise<Visitor> {
  return steppedUpOperator(browser);
}

export async function createInvitation(operator: Visitor, address: string): Promise<string> {
  const invited = await operator.page.request.post('/api/operator/beta/invites', { data: { email: address } });
  expect(invited.status()).toBe(201);
  const { claimUrl } = (await invited.json()) as { claimUrl: string };
  const token = new URL(claimUrl).searchParams.get('betaInvite') ?? '';
  expect(token).toMatch(/^[0-9a-f]{64}$/);
  return token;
}

export async function createDiscountInvitation(operator: Visitor, address: string): Promise<string> {
  const invited = await operator.page.request.post('/api/operator/offers/discount-invites', { data: { email: address, expiresInDays: 7 } });
  expect(invited.status()).toBe(201);
  const { claimUrl } = (await invited.json()) as { claimUrl: string };
  const token = new URLSearchParams(new URL(claimUrl).hash.slice(1)).get('discountInvite') ?? '';
  expect(token).toMatch(/^[0-9a-f]{64}$/);
  return token;
}

export async function ensureDiscountPlace(operator: Visitor, token: string): Promise<boolean> {
  const inspected = await operator.page.request.post('/api/offers/discount/inspect', { data: { token } });
  expect(inspected.status()).toBe(200);
  const { program } = (await inspected.json()) as { program: { placesRemaining: number; admitted: number } };
  if (program.placesRemaining > 0) return false;
  const raised = await operator.page.request.post('/api/operator/offers/settings', {
    data: { admissionCap: Math.min(program.admitted + 50, 10_000), reason: 'smoke run needs a free discount place', idempotencyKey: `smoke-cap-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}` }
  });
  expect(raised.status()).toBe(200);
  return true;
}

export function discountInvitationUrl(token: string): string {
  return `/dashboard/#discountInvite=${token}`;
}

export async function openDiscountInvitation(page: Page, token: string): Promise<void> {
  await page.goto(discountInvitationUrl(token));
  await expect(page.locator('.cxc-canvas .cxc-paper h1')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
}

export function invitationUrl(token: string): string {
  return `/dashboard/?ui=console&betaInvite=${token}`;
}

export async function openInvitation(page: Page, token: string): Promise<void> {
  await page.goto(invitationUrl(token));
  await expect(page.locator('.cxc-canvas .cxc-paper h1')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
}

export async function paperText(page: Page): Promise<string> {
  return ((await page.locator('.cxc-canvas .cxc-paper').innerText()) ?? '').replace(/\s+/g, ' ').trim();
}

export async function placeholderFits(page: Page, label: string): Promise<{ fits: boolean; needed: number; available: number; scrollFits: boolean }> {
  return page.getByLabel(label, { exact: true }).evaluate((node) => {
    const input = node as HTMLInputElement;
    const style = getComputedStyle(input);
    const placeholder = getComputedStyle(input, '::placeholder');
    const canvas = document.createElement('canvas').getContext('2d')!;
    canvas.font = `${placeholder.fontStyle} ${placeholder.fontWeight} ${placeholder.fontSize} ${placeholder.fontFamily}`;
    const needed = canvas.measureText(input.placeholder).width;
    const available = input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return { fits: needed <= available + 0.5, needed, available, scrollFits: input.scrollWidth <= input.clientWidth };
  });
}
