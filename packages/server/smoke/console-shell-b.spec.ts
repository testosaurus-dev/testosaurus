import { expect, test } from './console-bf-test';
import { CHROME_TIMEOUT_MS, boxOf, consoleUrl, registerFreeConsoleVisitor, openAccountMenu } from './console-helpers';
import { DESKTOP, PHONE, expectChromeGone, params, registerOwnerWithoutApp, signInOperator } from './console-shell-b-helpers';
import { signedInUserEmail } from './account-helpers';

test.describe.configure({ timeout: 120_000 });

test('1. a new owner with no app lands on a chrome-less setup page, and with setup put off the inbox offers it first', async ({ browser }) => {
  const visitor = await registerOwnerWithoutApp(browser);
  const { page } = visitor;
  try {
    for (const size of [DESKTOP, PHONE]) {
      await page.setViewportSize(size);
      await page.goto(consoleUrl());
      await expect.poll(() => params(page).get('view'), { timeout: CHROME_TIMEOUT_MS }).toBe('setup');
      await expect(page.locator('#root')).toHaveAttribute('data-ui', 'console');
      expect(params(page).has('project')).toBe(false);
      await expect(page).toHaveTitle(/Testosaurus$/);
      await expect(page.getByRole('link', { name: 'Skip to setup', exact: true })).toHaveCount(1);
      await expectChromeGone(page, size);
    }

    await page.setViewportSize(DESKTOP);
    await page.evaluate(() => sessionStorage.setItem('testosaurus.setupLater', '1'));
    await page.goto(consoleUrl());
    await expect.poll(() => params(page).get('view'), { timeout: CHROME_TIMEOUT_MS }).toBe('inbox');
    await expect(page.locator('.cx-shell')).not.toHaveAttribute('data-takeover', '');
    await expect(page.locator('header.cx-topbar')).toBeVisible();
    const setup = page.getByRole('link', { name: 'set up your app', exact: true });
    await expect(setup).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(setup).toHaveClass(/ui-btn-primary/);
    await expect(page.getByRole('button', { name: 'create app', exact: true })).toHaveCount(0);
    await expect(setup).toHaveAttribute('href', /view=setup/);

    await setup.click();
    await expect.poll(() => params(page).get('view'), { timeout: CHROME_TIMEOUT_MS }).toBe('setup');
    await expectChromeGone(page, DESKTOP);
    await page.goBack();
    await expect.poll(() => params(page).get('view'), { timeout: CHROME_TIMEOUT_MS }).toBe('inbox');
    await expect(page.locator('.cx-shell')).not.toHaveAttribute('data-takeover', '');
    await expect(page.locator('header.cx-topbar')).toBeVisible();
  } finally {
    await visitor.context.close();
  }
});

test('2. logging out from the account menu shows the sign-in screen and leaves no app in the address', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, 'Pocket Recipes');
  const { page } = visitor;
  try {
    await page.goto(consoleUrl({ project: visitor.projectId, view: 'overview' }));
    await expect(page.locator('#account-trigger')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    expect(params(page).get('project')).toBe(visitor.projectId);
    const menu = await openAccountMenu(page);
    await expect(menu).toBeVisible();
    await page.locator('#account-logout').click();
    await expect(page.locator('#auth-submit')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('#account-trigger')).toHaveCount(0);
    expect(params(page).has('project')).toBe(false);
    expect(new URL(page.url()).pathname).toBe('/dashboard/');
    expect(await signedInUserEmail(page)).toBe('');
  } finally {
    await visitor.context.close();
  }
});

test('3. the operator beta page sits in the console operator container', async ({ browser }) => {
  const operator = await signInOperator(browser);
  const { page } = operator;
  try {
    await page.goto(consoleUrl({ view: 'beta' }));
    const screen = page.locator('.cx-screen.cxy-operator');
    await expect(screen).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(screen.getByRole('heading', { name: 'Beta access', level: 1, exact: true })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    expect(params(page).get('view')).toBe('beta');
    await expect(page.locator('.cxy-operator')).toHaveCount(1);
  } finally {
    await operator.context.close();
  }
});

test('4. the invite page has a visually hidden main heading named Join workspace', async ({ browser }) => {
  const visitor = await registerOwnerWithoutApp(browser);
  const { page } = visitor;
  try {
    await page.goto(consoleUrl({ invite: 'f'.repeat(32) }));
    await expect.poll(() => params(page).get('view'), { timeout: CHROME_TIMEOUT_MS }).toBe('invite');
    const heading = page.getByRole('heading', { name: 'Join workspace', level: 1, exact: true });
    await expect(heading).toHaveCount(1, { timeout: CHROME_TIMEOUT_MS });
    await expect(heading).toHaveAttribute('tabindex', '-1');
    const box = await boxOf(heading);
    expect(box.width).toBeLessThanOrEqual(1);
    expect(box.height).toBeLessThanOrEqual(1);
    await expect(page.locator('.cx-screen h1')).toHaveCount(1);
    await expect(page).toHaveTitle('Join workspace · Testosaurus');
  } finally {
    await visitor.context.close();
  }
});
