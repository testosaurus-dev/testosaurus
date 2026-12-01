import { createHmac } from 'node:crypto';
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { clientIpFor, newVisitor, signInThroughUi, uniqueAddress } from './account-helpers';
import type { Visitor } from './account-helpers';
import { SERVER_STEP_TIMEOUT_MS } from './timeouts';

export const SMOKE_OPERATOR_TOTP_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

const OPERATOR = 'smoke-operator@testosaurus.local';
const STEP_MS = 30_000;
const STEP_SETTLE_MS = 250;
const STEP_UP_TRIES = 4;
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

type StorageState = Awaited<ReturnType<BrowserContext['storageState']>>;

let lastUsedStep = -1;
let cachedState: StorageState | null = null;

function decodeBase32(text: string): Buffer {
  const bytes: number[] = [];
  let accumulator = 0;
  let bits = 0;
  for (const char of text.replace(/[\s=]/g, '').toUpperCase()) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index < 0) throw new Error(`not base32: ${char}`);
    accumulator = ((accumulator << 5) | index) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((accumulator >>> bits) & 0xff);
    }
  }
  return Buffer.from(bytes);
}

export function smokeOperatorCode(step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeUInt32BE(Math.floor(step / 2 ** 32), 0);
  counter.writeUInt32BE(step >>> 0, 4);
  const mac = createHmac('sha1', decodeBase32(SMOKE_OPERATOR_TOTP_SECRET)).update(counter).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  const binary = ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(binary % 1_000_000).padStart(6, '0');
}

export async function nextOperatorCode(): Promise<string> {
  const currentStep = Math.floor(Date.now() / STEP_MS);
  const step = Math.max(currentStep, lastUsedStep + 1);
  if (step > currentStep + 1) {
    const waitMs = (step - 1) * STEP_MS + STEP_SETTLE_MS - Date.now();
    test.info().setTimeout(test.info().timeout + waitMs);
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
  lastUsedStep = step;
  return smokeOperatorCode(step);
}

export async function stepUpOperator(page: Page): Promise<void> {
  for (let attempt = 0; attempt < STEP_UP_TRIES; attempt += 1) {
    const response = await page.request.post('/api/operator/step-up', { data: { code: await nextOperatorCode() } });
    if (response.status() === 200) return;
    expect(response.status(), await response.text()).toBe(400);
  }
  throw new Error(`the operator step-up refused ${STEP_UP_TRIES} codes in a row`);
}

export async function enterCodeInDialog(page: Page): Promise<void> {
  const dialog = page.getByRole('dialog', { name: 'Enter your authenticator code', exact: true });
  await expect(dialog).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
  const field = dialog.getByLabel('authenticator code', { exact: true });
  await expect(field).toBeFocused();
  const invalid = dialog.getByText('That code did not work. Wait for the next code and try again.', { exact: true });
  for (let attempt = 0; attempt < STEP_UP_TRIES; attempt += 1) {
    await field.fill(await nextOperatorCode());
    await field.press('Enter');
    await expect(async () => {
      expect((await dialog.count()) === 0 || (await invalid.isVisible())).toBe(true);
    }).toPass({ timeout: SERVER_STEP_TIMEOUT_MS });
    if ((await dialog.count()) === 0) return;
  }
  throw new Error(`the step-up dialog refused ${STEP_UP_TRIES} codes in a row`);
}

async function reuseCachedOperator(browser: Browser, state: StorageState): Promise<Visitor | null> {
  const context = await browser.newContext({ storageState: state, extraHTTPHeaders: { 'cf-connecting-ip': clientIpFor(uniqueAddress('operator')) } });
  const page = await context.newPage();
  const probe = await page.request.get('/api/origins');
  if (probe.status() !== 200) {
    await context.close();
    return null;
  }
  await page.goto('/dashboard/');
  await expect(page.locator('#account-trigger')).toBeAttached({ timeout: SERVER_STEP_TIMEOUT_MS });
  return { context, page, address: OPERATOR };
}

export async function steppedUpOperator(browser: Browser): Promise<Visitor> {
  if (cachedState !== null) {
    const reused = await reuseCachedOperator(browser, cachedState);
    if (reused) return reused;
    cachedState = null;
  }
  const operator = await newVisitor(browser, OPERATOR, uniqueAddress('operator'));
  await signInThroughUi(operator.page, OPERATOR);
  await stepUpOperator(operator.page);
  cachedState = { cookies: (await operator.context.storageState()).cookies, origins: [] };
  return operator;
}
