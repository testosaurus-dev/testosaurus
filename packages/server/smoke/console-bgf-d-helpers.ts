import type { Locator, Page } from '@playwright/test';
import { boxOf } from './console-helpers';
import type { Box } from './console-helpers';

export function overlaps(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

export async function clipped(locator: Locator): Promise<boolean> {
  return locator.evaluate((node) => node.scrollWidth > node.clientWidth + 1);
}

export async function lineCount(locator: Locator): Promise<number> {
  return locator.evaluate((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return new Set(Array.from(range.getClientRects()).filter((rect) => rect.width > 0).map((rect) => Math.round(rect.top))).size;
  });
}

export async function boxesOf(locator: Locator): Promise<Box[]> {
  const boxes: Box[] = [];
  for (const item of await locator.all()) boxes.push(await boxOf(item));
  return boxes;
}

export async function settingsBodyShare(page: Page): Promise<number> {
  const body = await boxOf(page.locator('.cx-settings-body'));
  return body.width / (await page.evaluate(() => window.innerWidth));
}
