import { test, expect } from '@playwright/test';
import { CHROME_TIMEOUT_MS, boxOf, gotoConsole, noHorizontalOverflow, openMobileSession, registerFreeConsoleVisitor, setMotionReduced } from './console-helpers';
import type { ConsoleVisitor } from './console-helpers';
import { inboxReady, inboxRows, markPaneOpen, mintKey, overflowingRows, recordProposedFix, registerInboxVisitor, revokeKeys, settledIssues } from './console-inbox-helpers';
import { BLOCKED_HOST, injectVisit, markStatus, refusedReport } from './console-inbox-b-helpers';

test.describe.configure({ timeout: 170_000 });

const APP = 'Pocket Recipes';
const DAY_MS = 24 * 60 * 60 * 1000;

async function finish(visitor: ConsoleVisitor): Promise<void> {
  await visitor.context.close();
}

test('1. rows with new reports show the +n new line inside the row on desktop, folded and phone layouts', async ({ browser }) => {
  const visitor = await registerInboxVisitor(browser);
  const { page } = visitor;
  try {
    const issues = await settledIssues(page, visitor.projectId, 2);
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await inboxReady(page, issues.length);
    const plain = await boxOf(inboxRows(page).first());
    await expect(page.locator('.cxi-row .ui-count-new')).toHaveCount(0);

    const since = new Date(Date.now() - DAY_MS).toISOString();
    await injectVisit(page, since, 2, 2);
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await inboxReady(page, issues.length);
    await expect(page.locator('.cxi-brief')).toContainText(/^\s*Since [A-Za-z]+: 2 new reports in 2 issues\./, { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxi-row .ui-count-new').first()).toHaveText('+1 new');
    for (const row of await inboxRows(page).all()) {
      const rowBox = await boxOf(row);
      const count = await boxOf(row.locator('.ui-count'));
      expect(count.top).toBeGreaterThanOrEqual(rowBox.top);
      expect(count.bottom).toBeLessThanOrEqual(rowBox.bottom);
      expect(rowBox.height - plain.height).toBeLessThanOrEqual(24);
    }
    expect(await overflowingRows(page)).toEqual([]);

    await page.setViewportSize({ width: 1100, height: 800 });
    await markPaneOpen(page);
    await expect(page.locator('.cxi-row .ui-count-new').first()).toBeVisible();
    expect(await overflowingRows(page)).toEqual([]);
    expect(await noHorizontalOverflow(page)).toBe(true);
  } finally {
    await finish(visitor);
  }
});

test('2. the +n new line and the since clause fit a phone', async ({ browser }) => {
  const visitor = await registerInboxVisitor(browser);
  const mobile = await openMobileSession(browser, visitor);
  const { page } = mobile;
  try {
    const issues = await settledIssues(visitor.page, visitor.projectId, 2);
    await injectVisit(page, new Date(Date.now() - DAY_MS).toISOString(), 2, 2);
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await inboxReady(page, issues.length);
    await expect(page.locator('.cxi-row .ui-count-new').first()).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxi-brief')).toContainText('new reports in', { timeout: CHROME_TIMEOUT_MS });
    expect(await noHorizontalOverflow(page)).toBe(true);
    expect(await overflowingRows(page)).toEqual([]);
  } finally {
    await mobile.context.close();
    await finish(visitor);
  }
});

test('3. with no open issues the block says it once and Testo rests at the right end, or in the middle with reduced motion', async ({ browser }) => {
  const visitor = await registerInboxVisitor(browser);
  const { page } = visitor;
  try {
    const issues = await settledIssues(page, visitor.projectId, 2);
    for (const issue of issues) await markStatus(page, issue.id, 'resolved');
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await expect(page.locator('.cxi-empty .ui-empty-heading')).toHaveText('No open issues', { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxi-brief')).toBeHidden();
    const rest = page.locator('.cxi-testo-rest');
    await expect(rest).toHaveCount(1);
    const lane = await boxOf(rest);
    const walker = await boxOf(rest.locator('.agent-testo-walker'));
    expect(walker.right).toBeGreaterThanOrEqual(lane.right - 2);
    expect(walker.right).toBeLessThanOrEqual(lane.right + 2);
    await setMotionReduced(page);
    await expect.poll(async () => {
      const next = await boxOf(rest.locator('.agent-testo-walker'));
      return Math.abs(next.left + next.width / 2 - (lane.left + lane.width / 2));
    }).toBeLessThanOrEqual(2);
  } finally {
    await finish(visitor);
  }
});

test('4. the first-run strip and the refused-address notice stay reachable at 390 px and at 720 by 450', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await refusedReport(page, visitor.token);
    for (const size of [{ width: 390, height: 844 }, { width: 720, height: 450 }]) {
      await page.setViewportSize(size);
      await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
      const notice = page.locator('.cxi-blocked .ui-notice');
      await expect(notice).toContainText(BLOCKED_HOST, { timeout: CHROME_TIMEOUT_MS });
      expect(await noHorizontalOverflow(page)).toBe(true);
      const strip = await boxOf(page.locator('.cxk-milestones'));
      expect(strip.left).toBeGreaterThanOrEqual(0);
      expect(strip.right).toBeLessThanOrEqual(size.width);
      const allow = page.getByRole('button', { name: `allow ${BLOCKED_HOST}` });
      await allow.scrollIntoViewIfNeeded();
      const box = await boxOf(allow);
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(size.width);
      expect(box.height).toBeGreaterThan(0);
      const primary = page.locator('main#view .ui-btn-primary');
      await expect(primary).toHaveCount(1);
      await primary.scrollIntoViewIfNeeded();
      expect((await boxOf(primary)).right).toBeLessThanOrEqual(size.width);
    }
  } finally {
    await finish(visitor);
  }
});

test('5. without an access key the fix chip in the meta line fits at 390 px and at 720 by 450', async ({ browser }) => {
  const visitor = await registerInboxVisitor(browser);
  try {
    const issues = await settledIssues(visitor.page, visitor.projectId, 2);
    await recordProposedFix(visitor.page, await mintKey(visitor.page, 'claude-code', 'triage'), issues[0].issueId!);
    await revokeKeys(visitor.page);
    const mobile = await openMobileSession(browser, visitor);
    const { page } = mobile;
    try {
      for (const size of [{ width: 390, height: 844 }, { width: 720, height: 450 }]) {
        await page.setViewportSize(size);
        await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
        await inboxReady(page, issues.length);
        expect(await noHorizontalOverflow(page)).toBe(true);
        expect(await overflowingRows(page)).toEqual([]);
        for (const row of await inboxRows(page).all()) {
          const rowBox = await boxOf(row);
          for (const chip of await row.locator('.cxi-meta .agent-chip').all()) {
            const chipBox = await boxOf(chip);
            expect(chipBox.right).toBeLessThanOrEqual(rowBox.right);
            expect(chipBox.bottom).toBeLessThanOrEqual(rowBox.bottom);
          }
        }
      }
    } finally {
      await mobile.context.close();
    }
  } finally {
    await finish(visitor);
  }
});
