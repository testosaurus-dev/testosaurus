import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  CHROME_TIMEOUT_MS,
  boxOf,
  gotoConsole,
  noHorizontalOverflow,
  openMobileSession,
  palette,
  registerFreeConsoleVisitor,
  waitForInboxCount
} from './console-helpers';

test.describe.configure({ timeout: 150_000 });

const APP = 'Pocket Recipes';
const COPIED = 'copied the agent connect line';
const TOUCH = 44;

async function noLiveAncestor(page: Page, selector: string): Promise<boolean> {
  return page.locator(selector).evaluate((node) => node.closest('[role="status"], [role="alert"], [aria-live]') === null);
}

test('1. the toast regions start empty, a console toast is announced through the status region and its buttons are outside every live region, and Esc inside the toast dismisses it', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 1 });
  const { page } = visitor;
  try {
    await visitor.context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await waitForInboxCount(page, 1);

    const stack = page.locator('#cx-toasts');
    const status = page.locator('#cx-toast-status');
    const alert = page.locator('#cx-toast-alert');
    await expect(stack).toBeAttached();
    await expect(stack).not.toHaveAttribute('role', /.*/);
    await expect(stack).not.toHaveAttribute('aria-live', /.*/);
    await expect(stack.locator('.toast')).toHaveCount(0);
    await expect(status).toBeAttached();
    await expect(status).toHaveAttribute('role', 'status');
    await expect(status).toHaveAttribute('aria-live', 'polite');
    await expect(status).toHaveAttribute('aria-atomic', 'true');
    await expect(status).toHaveText('');
    await expect(alert).toBeAttached();
    await expect(alert).toHaveAttribute('role', 'alert');
    await expect(alert).toHaveText('');

    await page.keyboard.press('Control+k');
    const dialog = palette(page);
    await expect(dialog).toBeVisible();
    await dialog.getByRole('combobox').fill('connect');
    const option = dialog.getByRole('option', { name: /copy agent connect line/ });
    await expect(option).toBeVisible();
    await option.click();
    await expect(dialog).toHaveCount(0);

    const toast = stack.locator('.toast');
    await expect(toast).toHaveCount(1, { timeout: CHROME_TIMEOUT_MS });
    await expect(toast).toContainText(COPIED);
    await expect(toast.locator('.cx-toast-glyph')).toHaveText('✓');
    await expect(status).toHaveText(COPIED);
    await expect(alert).toHaveText('');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('http://127.0.0.1:8787/docs/connect.md');
    expect(await noLiveAncestor(page, '#cx-toasts .toast')).toBe(true);
    expect(await noLiveAncestor(page, '#cx-toasts .cx-toast-dismiss')).toBe(true);
    await expect(page.locator('#toast-stack .toast')).toHaveCount(0);

    const dismiss = toast.getByRole('button', { name: 'Dismiss', exact: true });
    await expect(dismiss).toBeVisible();
    const last = page.locator('footer.status-bar button').last();
    await last.focus();
    await page.keyboard.press('Tab');
    await expect(dismiss).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(toast).toHaveCount(0);
    await expect(status).toHaveText('');
    await expect(last).toBeFocused();
    expect(new URL(page.url()).searchParams.get('view')).toBe('inbox');
  } finally {
    await visitor.context.close();
  }
});

test('2. on a phone the frame keeps its phase 3 layout and a console toast sits above the tab bar without overflowing', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 1 });
  const session = await openMobileSession(browser, visitor);
  const { page } = session;
  try {
    await session.context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await waitForInboxCount(page, 1);
    expect(await noHorizontalOverflow(page)).toBe(true);
    await expect(page.locator('header.cx-topbar')).toBeVisible();
    await expect(page.locator('nav.cx-tabbar')).toBeVisible();
    await expect(page.locator('#cx-toasts')).toBeAttached();
    await expect(page.locator('#cx-toast-status')).toHaveText('');

    await page.locator('#mobile-search').tap();
    const dialog = palette(page);
    await expect(dialog).toBeVisible();
    await dialog.getByRole('combobox').fill('connect');
    await dialog.getByRole('option', { name: /copy agent connect line/ }).tap();
    await expect(dialog).toHaveCount(0);

    const toast = page.locator('#cx-toasts .toast');
    await expect(toast).toHaveCount(1, { timeout: CHROME_TIMEOUT_MS });
    await expect(toast).toContainText(COPIED);
    await expect(page.locator('#cx-toast-status')).toHaveText(COPIED);
    const box = await boxOf(toast);
    const tabbar = await boxOf(page.locator('nav.cx-tabbar'));
    expect(box.height).toBeGreaterThanOrEqual(TOUCH);
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(390);
    expect(box.bottom).toBeLessThanOrEqual(tabbar.top);
    expect(Math.round(box.width)).toBe(390 - 32);
    expect(await noHorizontalOverflow(page)).toBe(true);
    const dismiss = await boxOf(toast.getByRole('button', { name: 'Dismiss', exact: true }));
    expect(dismiss.height).toBeGreaterThanOrEqual(TOUCH);
    expect(dismiss.width).toBeGreaterThanOrEqual(TOUCH);
    await expect(toast).toHaveCount(0, { timeout: 15_000 });
    await expect(page.locator('#cx-toast-status')).toHaveText('');
    expect(await noHorizontalOverflow(page)).toBe(true);
  } finally {
    await session.context.close();
    await visitor.context.close();
  }
});
