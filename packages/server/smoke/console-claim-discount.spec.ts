import { expect, test } from './console-bf-test';
import { registerVerifiedVisitor, signedInUserEmail } from './account-helpers';
import { CHROME_TIMEOUT_MS, boxOf, noHorizontalOverflow } from './console-helpers';
import { createDiscountInvitation, ensureDiscountPlace, openDiscountInvitation, signInOperator } from './console-claim-helpers';

test.describe.configure({ timeout: 150_000 });

test('1. a verified visitor with no app claims a private discount invitation on the canvas and lands on setup', async ({ browser }) => {
  const tester = await registerVerifiedVisitor(browser, 'claim-discount');
  const operator = await signInOperator(browser);
  try {
    const token = await createDiscountInvitation(operator, tester.address);
    await ensureDiscountPlace(operator, token);
    const { page } = tester;
    await page.setViewportSize({ width: 390, height: 844 });
    await openDiscountInvitation(page, token);
    await expect(page.locator('.cxc-canvas[data-ink="auth"]')).toBeVisible();
    await expect(page.locator('.cxc-paper h1')).toHaveText(/claim your discount/);
    await expect(page.locator('.cxc-paper .offer-terms')).toBeVisible();
    await expect(page.locator('.cxb-expiry')).toContainText('This invitation expires on');
    await expect(page.locator('#claim-logout')).toHaveCount(0);
    await expect(page.locator('[data-front-failure]')).toHaveCount(0);
    expect(await noHorizontalOverflow(page)).toBe(true);
    const claim = page.getByRole('button', { name: 'Claim discount' });
    const box = await boxOf(claim);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.bottom).toBeLessThanOrEqual(844);
    expect(box.right).toBeLessThanOrEqual(390);

    await page.setViewportSize({ width: 1280, height: 800 });
    await claim.click();
    await expect(page.locator('.cxc-paper h1')).toHaveText(/discount saved/, { timeout: CHROME_TIMEOUT_MS });
    const offers = (await (await page.request.get('/api/offers')).json()) as { community: { percentOff: number } | null };
    expect(offers.community?.percentOff).toBe(30);
    const access = (await (await page.request.get('/api/account/access')).json()) as { access: { kind: string; active: boolean } | null };
    const beta = access.access?.kind === 'beta' && access.access.active;
    if (beta) await expect(page.locator('.cxc-paper')).toContainText('Beta: Pro until');
    else await expect(page.locator('.cxc-paper')).not.toContainText('Beta: Pro until');
    await page.getByRole('button', { name: 'Set up your first app' }).click();
    await expect.poll(() => new URL(page.url()).searchParams.get('view'), { timeout: CHROME_TIMEOUT_MS }).toBe('setup');
    expect(page.url()).not.toContain('discountInvite');
  } finally {
    await operator.context.close();
    await tester.context.close();
  }
});

test('2. a visitor signed in with another address is refused in the form alert and can switch account', async ({ browser }) => {
  const invited = await registerVerifiedVisitor(browser, 'claim-discount-invited');
  const other = await registerVerifiedVisitor(browser, 'claim-discount-other');
  const operator = await signInOperator(browser);
  try {
    const token = await createDiscountInvitation(operator, invited.address);
    await ensureDiscountPlace(operator, token);
    const { page } = other;
    await openDiscountInvitation(page, token);
    await expect(page.locator('.cxc-paper h1')).toHaveText(/claim your discount/);
    await page.getByRole('button', { name: 'Claim discount' }).click();
    await expect(page.locator('.cxc-paper .form-alert')).toHaveText('This discount invitation is unavailable for your account.', { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxc-paper h1')).toHaveText(/claim your discount/);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await noHorizontalOverflow(page)).toBe(true);
    await page.getByRole('link', { name: 'switch account' }).click();
    await expect.poll(() => signedInUserEmail(page), { timeout: CHROME_TIMEOUT_MS }).toBe('');
    await expect(page.locator('#auth-email')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxc-canvas .offer-terms')).toBeVisible();
  } finally {
    await operator.context.close();
    await other.context.close();
    await invited.context.close();
  }
});
