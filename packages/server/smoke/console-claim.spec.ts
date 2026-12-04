import { expect, test } from './console-bf-test';
import { registerVerifiedVisitor, signedInUserEmail } from './account-helpers';
import { CHROME_TIMEOUT_MS, boxOf, noHorizontalOverflow } from './console-helpers';
import { createInvitation, openInvitation, paperText, signInOperator } from './console-claim-helpers';

test('1. a verified visitor with no app claims a beta invitation on the canvas and lands on setup', async ({ browser }) => {
  const tester = await registerVerifiedVisitor(browser, 'claim-beta');
  const operator = await signInOperator(browser);
  try {
    const token = await createInvitation(operator, tester.address);
    const { page } = tester;
    await page.setViewportSize({ width: 390, height: 844 });
    await openInvitation(page, token);
    await expect(page.locator('.cxc-canvas[data-ink="auth"]')).toBeVisible();
    await expect(page.locator('.cxc-paper h1')).toHaveText(/claim beta access/);
    await expect(page.locator('#claim-logout')).toHaveCount(0);
    await expect(page.locator('.cxb-promise')).toContainText('Founder beta: Pro-level access free until');
    await expect(page.locator('.cxb-check')).toHaveCount(3);
    expect(await noHorizontalOverflow(page)).toBe(true);
    const claim = page.getByRole('button', { name: 'Claim beta access' });
    const box = await boxOf(claim);
    expect(box.width).toBeGreaterThan(200);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.bottom).toBeLessThanOrEqual(844);
    expect(box.right).toBeLessThanOrEqual(390);

    await page.setViewportSize({ width: 1280, height: 800 });
    await claim.click();
    await expect(page.locator('.cxc-canvas[data-ink="moment"]')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxb-eyebrow')).toHaveText('beta');
    await expect(page.locator('.cxb-headline')).toContainText("You're in. Pro until");
    await expect(page.locator('.cxb-body')).toHaveText('No card, no automatic charge. Thanks for building with us.');
    const access = (await (await page.request.get('/api/account/access')).json()) as { access: { kind: string } | null };
    expect(access.access?.kind).toBe('beta');
    await page.getByRole('button', { name: 'Set up your first app' }).click();
    await expect.poll(() => new URL(page.url()).searchParams.get('view'), { timeout: CHROME_TIMEOUT_MS }).toBe('setup');
    expect(new URL(page.url()).searchParams.has('betaInvite')).toBe(false);
    await expect(page.locator('.cxc-canvas[data-ink="moment"]')).toHaveCount(0);
  } finally {
    await operator.context.close();
    await tester.context.close();
  }
});

test('2. a visitor signed in with another address sees the wrong-account text and can switch account', async ({ browser }) => {
  const invited = await registerVerifiedVisitor(browser, 'claim-invited');
  const other = await registerVerifiedVisitor(browser, 'claim-other');
  const operator = await signInOperator(browser);
  try {
    const token = await createInvitation(operator, invited.address);
    const { page } = other;
    await openInvitation(page, token);
    await expect(page.locator('.cxc-paper h1')).toHaveText(/wrong account/);
    expect(await paperText(page)).toMatch(/This invitation is for \S+@\S+\. Sign in with that address to claim it\./);
    await expect(page.getByRole('button', { name: 'Claim beta access' })).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await noHorizontalOverflow(page)).toBe(true);
    await page.getByRole('button', { name: 'Switch account' }).click();
    await expect.poll(() => signedInUserEmail(page), { timeout: CHROME_TIMEOUT_MS }).toBe('');
    const access = (await (await invited.page.request.get('/api/account/access')).json()) as { access: { kind: string } | null };
    expect(access.access).not.toHaveProperty('kind', 'beta');
  } finally {
    await operator.context.close();
    await other.context.close();
    await invited.context.close();
  }
});
