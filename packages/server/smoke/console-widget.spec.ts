import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { CHROME_TIMEOUT_MS, computed, noHorizontalOverflow, openMobileSession, registerBetaConsoleVisitor, registerFreeConsoleVisitor, reloadConsole } from './console-helpers';
import type { ConsoleVisitor } from './console-helpers';
import { addTag, barsOnTopOfPreview, SCHEMES, setScheme, geometry, launcherCard, openWidget, overlaps, saveWidget, scrollTo, segment, tab, tagTexts } from './console-widget-helpers';

test.describe.configure({ timeout: 170_000 });

const APP = 'Pocket Recipes';

function params(page: Page): URLSearchParams {
  return new URL(page.url()).searchParams;
}

async function tokenColor(locator: Locator, token: string): Promise<string> {
  return locator.evaluate((node, name) => {
    const probe = document.createElement('span');
    probe.style.color = `var(${name})`;
    node.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, token);
}

let free: ConsoleVisitor;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(170_000);
  free = await registerFreeConsoleVisitor(browser, APP);
});

test.afterAll(async () => {
  await free?.context.close();
});

test('a beta visitor edits the widget, adds a tag, saves and finds it all after a reload, with no pro tags', async ({ browser }) => {
  const visitor = await registerBetaConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await openWidget(page, visitor.projectId);
    await expect(page.getByRole('tab')).toHaveText(['launcher', 'appearance', 'wording', 'capture']);
    await expect(page.locator('#widget-preview')).toBeVisible();
    await expect(page.locator('.cxw-label .tag')).toHaveCount(0);
    await expect(page.locator('.cxw-pro-note')).toHaveCount(0);

    await launcherCard(page, 'bubble').click();
    await expect(launcherCard(page, 'bubble')).toHaveAttribute('aria-pressed', 'true');
    const selected = segment(page, 'position', 'right');
    await expect(selected).toHaveAttribute('aria-pressed', 'true');
    expect(await computed(selected, 'border-top-color')).not.toBe('rgba(0, 0, 0, 0)');
    expect(await computed(selected, 'font-weight')).toBe('600');
    expect(await computed(segment(page, 'position', 'left'), 'border-top-color')).toBe('rgba(0, 0, 0, 0)');
    await segment(page, 'position', 'left').click();
    await expect(page.locator('.cxw-caption')).toHaveText('Bubble launcher · bottom left · dark surface');
    await addTag(page, 'checkout');
    await expect(tagTexts(page)).toHaveText(['bug', 'confusing', 'idea', 'checkout']);
    await saveWidget(page);
    await expect(page.locator('.cxw-page .cxk-status')).toHaveText('', { timeout: CHROME_TIMEOUT_MS });

    await reloadConsole(page);
    await expect(launcherCard(page, 'bubble')).toHaveAttribute('aria-pressed', 'true', { timeout: CHROME_TIMEOUT_MS });
    await expect(segment(page, 'position', 'left')).toHaveAttribute('aria-pressed', 'true');
    await tab(page, 'wording').click();
    await expect(tagTexts(page)).toHaveText(['bug', 'confusing', 'idea', 'checkout']);
    await expect(page.locator('.cxw-label .tag')).toHaveCount(0);
  } finally {
    await visitor.context.close();
  }
});

test('a free visitor sees [pro] on the paid controls and see plans lands on billing', async () => {
  const { page } = free;
  await openWidget(page, free.projectId);
  await tab(page, 'appearance').click();
  await expect(page.locator('.cxw-label .tag').first()).toHaveText('[pro]');
  await expect(page.locator('#cxw-panel-appearance .cxw-label', { hasText: 'accent color' }).locator('.tag')).toHaveText('[pro]');
  await tab(page, 'wording').click();
  await expect(page.locator('#cxw-panel-wording .cxw-label', { hasText: 'feedback tags' }).locator('.tag')).toHaveText('[pro]');
  const plans = page.locator('.cxw-pro-note').getByRole('link', { name: 'see plans ↗' });
  await expect(plans).toBeVisible();
  expect(await computed(plans, 'color')).toBe(await tokenColor(page.locator('.cxw-page'), '--text'));
  await plans.click();
  await expect.poll(() => params(page).get('section'), { timeout: CHROME_TIMEOUT_MS }).toBe('billing');
  expect(params(page).get('view')).toBe('settings');
});

test('a free visitor saves the basics, and unsaved changes are guarded by the console prompt', async () => {
  const { page } = free;
  await openWidget(page, free.projectId);
  await launcherCard(page, 'pill').click();
  await expect(page.locator('#cxw-save')).toBeEnabled();
  await saveWidget(page);
  await reloadConsole(page);
  await expect(launcherCard(page, 'pill')).toHaveAttribute('aria-pressed', 'true', { timeout: CHROME_TIMEOUT_MS });

  await tab(page, 'appearance').click();
  await page.getByRole('button', { name: 'accent color #22d3ee', exact: true }).click();
  await expect(page.getByRole('link', { name: 'see plans ↗' }).last()).toBeVisible();
  await expect(page.locator('.cxw-hint')).toHaveText("Pro changes stay a preview and aren't applied to your site.");
  await expect(page.locator('.cxw-draft')).toHaveText('unsaved changes · includes Pro preview');
  const nav = page.getByRole('navigation', { name: 'Settings sections', exact: true });
  await nav.getByRole('link', { name: 'general', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Leave without saving?' });
  await expect(dialog).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await expect(dialog).toContainText('Leave without saving?');
  await expect(page.locator('#settings-discard-dialog')).toHaveCount(0);
  expect(params(page).get('section')).toBe('widget');
  await dialog.getByRole('button', { name: 'stay' }).click();
  await expect(dialog).toHaveCount(0);
  expect(params(page).get('section')).toBe('widget');

  await nav.getByRole('link', { name: 'general', exact: true }).click();
  await page.getByRole('dialog', { name: 'Leave without saving?' }).getByRole('button', { name: 'discard changes', exact: true }).click();
  await expect.poll(() => params(page).get('section'), { timeout: CHROME_TIMEOUT_MS }).toBe('general');
});

test('the preview sits beside the controls inside the window and never over the console bars, in both themes', async () => {
  const { page } = free;
  for (const size of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }, { width: 1280, height: 800 }]) {
    await page.setViewportSize(size);
    await openWidget(page, free.projectId);
    for (const scheme of SCHEMES) {
      await setScheme(page, scheme);
      for (const where of ['top', 'end'] as const) {
        await scrollTo(page, where);
        const label = `${size.width}x${size.height} ${scheme} ${where}`;
        const box = await geometry(page);
        expect(box.preview.left, `preview right of controls at ${label}`).toBeGreaterThanOrEqual(box.editor.right - 1);
        expect(box.preview.top, `preview top within the controls rows at ${label}`).toBeLessThan(box.editor.bottom);
        const statusHeight = box.status?.height ?? 0;
        expect(box.preview.bottom, `preview bottom inside the window at ${label}`).toBeLessThanOrEqual(box.viewport.height - statusHeight + 1);
        expect(box.preview.top, `preview below the top bar at ${label}`).toBeGreaterThanOrEqual(box.topbar.bottom - 1);
        if (box.panel) {
          expect(overlaps(box.panel, box.topbar), `panel over the top bar at ${label}`).toBe(false);
          if (box.status) expect(overlaps(box.panel, box.status), `panel over the status bar at ${label}`).toBe(false);
          expect(box.panel.bottom, `panel inside the frame at ${label}`).toBeLessThanOrEqual(box.frame.bottom + 1);
          expect(box.panel.top, `panel inside the frame at ${label}`).toBeGreaterThanOrEqual(box.frame.top - 1);
        }
      }
    }
  }
});

test('on a phone the preview comes first in one column with no horizontal overflow, and every tab is reachable', async ({ browser }) => {
  const session = await openMobileSession(browser, free);
  const { page } = session;
  try {
    await openWidget(page, free.projectId);
    expect(await noHorizontalOverflow(page), 'overflow on widget').toBe(true);
    const box = await geometry(page);
    expect(box.preview.top, 'preview above the controls').toBeLessThan(box.editor.top);
    expect(box.preview.bottom).toBeLessThanOrEqual(box.editor.top + 1);
    expect(Math.abs(box.preview.left - box.editor.left)).toBeLessThan(2);
    expect(box.preview.right).toBeLessThanOrEqual(box.viewport.width);
    for (const name of ['launcher', 'appearance', 'wording', 'capture']) {
      await tab(page, name).click();
      await expect(page.locator(`#cxw-panel-${name}`)).toBeVisible();
      expect(await noHorizontalOverflow(page), `overflow on ${name}`).toBe(true);
    }
    await expect(page.locator('.cxw-preview-toggle')).toBeVisible();
    await page.locator('.cxw-preview-toggle').click();
    await expect(page.locator('#cxw-preview-body')).toBeHidden();
    await page.locator('.cxw-preview-toggle').click();
    await expect(page.locator('#cxw-preview-body')).toBeVisible();
    await scrollTo(page, 'end');
    const hits = await barsOnTopOfPreview(page);
    expect(hits.topbar, 'top bar above the preview').toBe(true);
    expect(hits.status, 'status bar above the preview').toBe(true);
  } finally {
    await session.context.close();
  }
});

test('at 200 percent zoom the editor and its actions stay reachable', async () => {
  const { page } = free;
  await page.setViewportSize({ width: 720, height: 450 });
  await openWidget(page, free.projectId);
  expect(await noHorizontalOverflow(page), 'overflow at 720x450').toBe(true);
  await tab(page, 'wording').click();
  await page.locator('#cxw-title').scrollIntoViewIfNeeded();
  await expect(page.locator('#cxw-title')).toBeVisible();
  await page.locator('#cxw-reset').scrollIntoViewIfNeeded();
  await expect(page.locator('#cxw-reset')).toBeVisible();
  await scrollTo(page, 'end');
  const hits = await barsOnTopOfPreview(page);
  expect(hits.topbar).toBe(true);
  expect(hits.status).toBe(true);
});
