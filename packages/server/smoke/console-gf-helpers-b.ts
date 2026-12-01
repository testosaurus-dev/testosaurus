import type { Locator, Page } from '@playwright/test';
import { boxOf } from './console-helpers';
import type { Box } from './console-helpers';

export function intersects(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

export async function horizontallyClipped(locator: Locator): Promise<boolean> {
  return locator.evaluate((node) => node.scrollWidth > node.clientWidth + 1);
}

export async function lastWordVisible(locator: Locator): Promise<boolean> {
  return locator.evaluate((node) => {
    const text = node.textContent ?? '';
    const word = text.trim().split(/\s+/).pop() ?? '';
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const last = walker.nextNode();
    if (!last || word === '') return false;
    const content = last.textContent ?? '';
    const start = content.lastIndexOf(word);
    const range = document.createRange();
    range.setStart(last, start);
    range.setEnd(last, start + word.length);
    const rect = range.getBoundingClientRect();
    const frame = node.getBoundingClientRect();
    return rect.width > 0 && rect.right <= frame.right + 1 && rect.left >= frame.left - 1;
  });
}

export async function meterTrackTops(page: Page): Promise<number[]> {
  return page.locator('.cxu-bill-meters:not(.cxu-bill-limit-meters) .ui-meter .ui-meter-track').evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().top)));
}

export async function usageSummary(page: Page, label: string): Promise<string> {
  const meter = page.locator('.cxu-bill .ui-meter').filter({ has: page.locator('.ui-meter-label', { hasText: new RegExp(`^${label}$`) }) });
  return ((await meter.locator('.ui-meter-value').textContent()) ?? '').replace(/\s+/g, ' ').trim();
}

export interface PreviewBoxes {
  panel: Box;
  submit: Box;
  branding: Box | null;
  fab: Box;
  frame: Box;
}

export async function previewBoxes(page: Page): Promise<PreviewBoxes> {
  const frame = await boxOf(page.locator('#widget-preview'));
  const panel = await boxOf(page.locator('#widget-preview #panel'));
  const submit = await boxOf(page.locator('#widget-preview #submit'));
  const fab = await boxOf(page.locator('#widget-preview #fab'));
  const brandingLocator = page.locator('#widget-preview #branding');
  const branding = (await brandingLocator.count()) > 0 ? await boxOf(brandingLocator.first()) : null;
  return { panel, submit, branding, fab, frame };
}

export async function previewPanelScrolls(page: Page): Promise<boolean> {
  return page.locator('#widget-preview #panel').evaluate((panel) => {
    const nodes = [panel, ...Array.from(panel.querySelectorAll<HTMLElement>('*'))];
    return nodes.some((node) => {
      const style = getComputedStyle(node);
      return (style.overflowY === 'auto' || style.overflowY === 'scroll' || style.overflowY === 'hidden') && node.scrollHeight > node.clientHeight + 1;
    });
  });
}

export interface ChromeHits {
  topbar: string;
  status: string;
  topbarHit: boolean;
  statusHit: boolean;
}

export async function chromeHitsAbovePreview(page: Page): Promise<ChromeHits> {
  return page.evaluate(() => {
    const scope = document.getElementById('root')!.shadowRoot!;
    const frame = scope.querySelector<HTMLElement>('#widget-preview')!.getBoundingClientRect();
    const x = Math.round(frame.left + frame.width / 2);
    const probe = (selector: string): { text: string; ok: boolean } => {
      const bar = scope.querySelector<HTMLElement>(selector);
      if (!bar) return { text: `missing ${selector}`, ok: false };
      const rect = bar.getBoundingClientRect();
      const hit = scope.elementFromPoint(x, rect.top + rect.height / 2);
      const ok = hit !== null && (hit === bar || bar.contains(hit));
      return { text: hit ? `${hit.tagName}.${hit.className} at ${x},${Math.round(rect.top + rect.height / 2)}` : 'nothing', ok };
    };
    const top = probe('.cx-topbar');
    const status = probe('.cx-shell > .status-bar, .cx-status-slot');
    return { topbar: top.text, status: status.text, topbarHit: top.ok, statusHit: status.ok };
  });
}

export async function scrollDocument(page: Page, where: 'top' | 'end'): Promise<void> {
  await page.evaluate((target) => {
    window.scrollTo(0, target === 'end' ? document.documentElement.scrollHeight : 0);
  }, where);
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}

export interface MeterHead {
  label: string;
  stacked: boolean;
  headHeight: number;
  cardHeight: number;
}

export async function meterHeads(page: Page): Promise<MeterHead[]> {
  return page.locator('.cxu-bill-meters > .ui-meter').evaluateAll((nodes) => nodes.map((node) => {
    const label = node.querySelector<HTMLElement>('.ui-meter-label')!.getBoundingClientRect();
    const value = node.querySelector<HTMLElement>('.ui-meter-value')!.getBoundingClientRect();
    const head = node.querySelector<HTMLElement>('.ui-meter-head')!.getBoundingClientRect();
    return {
      label: node.querySelector<HTMLElement>('.ui-meter-label')!.textContent ?? '',
      stacked: value.top >= label.bottom - 1,
      headHeight: Math.round(head.height),
      cardHeight: Math.round(node.getBoundingClientRect().height),
    };
  }));
}
