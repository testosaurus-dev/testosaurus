import { test, expect } from '@playwright/test';
import { CHROME_TIMEOUT_MS, noHorizontalOverflow, openMobileSession, registerBetaConsoleVisitor, registerFreeConsoleVisitor, reportAllowance } from './console-helpers';
import { colourReport, meterNamed, openBilling, setTheme } from './console-billing-helpers';

test.describe.configure({ timeout: 120_000 });

const APP = 'Pocket Recipes';
const RECEIPTS = 'Receipts and invoices for purchases come from Link by email or, where Stripe invoices in our name, from Stripe.';

test('a free visitor sees the meters first, one primary, the credit once and the details folded', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  const { page } = visitor;
  try {
    const allowance = await reportAllowance(page);
    await openBilling(page, visitor.projectId);
    await expect(page.locator('h1')).toHaveText(/billing & usage/);
    await expect(page.locator('.cxu-bill-status')).toHaveText(/^Free plan · [A-Z][a-z]+ \d{4}$/);
    await expect(meterNamed(page, 'reports').locator('.ui-meter-value')).toHaveText(new RegExp(`^2 of ${allowance} · `));
    await expect(meterNamed(page, 'reports').locator('.ui-meter-foot')).toHaveText(/^resets [A-Z][a-z]{2} \d{1,2}$/);
    await expect(meterNamed(page, 'AI analysis').locator('.ui-meter-value')).toContainText('of €1.00');
    await expect(meterNamed(page, 'storage')).toBeVisible();

    const primaries = page.locator('.cxu-bill .ui-btn-primary');
    await expect(primaries).toHaveCount(1);
    await expect(primaries).toContainText('upgrade to pro');
    await expect(page.locator('.cxu-bill-credit')).toHaveCount(1);
    await expect(page.locator('.cxu-bill-credit-line')).toHaveText('€0.00 credit');

    const details = page.locator('#cxu-bill-details');
    await expect(details).not.toHaveAttribute('open', '');
    await details.locator('summary').click();
    await expect(details.locator('.cxu-bill-receipts')).toHaveText(RECEIPTS, { timeout: CHROME_TIMEOUT_MS });
    await expect(details.locator('input[name="name"]')).toHaveCount(0);

    await page.locator('.cxu-bill-credit').getByRole('button', { name: 'add credit' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: '€10', exact: true })).toBeVisible();
    await expect(dialog.getByRole('button', { name: '€25', exact: true })).toBeVisible();
    await expect(dialog.getByRole('button', { name: '€50', exact: true })).toBeVisible();
    await expect(dialog.getByRole('button', { name: '€5', exact: true })).toHaveCount(0);
    await expect(dialog).toContainText('VAT is added at checkout where it applies');
    await expect(dialog.getByLabel('amount in euros')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  } finally {
    await visitor.context.close();
  }
});

test('a beta visitor sees one card instead of the money parts', async ({ browser }) => {
  const visitor = await registerBetaConsoleVisitor(browser, APP, { reports: 1 });
  const { page } = visitor;
  try {
    await openBilling(page, visitor.projectId);
    await expect(page.locator('.cxu-bill-status')).toHaveText(/^Beta: Pro until [A-Z][a-z]{2} \d{1,2}, \d{4}\. No card, no automatic charge\.$/);
    const card = page.locator('.cxu-bill-beta');
    await expect(card.getByRole('heading', { name: 'What you get in the beta' })).toBeVisible();
    await expect(card).not.toContainText('billing details');
    await expect(card.locator('.cxu-bill-beta-facts')).toContainText('reports a month');
    await expect(page.getByText('add credit')).toHaveCount(0);
    const details = page.locator('#cxu-bill-details');
    await expect(details).toHaveCount(1);
    await expect(details).not.toHaveAttribute('open', '');
    await expect(page.locator('.cxu-bill-credit')).toHaveCount(0);
    await expect(page.locator('input[name="name"]')).toHaveCount(0);
    await expect(page.locator('.cxu-bill .ui-btn-primary')).toHaveCount(0);
    await expect(meterNamed(page, 'reports')).toBeVisible();
  } finally {
    await visitor.context.close();
  }
});

test('at 390 px nothing overflows sideways, folds and dialog included', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  const session = await openMobileSession(browser, visitor);
  const { page } = session;
  try {
    await openBilling(page, visitor.projectId);
    expect(await noHorizontalOverflow(page)).toBe(true);
    for (const id of ['cxu-bill-apps', 'cxu-bill-models', 'cxu-bill-alerts', 'cxu-bill-details']) await page.locator(`#${id} summary`).click();
    await expect(page.locator('#cxu-bill-details .cxu-bill-receipts')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    expect(await noHorizontalOverflow(page)).toBe(true);
    await page.locator('.cxu-bill-credit').getByRole('button', { name: 'add credit' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await noHorizontalOverflow(page)).toBe(true);
  } finally {
    await session.context.close();
    await visitor.context.close();
  }
});

test('in both themes a meter below its limit uses the text colour and no warning colour appears', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  const { page } = visitor;
  try {
    await openBilling(page, visitor.projectId);
    for (const mode of ['light', 'dark'] as const) {
      await setTheme(page, mode);
      await expect(meterNamed(page, 'reports')).toBeVisible();
      const report = await colourReport(page);
      expect(report.fills.length).toBeGreaterThanOrEqual(3);
      for (const fill of report.fills) expect(fill, `${mode} meter fill`).toBe(report.text);
      expect(report.offenders, mode).toEqual([]);
    }
  } finally {
    await visitor.context.close();
  }
});

test('the model fold keeps its columns, prints costs in cents and says so when nothing was analysed', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 1 });
  const { page } = visitor;
  try {
    await openBilling(page, visitor.projectId);
    await page.locator('#cxu-bill-models summary').click();
    const table = page.locator('#cxu-bill-models table');
    await expect(table.locator('th')).toHaveText(['model', 'AI calls', 'tokens in', 'tokens out', 'cost']);
    const costs = await table.locator('tbody td[data-col="cost"]').allTextContents();
    for (const cost of costs) expect(cost).toMatch(/^(<€0\.01|€\d+\.\d{2})$/);
    if (costs.length === 0) await expect(table.locator('.cxk-table-empty')).toHaveText('No AI analysis recorded this month.');
  } finally {
    await visitor.context.close();
  }
});
