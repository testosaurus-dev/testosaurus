import { test, expect } from '@playwright/test';
import { CHROME_TIMEOUT_MS, boxOf, gotoConsole, noHorizontalOverflow, openMobileSession, registerFreeConsoleVisitor } from './console-helpers';
import { capture, inBothThemes } from './console-account-security-helpers';

test.describe.configure({ timeout: 120_000 });

const APP = 'Pocket Recipes';

test('1. a free visitor sees both trackers as not connected, one primary, the advanced disclosure and an app that sends nowhere yet', async ({ browser }, testInfo) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'settings', section: 'integrations', project: visitor.projectId });
    const root = page.locator('.cxu-int');
    await expect(root).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(root.getByRole('heading', { level: 1 })).toContainText('integrations');
    await expect(root.locator('.cxu-int-intro')).toHaveText('Connect GitHub or Linear to turn issues into tickets. Choose where each app sends issues below.');
    await expect(root.locator('section.cxk-card > .cxk-card-head h2')).toHaveText(['GitHub', 'Linear', 'Send issues to']);

    const primaries = root.locator('.ui-btn-primary');
    await expect(primaries).toHaveCount(1);
    await expect(primaries).toHaveText('connect GitHub');
    await expect(primaries).toHaveAttribute('href', '/api/integrations/github/connect');
    await expect(root.locator('#cxu-int-github')).toContainText('Testosaurus can create and label issues in the repository you pick.');
    await expect(root.locator('#cxu-int-linear')).toContainText('connect Linear');
    await expect(root.locator('#cxu-int-linear')).toContainText('Testosaurus can create issues in the team you pick.');
    await expect(root.getByText('connected', { exact: false })).toHaveCount(0);

    const advanced = root.locator('details', { hasText: 'connect GitHub with fix access' });
    await expect(advanced.locator('summary .tag')).toContainText('advanced');
    await expect(advanced).not.toHaveAttribute('open', '');
    await advanced.locator('summary').click();
    await expect(advanced).toContainText('Adds permission to open pull requests and install a fix workflow. Only needed for Testosaurus-run fixes.');
    await expect(advanced.locator('a')).toHaveAttribute('href', '/api/integrations/github/connect?coding=1');
    const allows = root.locator('details', { hasText: 'what does this allow?' });
    await allows.locator('summary').click();
    await expect(allows.locator('.cxu-int-scope code')).toHaveText(['repo', 'workflow']);

    await expect(root.locator('.cxu-int-route-line')).toHaveText(`${APP} → not set`);
    await expect(root.getByText('Connect GitHub or Linear above first.')).toBeVisible();
    await expect(root.locator('.cxu-int-route details')).toHaveCount(0);
    await expect(page.locator('.cx-subnav a[aria-current="page"]')).toHaveText('integrations');
    expect(await noHorizontalOverflow(page)).toBe(true);
    await capture(page, testInfo, 'integrations-desktop');
  } finally {
    await visitor.context.close();
  }
});

test('2. the old routing link lands on the integrations page', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'settings', tab: 'routing', project: visitor.projectId });
    await expect(page.locator('.cxu-int')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cx-subnav a[aria-current="page"]')).toHaveText('integrations');
    await expect(page.locator('.cxu-int-route-line')).toHaveText(`${APP} → not set`);
  } finally {
    await visitor.context.close();
  }
});

test('3. at 390px the page does not scroll sideways, touch targets are 44px and both themes render', async ({ browser }, testInfo) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const mobile = await openMobileSession(browser, visitor);
  const { page } = mobile;
  try {
    await gotoConsole(page, { view: 'settings', section: 'integrations', project: visitor.projectId });
    await expect(page.locator('.cxu-int')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    expect(await noHorizontalOverflow(page)).toBe(true);
    const primary = await boxOf(page.locator('.cxu-int .ui-btn-primary'));
    expect(primary.height).toBeGreaterThanOrEqual(44);
    expect(primary.right).toBeLessThanOrEqual(390);
    const summary = await boxOf(page.locator('.cxu-int summary').first());
    expect(summary.height).toBeGreaterThanOrEqual(44);
    const fix = page.locator('.cxu-int details', { hasText: 'connect GitHub with fix access' });
    const label = await boxOf(fix.locator('summary .cxk-disclosure-label'));
    const tag = await boxOf(fix.locator('summary .tag'));
    expect(Math.abs(tag.top - label.top), 'advanced tag on the label line').toBeLessThan(label.height);
    expect(tag.left - label.right, 'advanced tag follows the text').toBeLessThan(24);
    await fix.locator('summary').click();
    expect(await noHorizontalOverflow(page)).toBe(true);
    await inBothThemes(page, testInfo, 'integrations-390');
  } finally {
    await mobile.context.close();
    await visitor.context.close();
  }
});
