import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { CHROME_TIMEOUT_MS, boxOf, consoleUrl, gotoConsole, noHorizontalOverflow, openMobileSession, registerFreeConsoleVisitor } from './console-helpers';
import type { ConsoleVisitor } from './console-helpers';
import { firstIssueId, mintTriageKey, recordProposedFix } from './console-overview-helpers';
import { DESKTOP, PHONE, registerOwnerWithoutApp } from './console-setup-helpers';
import { openWidget, segment } from './console-widget-helpers';
import { LAUNCHERS, checklistRows, refuseReportFrom, STAGES, describeBox, insideBox, issueIds, launcherFit, paintedUnderBar, panelScrolls, stagePartsOutside, textTops } from './console-bgf-b-helpers';

test.describe.configure({ timeout: 170_000 });

const APP = 'Pocket Recipes';
const SIZES = [
  { label: '1280x800', width: 1280, height: 800 },
  { label: '720x450 (200% zoom)', width: 720, height: 450 }
];

let visitor: ConsoleVisitor;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(170_000);
  visitor = await registerFreeConsoleVisitor(browser, APP);
});

test.afterAll(async () => {
  await visitor?.context.close();
});

async function launcherCardsFit(page: Page, label: string): Promise<void> {
  for (const value of LAUNCHERS) {
    const { art, fab } = await launcherFit(page, value);
    expect(fab, `${value} launcher drawn at ${label}`).not.toBeNull();
    expect(insideBox(fab!, art), `${value} launcher inside its card at ${label}: launcher ${describeBox(fab)}, card preview ${describeBox(art)}`).toBe(true);
  }
}

async function previewsStayUnderBars(page: Page, label: string): Promise<void> {
  for (const value of LAUNCHERS) {
    for (const bar of ['status', 'top'] as const) {
      const hit = await paintedUnderBar(page, `#cxw-launcher-${value} .cxw-launcher-art`, bar);
      expect(hit.overlap, `${value} card preview reaches the ${bar} bar at ${label}`).toBe(true);
      expect(hit.onTop, `${bar} bar above the ${value} card preview at ${label}: ${hit.hit}`).toBe(true);
    }
  }
}

test('the launcher cards show each whole launcher at 1280, 390 and 200 percent zoom, and never paint over the bars', async ({ browser }) => {
  const { page } = visitor;
  for (const size of SIZES) {
    await page.setViewportSize({ width: size.width, height: size.height });
    await openWidget(page, visitor.projectId);
    await launcherCardsFit(page, size.label);
    if (size.width < 1000) await previewsStayUnderBars(page, size.label);
  }
  const session = await openMobileSession(browser, visitor);
  try {
    await openWidget(session.page, visitor.projectId);
    await launcherCardsFit(session.page, '390x844');
    await previewsStayUnderBars(session.page, '390x844');
    expect(await noHorizontalOverflow(session.page)).toBe(true);
  } finally {
    await session.context.close();
  }
});

async function everyStageShows(page: Page, label: string, devices: string[], reachByScrolling: boolean): Promise<void> {
  for (const device of devices) {
    await segment(page, 'preview size', device).click();
    for (const stage of STAGES) {
      await segment(page, 'preview stage', stage).click();
      await expect(page.locator('#widget-preview')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
      const at = `${stage} stage at ${label} ${device}`;
      expect(await stagePartsOutside(page, stage, reachByScrolling), at).toEqual([]);
      if (stage === 'success') await expect(page.locator('#widget-preview #status')).toContainText('Thanks');
      if (stage === 'compose' && !reachByScrolling) expect(await panelScrolls(page), `the card scrolls at ${at}`).toBe(false);
    }
  }
}

async function barsStayOnTopOfFrame(page: Page, label: string): Promise<void> {
  for (const bar of ['status', 'top'] as const) {
    const hit = await paintedUnderBar(page, '#widget-preview', bar);
    expect(hit.overlap, `frame reaches the ${bar} bar at ${label}`).toBe(true);
    expect(hit.onTop, `${bar} bar above the preview at ${label}: ${hit.hit}`).toBe(true);
  }
}

test('every preview stage shows its content and its primary action at 1440x900, 390 and 200 percent zoom, and can be scrolled to at 1280x800', async ({ browser }) => {
  const { page } = visitor;
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWidget(page, visitor.projectId);
  await everyStageShows(page, '1440x900', ['desktop', 'mobile'], false);
  await page.setViewportSize({ width: 1280, height: 800 });
  await openWidget(page, visitor.projectId);
  await everyStageShows(page, '1280x800', ['desktop'], true);
  await page.setViewportSize({ width: 720, height: 450 });
  await openWidget(page, visitor.projectId);
  await everyStageShows(page, '720x450', ['desktop', 'mobile'], true);
  await segment(page, 'preview stage', 'compose').click();
  await barsStayOnTopOfFrame(page, '720x450');
  const session = await openMobileSession(browser, visitor);
  try {
    await openWidget(session.page, visitor.projectId);
    await everyStageShows(session.page, '390x844', ['desktop', 'mobile'], false);
    await segment(session.page, 'preview stage', 'compose').click();
    await barsStayOnTopOfFrame(session.page, '390x844');
  } finally {
    await session.context.close();
  }
});

async function scaledPreviewWorks(page: Page, label: string): Promise<void> {
  await segment(page, 'preview size', 'mobile').click();
  await segment(page, 'preview stage', 'compose').click();
  const frame = page.locator('#widget-preview');
  await expect(frame.locator('#panel')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await frame.locator('#fab').click();
  await expect(frame.locator('#panel'), `launcher closes the card at ${label}`).toBeHidden();
  await frame.locator('#fab').click();
  await expect(frame.locator('#panel'), `launcher opens the card at ${label}`).toBeVisible();
  await frame.locator('#raw').fill('The save button does nothing');
  const tag = frame.locator('.tag').first();
  await tag.click();
  await expect(tag, `tag pressed at ${label}`).toHaveAttribute('aria-pressed', 'true');
  await frame.locator('#submit').click();
  await expect(frame.locator('#status'), `send answers at ${label}`).toContainText('Preview only');
  await expect(frame.locator('#testo-result')).toHaveClass(/visible/);
  const phone = await boxOf(frame);
  expect(phone.width, `mobile preview stands for a 390 px phone at ${label}`).toBeLessThanOrEqual(312.5);
}

test('the scaled preview stays interactive: open the launcher, type, press a tag, send and see the answer', async ({ browser }) => {
  const { page } = visitor;
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWidget(page, visitor.projectId);
  await scaledPreviewWorks(page, '1440x900');
  const session = await openMobileSession(browser, visitor);
  try {
    await openWidget(session.page, visitor.projectId);
    await scaledPreviewWorks(session.page, '390x844');
  } finally {
    await session.context.close();
  }
});

test('the top issues chips use one layout and stay inside the card at 1440, 1280 and 390', async ({ browser }) => {
  const owner = await registerFreeConsoleVisitor(browser, APP, { reports: 2 });
  const { page } = owner;
  try {
    const key = await mintTriageKey(page, 'Claude Code on my laptop');
    await firstIssueId(page, owner.projectId);
    const [passing, failing] = await issueIds(page, owner.projectId, 2);
    await recordProposedFix(page, key, passing, false);
    await recordProposedFix(page, key, failing, true);
    const check = async (label: string): Promise<void> => {
      await gotoConsole(page, { view: 'overview', project: owner.projectId });
      await expect(page.locator('a.cxo-issue .agent-chip-proposed')).toHaveCount(2, { timeout: CHROME_TIMEOUT_MS });
      const card = await boxOf(page.locator('.cxo-top'));
      const view = await page.locator('main#view').evaluate((node) => ({ scrollWidth: node.scrollWidth, clientWidth: node.clientWidth }));
      expect(view.scrollWidth, `main scrolls sideways at ${label}`).toBeLessThanOrEqual(view.clientWidth);
      expect(await noHorizontalOverflow(page), `page overflow at ${label}`).toBe(true);
      const rows = page.locator('a.cxo-issue').filter({ has: page.locator('.agent-chip-proposed') });
      await expect(rows).toHaveCount(2);
      for (let index = 0; index < 2; index += 1) {
        const row = rows.nth(index);
        const chip = row.locator('.agent-chip-proposed');
        const box = await boxOf(chip);
        expect(box.right, `chip ${index} inside the card at ${label}`).toBeLessThanOrEqual(card.right);
        const cut = await chip.evaluate((node) => Array.from(node.querySelectorAll<HTMLElement>('.agent-line')).filter((line) => line.scrollWidth > line.clientWidth + 1).map((line) => line.textContent));
        expect(cut, `cut lines in chip ${index} at ${label}`).toEqual([]);
        await expect
          .poll(async () => {
            const tops = await textTops(row);
            const ordered = tops.agentFirst && tops.agent <= tops.state && (tops.failed === null || tops.state < tops.failed);
            return ordered ? 'agent, fix, checks' : JSON.stringify(tops);
          }, { message: `chip ${index} lines in order at ${label}` })
          .toBe('agent, fix, checks');
      }
      await expect(page.locator('a.cxo-issue .agent-failed')).toHaveText('✗1 of 2 checks failed');
    };
    for (const size of [{ width: 1440, height: 900 }, { width: 1280, height: 800 }]) {
      await page.setViewportSize(size);
      await check(`${size.width}x${size.height}`);
    }
    const session = await openMobileSession(browser, owner);
    try {
      const mobile = session.page;
      await gotoConsole(mobile, { view: 'overview', project: owner.projectId });
      await expect(mobile.locator('a.cxo-issue .agent-chip-proposed')).toHaveCount(2, { timeout: CHROME_TIMEOUT_MS });
      expect(await noHorizontalOverflow(mobile), 'page overflow at 390').toBe(true);
      const card = await boxOf(mobile.locator('.cxo-top'));
      for (const chip of await mobile.locator('a.cxo-issue .agent-chip-proposed').all()) {
        expect((await boxOf(chip)).right).toBeLessThanOrEqual(card.right);
        await expect(chip).toBeVisible();
      }
    } finally {
      await session.context.close();
    }
  } finally {
    await owner.context.close();
  }
});

test('the allow button of the blocked-address notice stays inside the notice and the window at 1440, 200 percent zoom and 390, for long hosts too', async ({ browser }) => {
  for (const host of ['blocked.example.test', 'very-long-preview-environment-name-for-the-recipes-app.staging.example.test']) {
    const owner = await registerFreeConsoleVisitor(browser, APP);
    const session = await openMobileSession(browser, owner);
    try {
      await refuseReportFrom(owner.page, owner.token, host);
      const views: Array<{ page: Page; label: string; width: number }> = [
        { page: owner.page, label: '1440x900', width: 1440 },
        { page: owner.page, label: '720x450', width: 720 },
        { page: session.page, label: '390x844', width: 390 }
      ];
      for (const view of views) {
        if (view.width !== 390) await view.page.setViewportSize({ width: view.width, height: view.width === 1440 ? 900 : 450 });
        await gotoConsole(view.page, { view: 'settings', section: 'install', project: owner.projectId });
        const notice = view.page.locator('.cxa-install-blocked');
        await expect(notice).toContainText(host, { timeout: CHROME_TIMEOUT_MS });
        const allow = notice.getByRole('button', { name: `allow ${host}` });
        await allow.scrollIntoViewIfNeeded();
        const box = await boxOf(notice);
        const button = await boxOf(allow);
        const at = `${host} at ${view.label}`;
        expect(button.left, `button left inside the notice for ${at}`).toBeGreaterThanOrEqual(box.left - 0.5);
        expect(button.right, `button right inside the notice for ${at}`).toBeLessThanOrEqual(box.right + 0.5);
        expect(button.right, `button inside the window for ${at}`).toBeLessThanOrEqual(view.width);
        expect(await noHorizontalOverflow(view.page), `page overflow for ${at}`).toBe(true);
        const cut = await allow.evaluate((node) => node.scrollWidth > node.clientWidth + 1);
        expect(cut, `label cut inside the button for ${at}`).toBe(false);
      }
    } finally {
      await session.context.close();
      await owner.context.close();
    }
  }
});

test('the setup checklist keeps every marker, text and Testo on one line and its header in one piece at 390 and 1280', async ({ browser }) => {
  const owner = await registerOwnerWithoutApp(browser);
  const { page } = owner;
  try {
    for (const size of [PHONE, DESKTOP]) {
      await page.setViewportSize(size);
      await page.goto(consoleUrl());
      await page.locator('#cxp-option-agent').click();
      await expect(page.locator('.cxp-steps')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
      await expect(page.locator('.cxp-item .cxp-sprite')).toBeVisible();
      const { rows, headTops } = await checklistRows(page);
      expect(rows.length).toBeGreaterThanOrEqual(3);
      for (const row of rows) {
        expect(Math.abs(row.glyphTop - row.textTop), `marker beside the text of ${row.line} at ${size.width}`).toBeLessThanOrEqual(4);
        if (row.spriteTop !== null) expect(row.spriteTop, `Testo beside the text of ${row.line} at ${size.width}`).toBeLessThan(row.textBottom);
      }
      expect(Math.abs(headTops[0] - headTops[1]), `checklist header on one line at ${size.width}`).toBeLessThanOrEqual(2);
    }
  } finally {
    await owner.context.close();
  }
});
