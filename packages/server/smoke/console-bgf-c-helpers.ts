import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { boxOf } from './console-helpers';
import type { Box } from './console-helpers';

const EDGE = 0.5;

export function expectInside(inner: Box, outer: Box, label: string): void {
  expect(inner.left, `${label} left`).toBeGreaterThanOrEqual(outer.left - EDGE);
  expect(inner.right, `${label} right`).toBeLessThanOrEqual(outer.right + EDGE);
  expect(inner.top, `${label} top`).toBeGreaterThanOrEqual(outer.top - EDGE);
  expect(inner.bottom, `${label} bottom`).toBeLessThanOrEqual(outer.bottom + EDGE);
}

export async function expectNoVerticalOverlap(upper: Locator, lower: Locator, label: string): Promise<void> {
  const above = await boxOf(upper);
  const below = await boxOf(lower);
  expect(below.top, label).toBeGreaterThanOrEqual(above.bottom - EDGE);
}

export async function showsEverything(locator: Locator): Promise<{ scrollWidth: number; clientWidth: number; scrollHeight: number; clientHeight: number }> {
  return locator.evaluate((node) => ({ scrollWidth: node.scrollWidth, clientWidth: node.clientWidth, scrollHeight: node.scrollHeight, clientHeight: node.clientHeight }));
}

export async function lineHeightOf(locator: Locator): Promise<number> {
  return locator.evaluate((node) => Number.parseFloat(getComputedStyle(node).lineHeight));
}

export async function terminalEvents(page: Page): Promise<Array<{ glyph: string; text: string; time: string }>> {
  return page.locator('.cxc-term-body .cxc-line').evaluateAll((lines) => lines
    .map((line) => ({
      glyph: line.querySelector('.cxc-glyph')?.textContent ?? '',
      text: (line.querySelector('.cxc-text')?.textContent ?? line.textContent ?? '').replace(/\s+/g, ' ').trim(),
      time: line.querySelector('.cxc-time')?.textContent ?? ''
    }))
    .filter((line) => line.glyph !== '…'));
}
