import { test, expect } from '@playwright/test';
import { CHROME_TIMEOUT_MS, gotoConsole, registerFreeConsoleVisitor, reportAllowance } from './console-helpers';

test.describe.configure({ timeout: 120_000 });

test('the console status poll uses one combined request and no per-resource requests', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, 'Pocket Recipes');
  const { page } = visitor;
  try {
    const allowance = await reportAllowance(page);
    const seen: string[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (url.pathname.startsWith('/api/')) seen.push(`${request.method()} ${url.pathname}${url.search}`);
    });
    const started = Date.now();
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    const bar = page.locator('footer.status-bar');
    await expect(bar.locator('.status-heartbeat')).toContainText('live', { timeout: CHROME_TIMEOUT_MS });
    await expect(bar.locator('.status-plan')).toContainText(`free · 0/${allowance} reports this month`);
    await expect(bar.locator('.status-apps')).toHaveText('1 app');
    await page.waitForTimeout(Math.max(0, 5000 - (Date.now() - started)));
    expect(seen.filter((entry) => entry.startsWith('GET /api/console/status')).length).toBeGreaterThanOrEqual(1);
    expect(seen.filter((entry) => entry.startsWith('GET /api/usage')).length).toBeLessThanOrEqual(1);
    for (const path of ['/api/management/keys', '/api/account/plan']) {
      expect(seen.filter((entry) => entry.split(' ')[1].startsWith(path)), path).toEqual([]);
    }

    await page.locator('#project-picker').click();
    await expect(page.locator('#picker-new-project')).toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator('#picker-limit-hint')).toHaveText('Free includes one app');
  } finally {
    await visitor.context.close();
  }
});
