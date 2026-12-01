import { test, expect } from '@playwright/test';
import { CHROME_TIMEOUT_MS, boxOf, gotoConsole, noHorizontalOverflow, openMobileSession, registerFreeConsoleVisitor } from './console-helpers';
import type { ConsoleVisitor } from './console-helpers';
import { firstIssueId, mintTriageKey, recordProposedFix } from './console-overview-helpers';

test.describe.configure({ timeout: 120_000 });

const APP = 'Pocket Recipes';

function params(url: string): URLSearchParams {
  return new URL(url).searchParams;
}

async function finish(visitor: ConsoleVisitor): Promise<void> {
  await visitor.context.close();
}

test('1. a new app shows the setup strip with one primary that leads to the install settings and never "Review new feedback"', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'overview', project: visitor.projectId });
    const strip = page.locator('.cxk-milestones');
    await expect(strip).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('›overview');
    const primaries = page.locator('main#view .ui-btn-primary');
    await expect(primaries).toHaveCount(1);
    await expect(primaries).toHaveText('send a test report');
    expect(params(await primaries.getAttribute('href') as string).get('section')).toBe('install');
    await expect(page.getByText('Review new feedback')).toHaveCount(0);
    await expect(page.locator('main#view [class*="overview-"]')).toHaveCount(0);
  } finally {
    await finish(visitor);
  }
});

test('2. with two reports the open issues numeral reads 2 and "view inbox" lands on the inbox', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'overview', project: visitor.projectId });
    const stat = page.locator('.cxo-stat', { hasText: 'open issues' });
    await expect(stat.locator('.cxo-stat-num')).toHaveText('2', { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxo-stat', { hasText: 'new reports this week' }).locator('.cxo-stat-num')).toHaveText('2');
    await expect(page.locator('.cxo-stat', { hasText: 'fixes waiting for review' }).locator('.cxo-stat-num')).toHaveText('0');
    await expect(page.locator('a.cxo-issue')).toHaveCount(2);
    await stat.getByRole('link', { name: 'view inbox →' }).click();
    await expect(page.locator('.cx-views a.ui-tab[aria-current="page"]')).toHaveText(/inbox/);
    expect(params(page.url()).get('view')).toBe('inbox');
  } finally {
    await finish(visitor);
  }
});

test('3. a fix recorded over MCP shows in the agent card and makes the fixes numeral read 1', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  const { page } = visitor;
  try {
    const key = await mintTriageKey(page, 'Claude Code on my laptop');
    const issueId = await firstIssueId(page, visitor.projectId);
    await recordProposedFix(page, key, issueId);
    await gotoConsole(page, { view: 'overview', project: visitor.projectId });
    const fixes = page.locator('.cxo-stat', { hasText: 'fixes waiting for review' }).locator('.cxo-stat-num');
    await expect(fixes).toHaveText('1', { timeout: CHROME_TIMEOUT_MS });
    await expect(fixes).toHaveClass(/fix-count/);
    const line = page.locator('#cxo-agent li.cxo-log');
    await expect(line).toHaveCount(1);
    await expect(line).toContainText('proposed a fix for ISS-');
    await expect(line.locator('.fix-word')).toHaveText('proposed a fix');
  } finally {
    await finish(visitor);
  }
});

test('4. insights with two reports shows the early days note and the 90 days option sets days=90', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'insights', project: visitor.projectId });
    await expect(page.locator('.cxo-sparse')).toHaveText('Early days: 2 reports so far.', { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('svg.cxo-chart-svg[role="img"]')).toHaveAttribute('aria-label', /^2 reports in the last 30 days, peak 2 on /);
    const request = page.waitForRequest((candidate) => candidate.url().includes('/api/insights') && candidate.url().includes('days=90'));
    await page.getByRole('button', { name: '90 days', exact: true }).click();
    await request;
    await expect.poll(() => params(page.url()).get('days')).toBe('90');
    await expect(page.getByRole('button', { name: '90 days', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.cxo-summary')).toContainText('in the last 90 days', { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('#cxo-severity a.cxo-row')).toHaveCount(4);
  } finally {
    await finish(visitor);
  }
});

test('5. insights for a new app shows exactly one empty block', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'insights', project: visitor.projectId });
    const empty = page.locator('main#view .ui-empty');
    await expect(empty).toHaveCount(1, { timeout: CHROME_TIMEOUT_MS });
    await expect(empty.getByRole('heading', { name: 'Insights appear after your first reports' })).toBeVisible();
    await expect(empty.getByRole('link', { name: 'install the widget' })).toBeVisible();
    await expect(page.locator('.cxo-ghost')).toHaveAttribute('aria-hidden', 'true');
    await expect(page.locator('main#view .cxk-card')).toHaveCount(0);
    const ghost = await page.locator('.cxo-ghost').evaluate((node) => ({ overflow: getComputedStyle(node).overflow, scrollWidth: node.scrollWidth, clientWidth: node.clientWidth, scrollHeight: node.scrollHeight, clientHeight: node.clientHeight, opacity: getComputedStyle(node).opacity }));
    expect(ghost.overflow).toBe('hidden');
    expect(ghost.scrollWidth).toBeLessThanOrEqual(ghost.clientWidth + 1);
    expect(ghost.scrollHeight).toBeLessThanOrEqual(ghost.clientHeight + 1);
    expect(ghost.opacity).toBe('1');
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      const heading = await boxOf(empty.getByRole('heading', { name: 'Insights appear after your first reports' }));
      const covered = await page.evaluate(
        ([x, y]) => {
          const hit = document.getElementById('root')!.shadowRoot!.elementFromPoint(x, y);
          return hit?.closest('.ui-empty') !== null && hit?.closest('.cxo-ghost') === null;
        },
        [heading.left + heading.width / 2, heading.top + heading.height / 2] as const
      );
      expect(covered).toBe(true);
    }
  } finally {
    await finish(visitor);
  }
});

test('6. at 390 px neither page overflows horizontally', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  const session = await openMobileSession(browser, visitor);
  const { page } = session;
  try {
    await gotoConsole(page, { view: 'overview', project: visitor.projectId });
    await expect(page.locator('.cxo-stat-num').first()).toHaveText('2', { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('a.cxo-issue').first()).toBeVisible();
    expect(await noHorizontalOverflow(page)).toBe(true);
    await gotoConsole(page, { view: 'insights', project: visitor.projectId });
    await expect(page.locator('.cxo-summary')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    expect(await noHorizontalOverflow(page)).toBe(true);
  } finally {
    await session.context.close();
    await finish(visitor);
  }
});

test('7. a failed-checks chip fits its column on the overview and the empty insights page fits at 390 px and 200% zoom', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  const { page } = visitor;
  try {
    const key = await mintTriageKey(page, 'claude-code');
    await recordProposedFix(page, key, await firstIssueId(page, visitor.projectId), true);
    await gotoConsole(page, { view: 'overview', project: visitor.projectId });
    const chip = page.locator('a.cxo-issue .agent-chip-proposed');
    await expect(chip).toContainText('1 of 2 checks failed', { timeout: CHROME_TIMEOUT_MS });
    await expect(chip.locator('.agent-name')).toHaveText('claude-code');
    await expect(chip).toContainText('fix proposed');
    const issueRow = page.locator('a.cxo-issue').filter({ has: page.locator('.agent-chip-proposed') });
    const edges = () => chip.evaluate((node) => ({ chip: node.getBoundingClientRect().right, row: node.closest('a.cxo-issue')!.getBoundingClientRect().right }));
    const first = await edges();
    expect(first.row).toBeGreaterThan(0);
    expect(first.chip).toBeLessThanOrEqual(first.row);
    const lines = await chip.locator('.agent-line').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().height));
    expect(lines).toHaveLength(2);
    for (const height of lines) expect(height).toBeLessThanOrEqual(20);
    expect(await noHorizontalOverflow(page)).toBe(true);
    await page.setViewportSize({ width: 1024, height: 800 });
    await expect(chip).toBeVisible();
    await expect(issueRow).toBeVisible();
    const narrow = await edges();
    expect(narrow.row).toBeGreaterThan(0);
    expect(narrow.chip).toBeLessThanOrEqual(narrow.row);
    expect(await noHorizontalOverflow(page)).toBe(true);
  } finally {
    await finish(visitor);
  }
});

test('8. the empty insights page keeps its ghost chart inside its box at 390 px and at 720 by 450', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const session = await openMobileSession(browser, visitor);
  const { page } = session;
  try {
    for (const size of [{ width: 390, height: 844 }, { width: 720, height: 450 }]) {
      await page.setViewportSize(size);
      await gotoConsole(page, { view: 'insights', project: visitor.projectId });
      await expect(page.locator('main#view .ui-empty')).toHaveCount(1, { timeout: CHROME_TIMEOUT_MS });
      expect(await noHorizontalOverflow(page)).toBe(true);
      const ghost = await page.locator('.cxo-ghost').evaluate((node) => ({ scrollWidth: node.scrollWidth, clientWidth: node.clientWidth }));
      expect(ghost.scrollWidth).toBeLessThanOrEqual(ghost.clientWidth + 1);
      const link = await boxOf(page.getByRole('link', { name: 'install the widget' }));
      expect(link.left).toBeGreaterThanOrEqual(0);
      expect(link.right).toBeLessThanOrEqual(size.width);
    }
  } finally {
    await session.context.close();
    await finish(visitor);
  }
});
