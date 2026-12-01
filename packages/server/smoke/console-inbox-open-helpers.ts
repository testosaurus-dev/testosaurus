import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { CHROME_TIMEOUT_MS, boxOf, focusedMatches, gotoConsole, noHorizontalOverflow } from './console-helpers';
import type { Box } from './console-helpers';

export const ROW_LINKS = '.cx-screen [role="listitem"] a[href*="&id="], .cx-screen [role="listitem"] a[href*="?id="]';

export function rowLinks(page: Page): Locator {
  return page.locator(ROW_LINKS);
}

export function pane(page: Page): Locator {
  return page.locator('aside.cx-pane');
}

export function paneBarId(page: Page): Locator {
  return page.locator('aside.cx-pane .cx-pane-id');
}

export function openPage(page: Page): Locator {
  return page.locator('.cxm-page');
}

export function backToInbox(page: Page): Locator {
  return openPage(page).getByText('← inbox').first();
}

export function openedId(page: Page): string | null {
  return new URL(page.url()).searchParams.get('id');
}

export async function rowIdAt(page: Page, index: number): Promise<string> {
  const href = await rowLinks(page).nth(index).getAttribute('href');
  const id = href ? new URL(href, page.url()).searchParams.get('id') : null;
  expect(id, `row ${index} links to an issue`).not.toBeNull();
  return id ?? '';
}

export async function openInbox(page: Page, projectId: string, rows: number): Promise<void> {
  await gotoConsole(page, { view: 'inbox', project: projectId });
  await expect(rowLinks(page)).toHaveCount(rows, { timeout: CHROME_TIMEOUT_MS });
}

export async function focusIsOnRow(page: Page, id: string): Promise<boolean> {
  return focusedMatches(page, `[role="listitem"] a[href*="id=${id}"]`);
}

export async function chromeVisible(page: Page): Promise<{ topbar: boolean; tabbar: boolean }> {
  return { topbar: await page.locator('.cx-topbar').isVisible(), tabbar: await page.locator('.cx-tabbar').isVisible() };
}

export async function rowsFitColumn(page: Page): Promise<boolean> {
  const column = await boxOf(page.locator('.cx-workspace > .cx-screen'));
  const count = await rowLinks(page).count();
  for (let index = 0; index < count; index += 1) {
    const box: Box = await boxOf(rowLinks(page).nth(index));
    if (box.left < column.left - 1 || box.right > column.right + 1) return false;
  }
  return true;
}

export async function paneBesideList(page: Page): Promise<boolean> {
  const list = await boxOf(page.locator('.cx-workspace > .cx-screen'));
  const side = await boxOf(pane(page));
  return list.right <= side.left + 1 && Math.abs(list.top - side.top) < 120;
}

export async function fitsViewport(page: Page): Promise<boolean> {
  return noHorizontalOverflow(page);
}
