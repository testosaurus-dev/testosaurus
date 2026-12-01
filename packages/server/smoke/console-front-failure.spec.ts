import { expect, test } from '@playwright/test';
import { newVisitor, registerVerifiedVisitor, signInThroughUi } from './account-helpers';
import { CHROME_TIMEOUT_MS, boxOf, computed, noHorizontalOverflow } from './console-helpers';

test.describe.configure({ timeout: 150_000 });

const FORCE_FRONT_SHEET_FAILURE = `(() => {
  const key = 'front-failure-spec';
  const original = CSSStyleSheet.prototype.replaceSync;
  CSSStyleSheet.prototype.replaceSync = function (text) {
    let spent = false;
    try {
      spent = sessionStorage.getItem(key) === '1';
    } catch {}
    if (!spent && typeof text === 'string' && text.includes('.cxc-door')) {
      try {
        sessionStorage.setItem(key, '1');
      } catch {}
      throw new Error('forced front sheet failure');
    }
    return original.call(this, text);
  };
})();`;

test('1. a forced failure shows the failure page, and Reload opens the sign-in and signs in', async ({ browser }) => {
  const owner = await registerVerifiedVisitor(browser, 'front-failure');
  const address = owner.address;
  await owner.context.close();
  const visitor = await newVisitor(browser, address);
  const { page } = visitor;
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  try {
    await visitor.context.addInitScript({ content: FORCE_FRONT_SHEET_FAILURE });
    await page.goto('/dashboard/');
    const failure = page.locator('[data-front-failure]');
    await expect(failure).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(failure.locator('h1')).toContainText("couldn't open this page");
    await expect(failure.locator('[role="alert"]')).toContainText('support@127.0.0.1');
    const retry = page.locator('#front-retry');
    await expect(retry).toBeVisible();
    await expect(retry).toBeFocused();
    expect((await boxOf(retry)).height).toBeGreaterThanOrEqual(44);
    await expect(page.locator('.cxc-canvas')).toHaveCount(0);

    await page.setViewportSize({ width: 390, height: 844 });
    expect(await noHorizontalOverflow(page)).toBe(true);
    expect(await computed(failure, 'color-scheme')).toBe('light dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await page.evaluate(() => document.getElementById('root')?.setAttribute('data-theme', 'dark'));
    expect(await computed(failure, 'color-scheme')).toBe('dark');
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.evaluate(() => document.getElementById('root')?.setAttribute('data-theme', 'light'));
    expect(await computed(failure, 'color-scheme')).toBe('light');
    await page.evaluate(() => document.getElementById('root')?.removeAttribute('data-theme'));
    await page.emulateMedia({ colorScheme: 'light' });
    await page.setViewportSize({ width: 1280, height: 800 });

    await retry.click();
    await expect(page.locator('.cxc-canvas')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('#auth-email')).toBeVisible();
    await expect(page.locator('[data-front-failure]')).toHaveCount(0);
    const adoptsDoor = await page.evaluate(() => {
      const host = Array.from(document.querySelectorAll('*')).find((node) => node.shadowRoot);
      return (host?.shadowRoot?.adoptedStyleSheets ?? []).some((sheet) => Array.from(sheet.cssRules).some((rule) => rule.cssText.includes('cxc-door')));
    });
    expect(adoptsDoor).toBe(true);
    await signInThroughUi(page, address);
    expect(pageErrors).toEqual([]);
  } finally {
    await visitor.context.close();
  }
});

test('2. a failed base.css still opens the sign-in and signs in', async ({ browser }) => {
  const owner = await registerVerifiedVisitor(browser, 'front-degraded');
  const address = owner.address;
  await owner.context.close();
  const visitor = await newVisitor(browser, address);
  const { page } = visitor;
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  try {
    await page.route('**/dashboard/base.css', (route) => route.fulfill({ status: 500, body: '' }));
    await page.goto('/dashboard/');
    await expect(page.locator('.cxc-canvas')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('#auth-email')).toBeVisible();
    await expect(page.locator('[data-front-failure]')).toHaveCount(0);
    await signInThroughUi(page, address);
    await expect(page.locator('[data-front-failure]')).toHaveCount(0);
    expect(pageErrors).toEqual([]);
  } finally {
    await visitor.context.close();
  }
});
