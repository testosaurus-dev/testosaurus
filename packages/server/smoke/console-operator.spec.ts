import { expect, test } from './console-bf-test';
import type { Page } from '@playwright/test';
import { PASSWORD, newVisitor, signInThroughUi, uniqueAddress } from './account-helpers';
import { CHROME_TIMEOUT_MS, boxOf, consoleUrl, noHorizontalOverflow } from './console-helpers';
import { createInvitation, placeholderFits, signInOperator } from './console-claim-helpers';
import { enterCodeInDialog } from './operator-step-up';

const OPERATOR = 'smoke-operator@testosaurus.local';

const CONFIRM_REASON = 'Reason for confirming the email address';

async function openBeta(page: Page): Promise<void> {
  await page.goto(consoleUrl({ view: 'beta' }));
  await expect(page.locator('.cx-screen.cxy-operator')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await expect(page.getByRole('heading', { name: 'Beta access', level: 1, exact: true })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await expect(page.getByRole('heading', { name: 'Referral review', exact: true })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
}

async function expectStackedLabels(page: Page, scope: string): Promise<number> {
  const labels = page.locator(`${scope} label`);
  const count = await labels.count();
  for (let index = 0; index < count; index += 1) {
    const label = labels.nth(index);
    const text = await boxOf(label.locator(':scope > span').first());
    const input = await boxOf(label.locator('input').first());
    expect(text.bottom, `label ${index} of ${scope}`).toBeLessThanOrEqual(input.top);
  }
  return count;
}

async function expectLaidOut(page: Page, width: number, height = width <= 600 ? 844 : 900): Promise<void> {
  await page.setViewportSize({ width, height });
  expect(await noHorizontalOverflow(page), `no sideways scroll at ${width}`).toBe(true);
  expect(await expectStackedLabels(page, 'form.beta-confirm-form')).toBe(2);
  const fit = await placeholderFits(page, CONFIRM_REASON);
  expect(fit.fits, `placeholder needs ${fit.needed} of ${fit.available} at ${width}`).toBe(true);
  expect(fit.scrollFits).toBe(true);
  const input = await boxOf(page.getByLabel(CONFIRM_REASON, { exact: true }));
  expect(input.right).toBeLessThanOrEqual(width);
  expect(input.height).toBeGreaterThanOrEqual(40);
}

test('1. the operator beta page: the confirm form is not cramped, nothing scrolls sideways, in both themes', async ({ browser }) => {
  const operator = await signInOperator(browser);
  const { page } = operator;
  const pending = await newVisitor(browser, uniqueAddress('pending'));
  try {
    const signUp = await pending.page.request.post('/api/auth/sign-up/email', { data: { email: pending.address, password: PASSWORD, name: 'Pending Tester', callbackURL: '/dashboard/' } });
    expect(signUp.status()).toBe(200);
    await createInvitation(operator, pending.address);
    await openBeta(page);
    await expect(page.locator('.beta-directory-row', { hasText: pending.address })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme, { timeout: CHROME_TIMEOUT_MS });
      for (const [width, height] of [[1440, 900], [720, 450], [600, 844], [500, 844], [390, 844]]) {
        await expectLaidOut(page, width, height);
        expect(await expectStackedLabels(page, '.beta-directory-row .beta-inline-fields')).toBeGreaterThanOrEqual(1);
        const perInvite = await placeholderFits(page, `Reason for confirming ${pending.address}`);
        expect(perInvite.fits, `per-invite placeholder needs ${perInvite.needed} of ${perInvite.available} at ${width} in ${scheme}`).toBe(true);
      }
    }
    await page.emulateMedia({ colorScheme: 'light' });
  } finally {
    await pending.context.close();
    await operator.context.close();
  }
});

test('2. the offers block and the account actions keep their names and fit at 390 px', async ({ browser }) => {
  const operator = await signInOperator(browser);
  const { page } = operator;
  try {
    await openBeta(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByLabel('Beta invite email', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create invitation' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create discount link' })).toHaveCount(0);
    expect(await noHorizontalOverflow(page)).toBe(true);
    const create = await boxOf(page.getByRole('button', { name: 'Create invitation' }));
    expect(create.right).toBeLessThanOrEqual(390);
    const email = await boxOf(page.getByLabel('Beta invite email', { exact: true }));
    expect(email.width).toBeGreaterThan(250);
    await page.setViewportSize({ width: 1440, height: 900 });
    expect(await noHorizontalOverflow(page)).toBe(true);
    const screen = await boxOf(page.locator('.cx-screen.cxy-operator'));
    expect(screen.width).toBeLessThanOrEqual(960);
  } finally {
    await operator.context.close();
  }
});

test('3. a fresh operator session asks for the authenticator code before showing beta access', async ({ browser }) => {
  const operator = await newVisitor(browser, OPERATOR, uniqueAddress('operator'));
  const { page } = operator;
  try {
    await signInThroughUi(page, OPERATOR);
    await page.goto(consoleUrl({ view: 'beta' }));
    await enterCodeInDialog(page);
    await expect(page.getByRole('heading', { name: 'Beta access', level: 1, exact: true })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.getByRole('heading', { name: 'Invitations', exact: true })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.getByRole('heading', { name: 'Referral review', exact: true })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  } finally {
    await operator.context.close();
  }
});
