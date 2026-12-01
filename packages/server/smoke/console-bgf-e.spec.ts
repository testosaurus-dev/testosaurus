import { test, expect } from '@playwright/test';
import { CHROME_TIMEOUT_MS, boxOf, gotoConsole, noHorizontalOverflow, openMobileSession, registerFreeConsoleVisitor } from './console-helpers';
import { PASSWORD, uniqueAddress } from './account-helpers';
import { signUpUnderFlag } from './console-auth-inbox-helpers';
import { fillSignIn } from './console-auth-helpers';
import { DESKTOP, SHORT_WINDOW, newWindow } from './console-bgf-a-helpers';
import { consoleUrl } from './console-helpers';
import { mintTriageKey } from './console-overview-helpers';
import { openWidget, segment } from './console-widget-helpers';
import { STAGES, issueIds, stagePartsOutside } from './console-bgf-b-helpers';
import { inboxChipFits, recordFixAs, underlineInk, widgetTopGap } from './console-bgf-e-helpers';

test.describe.configure({ timeout: 170_000 });

const APP = 'Pocket Recipes';
const LONG_NAME = 'Claude Code on my very long named workstation';

test('the inbox chip shows the whole agent name at 1440 and 1280 and nothing overflows at 390', async ({ browser }) => {
  const owner = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  const { page } = owner;
  const session = await openMobileSession(browser, owner);
  try {
    const key = await mintTriageKey(page, LONG_NAME);
    const [first, second] = await issueIds(page, owner.projectId, 2);
    await recordFixAs(page, key, first, false);
    await recordFixAs(page, key, second, true);
    for (const size of [{ width: 1440, height: 900 }, { width: 1280, height: 800 }]) {
      await page.setViewportSize(size);
      await gotoConsole(page, { view: 'inbox', project: owner.projectId });
      await expect(page.locator('.cxi-row .agent-chip-proposed')).toHaveCount(2, { timeout: CHROME_TIMEOUT_MS });
      const fits = await inboxChipFits(page);
      expect(fits.map((fit) => fit.name)).toEqual([LONG_NAME, LONG_NAME]);
      for (const fit of fits) {
        expect(fit.clipped, `agent name cut at ${size.width}`).toBe(false);
        expect(fit.outside, `agent name past the row at ${size.width}`).toBe(false);
      }
      const view = await page.locator('main#view').evaluate((node) => ({ scrollWidth: node.scrollWidth, clientWidth: node.clientWidth }));
      expect(view.scrollWidth, `main scrolls sideways at ${size.width}`).toBeLessThanOrEqual(view.clientWidth);
    }
    await gotoConsole(session.page, { view: 'inbox', project: owner.projectId });
    await expect(session.page.locator('.cxi-row .agent-chip-proposed')).toHaveCount(2, { timeout: CHROME_TIMEOUT_MS });
    expect(await noHorizontalOverflow(session.page), 'overflow at 390').toBe(true);
  } finally {
    await session.context.close();
    await owner.context.close();
  }
});

test('the week card on the overview counts reports in open issues, like the headline beside it', async ({ browser }) => {
  const owner = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  const { page } = owner;
  try {
    const listed = await page.request.get('/api/issues', { params: { project: owner.projectId, perPage: '10' } });
    const items = ((await listed.json()) as { items: Array<{ id: string }> }).items;
    expect(items).toHaveLength(2);
    const closed = await page.request.patch(`/api/submissions/${items[0].id}/status`, { data: { status: 'resolved' } });
    expect(closed.status()).toBe(200);
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoConsole(page, { view: 'overview', project: owner.projectId });
    const headline = page.locator('.cxk-brief');
    await expect(headline).toContainText('1 report, grouped into 1 issue', { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxo-stat', { hasText: 'new reports this week' }).locator('.cxo-stat-num')).toHaveText('1');
  } finally {
    await owner.context.close();
  }
});

test('on a phone each preview stage starts near the top of its frame and stays reachable', async ({ browser }) => {
  const owner = await registerFreeConsoleVisitor(browser, APP);
  const session = await openMobileSession(browser, owner);
  try {
    const { page } = session;
    await openWidget(page, owner.projectId);
    const gaps: string[] = [];
    for (const device of ['desktop', 'mobile']) {
      await segment(page, 'preview size', device).click();
      for (const stage of STAGES) {
        await segment(page, 'preview stage', stage).click();
        await expect(page.locator('#widget-preview')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
        const at = `${stage} stage ${device} at 390`;
        const gap = await widgetTopGap(page);
        if (gap.gap > 70) gaps.push(`${at}: ${Math.round(gap.gap)} px empty in a ${Math.round(gap.frame)} px frame`);
        expect(await stagePartsOutside(page, stage, false), at).toEqual([]);
        const frame = await boxOf(page.locator('#widget-preview'));
        expect(frame.height, `frame height at ${at}`).toBeGreaterThan(150);
      }
    }
    expect(gaps, 'empty frame above the card').toEqual([]);
  } finally {
    await session.context.close();
    await owner.context.close();
  }
});

test('the unverified sign-in link draws its underline and a focus ring at 1440, 200 percent zoom and 390', async ({ browser }) => {
  const first = await newWindow(browser, DESKTOP);
  const address = uniqueAddress('bgf-e-unverified');
  try {
    await signUpUnderFlag(first.page, address, 'Pocket Tester');
  } finally {
    await first.context.close();
  }
  const windows = [
    { label: '1440x900', size: DESKTOP, options: {} },
    { label: '720x450@2x', size: SHORT_WINDOW, options: { scale: 2 } },
    { label: '390x844', size: { width: 390, height: 844 }, options: { scale: 2 } }
  ];
  for (const view of windows) {
    const { context, page } = await newWindow(browser, view.size, view.options);
    try {
      await page.goto(consoleUrl());
      await fillSignIn(page, address, PASSWORD);
      const link = page.locator('#auth-send-link');
      await expect(link).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
      expect(await link.evaluate((node) => getComputedStyle(node).textDecorationLine), `computed decoration at ${view.label}`).toContain('underline');
      const ink = await underlineInk(page, link);
      expect(ink.rows, `an underline is drawn under the link at ${view.label}`).toBeGreaterThan(0);
      await link.focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      const ring = await link.evaluate((node) => {
        const style = getComputedStyle(node);
        return { outline: style.outlineStyle, width: Number.parseFloat(style.outlineWidth), shadow: style.boxShadow };
      });
      expect(ring.outline !== 'none' && ring.width > 0 || ring.shadow !== 'none', `focus ring at ${view.label}: ${JSON.stringify(ring)}`).toBe(true);
    } finally {
      await context.close();
    }
  }
});
