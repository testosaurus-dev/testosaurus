import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { CHROME_TIMEOUT_MS, boxOf, gotoConsole } from './console-helpers';
import type { Box } from './console-helpers';

export type Scheme = 'light' | 'dark';

export const SCHEMES: Scheme[] = ['light', 'dark'];

export async function setScheme(page: Page, scheme: Scheme): Promise<void> {
  await page.emulateMedia({ colorScheme: scheme });
  await expect(page.locator('#root[data-ui="console"]')).toHaveAttribute('data-theme', scheme, { timeout: CHROME_TIMEOUT_MS });
}

export async function openWidget(page: Page, projectId: string): Promise<void> {
  await gotoConsole(page, { view: 'settings', section: 'widget', project: projectId });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('›widget', { timeout: CHROME_TIMEOUT_MS });
  await expect(page.locator('#widget-preview #panel, #widget-preview #fab').first()).toBeAttached({ timeout: CHROME_TIMEOUT_MS });
}

export function tab(page: Page, name: string): Locator {
  return page.getByRole('tab', { name, exact: true });
}

export function segment(page: Page, group: string, name: string): Locator {
  return page.getByRole('group', { name: group, exact: true }).getByRole('button', { name, exact: true });
}

export function launcherCard(page: Page, value: 'dino' | 'bubble' | 'pill'): Locator {
  return page.locator(`#cxw-launcher-${value}`);
}

export function tagTexts(page: Page): Locator {
  return page.locator('#cxw-tag-list .cxw-tag-text');
}

export async function addTag(page: Page, label: string): Promise<void> {
  await tab(page, 'wording').click();
  await page.locator('#cxw-tag-label').fill(label);
  await page.locator('#cxw-tag-add').click();
}

export async function saveWidget(page: Page): Promise<void> {
  await page.locator('#cxw-save').click();
  await expect(page.locator('.cxw-page .cxk-status')).toHaveText('✓ saved', { timeout: CHROME_TIMEOUT_MS });
}

export interface Geometry {
  editor: Box;
  preview: Box;
  frame: Box;
  panel: Box | null;
  topbar: Box;
  status: Box | null;
  viewport: { width: number; height: number };
}

export async function geometry(page: Page): Promise<Geometry> {
  const viewport = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
  const panel = page.locator('#widget-preview #panel');
  const status = page.locator('.cx-shell > .status-bar');
  return {
    editor: await boxOf(page.locator('#cxw-editor')),
    preview: await boxOf(page.locator('.cxw-preview')),
    frame: await boxOf(page.locator('#widget-preview')),
    panel: (await panel.count()) > 0 && (await panel.first().isVisible()) ? await boxOf(panel.first()) : null,
    topbar: await boxOf(page.locator('.cx-topbar')),
    status: (await status.count()) > 0 && (await status.first().isVisible()) ? await boxOf(status.first()) : null,
    viewport
  };
}

export function overlaps(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

export async function scrollTo(page: Page, where: 'top' | 'end'): Promise<void> {
  await page.evaluate((target) => {
    window.scrollTo(0, target === 'end' ? document.documentElement.scrollHeight : 0);
  }, where);
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}

export async function barsOnTopOfPreview(page: Page): Promise<{ topbar: boolean; status: boolean }> {
  return page.evaluate(() => {
    const scope = document.getElementById('root')!.shadowRoot!;
    const frame = scope.querySelector<HTMLElement>('#widget-preview')!.getBoundingClientRect();
    const x = Math.round(frame.left + frame.width / 2);
    const covers = (selector: string): boolean => {
      const bar = scope.querySelector<HTMLElement>(selector);
      if (!bar) return true;
      const rect = bar.getBoundingClientRect();
      if (rect.height === 0) return true;
      const hit = scope.elementFromPoint(x, rect.top + rect.height / 2);
      return hit !== null && (hit === bar || bar.contains(hit));
    };
    return { topbar: covers('.cx-topbar'), status: covers('.cx-shell > .status-bar') };
  });
}
