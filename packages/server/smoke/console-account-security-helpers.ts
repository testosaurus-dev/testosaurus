import { expect } from '@playwright/test';
import type { Browser, BrowserContext, Page, TestInfo } from '@playwright/test';
import { PASSWORD, clientIpFor } from './account-helpers';
import { CHROME_TIMEOUT_MS } from './console-helpers';

export async function capture(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true });
}

export async function inBothThemes(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await expect(page.locator('html')).toHaveAttribute('data-theme', scheme, { timeout: CHROME_TIMEOUT_MS });
    await capture(page, testInfo, `${name}-${scheme}`);
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

export interface SecondDevice {
  context: BrowserContext;
  status: number;
}

export async function signInFromAnotherDevice(browser: Browser, address: string, password: string = PASSWORD): Promise<SecondDevice> {
  const context = await browser.newContext({ extraHTTPHeaders: { 'cf-connecting-ip': clientIpFor(address) } });
  const response = await context.request.post('/api/auth/sign-in/email', { data: { email: address, password } });
  return { context, status: response.status() };
}

export async function signInStatus(browser: Browser, address: string, password: string): Promise<number> {
  const device = await signInFromAnotherDevice(browser, address, password);
  await device.context.close();
  return device.status;
}
