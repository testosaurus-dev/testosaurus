import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { CHROME_TIMEOUT_MS, boxOf, gotoConsole, noHorizontalOverflow, openMobileSession, registerFreeConsoleVisitor, settled, sheet } from './console-helpers';
import type { ConsoleVisitor } from './console-helpers';
import { listedIssues, mintTriageKey, rowText } from './console-issue-helpers';
import type { SeededIssue } from './console-issue-helpers';
import { SCHEMES, expectOnScreen, menuGeometry, setScheme, shoot } from './console-lf-helpers';
import { pane, rowLinks } from './console-inbox-open-helpers';

test.describe.configure({ mode: 'serial', timeout: 170_000 });

const APP = 'Pocket Recipes';
const WIDE_TABLE_WIDTH = 860;

let visitor: ConsoleVisitor;
let issue: SeededIssue;

async function lowerToBottom(page: Page, trigger: Locator, gap: number): Promise<void> {
  await page.mouse.move(640, 300);
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const box = await boxOf(trigger);
    const target = page.viewportSize()!.height - gap;
    if (Math.abs(box.bottom - target) < 4) return;
    await page.mouse.wheel(0, box.bottom - target);
    await page.waitForTimeout(150);
  }
}

async function tokenMore(page: Page): Promise<void> {
  await gotoConsole(page, { view: 'settings', section: 'install', project: visitor.projectId });
  const trigger = page.locator('.cxa-install-table .cxk-action > button').first();
  await expect(trigger).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await trigger.scrollIntoViewIfNeeded();
}

test('0. a visitor with two reports and an access key', async ({ browser }) => {
  visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  const issues = await listedIssues(visitor.page, visitor.projectId);
  issue = issues[0];
  await mintTriageKey(visitor.page);
});

test('1. the token menu in the install table is never clipped or off screen at 1280 and in a short window, light and dark', async () => {
  const { page } = visitor;
  for (const [width, height, block] of [[1280, 800, 'center'], [1024, 420, 'center'], [1024, 520, 'end']] as const) {
    await page.setViewportSize({ width, height });
    await tokenMore(page);
    for (const scheme of SCHEMES) {
      await setScheme(page, scheme);
      const trigger = page.locator('.cxa-install-table .cxk-action > button').first();
      await trigger.scrollIntoViewIfNeeded();
      if (block === 'end') await lowerToBottom(page, trigger, 60);
      await trigger.click();
      const menu = page.getByRole('menu', { name: /^More for / });
      await expect(menu).toBeVisible();
      const geometry = await menuGeometry(menu);
      console.log(`token menu ${width}x${height} ${scheme}`, JSON.stringify(geometry));
      await shoot(page, `tokens-menu-${width}x${height}-${scheme}`);
      expectOnScreen(geometry);
      const wrap = await page.locator('.cxa-install-table .cxk-table-wrap').evaluate((node) => getComputedStyle(node).overflowX);
      expect(wrap).toBe('visible');
      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
      const closedWrap = await page.locator('.cxa-install-table .cxk-table-wrap').evaluate((node) => getComputedStyle(node).overflowX);
      expect(closedWrap).toBe('auto');
    }
  }
});

test('1b. a token menu in a table wider than its frame stays inside the window and keeps the table where it was scrolled, light and dark', async () => {
  const { page } = visitor;
  await page.setViewportSize({ width: WIDE_TABLE_WIDTH, height: 800 });
  await tokenMore(page);
  const wrap = page.locator('.cxa-install-table .cxk-table-wrap');
  await wrap.evaluate((node) => {
    node.style.maxWidth = '360px';
    node.querySelector<HTMLElement>('.cxk-table')!.style.minWidth = '1400px';
  });
  const spans = await wrap.evaluate((node) => ({ scroll: node.scrollWidth, client: node.clientWidth }));
  console.log(`token table ${WIDE_TABLE_WIDTH}`, JSON.stringify(spans));
  expect(spans.scroll).toBeGreaterThan(spans.client);
  for (const scheme of SCHEMES) {
    await setScheme(page, scheme);
    const trigger = page.locator('.cxa-install-table .cxk-action > button').first();
    const before = await wrap.evaluate((node) => {
      node.scrollLeft = node.scrollWidth;
      return node.scrollLeft;
    });
    expect(before).toBeGreaterThan(0);
    const anchor = await boxOf(trigger);
    expect(anchor.left + 240 + 8).toBeLessThanOrEqual(WIDE_TABLE_WIDTH);
    expect(anchor.left + 500).toBeGreaterThan(WIDE_TABLE_WIDTH);
    await trigger.click();
    const menu = page.getByRole('menu', { name: /^More for / });
    await expect(menu).toBeVisible();
    const geometry = await menuGeometry(menu);
    const during = await wrap.evaluate((node) => node.scrollLeft);
    console.log(`token menu wide ${WIDE_TABLE_WIDTH} ${scheme}`, JSON.stringify({ ...geometry, scrollBefore: before, scrollDuring: during, trigger: anchor }));
    await shoot(page, `tokens-menu-wide-${WIDE_TABLE_WIDTH}-${scheme}`);
    expectOnScreen(geometry);
    expect(geometry.left).toBeGreaterThanOrEqual(8);
    expect(geometry.right).toBeLessThanOrEqual(geometry.viewportWidth - 8);
    expect(during).toBe(before);
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
  }
});

test('2. on a phone the token menu is a sheet, light and dark, with no sideways scroll', async ({ browser }) => {
  const mobile = await openMobileSession(browser, visitor);
  const phone = mobile.page;
  try {
    await gotoConsole(phone, { view: 'settings', section: 'install', project: visitor.projectId });
    for (const scheme of SCHEMES) {
      await setScheme(phone, scheme);
      const trigger = phone.locator('.cxa-install-table .cxk-action > button').first();
      await trigger.scrollIntoViewIfNeeded();
      await trigger.tap();
      await expect(phone.locator('.cx-sheet-overlay')).toBeVisible();
      expect(await noHorizontalOverflow(phone)).toBe(true);
      await phone.waitForTimeout(600);
      await shoot(phone, `tokens-sheet-390-${scheme}`);
      await phone.keyboard.press('Escape');
      await expect(phone.locator('.cx-sheet-overlay')).toHaveCount(0);
    }
    await gotoConsole(phone, { view: 'settings', section: 'install', project: visitor.projectId });
    expect(await noHorizontalOverflow(phone)).toBe(true);
  } finally {
    await mobile.context.close();
  }
});

test('3. the access keys table reads well at 1280 and 390, light and dark', async ({ browser }) => {
  const { page } = visitor;
  await page.setViewportSize({ width: 1280, height: 800 });
  await gotoConsole(page, { view: 'settings', section: 'agent', project: visitor.projectId });
  await expect(page.locator('#cxu-agent-keys tbody tr')).toHaveCount(1, { timeout: CHROME_TIMEOUT_MS });
  for (const scheme of SCHEMES) {
    await setScheme(page, scheme);
    await page.locator('#cxu-agent-keys').scrollIntoViewIfNeeded();
    expect(await noHorizontalOverflow(page)).toBe(true);
    await shoot(page, `keys-1280-${scheme}`);
  }
  const mobile = await openMobileSession(browser, visitor);
  const phone = mobile.page;
  try {
    await gotoConsole(phone, { view: 'settings', section: 'agent', project: visitor.projectId });
    await expect(phone.locator('#cxu-agent-keys tbody tr')).toHaveCount(1, { timeout: CHROME_TIMEOUT_MS });
    for (const scheme of SCHEMES) {
      await setScheme(phone, scheme);
      await phone.locator('#cxu-agent-keys').scrollIntoViewIfNeeded();
      expect(await noHorizontalOverflow(phone)).toBe(true);
      await shoot(phone, `keys-390-${scheme}`);
    }
  } finally {
    await mobile.context.close();
  }
});

test('4. on a phone the issue more sheet ends the prompt style group with a divider, light and dark', async ({ browser }) => {
  const mobile = await openMobileSession(browser, visitor);
  const phone = mobile.page;
  try {
    await phone.route('**/api/issues/*/guidance*', async (route) => {
      if (route.request().method() !== 'GET') {
        await route.continue();
        return;
      }
      const response = await route.fetch();
      const body = (await response.json()) as Record<string, unknown>;
      await route.fulfill({ response, json: { ...body, roles: [{ slug: 'reviewer', label: 'reviewer' }, { slug: 'fixer', label: 'fixer' }] } });
    });
    await gotoConsole(phone, { view: 'inbox', project: visitor.projectId });
    await phone.locator('main#view').getByText(rowText(issue)).first().tap();
    const more = phone.locator('#cxs-more');
    await expect(more).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    for (const scheme of SCHEMES) {
      await setScheme(phone, scheme);
      await more.tap();
      const open = sheet(phone, 'more');
      await expect(open).toBeVisible();
      const kinds = await open.locator('.cxk-sheet-options > *').evaluateAll((nodes) =>
        nodes.map((node) => (node.classList.contains('cxk-sheet-group') ? 'group' : node.classList.contains('cxk-sheet-group-end') ? 'end' : 'row'))
      );
      console.log(`more sheet ${scheme}`, kinds.join(','));
      const groupAt = kinds.indexOf('group');
      expect(groupAt).toBeGreaterThanOrEqual(0);
      const endAt = kinds.indexOf('end');
      expect(endAt).toBeGreaterThan(groupAt + 1);
      expect(kinds[endAt - 1]).toBe('row');
      expect(kinds[endAt + 1]).toBe('row');
      const divider = open.locator('.cxk-sheet-group-end');
      const box = await boxOf(divider);
      expect(box.height).toBeGreaterThanOrEqual(1);
      expect(await noHorizontalOverflow(phone)).toBe(true);
      await phone.waitForTimeout(600);
      await shoot(phone, `more-sheet-390-${scheme}`);
      await phone.keyboard.press('Escape');
      await expect(open).toHaveCount(0);
    }
  } finally {
    await mobile.context.close();
  }
});

test('5. the open pane fits the viewport at 1024, 1100 and 1280', async () => {
  const { page } = visitor;
  for (const width of [1024, 1039, 1040, 1100, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await expect(rowLinks(page).first()).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await rowLinks(page).first().click();
    await expect(pane(page)).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cx-workspace')).toHaveAttribute('data-pane-open', 'true');
    await settled(pane(page));
    const box = await boxOf(pane(page));
    console.log(`pane ${width}`, JSON.stringify(box));
    expect(box.right).toBeLessThanOrEqual(width + 0.5);
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(await noHorizontalOverflow(page)).toBe(true);
    for (const scheme of SCHEMES) {
      await setScheme(page, scheme);
      if (width === 1024 || width === 1100) await shoot(page, `pane-${width}-${scheme}`);
    }
  }
});
