import { expect, test } from './console-bf-test';
import type { Page } from '@playwright/test';
import { PASSWORD, VERIFY_LINK, registerVerifiedVisitor, uniqueAddress, verificationMail } from './account-helpers';
import {
  CHROME_TIMEOUT_MS,
  boxOf,
  consoleReady,
  consoleUrl,
  createApp,
  noHorizontalOverflow
} from './console-helpers';
import {
  DEAD_RESET_PATH,
  DEAD_VERIFY_PATH,
  NEW_PASSWORD,
  alteredToken,
  askForReset,
  clockCandidates,
  enterRecoveryAt,
  newDoor,
  openForgot,
  submitForgot,
  openSignedOutDoor,
  resetLinkOf,
  resetMail,
  shoot
} from './console-auth-recovery-helpers';
import { linkMatching } from './mail';

test.describe.configure({ timeout: 90_000 });

const RESET_DEAD_BODY = 'This reset link was already used or has expired. Links work for one hour and only once.';
const VERIFY_DEAD_BODY = "That confirmation link expired or was already used. Enter your email and we'll send a fresh one. If you already confirmed, just sign in.";

function title(page: Page) {
  return page.locator('.cxc-title');
}

test('forgot, a second tab, the mailed reset link across a reload, auto sign-in with the toast, then the dead link', async ({ browser }) => {
  const owner = await registerVerifiedVisitor(browser, 'recovery');
  await createApp(owner.page, 'Recovery App');
  const address = owner.address;

  const first = await newDoor(browser);
  const requestedAt = Date.now();
  await openSignedOutDoor(first.page);
  await askForReset(first.page, address);
  await expect(first.page.locator('#cxr-sent-body')).toHaveText(`If an account exists for ${address}, a reset link is on its way. It works for one hour.`);
  await expect(first.page.locator('#cxr-sent-status')).toContainText('You can ask for another at');
  await expect(first.page.locator('#cxr-again')).toHaveAttribute('aria-disabled', 'true');
  await expect(title(first.page)).toContainText('check your inbox');
  expect(await first.page.title()).toBe('Check your inbox · Testosaurus');

  const second = await newDoor(browser);
  await openSignedOutDoor(second.page);
  await askForReset(second.page, address);
  const spacing = await second.page.locator('#cxr-sent-body').innerText();
  expect(spacing).toContain(`If an account exists for ${address}, a reset link was sent at `);
  expect(spacing).toContain('Check your inbox and spam.');
  expect(clockCandidates(requestedAt, 60_000).some((clock) => spacing.includes(`sent at ${clock}.`))).toBe(true);
  await expect(second.page.locator('#cxr-sent-status')).toContainText('You can ask for another at');
  await second.context.close();

  const mail = await resetMail(address, requestedAt);
  const link = resetLinkOf(mail);
  await first.page.goto(link);
  await expect(title(first.page)).toContainText('choose a new password', { timeout: CHROME_TIMEOUT_MS });
  expect(await first.page.title()).toBe('Choose a new password · Testosaurus');
  expect(first.page.url()).not.toContain('token=');
  await first.page.reload();
  await expect(title(first.page)).toContainText('choose a new password', { timeout: CHROME_TIMEOUT_MS });
  await expect(first.page.locator('#cxr-password')).toBeFocused();

  await first.page.locator('#cxr-password').fill('short');
  await first.page.locator('#cxr-submit').click();
  await expect(first.page.locator('.field-error')).toContainText('Use at least 8 characters.');
  await first.page.locator('#cxr-password').fill(NEW_PASSWORD);
  await first.page.locator('#cxr-submit').click();
  await consoleReady(first.page);
  await expect(first.page.locator('.cx-views a.ui-tab[aria-current="page"]')).toContainText('inbox');
  await expect(first.page.locator('#cx-toasts')).toContainText("password changed · you're signed in");
  expect(first.page.url()).not.toContain('token=');
  expect(await first.page.evaluate(() => sessionStorage.getItem('testosaurus.queuedToast'))).toBeNull();
  await first.page.reload();
  await consoleReady(first.page);
  await expect(first.page.locator('#cx-toasts')).not.toContainText("password changed · you're signed in");

  const dead = await newDoor(browser);
  await openSignedOutDoor(dead.page);
  await enterRecoveryAt(dead.page, link);
  await expect(title(dead.page)).toContainText('link expired', { timeout: CHROME_TIMEOUT_MS });
  await expect(dead.page.locator('.cxr-body')).toHaveText(RESET_DEAD_BODY);
  expect(await dead.page.title()).toBe('Link expired · Testosaurus');
  expect(dead.page.url()).not.toMatch(/[?&](link|error)=/);
  await dead.page.locator('#cxr-email').fill(address);
  await dead.page.locator('#cxr-submit').click();
  await expect(dead.page.locator('#cxr-sent-body')).toContainText(`If an account exists for ${address}, a reset link was sent at `, { timeout: CHROME_TIMEOUT_MS });

  await dead.context.close();
  await first.context.close();
  await owner.context.close();
});

test('a broken confirmation link shows the confirmation screen and any other error shows link did not work', async ({ browser }) => {
  const address = uniqueAddress('confirm');
  const signer = await newDoor(browser);
  const since = Date.now();
  const signedUp = await signer.page.request.post('/api/auth/sign-up/email', {
    data: { email: address, password: PASSWORD, name: 'Smoke Visitor', callbackURL: '/dashboard/' }
  });
  expect(signedUp.status()).toBe(200);
  const link = linkMatching(await verificationMail(address, since), VERIFY_LINK);
  await signer.context.close();

  const door = await newDoor(browser);
  await openSignedOutDoor(door.page);
  await enterRecoveryAt(door.page, alteredToken(link));
  await expect(title(door.page)).toContainText('link expired', { timeout: CHROME_TIMEOUT_MS });
  await expect(door.page.locator('.cxr-body')).toHaveText(VERIFY_DEAD_BODY);
  expect(await door.page.title()).toBe('Link expired · Testosaurus');
  expect(door.page.url()).not.toMatch(/[?&](link|error)=/);
  await door.page.locator('#cxr-submit').click();
  await expect(door.page.locator('.field-error')).toContainText('Enter your email address.');
  await door.page.locator('#cxr-email').fill(address);
  await door.page.locator('#cxr-submit').click();
  await expect(title(door.page)).toContainText(/check/i, { timeout: CHROME_TIMEOUT_MS });

  await enterRecoveryAt(door.page, `${consoleUrl()}&error=SOMETHING`);
  await expect(title(door.page)).toContainText("link didn't work", { timeout: CHROME_TIMEOUT_MS });
  await expect(door.page.locator('.cxr-body')).toHaveText('This link expired or was already used.');
  expect(await door.page.title()).toBe("Link didn't work · Testosaurus");
  expect(door.page.url()).not.toContain('error=');
  await expect(title(door.page)).toBeFocused();
  await door.page.locator('#cxr-back').click();
  await expect(title(door.page)).toContainText('sign in', { timeout: CHROME_TIMEOUT_MS });
  await door.context.close();
});

async function fits(page: Page, name: string): Promise<void> {
  await shoot(page, name);
  expect(await noHorizontalOverflow(page)).toBe(true);
  const primary = page.locator('.cxc-paper .ui-btn-primary, .cxc-paper .ui-btn').first();
  const box = await boxOf(primary);
  expect(box.left).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(390);
  const sticky = await page.evaluate(() => Array.from(document.getElementById('root')?.shadowRoot?.querySelectorAll('*') ?? []).filter((node) => ['sticky', 'fixed'].includes(getComputedStyle(node).position)).length);
  expect(sticky).toBe(0);
}

for (const scheme of ['light', 'dark'] as const) {
  test(`at 390x844 every recovery card fits without overflow in the ${scheme} theme`, async ({ browser }) => {
    const door = await newDoor(browser, { width: 390, height: 844 });
    const { page } = door;
    await page.emulateMedia({ colorScheme: scheme });

    await enterRecoveryAt(page, `${consoleUrl()}&error=SOMETHING`);
    await expect(title(page)).toContainText("link didn't work", { timeout: CHROME_TIMEOUT_MS });
    await fits(page, `${scheme}-dead-link`);

    await enterRecoveryAt(page, DEAD_RESET_PATH);
    await expect(title(page)).toContainText('link expired', { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxr-body')).toHaveText(RESET_DEAD_BODY);
    await fits(page, `${scheme}-reset-expired`);

    await enterRecoveryAt(page, DEAD_VERIFY_PATH);
    await expect(title(page)).toContainText('link expired', { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxr-body')).toHaveText(VERIFY_DEAD_BODY);
    await fits(page, `${scheme}-verify-expired`);

    await enterRecoveryAt(page, `${consoleUrl()}&token=layout-check-token`);
    await expect(title(page)).toContainText('choose a new password', { timeout: CHROME_TIMEOUT_MS });
    await fits(page, `${scheme}-reset`);

    await door.context.close();

    const ask = await newDoor(browser, { width: 390, height: 844 });
    const { page: page2 } = ask;
    await page2.emulateMedia({ colorScheme: scheme });
    const ghost = uniqueAddress('ghost');
    await openSignedOutDoor(page2);
    await openForgot(page2);
    await fits(page2, `${scheme}-forgot`);
    await submitForgot(page2, ghost);
    await expect(page2.locator('#cxr-sent-body')).toContainText('a reset link is on its way');
    await fits(page2, `${scheme}-sent`);
    await page2.locator('#cxr-back').click();
    await openForgot(page2);
    await page2.locator('#cxr-email').fill(ghost);
    await page2.locator('#cxr-submit').click();
    await expect(page2.locator('#cxr-sent-body')).toContainText('a reset link was sent at');
    await fits(page2, `${scheme}-throttled`);
    await ask.context.close();
  });
}

async function reachable(page: Page, selector: string): Promise<void> {
  const target = page.locator(selector).first();
  await target.scrollIntoViewIfNeeded();
  const box = await boxOf(target);
  const size = page.viewportSize();
  expect(box.left).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(size?.width ?? 0);
  expect(box.top).toBeGreaterThanOrEqual(0);
  expect(box.bottom).toBeLessThanOrEqual(size?.height ?? 0);
}

test('at 720x450 every recovery card keeps its controls reachable and the reset page has a way back', async ({ browser }) => {
  const door = await newDoor(browser, { width: 720, height: 450 });
  const { page } = door;
  await enterRecoveryAt(page, `${consoleUrl()}&error=SOMETHING`);
  await expect(title(page)).toContainText("link didn't work", { timeout: CHROME_TIMEOUT_MS });
  expect(await noHorizontalOverflow(page)).toBe(true);
  await reachable(page, '#cxr-back');

  await enterRecoveryAt(page, DEAD_RESET_PATH);
  await expect(title(page)).toContainText('link expired', { timeout: CHROME_TIMEOUT_MS });
  expect(await noHorizontalOverflow(page)).toBe(true);
  await reachable(page, '#cxr-submit');
  await reachable(page, '#cxr-back');

  await enterRecoveryAt(page, `${consoleUrl()}&token=layout-check-token`);
  await expect(title(page)).toContainText('choose a new password', { timeout: CHROME_TIMEOUT_MS });
  expect(await noHorizontalOverflow(page)).toBe(true);
  await reachable(page, '#cxr-submit');
  await reachable(page, '#cxr-back');
  await page.locator('#cxr-back').click();
  await expect(title(page)).toContainText('sign in', { timeout: CHROME_TIMEOUT_MS });
  await page.reload();
  await expect(title(page)).toContainText('sign in', { timeout: CHROME_TIMEOUT_MS });
  await door.context.close();

  const ask = await newDoor(browser, { width: 720, height: 450 });
  await openSignedOutDoor(ask.page);
  await openForgot(ask.page);
  expect(await noHorizontalOverflow(ask.page)).toBe(true);
  await reachable(ask.page, '#cxr-submit');
  await submitForgot(ask.page, uniqueAddress('ghost'));
  expect(await noHorizontalOverflow(ask.page)).toBe(true);
  await reachable(ask.page, '#cxr-back');
  await reachable(ask.page, '#cxr-again');
  await ask.context.close();
});
