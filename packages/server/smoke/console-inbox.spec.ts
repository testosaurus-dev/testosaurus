import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { CHROME_TIMEOUT_MS, boxOf, computed, gotoConsole, historyLength, noHorizontalOverflow, openMobileSession, reloadConsole } from './console-helpers';
import type { ConsoleVisitor } from './console-helpers';
import { headLabels, inboxReady, inboxRows, markPaneOpen, mintKey, openIssues, overflowingRows, recordProposedFix, registerInboxVisitor, revokeKeys, settledIssues, tabbableInList, tokenColor } from './console-inbox-helpers';

test.describe.configure({ timeout: 120_000 });

const UNANALYSED = /^(analysing…|not analysed)$/;

function params(page: Page): URLSearchParams {
  return new URL(page.url()).searchParams;
}

async function finish(visitor: ConsoleVisitor): Promise<void> {
  await visitor.context.close();
}

test('1. desktop rows rank under priority, show the counts and the end line, and the agent column follows the access key and the fix', async ({ browser }) => {
  const visitor = await registerInboxVisitor(browser);
  const { page } = visitor;
  try {
    const issues = await settledIssues(page, visitor.projectId, 2);
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await inboxReady(page, issues.length);

    const ranks = await page.locator('.cxi-row .cxi-rank').allTextContents();
    expect(ranks).toEqual(issues.map((_issue, index) => String(index + 1).padStart(2, '0')));
    await expect(page.locator('.cxi-row .cxi-sev-word').first()).toHaveText('not analysed');
    await expect(page.locator('.cxi-row .cxi-sev svg')).toHaveCount(0);
    const buttons = page.locator('.ui-segmented button');
    await expect(buttons.nth(0)).toHaveText(new RegExp(`^issues\\s*${issues.length}$`));
    await expect(buttons.nth(1)).toHaveText(/^reports\s*2$/);
    await expect(page.locator('.cxi-end-count')).toHaveText(`— end · ${issues.length} of ${issues.length} open issues`);
    await expect(page.locator('.cxi-end-sort')).toContainText('priority = severity, then report count');
    expect(await headLabels(page)).toEqual(['#', 'severity', 'issue', 'reports', 'last report']);
    await expect(page.locator('.cxi-row').first().locator('.cxi-last')).toBeVisible();
    await expect(page.locator('.ui-page-scope')).toHaveText(`${visitor.appName.toLowerCase()} · ranked by priority`);

    await mintKey(page, 'agent key', 'full');
    await reloadConsole(page);
    await inboxReady(page, issues.length);
    expect(await headLabels(page)).toEqual(['#', 'severity', 'issue', 'reports', 'agent']);
    await expect(page.locator('.cxi-row .agent-chip-no-fix')).toHaveCount(issues.length);
    await expect(page.locator('.cxi-row').first()).toContainText('no fix yet');

    const triage = await mintKey(page, 'claude-code', 'triage');
    const target = issues[0];
    expect(target.issueId).not.toBeNull();
    await recordProposedFix(page, triage, target.issueId!);
    await reloadConsole(page);
    await inboxReady(page, issues.length);
    const row = page.locator(`.cxi-row[data-id="${target.id}"]`);
    await expect(row.locator('.agent-chip-proposed')).toContainText('fix proposed', { timeout: CHROME_TIMEOUT_MS });
    await expect(row.locator('.agent-chip-proposed')).toContainText('1 of 2 checks failed');
    await expect(row.locator('.agent-chip-proposed .agent-name')).toHaveText('claude-code');
    await expect(row.locator('.agent-chip-proposed .agent-dot')).toBeVisible();
    await expect(row.locator('.agent-failed')).toContainText('✗');
    const cell = await boxOf(row.locator('.cxi-agent'));
    const chip = await boxOf(row.locator('.agent-chip-proposed'));
    expect(chip.left).toBeGreaterThanOrEqual(cell.left - 1);
    expect(chip.right).toBeLessThanOrEqual(cell.right + 1);
    const lines = await row.locator('.agent-chip-proposed .agent-line').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().height));
    expect(lines).toHaveLength(2);
    for (const height of lines) expect(height).toBeLessThanOrEqual(20);
    expect((await boxOf(row)).height).toBeLessThanOrEqual(80);
    expect(await overflowingRows(page)).toEqual([]);
  } finally {
    await finish(visitor);
  }
});

test('2. the list is one tab stop for the rows, the slash key focuses the filter and typing there does not navigate', async ({ browser }) => {
  const visitor = await registerInboxVisitor(browser);
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await inboxReady(page, 2);
    expect(await tabbableInList(page)).toEqual(['input[checkbox]', 'a']);
    await expect(inboxRows(page).first().locator('a.cxi-link')).toHaveAttribute('tabindex', '0');
    await expect(inboxRows(page).nth(1).locator('a.cxi-link')).toHaveAttribute('tabindex', '-1');

    await page.keyboard.press('j');
    await expect(inboxRows(page).first().locator('a.cxi-link')).toBeFocused();
    await page.keyboard.press('j');
    await expect(inboxRows(page).nth(1).locator('a.cxi-link')).toBeFocused();
    expect(await tabbableInList(page)).toEqual(['input[checkbox]', 'a']);
    await expect(inboxRows(page).nth(1).locator('input[type="checkbox"]')).toHaveAttribute('tabindex', '0');
    await expect(inboxRows(page).first().locator('input[type="checkbox"]')).toHaveAttribute('tabindex', '-1');

    await page.keyboard.press('/');
    const filter = page.locator('#inbox-search');
    await expect(filter).toBeFocused();
    await page.keyboard.type('gi');
    await expect(filter).toHaveValue('gi');
    expect(params(page).get('view')).toBe('inbox');
    expect(params(page).get('q')).toBeNull();
    await page.keyboard.press('Enter');
    await expect.poll(() => params(page).get('q'), { timeout: CHROME_TIMEOUT_MS }).toBe('gi');
    expect(params(page).get('view')).toBe('inbox');
    await expect(page.locator('.ui-empty h2')).toHaveText('No issues match “gi”');
    await expect(page.getByRole('button', { name: 'clear filter' })).toBeVisible();
  } finally {
    await finish(visitor);
  }
});

test('3. a severity pill change followed by Back restores the unfiltered URL, the list and the pill', async ({ browser }) => {
  const visitor = await registerInboxVisitor(browser);
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await inboxReady(page, 2);
    const before = await historyLength(page);
    const unfiltered = page.url();
    await page.locator('#inbox-severity').click();
    await page.locator('#inbox-severity-opt-high').click();
    await expect.poll(() => params(page).get('severity'), { timeout: CHROME_TIMEOUT_MS }).toBe('high');
    expect(await historyLength(page)).toBe(before + 1);
    await expect(page.locator('#inbox-severity .cxk-pill-value')).toHaveText('high');
    await expect(page.locator('.ui-empty h2')).toHaveText('No issues match these filters');
    await expect(page.locator('.ui-empty .ui-empty-body')).toHaveText('Severity: high');
    await expect(inboxRows(page)).toHaveCount(0);

    await page.goBack();
    await expect.poll(() => params(page).get('severity'), { timeout: CHROME_TIMEOUT_MS }).toBeNull();
    expect(page.url()).toBe(unfiltered);
    await inboxReady(page, 2);
    await expect(page.locator('#inbox-severity .cxk-pill-value')).toHaveText('all');
    await expect(page.locator('.ui-empty')).toHaveCount(0);
  } finally {
    await finish(visitor);
  }
});

test('4. x selects two rows, r resolves them, the toast says so and both rows leave the open list', async ({ browser }) => {
  const visitor = await registerInboxVisitor(browser);
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await inboxReady(page, 2);
    await page.keyboard.press('j');
    await expect(inboxRows(page).first().locator('a.cxi-link')).toBeFocused();
    await page.keyboard.press('x');
    await page.keyboard.press('j');
    await page.keyboard.press('x');
    await expect(page.locator('.cxi-bulk-count')).toHaveText('2 selected');
    await expect(page.locator('.cxi-toolbar')).toBeHidden();
    await expect(inboxRows(page).first().locator('input[type="checkbox"]')).toBeChecked();
    await expect(inboxRows(page).nth(1).locator('input[type="checkbox"]')).toBeChecked();

    await page.keyboard.press('r');
    await expect(page.locator('#cx-toasts')).toContainText('resolved 2', { timeout: CHROME_TIMEOUT_MS });
    await expect(inboxRows(page)).toHaveCount(0, { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxi-bulk')).toBeHidden();
    await expect(page.locator('.cxi-toolbar')).toBeVisible();
    expect(await openIssues(page, visitor.projectId)).toEqual([]);
    expect((await openIssues(page, visitor.projectId, 'resolved')).length).toBe(2);
    await expect(page.locator('.ui-empty h2')).toHaveText('No open issues');
    await expect(page.locator('.ui-empty .ui-empty-body')).toHaveText('2 resolved so far.');
    await expect(page.locator('.cxi-brief')).toBeHidden();
    await expect(page.getByText('No open issues', { exact: false })).toHaveCount(1);
  } finally {
    await finish(visitor);
  }
});

test('5. on a phone the rows keep the severity meter and word and drop the status column, the page never scrolls sideways and the toolbar scrolls inside itself', async ({ browser }) => {
  const visitor = await registerInboxVisitor(browser);
  const mobile = await openMobileSession(browser, visitor);
  const { page } = mobile;
  try {
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await inboxReady(page, 2);
    const first = inboxRows(page).first();
    await expect(first.locator('.cxi-sev svg')).toHaveCount(0);
    await expect(first.locator('.cxi-sev-none .cxi-sev-word')).toHaveText(UNANALYSED);
    await expect(first.locator('.cxi-link')).toHaveClass(/cxi-link-phone/);
    await expect(first.locator('.cxi-agent, .cxi-last, .chip')).toHaveCount(0);
    await expect(first.locator('.cxi-count')).toBeVisible();
    await expect(first.locator('.cxi-rank')).toHaveText('01');
    await expect(page.locator('.cxi-head-cell', { hasText: /agent|last report|status/ })).toHaveCount(0);
    expect(await noHorizontalOverflow(page)).toBe(true);

    const toolbar = page.locator('.cxi-toolbar');
    expect(await computed(toolbar, 'overflow-x')).toBe('auto');
    const sizes = await toolbar.evaluate((node) => ({ scroll: node.scrollWidth, client: node.clientWidth }));
    expect(sizes.scroll).toBeGreaterThan(sizes.client);
    await toolbar.evaluate((node) => {
      node.scrollLeft = 120;
    });
    await expect.poll(() => toolbar.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.scrollX)).toBe(0);
    expect(await noHorizontalOverflow(page)).toBe(true);

    expect((await boxOf(page.locator('#inbox-severity'))).height).toBeGreaterThanOrEqual(44);
    expect((await boxOf(page.locator('#inbox-search'))).height).toBeGreaterThanOrEqual(44);
    expect(await computed(page.locator('#inbox-search'), 'font-size')).toBe('16px');
    expect((await boxOf(first.locator('label.cxi-check'))).width).toBeGreaterThanOrEqual(44);

    await page.locator('#inbox-severity').click();
    await expect(page.getByRole('dialog', { name: 'severity', exact: true })).toBeVisible();
    expect(await noHorizontalOverflow(page)).toBe(true);
  } finally {
    await mobile.context.close();
    await finish(visitor);
  }
});

test('6. computed styles: the row link is not accent coloured, the row has no pointer cursor from the classic rows, the list head uses the raised surface', async ({ browser }) => {
  const visitor = await registerInboxVisitor(browser);
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await inboxReady(page, 2);
    const row = inboxRows(page).first();
    const link = row.locator('a.cxi-link');
    const text = await tokenColor(page, '--text');
    expect(await computed(link, 'color')).toBe(text);
    expect(await computed(link, 'text-decoration-line')).toBe('none');
    expect(await computed(row, 'cursor')).not.toBe('pointer');
    expect(await computed(row.locator('.cxi-title'), 'color')).toBe(text);
    expect(await computed(page.locator('.cxi-head'), 'background-color')).toBe(await tokenColor(page, '--raised', 'background-color'));
    expect(await computed(row.locator('.cxi-title'), 'font-size')).toBe('15px');
    expect(await computed(row.locator('.cxi-meta'), 'font-family')).toMatch(/mono/i);
    expect(await computed(row.locator('.cxi-title'), 'font-family')).not.toMatch(/mono/i);
    const box = await boxOf(row);
    expect(box.height).toBeGreaterThanOrEqual(66);
    expect(await computed(page.locator('#inbox-search'), 'height')).toBe('34px');
  } finally {
    await finish(visitor);
  }
});

test('7. with the pane marked open between 1024 and 1439 px the agent column folds into the meta line and no row overflows, and at 1440 px the full row stays', async ({ browser }) => {
  const visitor = await registerInboxVisitor(browser);
  const { page } = visitor;
  try {
    const issues = await settledIssues(page, visitor.projectId, 2);
    await mintKey(page, 'agent key', 'full');
    await recordProposedFix(page, await mintKey(page, 'claude-code', 'triage'), issues[0].issueId!);
    await page.setViewportSize({ width: 1100, height: 800 });
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await inboxReady(page, issues.length);
    expect(await headLabels(page)).toEqual(['#', 'severity', 'issue', 'reports', 'agent']);
    expect(await overflowingRows(page)).toEqual([]);
    await markPaneOpen(page);
    await expect.poll(() => headLabels(page)).toEqual(['#', 'severity', 'issue', 'reports']);
    await expect(page.locator('.cxi-row .cxi-link > .cxi-agent')).toHaveCount(0);
    await expect(page.locator('.cxi-row .cxi-meta .agent-chip')).toHaveCount(issues.length);
    await expect(page.locator('.cxi-row .cxi-title').first()).toBeVisible();
    expect(await overflowingRows(page)).toEqual([]);
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect.poll(() => headLabels(page)).toEqual(['#', 'severity', 'issue', 'reports']);
    await expect(page.locator('.cxi-row .cxi-link > .cxi-agent')).toHaveCount(0);
    expect(await overflowingRows(page)).toEqual([]);
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect.poll(() => headLabels(page)).toEqual(['#', 'severity', 'issue', 'reports', 'agent']);
    await expect(page.locator('.cxi-row .cxi-link > .cxi-agent')).toHaveCount(issues.length);
    expect(await overflowingRows(page)).toEqual([]);
  } finally {
    await finish(visitor);
  }
});

test('8. the open pill asks for status=open, sent to tracker for raised and all for nothing', async ({ browser }) => {
  const visitor = await registerInboxVisitor(browser);
  const { page } = visitor;
  try {
    const asked: string[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (url.pathname === '/api/issues' && url.searchParams.get('perPage') === '25') asked.push(url.searchParams.get('status') ?? 'none');
    });
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await inboxReady(page, 2);
    expect(asked).toContain('open');
    expect(asked).not.toContain('new');
    asked.length = 0;
    await page.locator('#inbox-status').click();
    await page.locator('#inbox-status-opt-raised').click();
    await expect.poll(() => asked, { timeout: CHROME_TIMEOUT_MS }).toEqual(['raised']);
    asked.length = 0;
    await page.locator('#inbox-status').click();
    await page.locator('#inbox-status-opt-all').click();
    await expect.poll(() => asked, { timeout: CHROME_TIMEOUT_MS }).toEqual(['none']);
    asked.length = 0;
    await page.locator('#inbox-status').click();
    await page.locator('#inbox-status-opt-open').click();
    await expect.poll(() => asked, { timeout: CHROME_TIMEOUT_MS }).toEqual(['open']);
    await inboxReady(page, 2);
  } finally {
    await finish(visitor);
  }
});

test('9. without an access key the last report column holds only the time and the fix chip sits in the meta line, with rows of one height', async ({ browser }) => {
  const visitor = await registerInboxVisitor(browser);
  const { page } = visitor;
  try {
    const issues = await settledIssues(page, visitor.projectId, 2);
    const triage = await mintKey(page, 'claude-code', 'triage');
    await recordProposedFix(page, triage, issues[0].issueId!);
    await revokeKeys(page);
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await inboxReady(page, issues.length);
    expect(await headLabels(page)).toEqual(['#', 'severity', 'issue', 'reports', 'last report']);
    const row = page.locator(`.cxi-row[data-id="${issues[0].id}"]`);
    const other = page.locator(`.cxi-row[data-id="${issues[1].id}"]`);
    await expect(row.locator('.cxi-meta .agent-chip-proposed')).toContainText('fix proposed', { timeout: CHROME_TIMEOUT_MS });
    await expect(row.locator('.cxi-agent-last .agent-chip')).toHaveCount(0);
    await expect(row.locator('.cxi-agent-last .cxi-last')).toBeVisible();
    await expect(other.locator('.agent-chip')).toHaveCount(0);
    const fixed = await boxOf(row);
    const plain = await boxOf(other);
    expect(Math.abs(fixed.height - plain.height)).toBeLessThanOrEqual(2);
    expect(await overflowingRows(page)).toEqual([]);
    await expect(row.locator('a.cxi-link')).not.toHaveAttribute('aria-current', /.*/);
  } finally {
    await finish(visitor);
  }
});
