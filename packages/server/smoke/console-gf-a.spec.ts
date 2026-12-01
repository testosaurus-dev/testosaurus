import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { CHROME_TIMEOUT_MS, boxOf, fontsLoaded, gotoConsole, openMobileSession, registerBetaConsoleVisitor, registerFreeConsoleVisitor, seedReports, waitForInboxCount } from './console-helpers';
import type { ConsoleVisitor } from './console-helpers';
import { dismissToasts, documentFit, openRowLast, scrollToEnd, seedEvidenceReport, seedPlainReports, separatorSpacing, toastAvoidsFooter, waitForIssues } from './console-gf-helpers-a';
import { listedIssues, mintTriageKey, recordFix, rowText } from './console-issue-helpers';
import type { SeededIssue } from './console-issue-helpers';
import { pane } from './console-inbox-open-helpers';
import { shoot } from './console-lf-helpers';

test.describe.configure({ mode: 'serial', timeout: 170_000 });

const APP = 'Pocket Recipes';
const STATUS_ROUTE = '**/api/submissions/*/status';
const EVIDENCE_TEXT = 'Saving a recipe fails with a server error and the recipe is lost';
const EVIDENCE_TABS = [/^console/, /^screenshot/, /^replay/, /^context/];
const SETTINGS_SECTIONS = ['general', 'install', 'widget', 'ai', 'alerts', 'data', 'agent', 'integrations', 'team', 'billing', 'security'];

let visitor: ConsoleVisitor;
let issue: SeededIssue;

test.afterAll(async () => {
  await visitor?.context.close();
});

async function openPane(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height });
  await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
  await page.locator('main#view').getByText(rowText(issue)).first().click();
  await expect(pane(page)).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await expect(page.locator('#cxs-more')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
}

function toastWith(page: Page, text: RegExp): Locator {
  return page.locator('#cx-toasts .toast').filter({ hasText: text });
}

async function failStatusChanges(page: Page): Promise<void> {
  await page.route(STATUS_ROUTE, (route) => route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'Issue changed. Refresh and retry.' }) }));
}

test('0. a visitor with two reports', async ({ browser }) => {
  visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  issue = (await listedIssues(visitor.page, visitor.projectId))[0];
});

test('1. A-02: with the pane open an undo toast and an error toast never cover the footer actions', async () => {
  const { page } = visitor;
  await openPane(page, 1280, 800);
  const footer = page.locator('.cx-pane-footer');
  await page.keyboard.press('r');
  await expect(toastWith(page, /resolved ISS-/)).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await toastAvoidsFooter(page, footer);
  await shoot(page, 'gf-a02-pane-undo');
  await page.keyboard.press('u');
  await expect(toastWith(page, /reopened ISS-/)).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await dismissToasts(page);
  await expect(page.locator('#cx-toasts .toast')).toHaveCount(0);

  await failStatusChanges(page);
  await page.keyboard.press('r');
  await expect(toastWith(page, /changed since you opened it/)).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await toastAvoidsFooter(page, footer);
  await shoot(page, 'gf-a02-pane-error');
  await dismissToasts(page);
  await page.unroute(STATUS_ROUTE);
});

test('2. A-02: on the full issue page the error toast does not cover the footer actions either', async () => {
  const { page } = visitor;
  await page.setViewportSize({ width: 1100, height: 800 });
  await gotoConsole(page, { view: 'inbox', project: visitor.projectId, id: issue.reportId });
  const footer = page.locator('.cxs-footer');
  await expect(footer.locator('button').first()).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await expect(pane(page)).toBeHidden();
  await failStatusChanges(page);
  await page.keyboard.press('r');
  await expect(toastWith(page, /changed since you opened it/)).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await toastAvoidsFooter(page, footer);
  await shoot(page, 'gf-a02-page-error');
  await page.unroute(STATUS_ROUTE);
});

test('3. A-03: the row folds at 1280 with the pane open, and nothing changes with the pane closed or at 1440', async () => {
  const { page } = visitor;
  await page.setViewportSize({ width: 1280, height: 800 });
  await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
  const region = page.locator('.cxi-region');
  const row = page.locator('.cxi-row').first();
  await expect(row).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await expect(region).not.toHaveAttribute('data-fold', /.*/);
  const closedHeight = (await boxOf(row)).height;
  await row.locator('a.cxi-link').click();
  await expect(pane(page)).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await expect(region).toHaveAttribute('data-fold', '');
  const foldedHeight = (await boxOf(row)).height;
  console.log('A-03 row heights', closedHeight, foldedHeight);
  expect(foldedHeight).toBeLessThanOrEqual(closedHeight + 24);
  expect(foldedHeight).toBeLessThanOrEqual(90);
  await shoot(page, 'gf-a03-1280-pane');
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(region).not.toHaveAttribute('data-fold', /.*/);
  await shoot(page, 'gf-a03-1440-pane');
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(region).toHaveAttribute('data-fold', '');
  await page.keyboard.press('Escape');
  await expect(pane(page)).toBeHidden();
  await expect(region).not.toHaveAttribute('data-fold', /.*/);
});

test('4. A-10 / C16: the document is never taller than the shell, with the pane open and on every settings page scrolled to the end', async () => {
  const { page } = visitor;
  await openPane(page, 1280, 800);
  await expect(page.locator('footer.status-bar')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  const open = await documentFit(page);
  expect(open.scrollHeight, 'inbox with the pane open').toBe(open.innerHeight);
  await page.keyboard.press('Escape');
  await expect(pane(page)).toBeHidden();
  await seedEvidenceReport(visitor.context.browser()!, page, visitor.token, EVIDENCE_TEXT, 7);
  await waitForIssues(page, visitor.projectId, 3);
  for (const [width, height] of [[1280, 800], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await page.locator('main#view').getByText(EVIDENCE_TEXT.slice(0, 40)).first().click();
    await expect(pane(page)).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    const evidence = page.locator('section.cxe-evidence');
    await expect(evidence).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    for (const tab of EVIDENCE_TABS) {
      await evidence.getByRole('tab', { name: tab }).click();
      await expect(evidence.getByRole('tab', { name: tab })).toHaveAttribute('aria-selected', 'true');
      await page.waitForTimeout(400);
      const fit = await documentFit(page);
      expect(fit.scrollHeight, `${tab} ${width}x${height} document height`).toBe(fit.innerHeight);
      expect(fit.scrollY, `${tab} ${width}x${height} document scroll`).toBe(0);
      expect(Math.abs(fit.statusBottom - fit.innerHeight), `${tab} ${width}x${height} status bar flush with the bottom`).toBeLessThan(0.5);
    }
    await pane(page).locator('.cx-pane-scroll').evaluate((node) => node.scrollTo(0, node.scrollHeight));
    const reports = await documentFit(page);
    expect(reports.scrollHeight, `reports list ${width}x${height} document height`).toBe(reports.innerHeight);
    expect(reports.scrollY, `reports list ${width}x${height} document scroll`).toBe(0);
    await shoot(page, `gf-a10-evidence-${width}`);
    await page.keyboard.press('Escape');
    await expect(pane(page)).toBeHidden();
  }
  for (const [width, height] of [[1280, 800], [720, 450]] as const) {
    await page.setViewportSize({ width, height });
    for (const section of SETTINGS_SECTIONS) {
      await gotoConsole(page, { view: 'settings', section, project: visitor.projectId });
      await expect(page.locator('main#view [aria-busy="true"]')).toHaveCount(0, { timeout: CHROME_TIMEOUT_MS });
      await expect(page.locator('footer.status-bar')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
      await scrollToEnd(page);
      const fit = await documentFit(page);
      expect(fit.scrollHeight, `${section} ${width}x${height} document height`).toBeLessThanOrEqual(Math.ceil(fit.shellHeight));
      expect(Math.abs(fit.statusBottom - fit.innerHeight), `${section} ${width}x${height} status bar flush with the bottom`).toBeLessThan(0.5);
    }
  }
});

test('5. C2: at 720x450 the settings sub-nav scrolls on its own and the current item is in view', async () => {
  const { page } = visitor;
  for (const section of ['billing', 'security', 'general']) {
    await page.setViewportSize({ width: 720, height: 450 });
    await gotoConsole(page, { view: 'settings', section, project: visitor.projectId });
    const nav = page.locator('nav.cx-subnav');
    await expect(nav).toBeVisible();
    await fontsLoaded(page);
    const sizes = await nav.evaluate((node) => ({ client: node.clientHeight, scroll: node.scrollHeight }));
    expect(sizes.scroll, 'the nav is taller than the space between the bars').toBeGreaterThan(sizes.client);
    const current = page.locator('nav.cx-subnav a[aria-current="page"]');
    await expect(current).toHaveAttribute('data-section', section);
    const box = await boxOf(current);
    const bounds = await boxOf(nav);
    expect(box.top, `${section} current item top`).toBeGreaterThanOrEqual(bounds.top - 0.5);
    expect(box.bottom, `${section} current item bottom`).toBeLessThanOrEqual(bounds.bottom + 0.5);
    expect(bounds.bottom).toBeLessThanOrEqual(450 - 28 + 0.5);
    await shoot(page, `gf-c2-${section}`);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await gotoConsole(page, { view: 'settings', section: 'billing', project: visitor.projectId });
  const roomy = await page.locator('nav.cx-subnav').evaluate((node) => ({ client: node.clientHeight, scroll: node.scrollHeight }));
  expect(roomy.scroll).toBeLessThanOrEqual(roomy.client);
});

test('6. A-15: the ? sheet lists u undo and gives the three columns equal room', async () => {
  const { page } = visitor;
  await page.setViewportSize({ width: 1280, height: 800 });
  await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
  await expect(page.locator('.cxi-row').first()).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await page.keyboard.press('Shift+?');
  const sheet = page.locator('#shortcut-sheet');
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('tbody tr', { hasText: /^u\s*undo$/ })).toHaveCount(1);
  await shoot(page, 'gf-a15-keys-sheet');
  const tables = sheet.locator('table.cx-keys-table');
  await expect(tables).toHaveCount(3);
  const widths = (await Promise.all([0, 1, 2].map((index) => boxOf(tables.nth(index))))).map((box) => box.width);
  console.log('A-15 widths', widths.join(','));
  expect(Math.max(...widths) / Math.min(...widths)).toBeLessThan(1.1);
  const wrapped = await tables.nth(1).locator('tbody td').evaluateAll((cells) => cells.filter((cell) => cell.getBoundingClientRect().height > 36).map((cell) => cell.textContent ?? ''));
  console.log('A-15 wrapped in the inbox column', JSON.stringify(wrapped));
  expect(wrapped.length).toBeLessThanOrEqual(2);
  await page.keyboard.press('Escape');
});

test('6b. A-02: after esc closes the pane the toasts come back down to the status bar', async () => {
  const { page } = visitor;
  await openPane(page, 1280, 800);
  await page.keyboard.press('r');
  await expect(toastWith(page, /resolved ISS-/)).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await page.keyboard.press('Escape');
  await expect(pane(page)).toBeHidden();
  await page.keyboard.press('u');
  await expect(toastWith(page, /reopened ISS-/)).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  const toast = await boxOf(toastWith(page, /reopened ISS-/).first());
  const status = await boxOf(page.locator('footer.status-bar'));
  console.log('A-02 gap above the status bar after esc', status.top - toast.bottom);
  expect(status.top - toast.bottom).toBeLessThan(30);
  await dismissToasts(page);
});

test('7. C1: resolving on the phone from the more sheet shows the resolved state behind the toast', async ({ browser }) => {
  const mobile = await openMobileSession(browser, visitor);
  const phone = mobile.page;
  try {
    await gotoConsole(phone, { view: 'inbox', project: visitor.projectId });
    await phone.locator('main#view').getByText(rowText(issue)).first().tap();
    await expect(phone.locator('#cxs-more')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await phone.locator('#cxs-more').tap();
    await phone.getByRole('dialog', { name: 'more', exact: true }).locator('.cxk-sheet-option', { hasText: /^resolve/ }).tap();
    await expect(phone.locator('#cx-toasts .toast')).toContainText(/resolved ISS-/, { timeout: CHROME_TIMEOUT_MS });
    await expect(phone.locator('.cxs-content').getByRole('button', { name: /reopen/ })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(phone.locator('.cxs-block-line .cxs-state-line')).toHaveText('✓ resolved');
    await expect(phone.locator('.cxs-meta')).not.toContainText('resolved');
    await shoot(phone, 'gf-c1-phone-resolved');
  } finally {
    await mobile.context.close();
  }
});

test('8. A-01: the first report arriving live updates the inbox tab and the plan usage', async ({ browser }) => {
  const fresh = await registerFreeConsoleVisitor(browser, 'Pocket Recipes', { reports: 0 });
  try {
    await gotoConsole(fresh.page, { view: 'inbox', project: fresh.projectId });
    await expect(fresh.page.locator('.cx-views a.ui-tab', { hasText: 'inbox' })).toHaveAttribute('aria-label', 'inbox, 0 open', { timeout: CHROME_TIMEOUT_MS });
    await expect(fresh.page.locator('.cxi-empty')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(fresh.page.locator('.cxi-region')).not.toHaveAttribute('aria-busy', 'true');
    await seedReports(fresh.page, fresh.token, ['Saving a recipe fails with a server error and the recipe is lost']);
    await expect(fresh.page.locator('.cxm-moment, .moment-card').first()).toBeVisible({ timeout: 60_000 });
    await waitForInboxCount(fresh.page, 1);
    await expect(fresh.page.locator('footer.status-bar')).toContainText('1/3', { timeout: CHROME_TIMEOUT_MS });
    await shoot(fresh.page, 'gf-a01-first-report');
  } finally {
    await fresh.context.close();
  }
});

test('9. A-11: opening the last row of a list taller than the viewport brings the whole row into view above the status bar', async ({ browser }) => {
  const long = await registerBetaConsoleVisitor(browser, APP);
  try {
    const { page } = long;
    await seedPlainReports(page, long.token, ['Shopping list is empty after a reload', 'Sign-in code email for sync never arrives', 'Mobile menu button covers the search field', 'Add a dark mode for evening cooking', 'Export button does not say what it exports or in which format', 'The cups to grams converter rounds to zero', 'There is no visible way to delete a recipe', 'Search ignores accents in recipe titles'], 20);
    await waitForIssues(page, long.projectId, 8);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoConsole(page, { view: 'inbox', project: long.projectId });
    await expect(page.locator('.cxi-row')).toHaveCount(8, { timeout: CHROME_TIMEOUT_MS });
    expect(await page.evaluate(() => document.documentElement.scrollHeight), 'the closed list is taller than the viewport').toBeGreaterThan(800);
    const fullyClear = async (rowIndex: number, label: string): Promise<void> => {
      const row = page.locator('.cxi-row').nth(rowIndex);
      await expect
        .poll(async () => {
          const box = await boxOf(row);
          const status = await boxOf(page.locator('footer.status-bar'));
          const top = await boxOf(page.locator('header.cx-topbar'));
          return box.top >= top.bottom - 0.5 && box.bottom <= status.top + 0.5;
        }, { timeout: CHROME_TIMEOUT_MS, message: `${label}: the open row lies between the top bar and the status bar` })
        .toBe(true);
    };
    await page.locator('.cxi-row').nth(6).locator('a.cxi-link').click();
    await expect(pane(page)).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxi-region')).toHaveAttribute('data-fold', '');
    await expect(page.locator('.cxi-row').nth(6).locator('a.cxi-link')).toHaveAttribute('aria-current', 'true');
    await fullyClear(6, 'row 7 after the click');
    await shoot(page, 'gf-a11-row-7');
    await page.keyboard.press('j');
    await expect(page.locator('.cxi-row').nth(7).locator('a.cxi-link')).toHaveAttribute('aria-current', 'true', { timeout: CHROME_TIMEOUT_MS });
    await fullyClear(7, 'row 8 after j');
    await shoot(page, 'gf-a11-row-8');
    for (let step = 0; step < 7; step += 1) await page.keyboard.press('k');
    await expect(page.locator('.cxi-row').nth(0).locator('a.cxi-link')).toHaveAttribute('aria-current', 'true', { timeout: CHROME_TIMEOUT_MS });
    await fullyClear(0, 'row 1 after k');
    await page.keyboard.press('Escape');
    await expect(pane(page)).toBeHidden({ timeout: CHROME_TIMEOUT_MS });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('.cxi-row').nth(7).locator('a.cxi-link').click();
    await expect(pane(page)).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxi-region')).not.toHaveAttribute('data-fold', '');
    await expect(page.locator('.cxi-row').nth(7).locator('a.cxi-link')).toHaveAttribute('aria-current', 'true');
    await fullyClear(7, 'row 8 after the click at 1440 without a fold');
    await shoot(page, 'gf-a11-row-8-1440');
  } finally {
    await long.context.close();
  }
});

test('10. C10 follow-up and the folded row: dots keep a full space each side, never start a line, and the fix line has its own line', async ({ browser }) => {
  const rows = await registerFreeConsoleVisitor(browser, APP);
  try {
    const { page } = rows;
    await seedPlainReports(page, rows.token, ['Shopping list is empty after a reload', 'Sign-in code email for sync never arrives', 'Mobile menu button covers the search field'], 40, (offset) => (offset === 1 ? `/${'a-long-recipe-name-'.repeat(5)}` : '/checkout'));
    await waitForIssues(page, rows.projectId, 3);
    const issues = await listedIssues(page, rows.projectId);
    const key = await mintTriageKey(page);
    const proposed = issues.find((candidate) => candidate.rawText.startsWith('Shopping list'))!;
    await recordFix(page, key, proposed.issueId, { failing: false });
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoConsole(page, { view: 'inbox', project: rows.projectId });
    await expect(page.locator('.cxi-row')).toHaveCount(3, { timeout: CHROME_TIMEOUT_MS });
    await page.locator('.cxi-row', { hasText: 'Shopping list' }).locator('a.cxi-link').click();
    await expect(pane(page)).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxi-region')).toHaveAttribute('data-fold', '');
    const shopping = page.locator('.cxi-row', { hasText: 'Shopping list' });
    await expect(shopping.locator('.agent-name')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    const spacing = await separatorSpacing(shopping);
    console.log('C10 spacing', JSON.stringify(spacing));
    expect(spacing.pathToAgo, 'path and time are on one line').not.toBeNull();
    expect(spacing.pathToAgo!, 'a full space each side of the dot before the time').toBeGreaterThanOrEqual(spacing.chPx * 2.9);
    await shoot(page, 'gf-c10-separators');

    const wrapping = page.locator('.cxi-row', { hasText: 'Sign-in code' });
    const wrapped = await separatorSpacing(wrapping);
    console.log('C10 wrapped', JSON.stringify(wrapped));
    expect(wrapped.agoWrapped, 'the long path pushes the time to the next line').toBe(true);
    expect(wrapped.agoAtLineStart, 'the wrapped time starts at the line start, where the dot is clipped').toBe(true);
    expect(wrapped.metaClip).toBe('clip');

    const noFix = page.locator('.cxi-row', { hasText: 'Mobile menu' });
    const agentCell = noFix.locator('.cxi-meta > .cxi-agent');
    await expect(agentCell).toContainText('no fix yet');
    const cell = await boxOf(agentCell);
    const meta = await boxOf(noFix.locator('.cxi-meta'));
    const ago = await boxOf(noFix.locator('.cxi-ago'));
    expect(cell.top, 'no fix yet has its own line below the time').toBeGreaterThanOrEqual(ago.bottom - 0.5);
    expect(Math.abs(cell.left - meta.left)).toBeLessThan(0.5);
    await shoot(page, 'gf-c10-no-fix-line');
  } finally {
    await rows.context.close();
  }
});
