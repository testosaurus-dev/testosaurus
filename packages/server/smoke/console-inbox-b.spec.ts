import { test, expect } from '@playwright/test';
import { CHROME_TIMEOUT_MS, gotoConsole, registerBetaConsoleVisitor, registerFreeConsoleVisitor, reportAllowance, waitForInboxCount } from './console-helpers';
import type { ConsoleVisitor } from './console-helpers';
import { inboxReady, inboxRows, registerInboxVisitor, settledIssues } from './console-inbox-helpers';
import { BLOCKED_HOST, distinctReports, issueTotal, markRaised, projectDomains, recentRejectionHost, refusedReport, seedSpread } from './console-inbox-b-helpers';

test.describe.configure({ timeout: 170_000 });

const APP = 'Pocket Recipes';

async function finish(visitor: ConsoleVisitor): Promise<void> {
  await visitor.context.close();
}

test('1. a first visit shows no since-clause and no new-report count', async ({ browser }) => {
  const visitor = await registerInboxVisitor(browser);
  const { page } = visitor;
  try {
    const issues = await settledIssues(page, visitor.projectId, 2);
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await inboxReady(page, issues.length);
    const brief = page.locator('.cxi-brief');
    await expect(brief).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(brief).toContainText(/^\s*2 reports, grouped into 2 issues\./);
    await expect(brief).not.toContainText('Since');
    await expect(page.locator('.cxi-row .ui-count-new')).toHaveCount(0);
    await expect(page.locator('.cxi-row .cxi-count')).toHaveCount(issues.length);
  } finally {
    await finish(visitor);
  }
});

test('2. with 27 issues the pager reads 1–25 of 27, the end line waits for the last page and next leads to it', async ({ browser }) => {
  const visitor = await registerBetaConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    expect(await reportAllowance(page)).toBeGreaterThanOrEqual(30);
    await seedSpread(page, visitor.projectId, visitor.token, distinctReports(27));
    await expect.poll(() => issueTotal(page, visitor.projectId, 'open'), { timeout: 60_000 }).toBe(27);
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await inboxReady(page, 25);
    await expect(page.locator('.cxi-pager-range')).toHaveText('1–25 of 27');
    await expect(page.locator('.cxi-end-count')).toHaveCount(0);
    await expect(page.locator('#inbox-prev')).toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator('#inbox-next')).not.toHaveAttribute('aria-disabled', 'true');

    await page.locator('#inbox-next').click();
    await inboxReady(page, 2);
    expect(new URL(page.url()).searchParams.get('page')).toBe('2');
    await expect(page.locator('.cxi-pager-range')).toHaveText('26–27 of 27');
    await expect(page.locator('.cxi-end-count')).toHaveText('— end · 27 of 27 open issues');
    await expect(page.locator('#inbox-next')).toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator('#inbox-prev')).not.toHaveAttribute('aria-disabled', 'true');

    await page.locator('#inbox-prev').click();
    await inboxReady(page, 25);
    await expect(page.locator('.cxi-pager-range')).toHaveText('1–25 of 27');
  } finally {
    await finish(visitor);
  }
});

test('3. an empty inbox names a refused address, allows it with one click and says to send again', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await expect(page.locator('.cxi-empty .ui-empty h2')).toHaveText('No reports yet', { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxi-blocked')).toHaveCount(0);
    await expect(page.locator('.cxk-milestone .cxk-milestone-glyph').first()).toHaveText('○');

    await refusedReport(page, visitor.token);
    await expect.poll(() => recentRejectionHost(page, visitor.projectId), { timeout: CHROME_TIMEOUT_MS }).toBe(BLOCKED_HOST);
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    const notice = page.locator('.cxi-blocked .ui-notice');
    await expect(notice).toContainText(`We saw reports from ${BLOCKED_HOST} in the last 24 hours. ${APP} doesn't allow it yet.`, { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxk-milestone .cxk-milestone-glyph').first()).toHaveText('…');
    await expect(page.locator('main#view .ui-btn-primary')).toHaveCount(1);
    await expect(page.locator('.cxi-empty .ui-empty .ui-empty-actions')).toHaveCount(0);

    await notice.getByRole('button', { name: `allow ${BLOCKED_HOST}` }).click();
    const added = page.locator('.cxi-blocked .cxi-blocked-added');
    await expect(added).toHaveText('Added. Send the report again.', { timeout: CHROME_TIMEOUT_MS });
    await expect(added).toBeFocused();
    expect(await projectDomains(page, visitor.projectId)).toContain(BLOCKED_HOST);
  } finally {
    await finish(visitor);
  }
});

test('4. an issue sent to a tracker is open: it stays under the open pill and in the open count', async ({ browser }) => {
  const visitor = await registerInboxVisitor(browser);
  const { page } = visitor;
  try {
    const issues = await settledIssues(page, visitor.projectId, 2);
    await markRaised(page, visitor.projectId, issues[0].id, 'https://github.com/example-org/pocket-recipes/issues/12');
    expect(await issueTotal(page, visitor.projectId, 'open')).toBe(2);
    expect(await issueTotal(page, visitor.projectId, 'raised')).toBe(1);
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await inboxReady(page, 2);
    await expect(page.locator('#inbox-status .cxk-pill-value')).toHaveText('open');
    await waitForInboxCount(page, 2);
    await expect(inboxRows(page).locator('.agent-chip-raised')).toHaveCount(1);
    await expect(page.locator(`.cxi-row[data-id="${issues[0].id}"]`)).toContainText('sent to GitHub #12');
    await expect(page.locator('.cxi-end-count')).toHaveText('— end · 2 of 2 open issues');
    await expect(page.locator('.cxi-brief')).toContainText('2 reports, grouped into 2 issues');

    await page.locator('#inbox-status').click();
    await page.locator('#inbox-status-opt-raised').click();
    await inboxReady(page, 1);
  } finally {
    await finish(visitor);
  }
});
