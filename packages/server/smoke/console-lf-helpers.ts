import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { CHROME_TIMEOUT_MS } from './console-helpers';

export type Scheme = 'light' | 'dark';

export const SCHEMES: Scheme[] = ['light', 'dark'];

export async function setScheme(page: Page, scheme: Scheme): Promise<void> {
  await page.emulateMedia({ colorScheme: scheme });
  await expect(page.locator('#root')).toHaveAttribute('data-theme', scheme, { timeout: CHROME_TIMEOUT_MS });
}

export async function shoot(page: Page, name: string): Promise<void> {
  const dir = process.env.LF_SHOTS;
  if (dir) await page.screenshot({ path: `${dir}/${name}.png` });
}

export interface MenuGeometry {
  left: number;
  right: number;
  top: number;
  bottom: number;
  viewportWidth: number;
  viewportHeight: number;
  placement: string | null;
  align: string | null;
  itemsReachable: boolean;
  blockers: string[];
  clippers: string[];
  itemCount: number;
}

export async function menuGeometry(menu: Locator): Promise<MenuGeometry> {
  return menu.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const scope = node.getRootNode() as ShadowRoot;
    const items = Array.from(node.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    const blockers: string[] = [];
    const reachable = items.every((item) => {
      const box = item.getBoundingClientRect();
      const hit = scope.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      const ok = hit !== null && (hit === item || item.contains(hit));
      if (!ok) blockers.push(`${item.textContent} <- ${hit ? `${hit.tagName}.${hit.className}` : 'nothing'}`);
      return ok;
    });
    const holder = node as HTMLElement;
    return {
      left: rect.left,
      right: rect.right,
      top: rect.top,
      bottom: rect.bottom,
      viewportWidth: document.documentElement.clientWidth,
      viewportHeight: document.documentElement.clientHeight,
      placement: holder.getAttribute('data-placement'),
      align: holder.getAttribute('data-align'),
      itemsReachable: reachable,
      blockers,
      clippers: (() => {
        const found: string[] = [];
        for (let up = node.parentElement; up; up = up.parentElement) {
          const style = getComputedStyle(up);
          if (style.overflowX !== 'visible' || style.overflowY !== 'visible') found.push(`${up.tagName}.${up.className} ${style.overflowX}/${style.overflowY}`);
        }
        return found;
      })(),
      itemCount: items.length
    };
  });
}

export function expectOnScreen(geometry: MenuGeometry): void {
  expect(geometry.itemCount).toBeGreaterThan(0);
  expect(geometry.left).toBeGreaterThanOrEqual(0);
  expect(geometry.top).toBeGreaterThanOrEqual(0);
  expect(geometry.right).toBeLessThanOrEqual(geometry.viewportWidth);
  expect(geometry.bottom).toBeLessThanOrEqual(geometry.viewportHeight);
  expect(geometry.itemsReachable).toBe(true);
}
