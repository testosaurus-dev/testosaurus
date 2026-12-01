import { expect, test } from './console-bf-test';
import { registerVerifiedVisitor } from './account-helpers';
import type { Locator, Page } from '@playwright/test';
import { CHROME_TIMEOUT_MS, boxOf, noHorizontalOverflow, seedReports } from './console-helpers';
import { ALLOWED_ORIGIN, BLOCKED_ORIGIN, MANUAL_APP, TOUCH, ZOOMED, createManualApp, loadWidget, openPhone, openSetup, rejectedReport, stepHeading } from './console-setup-manual-helpers';

test.describe.configure({ timeout: 170_000 });

async function expectTouchTarget(locator: Locator): Promise<void> {
  expect((await boxOf(locator)).height).toBeGreaterThanOrEqual(TOUCH);
}

async function expectStripFits(page: Page, width: number): Promise<void> {
  const strip = page.locator('.cxc-steps');
  await expect(strip).toBeVisible();
  const box = await boxOf(strip);
  expect(box.left).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(width);
}

test('1. a new owner names the app, installs the widget and verifies it: widget seen, blocked host allowed, first report in', async ({ browser }) => {
  const visitor = await registerVerifiedVisitor(browser, 'console-setup-manual');
  const phone = await openPhone(browser, visitor);
  const { page } = phone;
  try {
    await openSetup(page);
    await page.getByRole('button', { name: /set it up myself/i }).click();

    await stepHeading(page, 'name your app');
    await expect(page.locator('.cxc-steps [aria-current="step"]')).toContainText('1 name');
    expect(await noHorizontalOverflow(page)).toBe(true);
    await expectStripFits(page, 390);
    await page.getByLabel('app name').fill(MANUAL_APP);
    await page.getByLabel('where it runs').fill(`${ALLOWED_ORIGIN}/path`);
    await expect(page.locator('.cxq-saved')).toHaveText('Saved as localhost (we keep the host only).');
    await expect(page.locator('.cxq-address-tools .cxq-note')).toContainText('127.0.0.1 is a different host from localhost');
    await page.getByRole('button', { name: /^Create app/ }).click();

    await stepHeading(page, 'add the widget');
    await expect(page.locator('.cxc-steps [aria-current="step"]')).toContainText('2 install');
    await expect(page.getByRole('tab', { name: 'paste it yourself' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tab', { name: 'npm' })).toHaveCount(0);
    await expect(page.locator('label[for="cxq-token"]')).toHaveText('app token · safe to ship in your page');
    await expect(page.locator('#cxq-install-panel-paste code')).toContainText('Testosaurus.init');
    await expect(page.getByRole('button', { name: 'copy snippet' })).toBeVisible();
    expect(await noHorizontalOverflow(page)).toBe(true);
    await expectStripFits(page, 390);
    await expectTouchTarget(page.getByRole('tab', { name: 'paste it yourself' }));
    await expectTouchTarget(page.getByRole('tab', { name: 'ask your coding agent' }));
    await expectTouchTarget(page.getByRole('button', { name: 'copy snippet' }));
    await expectTouchTarget(page.getByRole('button', { name: 'copy token' }));
    await expectTouchTarget(page.getByRole('button', { name: /^Next: send a test report/ }));
    const token = await page.locator('#cxq-token').inputValue();
    expect(token.length).toBeGreaterThan(10);
    await expect(page.locator('#cxq-install-panel-paste code')).toContainText(token);

    await page.getByRole('button', { name: /^Next: send a test report/ }).click();
    await stepHeading(page, 'send a test report');
    await expect(page.locator('.cxc-steps [aria-current="step"]')).toContainText('3 verify');
    await expect(page.locator('.cxq-body')).toHaveText(`Open ${MANUAL_APP} at one of its addresses (localhost), click the feedback button and send anything.`);
    await expect(page.locator('.cxq-live-line')).toContainText('… listening for your first report · ');
    expect(await noHorizontalOverflow(page)).toBe(true);
    await expectStripFits(page, 390);

    await loadWidget(page, token, ALLOWED_ORIGIN);
    await expect(page.locator('.cxq-live-line')).toHaveText('✓ widget seen on localhost:5174 · waiting for the first report', { timeout: CHROME_TIMEOUT_MS });

    await rejectedReport(page, token, BLOCKED_ORIGIN);
    const blocked = page.locator('.cxq-blocked .ui-notice');
    await expect(blocked).toContainText(`We saw the widget on 127.0.0.1, which ${MANUAL_APP} doesn't allow yet.`, { timeout: CHROME_TIMEOUT_MS });
    expect(await noHorizontalOverflow(page)).toBe(true);
    const allowButton = page.getByRole('button', { name: 'allow 127.0.0.1' });
    await expectTouchTarget(allowButton);
    const noticeBox = await boxOf(blocked);
    expect(noticeBox.left).toBeGreaterThanOrEqual(0);
    expect(noticeBox.right).toBeLessThanOrEqual(390);
    expect((await boxOf(allowButton)).right).toBeLessThanOrEqual(390);
    await allowButton.click();
    await expect(page.locator('.cxq-blocked')).toHaveText('Added. Send the report again.');
    const domains = await page.request.get('/api/projects');
    const listed = (await domains.json()) as { items: Array<{ name: string; domains?: string }> };
    expect(listed.items.find((item) => item.name === MANUAL_APP)?.domains).toBe('localhost, 127.0.0.1');

    await seedReports(page, token, ['smoke manual first report checkout button does nothing']);
    await expect(page.locator('.cxc-line', { hasText: /report [0-9a-f]{8}/ })).toHaveCount(1, { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxc-line', { hasText: 'first report received' })).toHaveCount(0);
    await expect(page.locator('.moment-headline')).toHaveText('First report in.', { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxq-analysis')).toContainText('Analysis unavailable. AI analysis is not available right now.');
    await expect(page.locator('.cxq-live-line')).toHaveCount(0);
    const issues = await page.request.get('/api/issues?perPage=5');
    const listedIssues = (await issues.json()) as { items: Array<{ title?: string; raw_preview?: string }> };
    expect(listedIssues.items.some((item) => (item.raw_preview ?? item.title ?? '').includes('checkout button'))).toBe(true);
  } finally {
    await phone.context.close();
    await visitor.context.close();
  }
});

test('2. at 200% zoom the three steps fit without sideways scrolling', async ({ browser }) => {
  const visitor = await registerVerifiedVisitor(browser, 'console-setup-manual-zoom');
  const { page } = visitor;
  try {
    await page.setViewportSize(ZOOMED);
    const token = await createManualApp(page);
    expect(token.length).toBeGreaterThan(10);
    expect(await noHorizontalOverflow(page)).toBe(true);
    await expectStripFits(page, ZOOMED.width);
    await page.getByRole('button', { name: /^Next: send a test report/ }).click();
    await stepHeading(page, 'send a test report');
    expect(await noHorizontalOverflow(page)).toBe(true);
    await expectStripFits(page, ZOOMED.width);
    await loadWidget(page, token, ALLOWED_ORIGIN);
    await rejectedReport(page, token, BLOCKED_ORIGIN);
    await expect(page.getByRole('button', { name: 'allow 127.0.0.1' })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    expect(await noHorizontalOverflow(page)).toBe(true);
  } finally {
    await visitor.context.close();
  }
});
