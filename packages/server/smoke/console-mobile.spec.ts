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
  settled,
  sheet,
  waitForInboxCount
} from './console-helpers';

test.describe.configure({ timeout: 120_000 });

const APP = 'Pocket Recipes';
const TOUCH = 43.99;

function params(page: Page): URLSearchParams {
  return new URL(page.url()).searchParams;
}

test('on a phone the top bar has five 44px items, a bottom tab bar, no status bar and no overflow', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  const session = await openMobileSession(browser, visitor);
  const { page } = session;
  try {
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await waitForInboxCount(page, 2);

    const header = await boxOf(page.locator('header.cx-topbar'));
    expect(header.height).toBe(52);
    const items = [
      page.locator('.cx-topbar .cx-wordmark'),
      page.locator('#project-picker'),
      page.locator('.cx-topbar .cx-status-button'),
      page.locator('#mobile-search'),
      page.locator('#account-trigger')
    ];
    for (const item of items) {
      await expect(item).toBeVisible();
      const box = await boxOf(item);
      expect(box.height).toBeGreaterThanOrEqual(TOUCH);
      if (item !== items[1]) expect(box.width).toBeGreaterThanOrEqual(TOUCH);
    }
    await expect(page.locator('.cx-views')).toBeHidden();
    await expect(page.locator('#global-search')).toBeHidden();
    await expect(page.locator('.cx-docs')).toBeHidden();
    await expect(page.locator('footer.status-bar')).toBeHidden();
    await expect(page.locator('.cx-status-slot')).toBeHidden();

    const tabbar = page.locator('nav.cx-tabbar');
    await expect(tabbar).toBeVisible();
    await expect(tabbar.getByRole('link')).toHaveCount(4);
    await expect(tabbar.getByRole('link', { name: 'inbox, 2 open', exact: true })).toHaveAttribute('aria-current', 'page');
    const bar = await boxOf(tabbar);
    expect(bar.height).toBe(56);
    expect(Math.round(bar.bottom)).toBe(844);
    for (const link of await tabbar.getByRole('link').all()) expect((await boxOf(link)).height).toBeGreaterThanOrEqual(TOUCH);

    await tabbar.getByRole('link', { name: 'insights', exact: true }).tap();
    await expect(tabbar.getByRole('link', { name: 'insights', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(tabbar.getByRole('link', { name: /^inbox/ })).not.toHaveAttribute('aria-current', 'page');
    expect(params(page).get('view')).toBe('insights');

    for (const width of [320, 390, 600]) {
      await page.setViewportSize({ width, height: 844 });
      for (const view of ['inbox', 'insights', 'overview', 'settings']) {
        await page.goto(`/dashboard/?ui=console&view=${view}&project=${visitor.projectId}`);
        await expect(page.locator('nav.cx-tabbar a[aria-current="page"]')).toBeAttached({ timeout: CHROME_TIMEOUT_MS });
        expect(await noHorizontalOverflow(page), `overflow at ${width} on ${view}`).toBe(true);
      }
    }
  } finally {
    await session.context.close();
    await visitor.context.close();
  }
});

test('the status button opens the status sheet whose apps row opens the switcher', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  const session = await openMobileSession(browser, visitor);
  const { page } = session;
  try {
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    const button = page.locator('.cx-topbar .cx-status-button');
    await expect(button).toHaveAttribute('aria-label', /^Status: /, { timeout: CHROME_TIMEOUT_MS });
    await expect(button).toHaveAttribute('aria-label', /live/, { timeout: CHROME_TIMEOUT_MS });
    await expect(button).toHaveAttribute('aria-label', /2 of 3 reports/);
    await button.tap();
    const status = sheet(page, 'Status');
    await expect(status).toBeVisible();
    await expect(status.getByText(/free · 2\/3 reports this month/)).toBeVisible();
    await expect(status.getByRole('link', { name: /reports this month/ })).toHaveAttribute('href', /section=billing/);
    await expect(status.getByText('live', { exact: true })).toBeVisible();
    const apps = status.getByRole('button', { name: '1 app · switch app', exact: true });
    await expect(apps).toBeVisible();
    await apps.tap();
    await expect(status).toHaveCount(0);
    const menu = page.locator('#project-picker-menu');
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitem').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();

    await button.tap();
    await expect(status).toBeVisible();
    await status.getByRole('link', { name: /reports this month/ }).tap();
    await expect(status).toHaveCount(0);
    await expect.poll(() => params(page).get('section'), { timeout: CHROME_TIMEOUT_MS }).toBe('billing');
  } finally {
    await session.context.close();
    await visitor.context.close();
  }
});

test('the settings root is a list and a section opens full screen with a back link', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const session = await openMobileSession(browser, visitor);
  const { page } = session;
  try {
    await gotoConsole(page, { view: 'settings', project: visitor.projectId });
    const root = page.locator('.cx-settings.is-root');
    await expect(root).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(root.getByRole('heading', { name: 'settings', exact: true })).toBeVisible();
    await expect(page).toHaveTitle('Settings · Testosaurus');
    const nav = page.getByRole('navigation', { name: 'Settings sections', exact: true });
    await expect(nav.getByRole('link')).toHaveCount(11);
    for (const link of await nav.getByRole('link').all()) expect((await boxOf(link)).height).toBeGreaterThanOrEqual(TOUCH);
    await expect(page.locator('.cx-screen')).toHaveCount(0);
    await expect(page.locator('.cx-back')).toBeHidden();
    expect(await noHorizontalOverflow(page)).toBe(true);

    await nav.getByRole('link', { name: 'billing & usage', exact: true }).tap();
    await expect.poll(() => params(page).get('section'), { timeout: CHROME_TIMEOUT_MS }).toBe('billing');
    const back = page.getByRole('link', { name: '← settings', exact: true });
    await expect(back).toBeVisible();
    expect((await boxOf(back)).height).toBeGreaterThanOrEqual(TOUCH);
    await expect(nav).toBeHidden();
    await expect(page.getByRole('heading', { name: 'billing & usage', level: 1, exact: true })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    expect(await noHorizontalOverflow(page)).toBe(true);

    await back.tap();
    await expect.poll(() => params(page).get('section'), { timeout: CHROME_TIMEOUT_MS }).toBeNull();
    await expect(page.locator('.cx-settings.is-root')).toBeVisible();
    await expect(page.locator('nav.cx-tabbar a[aria-current="page"]')).toHaveText('settings');
  } finally {
    await session.context.close();
    await visitor.context.close();
  }
});

test('the palette is a full-screen sheet and its keyboard shortcuts action opens the sheet', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  const session = await openMobileSession(browser, visitor);
  const { page } = session;
  try {
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await waitForInboxCount(page, 2);
    await page.locator('#mobile-search').tap();
    const dialog = palette(page);
    await expect(dialog).toBeVisible();
    await settled(page.locator('.cx-palette-panel'));
    const panel = await boxOf(page.locator('.cx-palette-panel'));
    expect(Math.round(panel.left)).toBe(0);
    expect(Math.round(panel.top)).toBe(0);
    expect(Math.round(panel.width)).toBe(390);
    expect(Math.round(panel.height)).toBe(844);
    const close = await boxOf(dialog.getByRole('button', { name: 'Close search', exact: true }));
    expect(close.height).toBeGreaterThanOrEqual(TOUCH);
    expect(close.width).toBeGreaterThanOrEqual(TOUCH);

    await dialog.getByRole('combobox').fill('keyboard');
    const option = dialog.getByRole('option', { name: /keyboard shortcuts/ });
    await expect(option).toBeVisible();
    expect((await boxOf(option)).height).toBeGreaterThanOrEqual(TOUCH);
    await option.tap();
    await expect(dialog).toHaveCount(0);
    await expect(sheet(page, 'Keyboard shortcuts')).toBeVisible();
    expect(await noHorizontalOverflow(page)).toBe(true);
  } finally {
    await session.context.close();
    await visitor.context.close();
  }
});

test('under a coarse pointer the menus have 44px rows and the keyboard shortcuts entry is left out of the account menu', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  const session = await openMobileSession(browser, visitor);
  const { page } = session;
  try {
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await waitForInboxCount(page, 2);

    await page.locator('#account-trigger').tap();
    const account = page.locator('#account-menu');
    await expect(account).toBeVisible();
    await expect(account.locator('#account-shortcuts')).toBeHidden();
    for (const row of await account.locator('a.cx-popover-link, button.cx-popover-link:visible').all()) expect((await boxOf(row)).height).toBeGreaterThanOrEqual(TOUCH);
    const segments = await account.locator('.ui-seg').all();
    expect(segments).toHaveLength(5);
    for (const segment of segments) expect((await boxOf(segment)).height).toBeGreaterThanOrEqual(TOUCH);
    const box = await boxOf(account);
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(390);
    await page.keyboard.press('Escape');
    await expect(account).toBeHidden();

    await page.locator('#project-picker').tap();
    const menu = page.locator('#project-picker-menu');
    await expect(menu).toBeVisible();
    for (const item of await menu.getByRole('menuitem').all()) expect((await boxOf(item)).height).toBeGreaterThanOrEqual(TOUCH);
    const menuBox = await boxOf(menu);
    expect(menuBox.left).toBeGreaterThanOrEqual(0);
    expect(menuBox.right).toBeLessThanOrEqual(390);
    expect(await noHorizontalOverflow(page)).toBe(true);
  } finally {
    await session.context.close();
    await visitor.context.close();
  }
});
