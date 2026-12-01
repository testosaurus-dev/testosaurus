import { expect, test } from '@playwright/test';
import { CHROME_TIMEOUT_MS, boxOf, computed, gotoConsole, noHorizontalOverflow, openMobileSession, registerBetaConsoleVisitor } from './console-helpers';
import type { ConsoleVisitor } from './console-helpers';
import { groupingSheet, issuesOf, mergeInto, openGroupingFromMenu, waitForIssues } from './console-merge-split-helpers';
import type { ListedIssue } from './console-merge-split-helpers';

test.describe.configure({ mode: 'serial', timeout: 175_000 });

const APP = 'Pocket Recipes';
const TOUCH = 44;
const TIME_24H = /received [A-Z][a-z]{2} \d{1,2}, \d{2}:\d{2}/;

let visitor: ConsoleVisitor;
let first: ListedIssue;
let second: ListedIssue;

test('1. a beta visitor with two issues merges one into the other from the native sheet: 24-hour times and the manual merge as the reason of the merged report only', async ({ browser }) => {
  visitor = await registerBetaConsoleVisitor(browser, APP, { reports: 2 });
  const { page } = visitor;
  const issues = await waitForIssues(page, visitor.projectId, 2);
  const ordered = [...issues].sort((a, b) => a.title.localeCompare(b.title));
  first = ordered[0];
  second = ordered[1];
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoConsole(page, { view: 'inbox', project: visitor.projectId, id: first.reportId });

  const dialog = await (async () => {
    const opened = await openGroupingFromMenu(page);
    await expect(opened.locator('.ui-eyebrow').first()).toHaveText('issue grouping');
    await expect(page.getByRole('heading', { name: 'merge or split', exact: true })).toBeVisible();
    await expect(opened.locator('.cxe-grouping-heading')).toHaveText('1 report · one issue');
    await expect(opened.locator('.cxe-grouping-report')).toHaveCount(0);
    return opened;
  })();
  await mergeInto(dialog, 'report 2');
  await expect(groupingSheet(page)).toHaveCount(0, { timeout: CHROME_TIMEOUT_MS });
  await expect.poll(async () => (await issuesOf(page, visitor.projectId)).length, { timeout: CHROME_TIMEOUT_MS }).toBe(1);

  const merged = (await issuesOf(page, visitor.projectId))[0];
  await gotoConsole(page, { view: 'inbox', project: visitor.projectId, id: merged.reportId });
  const again = await openGroupingFromMenu(page);
  await expect(again.locator('.cxe-grouping-heading')).toHaveText('2 reports · one issue');
  const rows = again.locator('.cxe-grouping-report');
  await expect(rows).toHaveCount(2);
  for (let index = 0; index < 2; index += 1) {
    const meta = await rows.nth(index).locator('.cxe-report-meta').first().innerText();
    expect(meta).toMatch(TIME_24H);
    expect(meta).not.toMatch(/\b[AP]M\b/);
  }
  const leader = rows.filter({ hasText: 'viewing this report' });
  await expect(leader).toHaveCount(1);
  await expect(again.locator('.cxe-grouping-reason')).toHaveCount(1);
  await expect(again.locator('.cxe-grouping-reason')).toHaveText('Grouped because: Manually merged');
  await expect(leader.locator('.cxe-grouping-reason')).toHaveCount(0);
  await expect(again.getByRole('button', { name: 'move selected to a new issue' })).toBeDisabled();
  expect(await noHorizontalOverflow(page)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(groupingSheet(page)).toHaveCount(0);
});

test('2. it splits the merged report into a new issue, which opens as a one-report issue, and merges it back', async () => {
  const { page } = visitor;
  const [merged] = await issuesOf(page, visitor.projectId);
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoConsole(page, { view: 'inbox', project: visitor.projectId, id: merged.reportId });
  const dialog = await openGroupingFromMenu(page);
  const moved = dialog.locator('.cxe-grouping-report').filter({ hasNotText: 'viewing this report' });
  await expect(moved).toHaveCount(1);
  const movedId = await moved.getAttribute('data-report');
  expect(movedId).toBeTruthy();
  await moved.locator('input[type="checkbox"]').check();
  await expect(dialog.locator('.cxe-grouping-selection')).toHaveText('1 selected');
  await dialog.getByRole('button', { name: 'move selected to a new issue' }).click();
  await expect(groupingSheet(page)).toHaveCount(0, { timeout: CHROME_TIMEOUT_MS });
  await expect.poll(async () => (await issuesOf(page, visitor.projectId)).length, { timeout: CHROME_TIMEOUT_MS }).toBe(2);
  await expect(page).toHaveURL(new RegExp(`id=${movedId}`), { timeout: CHROME_TIMEOUT_MS });

  const fresh = await openGroupingFromMenu(page);
  await expect(fresh.locator('.cxe-grouping-heading')).toHaveText('1 report · one issue');
  await expect(fresh.locator('.cxe-grouping-reason')).toHaveCount(0);
  await expect(fresh.locator('.cxe-grouping-report')).toHaveCount(0);

  await mergeInto(fresh, 'report');
  await expect(groupingSheet(page)).toHaveCount(0, { timeout: CHROME_TIMEOUT_MS });
  await expect.poll(async () => (await issuesOf(page, visitor.projectId)).length, { timeout: CHROME_TIMEOUT_MS }).toBe(1);
  expect((await issuesOf(page, visitor.projectId))[0].reportCount).toBe(2);
  expect(second.issueId).not.toBe(first.issueId);
});

test('3. the sheet reads in both themes and keeps its width at 1440 and at 200% zoom', async () => {
  const { page } = visitor;
  const [merged] = await issuesOf(page, visitor.projectId);
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoConsole(page, { view: 'inbox', project: visitor.projectId, id: merged.reportId });
  const dialog = await openGroupingFromMenu(page);
  const panel = dialog.locator('.cx-sheet');
  const lightSurface = await (async () => {
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(page.locator('#root')).toHaveAttribute('data-theme', 'light');
    return computed(panel, 'background-color');
  })();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('#root')).toHaveAttribute('data-theme', 'dark');
  const darkSurface = await computed(panel, 'background-color');
  expect(darkSurface).not.toBe(lightSurface);
  expect(await computed(dialog.locator('.cxe-grouping-heading'), 'color')).not.toBe(await computed(panel, 'background-color'));
  expect(await panel.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  await page.setViewportSize({ width: 720, height: 450 });
  await expect(dialog.getByRole('button', { name: 'close', exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'move selected to a new issue' })).toBeVisible();
  await dialog.locator('.cx-sheet-body').evaluate((node) => node.scrollTo(0, node.scrollHeight));
  await expect(dialog.locator('.cxe-grouping-merge > summary')).toBeVisible();
  expect(await panel.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  await page.keyboard.press('Escape');
});

test('4. on a phone the sheet is a bottom sheet with touch targets and no horizontal overflow', async ({ browser }) => {
  const { page } = visitor;
  const [merged] = await issuesOf(page, visitor.projectId);
  const mobile = await openMobileSession(browser, visitor);
  const phone = mobile.page;
  try {
    await gotoConsole(phone, { view: 'inbox', project: visitor.projectId, id: merged.reportId });
    await expect(phone.locator('#cxs-more')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await phone.locator('#cxs-more').tap();
    await phone.getByRole('button', { name: 'merge or split…' }).tap();
    const dialog = groupingSheet(phone);
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.cxe-grouping-heading')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(dialog).toHaveAttribute('data-variant', 'bottom');
    expect(await noHorizontalOverflow(phone)).toBe(true);
    const panel = dialog.locator('.cx-sheet');
    expect(await panel.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    expect(await dialog.locator('.cx-sheet-body').evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    for (const target of [dialog.locator('.cxe-grouping-select').first(), dialog.getByRole('button', { name: 'move selected to a new issue' }), dialog.getByRole('button', { name: 'close', exact: true }), dialog.locator('.cx-sheet-close')]) {
      const box = await boxOf(target);
      expect(box.height).toBeGreaterThanOrEqual(TOUCH - 1);
    }
    expect((await boxOf(dialog.locator('.cxe-grouping-select').first())).width).toBeGreaterThanOrEqual(TOUCH - 1);
    const fieldSize = await dialog.locator('.cxe-grouping-merge > summary').tap().then(() => dialog.getByLabel('search issues in this app').evaluate((node) => getComputedStyle(node).fontSize));
    expect(fieldSize).toBe('16px');
    expect(await noHorizontalOverflow(phone)).toBe(true);
  } finally {
    await mobile.context.close();
  }
  await visitor.context.close();
});
