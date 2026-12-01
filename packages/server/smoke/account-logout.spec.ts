import { expect, test } from './console-bf-test';
import type { Page, Request } from '@playwright/test';
import { PASSWORD, registerVerifiedVisitor } from './account-helpers';
import { emailField, frontAlert, passwordField, primary } from './console-auth-helpers';
import { consoleReady, createApp, openAccountMenu } from './console-helpers';
import { SERVER_STEP_TIMEOUT_MS } from './timeouts';

test.describe.configure({ timeout: 120_000 });

const STALE_REQUESTS = ['/api/projects', '/api/issues'];

function nextFrames(page: Page): Promise<void> {
  return page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}

for (const stalePath of STALE_REQUESTS) {
  test(`logging out while ${stalePath} is still in flight leaves one sign-in screen that keeps what the person typed`, async ({ browser }) => {
    const { page, context, address } = await registerVerifiedVisitor(browser, 'logout');
    try {
      await createApp(page, 'Logout App');

      let releaseStale: () => void = () => undefined;
      const afterSignOut = new Promise<void>((resolve) => {
        releaseStale = resolve;
      });
      await page.route((url) => url.pathname === stalePath, async (route) => {
        await afterSignOut;
        await route.continue();
      });
      const sessionChecks = { started: 0, finished: 0 };
      const isSessionCheck = (url: string): boolean => new URL(url).pathname === '/api/auth/get-session';
      const countStarted = (request: Request): void => {
        if (isSessionCheck(request.url())) sessionChecks.started += 1;
      };
      const countFinished = (request: Request): void => {
        if (isSessionCheck(request.url())) sessionChecks.finished += 1;
      };
      page.on('request', countStarted);
      page.on('requestfinished', countFinished);
      page.on('requestfailed', countFinished);

      const staleSent = page.waitForRequest((request) => new URL(request.url()).pathname === stalePath, { timeout: SERVER_STEP_TIMEOUT_MS });
      await page.goto('/dashboard/');
      await staleSent;
      await expect(page.locator('#account-trigger')).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
      await page.evaluate(() => {
        const mounts: number[] = [];
        (window as unknown as { canvasMounts: number[] }).canvasMounts = mounts;
        new MutationObserver((records) => {
          for (const record of records) {
            if (Array.from(record.addedNodes).some((node) => node instanceof HTMLElement && node.matches('div.cxc-canvas'))) mounts.push(performance.now());
          }
        }).observe(document.getElementById('root')!.shadowRoot!, { childList: true, subtree: true });
      });

      const signedOut = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/auth/sign-out', { timeout: SERVER_STEP_TIMEOUT_MS });
      const staleUnauthorized = page.waitForResponse((response) => new URL(response.url()).pathname === stalePath && response.status() === 401, { timeout: SERVER_STEP_TIMEOUT_MS });
      const staleAnswer =
        stalePath === '/api/issues'
          ? Promise.race([
              staleUnauthorized,
              page.waitForEvent('requestfailed', { predicate: (request) => new URL(request.url()).pathname === stalePath, timeout: SERVER_STEP_TIMEOUT_MS })
            ])
          : staleUnauthorized;
      const menu = await openAccountMenu(page);
      await menu.locator('#account-logout').click();
      await signedOut;

      await emailField(page).fill(address);
      await passwordField(page).fill(PASSWORD);
      const checksBeforeStale = sessionChecks.started;
      releaseStale();
      await staleAnswer;
      await nextFrames(page);
      await expect.poll(() => sessionChecks.finished === sessionChecks.started).toBe(true);
      await nextFrames(page);

      await expect(emailField(page)).toHaveValue(address);
      await expect(passwordField(page)).toHaveValue(PASSWORD);
      expect((await frontAlert(page).allTextContents()).join('')).toBe('');
      expect(await page.evaluate(() => (window as unknown as { canvasMounts: number[] }).canvasMounts.length)).toBe(1);
      expect(sessionChecks.started).toBe(checksBeforeStale);

      await primary(page).click();
      await consoleReady(page);
      await expect(page.locator('#account-trigger')).toHaveAttribute('aria-label', `Account menu, ${address}`, { timeout: SERVER_STEP_TIMEOUT_MS });
    } finally {
      await context.close();
    }
  });
}
