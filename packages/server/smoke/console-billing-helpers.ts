import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { CHROME_TIMEOUT_MS, gotoConsole, openAccountMenu } from './console-helpers';

export async function openBilling(page: Page, projectId: string): Promise<void> {
  await gotoConsole(page, { view: 'settings', section: 'billing', project: projectId });
  await expect(page.locator('.cxu-bill .cxu-bill-usage')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
}

export function meterNamed(page: Page, label: string): Locator {
  return page.locator('.cxu-bill .ui-meter').filter({ has: page.locator('.ui-meter-label', { hasText: new RegExp(`^${label}$`) }) });
}

export async function setTheme(page: Page, mode: 'light' | 'dark'): Promise<void> {
  const menu = await openAccountMenu(page);
  await menu.getByRole('group', { name: 'appearance' }).getByRole('button', { name: mode, exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
  await page.keyboard.press('Escape');
}

export interface ColourReport {
  text: string;
  fills: string[];
  offenders: string[];
}

export async function colourReport(page: Page): Promise<ColourReport> {
  return page.evaluate(() => {
    const host = document.getElementById('root')!.shadowRoot!;
    const root = host.querySelector<HTMLElement>('.cxu-bill')!;
    const probe = (token: string): string => {
      const span = document.createElement('span');
      span.style.color = `var(${token})`;
      root.append(span);
      const value = getComputedStyle(span).color;
      span.remove();
      return value;
    };
    const text = probe('--text');
    const warning = new Map<string, string>();
    for (const token of ['--danger', '--sev-critical', '--sev-high', '--sev-medium']) warning.set(probe(token), token);
    const offenders: string[] = [];
    const fills: string[] = [];
    for (const meter of Array.from(root.querySelectorAll<HTMLElement>('.ui-meter[data-full="true"]'))) offenders.push(`full meter ${meter.textContent ?? ''}`);
    for (const fill of Array.from(root.querySelectorAll<HTMLElement>('.ui-meter-fill'))) fills.push(getComputedStyle(fill).backgroundColor);
    for (const node of Array.from(root.querySelectorAll<HTMLElement>('*'))) {
      if (node.closest('.cxu-bill-details')) continue;
      const style = getComputedStyle(node);
      for (const property of ['color', 'backgroundColor', 'borderTopColor', 'borderLeftColor'] as const) {
        const token = warning.get(style[property]);
        if (token) offenders.push(`${node.tagName.toLowerCase()}.${node.className} ${property} ${token}`);
      }
    }
    return { text, fills, offenders };
  });
}
