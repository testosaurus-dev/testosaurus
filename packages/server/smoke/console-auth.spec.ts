import { expect, test } from './console-bf-test';
import type { Page } from '@playwright/test';
import { PASSWORD, registerVerifiedVisitor } from './account-helpers';
import { CHROME_TIMEOUT_MS, boxOf, computed, gotoConsole, noHorizontalOverflow, openAccountMenu, registerFreeConsoleVisitor } from './console-helpers';
import { emailField, fillSignIn, fillSignUpCanvas, frontAlert, frontHeading, frontNote, noVerticalScroll, openFrontDoor, passwordField, primary, signedOutVisitor } from './console-auth-helpers';

test.describe.configure({ timeout: 120_000 });

const SIGN_UP = '/api/auth/sign-up/email';

async function consoleHome(page: Page): Promise<void> {
  await expect(page.locator('#account-trigger')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await expect(page.locator('.cx-views a.ui-tab[aria-current="page"]')).toBeAttached({ timeout: CHROME_TIMEOUT_MS });
}

test('1. signs up through the canvas with labelled fields and leaves the sign-up form', async ({ browser }) => {
  const visitor = await signedOutVisitor(browser, 'front-up');
  const { page, address } = visitor;
  try {
    await openFrontDoor(page, { auth: 'signup' });
    await expect(frontHeading(page)).toHaveText('›start free');
    await expect(page.getByLabel('name', { exact: true })).toBeVisible();
    await expect(page.locator('.cxc-paper .cxl-promise')).toHaveText([
      'One app, you + 1 teammate, 100 reports a month, all AI-sorted, no card.',
      'Pro is EUR 9 a month, VAT included: 10 apps, unlimited teammates, 1,000 AI-sorted reports a month.'
    ]);
    const sent = page.waitForRequest((request) => request.url().includes(SIGN_UP) && request.method() === 'POST');
    await fillSignUpCanvas(page, 'Front Door Smoke', address, PASSWORD);
    const request = await sent;
    expect(request.postDataJSON()).toMatchObject({ email: address, name: 'Front Door Smoke' });
    await expect(page.locator('.cxc-paper #auth-name')).toHaveCount(0, { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxc-paper #auth-submit')).toHaveCount(0);
  } finally {
    await visitor.context.close();
  }
});

test('2. says the password is wrong, then signs in to the console inbox', async ({ browser }) => {
  const account = await registerFreeConsoleVisitor(browser, 'Front In App');
  const visitor = await signedOutVisitor(browser, 'front-in-again', account.address);
  const { page } = visitor;
  try {
    await openFrontDoor(page);
    await expect(frontHeading(page)).toHaveText('›sign in');
    await fillSignIn(page, account.address, `${PASSWORD}-wrong`);
    await expect(frontAlert(page)).toHaveText('Email or password is incorrect.', { timeout: CHROME_TIMEOUT_MS });
    await expect(emailField(page)).toHaveValue(account.address);
    await passwordField(page).fill(PASSWORD);
    await primary(page).click();
    await consoleHome(page);
    await expect(page.locator('.cxc-canvas')).toHaveCount(0);
    await expect(page.locator('.cx-views a.ui-tab[aria-current="page"]')).toHaveText(/inbox/i);
    await expect.poll(() => new URL(page.url()).searchParams.get('view'), { timeout: CHROME_TIMEOUT_MS }).toBe('inbox');
  } finally {
    await visitor.context.close();
    await account.context.close();
  }
});

test('3. log out lands on the canvas with "You\'re signed out." and the address /dashboard/', async ({ browser }) => {
  const account = await registerFreeConsoleVisitor(browser, 'Front Out App');
  const { page } = account;
  try {
    await gotoConsole(page, { view: 'inbox' });
    const menu = await openAccountMenu(page);
    await menu.locator('#account-logout').click();
    await expect(frontHeading(page)).toHaveText('›sign in', { timeout: CHROME_TIMEOUT_MS });
    await expect(frontNote(page)).toHaveText("You're signed out.");
    const url = new URL(page.url());
    expect(`${url.pathname}${url.search}`).toBe('/dashboard/');
    await expect(page.locator('#root')).toHaveAttribute('data-ui', 'console');
  } finally {
    await account.context.close();
  }
});

test('4. a deep link to billing says where it goes, and signing in lands there', async ({ browser }) => {
  const account = await registerVerifiedVisitor(browser, 'front-deep');
  const visitor = await signedOutVisitor(browser, 'front-deep-again', account.address);
  const { page } = visitor;
  try {
    await openFrontDoor(page, { view: 'settings', section: 'billing' });
    await expect(frontNote(page)).toHaveText('Sign in to open Billing & usage.');
    await fillSignIn(page, account.address, PASSWORD);
    await consoleHome(page);
    await expect(page.locator('h1')).toHaveText(/billing & usage/, { timeout: CHROME_TIMEOUT_MS });
    expect(new URL(page.url()).searchParams.get('section')).toBe('billing');
  } finally {
    await visitor.context.close();
    await account.context.close();
  }
});

for (const scheme of ['light', 'dark'] as const) {
  test(`5. lays the sign-in canvas out without scrolling in the ${scheme} theme`, async ({ browser }) => {
    const visitor = await signedOutVisitor(browser, `front-layout-${scheme}`);
    const { page } = visitor;
    try {
      await page.emulateMedia({ colorScheme: scheme });

      await page.setViewportSize({ width: 1440, height: 900 });
      await openFrontDoor(page);
      const ink = page.locator('.cxc-ink');
      const share = (await boxOf(ink)).width / 1440;
      expect(share).toBeGreaterThan(0.56);
      expect(share).toBeLessThan(0.58);
      expect(await noVerticalScroll(page)).toBe(true);
      expect(await noHorizontalOverflow(page)).toBe(true);
      await expect(page.locator('.cxc-term')).toBeVisible();
      await expect(primary(page)).toBeInViewport();
      const inkColour = await computed(ink, 'background-color');
      const paperColour = await computed(page.locator('.cxc-side'), 'background-color');
      if (scheme === 'light') expect(inkColour).not.toBe(paperColour);

      await page.setViewportSize({ width: 390, height: 844 });
      await openFrontDoor(page);
      await expect(page.locator('.cxc-ink')).toBeVisible();
      await expect(page.locator('.cxc-term')).toBeHidden();
      expect((await boxOf(ink)).height).toBeLessThan(260);
      expect(await noVerticalScroll(page)).toBe(true);
      expect(await noHorizontalOverflow(page)).toBe(true);
      await expect(primary(page)).toBeInViewport();
      expect(await computed(ink, 'background-color')).toBe(inkColour);

      await page.setViewportSize({ width: 720, height: 450 });
      await openFrontDoor(page);
      expect(await noHorizontalOverflow(page)).toBe(true);
      await primary(page).scrollIntoViewIfNeeded();
      await expect(primary(page)).toBeInViewport();
    } finally {
      await visitor.context.close();
    }
  });
}
