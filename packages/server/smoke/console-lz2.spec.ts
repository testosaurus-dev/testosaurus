import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { CHROME_TIMEOUT_MS, boxOf, computed, gotoConsole, openMobileSession, noHorizontalOverflow, registerBetaConsoleVisitor, registerFreeConsoleVisitor, settled, sheet } from './console-helpers';
import type { ConsoleVisitor } from './console-helpers';
import { listedIssues, rowText } from './console-issue-helpers';
import type { SeededIssue } from './console-issue-helpers';
import { SCHEMES, expectOnScreen, menuGeometry, setScheme, shoot } from './console-lf-helpers';
import { openPage, pane } from './console-inbox-open-helpers';
import { registerVerifiedVisitor } from './account-helpers';
import { expectInside, overlaps } from './console-lz2-helpers';

test.describe.configure({ mode: 'serial', timeout: 170_000 });

const APP = 'Pocket Recipes';

let visitor: ConsoleVisitor;
let issue: SeededIssue;

test.afterAll(async () => {
  await visitor?.context.close();
});

function params(page: Page): URLSearchParams {
  return new URL(page.url()).searchParams;
}

test('0. a visitor with two reports', async ({ browser }) => {
  visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  issue = (await listedIssues(visitor.page, visitor.projectId))[0];
});

test('1. the issue footer more menu is fully visible in the pane at 1024 and 1280 and on the full page at 1100, light and dark', async () => {
  const { page } = visitor;
  for (const [width, height, mode] of [[1024, 800, 'pane'], [1280, 800, 'pane'], [1280, 520, 'pane'], [1100, 800, 'page']] as const) {
    await page.setViewportSize({ width, height });
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await page.locator('main#view').getByText(rowText(issue)).first().click();
    await expect(pane(page)).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    if (mode === 'page') {
      await page.reload();
      await expect(page.locator('.cxs-footer-row')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
      await expect(openPage(page)).toBeVisible();
      await expect(pane(page)).toBeHidden();
    }
    const more = page.locator('#cxs-more');
    await expect(more).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await settled(pane(page).or(page.locator('.cx-screen')).first());
    for (const scheme of SCHEMES) {
      await setScheme(page, scheme);
      await more.click();
      const menu = page.getByRole('menu', { name: 'more', exact: true });
      await expect(menu).toBeVisible();
      const geometry = await menuGeometry(menu);
      if (mode === 'page' || height === 520) expect(geometry.placement, `footer menu ${width}x${height} ${mode} opens upward`).toBe('up');
      console.log(`footer menu ${width}x${height} ${mode} ${scheme}`, JSON.stringify({ ...geometry, clippers: geometry.clippers.length }));
      await shoot(page, `footer-menu-${width}x${height}-${scheme}`);
      expectOnScreen(geometry);
      if (mode === 'pane') await expectInside(menu, pane(page));
      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
    }
  }
});

test('2. on a phone the footer more menu is a sheet and fits, light and dark', async ({ browser }) => {
  const mobile = await openMobileSession(browser, visitor);
  const phone = mobile.page;
  try {
    await gotoConsole(phone, { view: 'inbox', project: visitor.projectId });
    await phone.locator('main#view').getByText(rowText(issue)).first().tap();
    const more = phone.locator('#cxs-more');
    await expect(more).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    for (const scheme of SCHEMES) {
      await setScheme(phone, scheme);
      await more.tap();
      const open = sheet(phone, 'more');
      await expect(open).toBeVisible();
      const panel = open.locator('.cxk-sheet-options');
      await settled(open);
      await settled(panel);
      await expectInside(panel, open);
      expect(await noHorizontalOverflow(phone)).toBe(true);
      expect(params(phone).get('view')).toBe('inbox');
      await phone.keyboard.press('Escape');
      await expect(open).toHaveCount(0);
    }
  } finally {
    await mobile.context.close();
  }
});

test('3. on a phone the issue view is immersive, the toast sits above the footer, and Back brings the tab bar back', async ({ browser }) => {
  const mobile = await openMobileSession(browser, visitor);
  const phone = mobile.page;
  try {
    await gotoConsole(phone, { view: 'inbox', project: visitor.projectId });
    await expect(phone.locator('nav.cx-tabbar')).toBeVisible();
    await phone.locator('main#view').getByText(rowText(issue)).first().tap();
    await expect(phone.locator('.cxs-bar[data-variant="phone"]')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(phone.locator('.cx-topbar')).toBeHidden();
    await expect(phone.locator('nav.cx-tabbar')).toBeHidden();

    await phone.locator('#cxs-more').tap();
    const more = sheet(phone, 'more');
    await expect(more).toBeVisible();
    await more.locator('.cxk-sheet-option', { hasText: /^resolve/ }).tap();
    const toast = phone.locator('#cx-toasts .toast');
    await expect(toast).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(toast).toContainText(/resolved ISS-/);
    const footer = phone.locator('.cxs-footer');
    await expect(footer).toBeVisible();
    const toastBox = await boxOf(toast);
    const footerBox = await boxOf(footer);
    expect(toastBox.bottom).toBeLessThanOrEqual(footerBox.top + 0.5);
    expect(toastBox.left).toBeGreaterThanOrEqual(0);
    expect(toastBox.right).toBeLessThanOrEqual(390);
    expect(await overlaps(toast, footer)).toBe(false);
    expect(await noHorizontalOverflow(phone)).toBe(true);

    await toast.getByRole('button', { name: /undo/ }).tap();
    await expect(toast).toContainText(/reopened ISS-/, { timeout: CHROME_TIMEOUT_MS });

    await phone.locator('.cxs-bar[data-variant="phone"] .cxs-back').tap();
    await expect(phone.locator('nav.cx-tabbar')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(phone.locator('.cx-topbar')).toBeVisible();
    await expect(phone.locator('.cxs-bar')).toHaveCount(0);
  } finally {
    await mobile.context.close();
  }
});

test('4. on the desktop the undo toast reports resolve, takes its look from the console toast rule only, and u reopens', async () => {
  const { page } = visitor;
  await page.setViewportSize({ width: 1280, height: 800 });
  await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
  await page.locator('main#view').getByText(rowText(issue)).first().click();
  await expect(pane(page)).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await expect(page.locator('#cxs-more')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await page.keyboard.press('r');
  const toast = page.locator('#cx-toasts .toast');
  await expect(toast).toContainText(/resolved ISS-/, { timeout: CHROME_TIMEOUT_MS });
  expect(await computed(toast, 'border-left-width')).toBe('1px');
  expect(await computed(toast, 'border-top-left-radius')).toBe('4px');
  expect(await computed(toast, 'padding-left')).toBe('12px');
  expect(await computed(toast, 'max-width')).toBe('none');
  expect(await computed(toast, 'box-shadow')).not.toContain('rgba(0, 0, 0, 0.35)');
  await page.keyboard.press('u');
  await expect(toast).toContainText(/reopened ISS-/, { timeout: CHROME_TIMEOUT_MS });
});

test('5. an invited teammate gets a member page on every settings section', async ({ browser }) => {
  const owner = await registerBetaConsoleVisitor(browser, 'Team Recipes', { reports: 1 });
  const teammate = await registerVerifiedVisitor(browser, 'console-team');
  try {
    const invited = await owner.page.request.post('/api/members', { data: { email: teammate.address } });
    expect(invited.status()).toBe(201);
    const { inviteToken } = (await invited.json()) as { inviteToken: string };
    const joined = await teammate.page.request.post('/api/members/accept', { data: { inviteToken } });
    expect(joined.status()).toBe(200);

    const { page } = teammate;
    const refused: string[] = [];
    const errors: string[] = [];
    page.on('response', (response) => {
      const path = new URL(response.url()).pathname;
      if (response.status() >= 400 && path.startsWith('/api/')) refused.push(`${response.status()} ${response.request().method()} ${path}`);
    });
    page.on('pageerror', (error) => errors.push(error.message));

    const ownerEmail = owner.address;
    const pages: Array<{ section: string; heading: string; shows: Array<string | RegExp>; hides: Array<string | RegExp> }> = [
      { section: 'general', heading: 'general', shows: ['App name'], hides: ['Archive or delete', 'delete app'] },
      { section: 'install', heading: 'install & domains', shows: ['Installation, allowed addresses, tokens and bot protection are managed by the workspace owner.'], hides: [] },
      { section: 'widget', heading: 'widget', shows: [], hides: [] },
      { section: 'ai', heading: 'ai analysis', shows: ['AI models and fixes are managed by the workspace owner.'], hides: [] },
      { section: 'alerts', heading: 'alerts', shows: ['Notifications'], hides: [] },
      { section: 'data', heading: 'data', shows: ['Export'], hides: [] },
      { section: 'agent', heading: 'agent access', shows: [`Your workspace owner ${ownerEmail} manages agent access.`], hides: ['Connect a coding agent', 'create key'] },
      { section: 'integrations', heading: 'integrations', shows: [`Integrations are managed by the workspace owner ${ownerEmail}.`], hides: [] },
      { section: 'team', heading: 'team', shows: [`${ownerEmail} manages this workspace.`, 'leave workspace'], hides: ['Invite'] },
      { section: 'billing', heading: 'billing & usage', shows: ['Billing, invoices and payment methods are managed by the workspace owner.'], hides: ['Closed periods'] },
      { section: 'security', heading: 'account & security', shows: ['Email'], hides: [] }
    ];
    await gotoConsole(page, { view: 'settings', section: 'general', project: owner.projectId });
    await page.waitForLoadState('networkidle');
    for (const entry of pages) {
      refused.length = 0;
      await gotoConsole(page, { view: 'settings', section: entry.section, project: owner.projectId });
      await expect(page.getByRole('heading', { level: 1, name: entry.heading, exact: true })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
      await expect(page.locator('.cx-screen')).not.toHaveAttribute('aria-busy', 'true', { timeout: CHROME_TIMEOUT_MS });
      const main = page.locator('main#view');
      for (const line of entry.shows) await expect(main).toContainText(line, { timeout: CHROME_TIMEOUT_MS });
      for (const line of entry.hides) await expect(main).not.toContainText(line);
      await expect(page.locator('.load-error-title')).toHaveCount(0);
      await page.waitForLoadState('networkidle');
      expect(refused, `${entry.section} makes no owner-only request`).toEqual([]);
      expect(await noHorizontalOverflow(page), `${entry.section} fits the window`).toBe(true);
    }
    expect(errors).toEqual([]);
  } finally {
    await teammate.context.close();
    await owner.context.close();
  }
});
