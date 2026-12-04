import { test, expect } from '@playwright/test';
import { CHROME_TIMEOUT_MS, boxOf, computed, gotoConsole, registerBetaConsoleVisitor, registerFreeConsoleVisitor } from './console-helpers';
import { SELF_HOOK, gotoAppSettings, saveWebhookUrl } from './console-app-settings-helpers';
import { openWidget, segment } from './console-widget-helpers';
import { chromeHitsAbovePreview, horizontallyClipped, intersects, lastWordVisible, meterHeads, meterTrackTops, previewBoxes, previewPanelScrolls, scrollDocument, usageSummary } from './console-gf-helpers-b';

test.describe.configure({ timeout: 170_000 });

const APP = 'Pocket Recipes';

test('overview: a new owner direct load shows all three setup cells and remembers nothing', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'overview', project: visitor.projectId });
    await expect(page.locator('.cxk-milestones')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxk-milestone')).toHaveCount(3);
    await expect(page.locator('.cxk-milestone').nth(2)).toContainText('agent connected');
    const stored = await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('testosaurus.milestones.done.')));
    expect(stored).toEqual([]);
  } finally {
    await visitor.context.close();
  }
});

test('agent access: the connect line wraps to its last word at desktop and phone widths', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await gotoConsole(page, { view: 'settings', section: 'agent', project: visitor.projectId });
      const line = page.locator('.cxu-agent-line');
      await expect(line).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
      expect(await horizontallyClipped(line), `clipped at ${width}`).toBe(false);
      expect(await lastWordVisible(line), `last word at ${width}`).toBe(true);
      const copy = await boxOf(page.locator('.cxu-agent-code .ui-copy'));
      const text = await boxOf(line.locator('code'));
      expect(text.right <= copy.left + 1 || text.bottom <= copy.top + 1 || copy.bottom <= text.top + 1).toBe(true);
      const plugin = page.locator('.cxu-agent-connect [aria-label="Claude Code plugin install lines"]');
      await expect(plugin).toHaveText('/plugin marketplace add testosaurus-dev/testosaurus-plugin\n/plugin install testosaurus@testosaurus');
    }
  } finally {
    await visitor.context.close();
  }
});

test('install: no snippet text sits under its copy button and the agent prompt wraps', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await gotoConsole(page, { view: 'settings', section: 'install', project: visitor.projectId });
      const snippet = page.locator('.cxa-code pre[aria-label="install snippet"]');
      await expect(snippet).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
      const pre = await boxOf(snippet);
      const copy = await boxOf(page.locator('.cxa-code .ui-copy').first());
      expect(intersects(pre, copy), `snippet under copy at ${width}`).toBe(false);
      await page.getByText('other ways', { exact: true }).click();
      const prompt = page.locator('.cxa-prose pre[aria-label="agent install prompt"]');
      await expect(prompt).toBeVisible();
      expect(await horizontallyClipped(prompt), `prompt clipped at ${width}`).toBe(false);
      expect(await lastWordVisible(prompt.locator('code')), `prompt last word at ${width}`).toBe(true);
    }
  } finally {
    await visitor.context.close();
  }
});

test('billing and data: the same storage numbers, aligned meter cards and a visible fill', async ({ browser }) => {
  const visitor = await registerBetaConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoConsole(page, { view: 'settings', section: 'billing', project: visitor.projectId });
    await expect(page.locator('.cxu-bill .ui-meter').first()).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    const tops = await meterTrackTops(page);
    expect(tops).toHaveLength(3);
    expect(new Set(tops).size).toBe(1);
    expect(await usageSummary(page, 'Reports this month')).toMatch(/^[\d,]+ of [\d,]+ · /);
    expect(await usageSummary(page, 'AI-sorted this month')).toMatch(/^[\d,]+ of 1,000 · /);
    await expect(page.locator('.cxu-bill .ui-meter-label', { hasText: /^AI analysis$/ })).toHaveCount(0);
    const storage = await usageSummary(page, 'Storage');
    await gotoConsole(page, { view: 'settings', section: 'data', project: visitor.projectId });
    const usage = page.locator('.cxa-data-usage');
    await expect(usage).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    const dataLine = ((await usage.textContent()) ?? '').split(' · ')[0];
    expect(storage.startsWith(dataLine)).toBe(true);
    const track = await boxOf(page.locator('.cxa-data-meter .ui-meter-track'));
    expect(track.right - track.left).toBeGreaterThanOrEqual(200);
    if ((await page.locator('.cxa-data-meter .ui-meter[data-nonzero="true"]').count()) > 0) {
      const fill = await boxOf(page.locator('.cxa-data-meter .ui-meter-fill'));
      expect(fill.right - fill.left).toBeGreaterThanOrEqual(2);
    }
  } finally {
    await visitor.context.close();
  }
});

test('widget: the compose preview shows the whole card at 1440x900, and at 1280x800 only scrolls because the window is too short for it, as the real widget does', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    const clear = async (label: string): Promise<void> => {
      const boxes = await previewBoxes(page);
      expect(boxes.submit.bottom, `submit inside the card at ${label}`).toBeLessThanOrEqual(boxes.panel.bottom);
      expect(boxes.branding, `branding at ${label}`).not.toBeNull();
      expect(boxes.panel.bottom, `card inside the frame at ${label}`).toBeLessThanOrEqual(boxes.frame.bottom);
      expect(intersects(boxes.panel, boxes.fab), `card over the launcher at ${label}`).toBe(false);
      if (boxes.branding) {
        expect(intersects(boxes.branding, boxes.fab), `branding over the launcher at ${label}`).toBe(false);
        expect(boxes.branding.bottom, `branding inside the card at ${label}`).toBeLessThanOrEqual(boxes.panel.bottom);
      }
    };
    await page.setViewportSize({ width: 1440, height: 900 });
    await openWidget(page, visitor.projectId);
    await expect(page.locator('#widget-preview')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await segment(page, 'preview stage', 'compose').click();
    await expect(page.locator('#widget-preview #submit')).toBeVisible();
    expect(await previewPanelScrolls(page), 'the card scrolls at 1440x900').toBe(false);
    await clear('1440x900');

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.locator('#widget-preview #panel').evaluate((panel) => {
      panel.scrollTop = panel.scrollHeight;
    });
    await clear('1280x800');
    await page.locator('#widget-preview #submit').scrollIntoViewIfNeeded();
    const viewport = page.viewportSize();
    const submit = await boxOf(page.locator('#widget-preview #submit'));
    expect(submit.top).toBeGreaterThanOrEqual(0);
    expect(submit.bottom).toBeLessThanOrEqual(viewport?.height ?? 800);
  } finally {
    await visitor.context.close();
  }
});

test('widget: the preview card stays inside its frame and under the console bars', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    for (const size of [{ width: 1280, height: 800 }, { width: 720, height: 450 }]) {
      await page.setViewportSize(size);
      await openWidget(page, visitor.projectId);
      await expect(page.locator('#widget-preview')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
      await segment(page, 'preview stage', 'compose').click();
      await expect(page.locator('#widget-preview #submit')).toBeVisible();
      for (const where of ['top', 'end'] as const) {
        await scrollDocument(page, where);
        const label = `${size.width}x${size.height} ${where}`;
        const hits = await chromeHitsAbovePreview(page);
        expect(hits.topbarHit, `top bar on top at ${label}: ${hits.topbar}`).toBe(true);
        expect(hits.statusHit, `status bar on top at ${label}: ${hits.status}`).toBe(true);
        const boxes = await previewBoxes(page);
        expect(boxes.panel.left, `card left in frame at ${label}`).toBeGreaterThanOrEqual(boxes.frame.left - 1);
        expect(boxes.panel.right, `card right in frame at ${label}`).toBeLessThanOrEqual(boxes.frame.right + 1);
        expect(boxes.panel.top, `card top in frame at ${label}`).toBeGreaterThanOrEqual(boxes.frame.top - 1);
        expect(boxes.panel.bottom, `card bottom in frame at ${label}`).toBeLessThanOrEqual(boxes.frame.bottom + 1);
      }
    }
  } finally {
    await visitor.context.close();
  }
});

test('billing: every usage card uses one layout at each width', async ({ browser }) => {
  const visitor = await registerBetaConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoConsole(page, { view: 'settings', section: 'billing', project: visitor.projectId });
    await expect(page.locator('.cxu-bill .ui-meter').first()).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    const desktop = await meterHeads(page);
    expect(desktop.map((card) => card.label)).toEqual(['Reports this month', 'AI-sorted this month', 'Storage', 'Apps']);
    expect(new Set(desktop.map((card) => card.stacked)).size, JSON.stringify(desktop)).toBe(1);
    expect(desktop[0].stacked).toBe(true);
    for (const width of [390, 520, 640]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(page.locator('.cxu-bill-meters > .ui-meter').nth(desktop.length - 1)).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
      await expect.poll(async () => {
        const cards = await meterHeads(page);
        return cards.length === desktop.length && cards.every((card) => !card.stacked);
      }, { timeout: CHROME_TIMEOUT_MS }).toBe(true);
      const phone = await meterHeads(page);
      expect(phone.length).toBe(desktop.length);
      for (const card of phone) {
        expect(card.stacked, `${card.label} on one line at ${width}`).toBe(false);
        expect(card.headHeight, `${card.label} head height at ${width}`).toBeLessThan(24);
      }
    }
  } finally {
    await visitor.context.close();
  }
});

test('nits: the new signing secret sits under its label with its copy button clear of the text, and the team table stacks at 720 px', async ({ browser }) => {
  const visitor = await registerBetaConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoAppSettings(page, visitor, 'alerts');
    await saveWebhookUrl(page, SELF_HOOK);
    const secret = page.locator('#cxa-webhook-new-secret');
    await expect(secret).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    const field = await boxOf(secret);
    const label = await boxOf(page.locator('.cxa-webhook-secret-label'));
    expect(label.bottom).toBeLessThanOrEqual(field.top + 1);
    const copy = await boxOf(page.locator('.cxa-webhook-reveal').getByRole('button', { name: 'copy' }));
    expect(intersects(field, copy), 'copy button clear of the secret text').toBe(false);
    const note = await boxOf(page.locator('.cxa-webhook-reveal .cxa-note'));
    expect(note.top).toBeGreaterThanOrEqual(field.bottom - 1);

    await page.setViewportSize({ width: 720, height: 900 });
    await gotoConsole(page, { view: 'settings', section: 'team', project: visitor.projectId });
    const cell = page.locator('.cxu-team .cxk-table tbody td').first();
    await expect(cell).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    expect(await computed(cell, 'display')).toBe('flex');
  } finally {
    await visitor.context.close();
  }
});
