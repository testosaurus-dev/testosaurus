import { chromium } from '@playwright/test';
import { expect, test } from './console-bf-test';
import { watchErrors } from './console-bf-helpers';
import { newVisitor, uniqueAddress } from './account-helpers';
import { latestVerificationLink, POLL_WINDOW_MS, signUpUnderFlag } from './console-auth-inbox-helpers';
import { frontHeading, frontNote } from './console-auth-helpers';
import { CHROME_TIMEOUT_MS, consoleReady, gotoConsole, openAccountMenu, registerFreeConsoleVisitor } from './console-helpers';

test.describe.configure({ timeout: 100_000 });

test('sign up, confirm in another tab, continue to the setup takeover, finish later and see the empty inbox', async ({ browser }) => {
  const { context, page, address } = await newVisitor(browser, uniqueAddress('bf-up'));
  try {
    const signedUpAt = Date.now();
    await signUpUnderFlag(page, address, 'Hand Off');
    const link = await latestVerificationLink(address, signedUpAt);
    const opener = await context.newPage();
    await opener.goto(link);
    await page.bringToFront();

    await expect(page.getByRole('heading', { name: 'confirmed' })).toBeVisible({ timeout: POLL_WINDOW_MS });
    await page.getByRole('button', { name: /^Continue setup/ }).click();
    await expect(page).toHaveURL(/view=setup/, { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxc-canvas')).toBeVisible();
    await expect(page.locator('#account-trigger')).toHaveCount(0);
    await expect(page.locator('.cx-views')).toHaveCount(0);

    await page.getByRole('link', { name: /finish later/ }).click();
    await consoleReady(page);
    await expect(page.locator('.cx-views a.ui-tab[aria-current="page"]')).toContainText('inbox');
    await expect(page.getByRole('link', { name: 'set up your app' })).toBeVisible();
    await expect(page.locator('.cxc-canvas')).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('log out: going back inside the document never shows the signed-in shell', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, 'Back Inside');
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await page.locator('.cx-views a.ui-tab', { hasText: 'overview' }).click();
    await expect(page.locator('.cx-views a.ui-tab[aria-current="page"]')).toContainText('overview');
    const menu = await openAccountMenu(page);
    await menu.locator('#account-logout').click();
    await expect(frontHeading(page)).toHaveText('›sign in', { timeout: CHROME_TIMEOUT_MS });
    await expect(frontNote(page)).toHaveText("You're signed out.");

    const signedOutUrl = page.url();
    const response = await page.goBack();
    if (response === null) await expect.poll(() => page.url(), { timeout: CHROME_TIMEOUT_MS }).not.toBe(signedOutUrl);
    expect(page.url()).not.toBe(signedOutUrl);
    expect(new URL(page.url()).searchParams.get('view')).toMatch(/^(inbox|overview)$/);
    await page.waitForTimeout(1500);
    const shown = await page.evaluate(() => {
      const root = document.getElementById('root')?.shadowRoot;
      return {
        signIn: Boolean(root?.querySelector('.cxc-paper #auth-submit')),
        shell: Boolean(root?.getElementById('account-trigger')),
        views: root?.querySelectorAll('.cx-views').length ?? 0
      };
    });
    expect(shown).toEqual({ signIn: true, shell: false, views: 0 });
    const session = (await (await page.request.get('/api/auth/get-session')).json()) as { user?: unknown } | null;
    expect(session?.user ?? null).toBeNull();
  } finally {
    await visitor.context.close();
  }
});

test('log out: coming back from another page through the back-forward cache shows the sign-in screen', async () => {
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    headless: true,
    ignoreDefaultArgs: ['--disable-back-forward-cache'],
    args: ['--enable-features=BackForwardCache']
  });
  const visitor = await registerFreeConsoleVisitor(browser, 'Back Cache');
  const { page } = visitor;
  const watch = watchErrors(page);
  try {
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    const menu = await openAccountMenu(page);
    await menu.locator('#account-logout').click();
    await expect(frontHeading(page)).toHaveText('›sign in', { timeout: CHROME_TIMEOUT_MS });
    await page.evaluate(() => {
      (window as unknown as { __bf: unknown[] }).__bf = [];
      window.addEventListener('pageshow', (event) => (window as unknown as { __bf: unknown[] }).__bf.push(event.persisted));
    });

    await page.goto('/');
    await page.evaluate(() => history.back());
    await expect(frontHeading(page)).toHaveText('›sign in', { timeout: CHROME_TIMEOUT_MS });
    const navigation = await page.evaluate(() => (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming).type);
    const events = await page.evaluate(() => (window as unknown as { __bf?: unknown[] }).__bf ?? null);
    const restored = events !== null && events.includes(true);
    test.info().annotations.push({ type: 'bfcache', description: `navigation type ${navigation}; pageshow persisted events ${JSON.stringify(events)}; restored from cache ${restored}` });
    console.log(`BFCACHE navigation type ${navigation}; pageshow persisted events ${JSON.stringify(events)}; restored from cache ${restored}`);
    expect(await page.locator('#account-trigger').count()).toBe(0);
    watch.expectNone();
  } finally {
    await visitor.context.close();
    await browser.close();
  }
});
