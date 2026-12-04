import { test, expect } from '@playwright/test';
import { CHROME_TIMEOUT_MS, noHorizontalOverflow, openMobileSession, registerBetaConsoleVisitor, registerFreeConsoleVisitor, reportAllowance } from './console-helpers';
import { colourReport, meterNamed, openBilling, setTheme } from './console-billing-helpers';

test.describe.configure({ timeout: 120_000 });

const APP = 'Pocket Recipes';
const FREE_LINE = 'Free · 1 app · you + 1 teammate · 100 reports a month, all AI-sorted · 90-day retention';
const UPGRADE = 'Upgrade to Pro: EUR 9 a month, VAT included';

test('a free visitor sees the plan card, the meters, one primary and the history folded', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  const { page } = visitor;
  try {
    const allowance = await reportAllowance(page);
    await openBilling(page, visitor.projectId);
    await expect(page.locator('h1')).toHaveText(/billing & usage/);
    await expect(page.locator('.cxu-bill-status')).toHaveText(/^Free plan · [A-Z][a-z]+ \d{4}$/);
    await expect(page.locator('.cxu-bill-plan-text')).toHaveText(FREE_LINE);
    await expect(meterNamed(page, 'Reports this month').locator('.ui-meter-value')).toHaveText(new RegExp(`^2 of ${allowance} · `));
    await expect(meterNamed(page, 'Reports this month').locator('.ui-meter-foot')).toHaveText(/^resets [A-Z][a-z]{2} \d{1,2}$/);
    await expect(meterNamed(page, 'AI-sorted this month')).toBeVisible();
    await expect(meterNamed(page, 'AI analysis')).toHaveCount(0);
    await expect(meterNamed(page, 'Storage')).toBeVisible();

    const primaries = page.locator('.cxu-bill .ui-btn-primary');
    await expect(primaries).toHaveCount(1);
    await expect(primaries).toContainText(UPGRADE);
    await expect(page.locator('.cxu-bill-credit-line')).toHaveCount(0);
    await expect(page.getByText(/top.?up|overage|extra usage|add credit/i)).toHaveCount(0);

    const details = page.locator('#cxu-bill-details');
    await expect(details).not.toHaveAttribute('open', '');
    await details.locator('summary').click();
    await expect(details.locator('.cxu-bill-details')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(details.locator('input[name="name"]')).toHaveCount(0);
  } finally {
    await visitor.context.close();
  }
});

test('a beta visitor sees one card instead of the money parts', async ({ browser }) => {
  const visitor = await registerBetaConsoleVisitor(browser, APP, { reports: 1 });
  const { page } = visitor;
  try {
    await openBilling(page, visitor.projectId);
    await expect(page.locator('.cxu-bill-status')).toHaveText(/^Founder beta: Pro-level access free until [A-Z][a-z]{2} \d{1,2}, \d{4}\. No card needed\.$/);
    const card = page.locator('.cxu-bill-beta');
    await expect(card.getByRole('heading', { name: 'What you get in the beta' })).toBeVisible();
    await expect(card).not.toContainText('billing details');
    await expect(card.locator('.cxu-bill-beta-facts')).toContainText('reports a month');
    await expect(page.getByText(/add credit|top.?up/i)).toHaveCount(0);
    const details = page.locator('#cxu-bill-details');
    await expect(details).toHaveCount(1);
    await expect(details).not.toHaveAttribute('open', '');
    await expect(page.locator('input[name="name"]')).toHaveCount(0);
    await expect(page.locator('.cxu-bill .ui-btn-primary')).toHaveCount(0);
    await expect(meterNamed(page, 'Reports this month')).toBeVisible();
  } finally {
    await visitor.context.close();
  }
});

test('at 390 px nothing overflows sideways, folds included', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  const session = await openMobileSession(browser, visitor);
  const { page } = session;
  try {
    await openBilling(page, visitor.projectId);
    expect(await noHorizontalOverflow(page)).toBe(true);
    for (const id of ['cxu-bill-apps', 'cxu-bill-models', 'cxu-bill-alerts', 'cxu-bill-details']) await page.locator(`#${id} summary`).click();
    await expect(page.locator('#cxu-bill-details .cxu-bill-details')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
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
      await expect(meterNamed(page, 'Reports this month')).toBeVisible();
      const report = await colourReport(page);
      expect(report.fills.length).toBeGreaterThanOrEqual(3);
      for (const fill of report.fills) expect(fill, `${mode} meter fill`).toBe(report.text);
      expect(report.offenders, mode).toEqual([]);
    }
  } finally {
    await visitor.context.close();
  }
});

test('the model fold keeps its columns without a cost column and says so when nothing was analysed', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 1 });
  const { page } = visitor;
  try {
    await openBilling(page, visitor.projectId);
    await page.locator('#cxu-bill-models summary').click();
    const table = page.locator('#cxu-bill-models table');
    await expect(table.locator('th')).toHaveText(['model', 'AI calls', 'tokens in', 'tokens out']);
    if ((await table.locator('tbody tr[data-key]').count()) === 0) await expect(table.locator('.cxk-table-empty')).toHaveText('No AI analysis recorded this month.');
  } finally {
    await visitor.context.close();
  }
});
