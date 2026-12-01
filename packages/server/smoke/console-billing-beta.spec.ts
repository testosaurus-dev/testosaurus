import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { CHROME_TIMEOUT_MS, boxOf, noHorizontalOverflow, openMobileSession, registerBetaConsoleVisitor } from './console-helpers';
import { openBilling } from './console-billing-helpers';
import { SCHEMES, setScheme } from './console-lf-helpers';

test.describe.configure({ timeout: 150_000 });

const APP = 'Pocket Recipes';
const PORTAL = 'https://billing.stripe.test/p';
const MIN_TOUCH = 44;
const RECEIPTS = 'Receipts and invoices for purchases come from Link by email or, where Stripe invoices in our name, from Stripe.';

async function injectCustomer(page: Page): Promise<void> {
  await page.route('**/api/billing/state', async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as Record<string, unknown>;
    await route.fulfill({
      response,
      json: { ...body, hasCustomer: true, communityDiscount: { percentOff: 30, durationMonths: 12, status: 'waiting_for_billing', redeemBy: null, activatedAt: null, endsAt: null } }
    });
  });
  await page.route('**/api/offers', async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { workspace: Record<string, unknown> };
    const credit = {
      availableMicros: 5_000_000,
      reservedMicros: 0,
      grantedMicros: 5_000_000,
      spentMicros: 0,
      nextExpiresAt: null,
      grants: [{ id: 'grant-1', amountMicros: 5_000_000, balanceMicros: 5_000_000, reservedMicros: 0, spentMicros: 0, source: 'admin', reference: null, reason: 'welcome', createdAt: '2026-10-01T00:00:00.000Z', expiresAt: '2099-01-01T00:00:00.000Z', revokedAt: null }]
    };
    await route.fulfill({ response, json: { ...body, promotionalCredit: credit, workspace: { ...body.workspace, promotionalCredit: credit } } });
  });
  await page.route('**/api/billing/portal', async (route) => {
    await route.fulfill({ json: { url: PORTAL } });
  });
  await page.route('https://billing.stripe.test/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>stripe</title><p>portal</p>' });
  });
}

test('a beta owner with a Stripe customer reaches invoices, the saved discount, the promotional credit and the portal', async ({ browser }) => {
  const visitor = await registerBetaConsoleVisitor(browser, APP, { reports: 1 });
  const { page } = visitor;
  try {
    await injectCustomer(page);
    await openBilling(page, visitor.projectId);
    await expect(page.locator('.cxu-bill-status')).toHaveText(/^Beta: Pro until [A-Z][a-z]{2} \d{1,2}, \d{4}\.$/);
    await expect(page.locator('.cxu-bill-purchases-off')).toHaveText('Your access is sponsored. Manage your existing subscription or payment method in Stripe.');
    const discount = page.locator('.cxu-bill-beta .cxu-bill-offers');
    await expect(discount).toContainText('Community discount · Offer saved');
    await expect(discount).toContainText('30% off the first year of your first Pro subscription.');
    await expect(page.locator('.cxu-bill .ui-btn-primary')).toHaveCount(0);

    const details = page.locator('#cxu-bill-details');
    await expect(details).not.toHaveAttribute('open', '');
    await details.locator(':scope > summary').click();
    await expect(details.locator('.cxu-bill-receipts')).toHaveText(RECEIPTS, { timeout: CHROME_TIMEOUT_MS });
    await expect(details.locator('[role="alert"]').filter({ hasText: /\S/ })).toHaveCount(0);
    await expect(details.locator('.cxu-bill-promo')).toContainText('Award history');
    await expect(details.locator('#cxu-bill-funding')).toHaveCount(0);

    await details.getByRole('button', { name: 'manage card and invoices in Stripe' }).click();
    await page.waitForURL(PORTAL, { timeout: CHROME_TIMEOUT_MS });
  } finally {
    await visitor.context.close();
  }
});

test('a beta owner without a Stripe customer gets the receipts line and no portal button', async ({ browser }) => {
  const visitor = await registerBetaConsoleVisitor(browser, APP, { reports: 1 });
  const { page } = visitor;
  try {
    await openBilling(page, visitor.projectId);
    await expect(page.locator('.cxu-bill-status')).toHaveText(/\. No card, no automatic charge\.$/);
    await expect(page.locator('.cxu-bill-purchases-off')).toHaveCount(0);
    const details = page.locator('#cxu-bill-details');
    await expect(details).toHaveCount(1);
    await expect(details).not.toHaveAttribute('open', '');
    await expect(page.locator('input[name="name"]')).toHaveCount(0);
    await details.locator(':scope > summary').click();
    await expect(details.locator('.cxu-bill-receipts')).toHaveText(RECEIPTS, { timeout: CHROME_TIMEOUT_MS });
    await expect(details.locator('input[name="name"]')).toHaveCount(0);
    await expect(details.getByRole('button', { name: 'manage card and invoices in Stripe' })).toHaveCount(0);
    await expect(details.locator('#cxu-bill-funding')).toHaveCount(0);
  } finally {
    await visitor.context.close();
  }
});

test('at 390 px the open fold does not overflow and the portal button is a touch target, light and dark', async ({ browser }) => {
  const visitor = await registerBetaConsoleVisitor(browser, APP, { reports: 1 });
  const session = await openMobileSession(browser, visitor);
  const { page } = session;
  try {
    await injectCustomer(page);
    await openBilling(page, visitor.projectId);
    await page.locator('#cxu-bill-details > summary').click();
    const portal = page.locator('#cxu-bill-details').getByRole('button', { name: 'manage card and invoices in Stripe' });
    await expect(portal).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    for (const scheme of SCHEMES) {
      await setScheme(page, scheme);
      expect(await noHorizontalOverflow(page), `${scheme} overflow`).toBe(true);
      const box = await boxOf(portal);
      expect(box.height, `${scheme} portal button height`).toBeGreaterThanOrEqual(MIN_TOUCH);
    }
  } finally {
    await session.context.close();
    await visitor.context.close();
  }
});
