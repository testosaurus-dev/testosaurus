import { test, expect } from '@playwright/test';
import {
  CHROME_TIMEOUT_MS,
  boxOf,
  computed,
  gotoConsole,
  noHorizontalOverflow,
  openMobileSession,
  registerFreeConsoleVisitor,
  reloadConsole,
  sheet
} from './console-helpers';
import type { ConsoleVisitor } from './console-helpers';
import { PULL_REQUEST, latestFixState, listedIssues, mintTriageKey, recordFix, reportStatus, rowText } from './console-issue-helpers';
import type { SeededIssue } from './console-issue-helpers';

test.describe.configure({ mode: 'serial', timeout: 170_000 });

const APP = 'Pocket Recipes';
const TOUCH = 44;
const PHONE_HEADER = 52;
const SIGNAL_DARK = 'rgb(47, 191, 104)';
const SIGNAL_TEXT_LIGHT = 'rgb(19, 122, 69)';

let agentVisitor: ConsoleVisitor;
let agentIssue: SeededIssue;
let triageKey: string;

test('1. the agent loop in the pane: a fix with a failing check, review link, s ships it, r resolves with an undo, u reopens with the new revision', async ({ browser }) => {
  agentVisitor = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  const { page } = agentVisitor;
  const issues = await listedIssues(page, agentVisitor.projectId);
  expect(issues.length).toBeGreaterThan(0);
  agentIssue = issues[0];
  triageKey = await mintTriageKey(page);
  await recordFix(page, triageKey, agentIssue.issueId, { failing: true });

  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoConsole(page, { view: 'inbox', project: agentVisitor.projectId });
  await page.locator('main#view').getByText(rowText(agentIssue)).first().click();

  const pane = page.locator('aside.cx-pane');
  await expect(pane).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  const card = pane.locator('.loop-card');
  await expect(card).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await expect(card).toContainText('✗ 1 of 2 checks failed');
  await expect(card.locator('.loop-eyebrow')).toHaveText('agent loop');
  const gap = (await boxOf(pane.locator('.cxs-meta'))).top - (await boxOf(pane.locator('.cx-pane-heading'))).bottom;
  expect(gap).toBeGreaterThanOrEqual(11);
  expect(gap).toBeLessThanOrEqual(13);
  await expect(card.locator('.cxs-pr')).toHaveText('example-org/pocket-recipes#14');
  expect(await computed(card.locator('.cxs-pr'), 'white-space')).toBe('nowrap');
  await card.evaluate((node) => { (node as HTMLElement).style.width = '340px'; });
  expect(await computed(card.locator('.cxs-pr'), 'white-space')).toBe('normal');
  await card.evaluate((node) => { (node as HTMLElement).style.width = ''; });
  expect(await computed(card.locator('.cxs-pr'), 'white-space')).toBe('nowrap');
  const review = pane.locator('.ui-btn-primary');
  await expect(review).toHaveCount(1);
  await expect(review).toContainText('review pull request');
  await expect(review).toHaveAttribute('href', PULL_REQUEST);
  await expect(review).toHaveAttribute('target', '_blank');
  await expect(card.locator('[data-action="ship"]')).toBeVisible();
  await expect(card.locator('[data-action="ship"]')).toContainText('mark fix shipped');

  await page.keyboard.press('s');
  await expect.poll(() => latestFixState(page, agentIssue.issueId), { timeout: CHROME_TIMEOUT_MS }).toBe('shipped');
  const shipped = pane.locator('.loop-card[data-state="D"]');
  await expect(shipped).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await expect(shipped.locator('.loop-line').first()).toContainText('fix shipped');
  await expect(pane.locator('.ui-btn-primary')).toHaveCount(1);
  await expect(pane.locator('.ui-btn-primary')).toContainText('resolve');

  await page.keyboard.press('r');
  const toast = page.locator('#cx-toasts .toast');
  await expect(toast).toContainText(/resolved ISS-/, { timeout: CHROME_TIMEOUT_MS });
  await expect(toast.getByRole('button', { name: /undo/ })).toBeVisible();
  await expect.poll(() => reportStatus(page, agentIssue.reportId), { timeout: CHROME_TIMEOUT_MS }).toBe('resolved');
  await expect(pane.locator('[data-section="action"]')).toHaveAttribute('data-state', 'E', { timeout: CHROME_TIMEOUT_MS });
  await expect(pane.locator('[data-section="action"] .cxs-state-line')).toHaveText('✓ resolved');
  await expect(pane.locator('[data-section="action"] [data-action="reopen"]')).toBeVisible();
  await expect(pane.locator('.cxs-meta')).not.toContainText('resolved');
  await expect(pane.locator('.cxs-meta .cxs-status')).toHaveCount(0);

  await page.keyboard.press('u');
  await expect.poll(() => reportStatus(page, agentIssue.reportId), { timeout: CHROME_TIMEOUT_MS }).toBe('new');
  await expect(toast).toContainText(/reopened ISS-/, { timeout: CHROME_TIMEOUT_MS });
  await reloadConsole(page);
  await expect.poll(() => reportStatus(page, agentIssue.reportId), { timeout: CHROME_TIMEOUT_MS }).toBe('new');
  await expect(page.locator('.cxs-meta')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await expect(page.locator('.cxs-meta')).not.toContainText('resolved');
});

test('2. an issue without an access key shows state A and the connect primary lands on the agent access settings', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, 'Plain Recipes', { reports: 1 });
  const { page } = visitor;
  const issues = await listedIssues(page, visitor.projectId);
  expect(issues.length).toBeGreaterThan(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
  await page.locator('main#view').getByText(rowText(issues[0])).first().click();

  const pane = page.locator('aside.cx-pane');
  await expect(pane).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  const block = pane.locator('[data-section="action"]');
  await expect(block).toHaveAttribute('data-state', 'A', { timeout: CHROME_TIMEOUT_MS });
  await expect(block).toContainText('Connect once and Claude Code can read this issue, its screenshots and console, then record its fix here.');
  const connect = pane.locator('.ui-btn-primary');
  await expect(connect).toHaveCount(1);
  await expect(connect).toContainText('connect claude code to fix this');
  await connect.click();
  await expect(page).toHaveURL(/view=settings/, { timeout: CHROME_TIMEOUT_MS });
  await expect(page).toHaveURL(/section=agent/);
  await visitor.context.close();
});

test('3. the phone view has the 52px header with the back button and the pager, one primary and the three-dot sheet, and no top bar or tab bar', async ({ browser }) => {
  const { page } = agentVisitor;
  await recordFix(page, triageKey, agentIssue.issueId, { failing: false });
  const mobile = await openMobileSession(browser, agentVisitor);
  const phone = mobile.page;
  await gotoConsole(phone, { view: 'inbox', project: agentVisitor.projectId });
  await phone.locator('main#view').getByText(rowText(agentIssue)).first().tap();

  const bar = phone.locator('.cxs-bar[data-variant="phone"]');
  await expect(bar).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  expect((await boxOf(bar)).height).toBeGreaterThanOrEqual(PHONE_HEADER - 1);
  expect((await boxOf(bar)).height).toBeLessThanOrEqual(PHONE_HEADER + 1);
  const back = bar.locator('.cxs-back');
  await expect(back).toContainText('inbox');
  const backBox = await boxOf(back);
  expect(backBox.width).toBeGreaterThanOrEqual(TOUCH);
  expect(backBox.height).toBeGreaterThanOrEqual(TOUCH);
  const pager = bar.locator('.cxs-pager button');
  await expect(pager).toHaveCount(2);
  for (let index = 0; index < 2; index += 1) {
    const box = await boxOf(pager.nth(index));
    expect(box.width).toBeGreaterThanOrEqual(TOUCH);
    expect(box.height).toBeGreaterThanOrEqual(TOUCH);
  }
  await expect(phone.locator('.cx-topbar')).toBeHidden();
  await expect(phone.locator('.cx-tabbar')).toBeHidden();

  const footerButtons = phone.locator('.cxs-footer .ui-btn');
  await expect(footerButtons).toHaveCount(2, { timeout: CHROME_TIMEOUT_MS });
  await expect(phone.locator('.cxs-footer .ui-btn-primary')).toHaveCount(1);
  await expect(phone.locator('.ui-btn-primary')).toHaveCount(1);
  expect((await boxOf(phone.locator('.cxs-footer .ui-btn-primary'))).height).toBeGreaterThanOrEqual(TOUCH);
  expect((await boxOf(phone.locator('#cxs-more'))).width).toBeGreaterThanOrEqual(TOUCH);
  expect(await noHorizontalOverflow(phone)).toBe(true);

  await phone.locator('#cxs-more').tap();
  const more = sheet(phone, 'more');
  await expect(more).toBeVisible();
  const rows = more.locator('.cxk-sheet-option');
  await expect(rows.nth(0)).toContainText('mark fix shipped');
  await expect(rows.nth(1)).toContainText('copy fix prompt');
  await expect(rows.nth(2)).toContainText('resolve');
  expect(await noHorizontalOverflow(phone)).toBe(true);
  await phone.keyboard.press('Escape');
  await expect(more).toHaveCount(0);
  await mobile.context.close();
});

test('4. light and dark: the meta line has no critical chip without analysis, and the agent-loop card takes its colours from the theme tokens', async () => {
  const { page } = agentVisitor;
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoConsole(page, { view: 'inbox', id: agentIssue.reportId, project: agentVisitor.projectId });
  const view = page.locator('.cxs-page[data-layout="page"]');
  await expect(view).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await expect(page.locator('.cxs-meta')).toBeVisible();
  await expect(page.locator('.cxs-meta .cxs-chip')).toHaveCount(0);
  await expect(page.locator('.cxs-summary .ui-notice')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  expect((await boxOf(page.locator('.cxs-col-side'))).width).toBeCloseTo(560, 0);
  await expect(view.locator('.ui-btn-primary')).toHaveCount(1);

  const card = page.locator('.loop-card');
  await expect(card).toBeVisible();
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('#root')).toHaveAttribute('data-theme', 'light');
  expect(await computed(card.locator('.fix-word'), 'color')).toBe(SIGNAL_TEXT_LIGHT);
  expect(await computed(card, 'border-left-color')).toBe(SIGNAL_DARK);
  expect(await computed(card, 'border-left-width')).toBe('2px');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('#root')).toHaveAttribute('data-theme', 'dark');
  expect(await computed(card.locator('.fix-word'), 'color')).toBe(SIGNAL_DARK);
  expect(await computed(card, 'border-left-color')).toBe(SIGNAL_DARK);
  await expect(page.locator('.cxs-meta .cxs-chip')).toHaveCount(0);
  expect(await noHorizontalOverflow(page)).toBe(true);
});
