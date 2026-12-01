import { expect, test } from './console-bf-test';
import { PASSWORD, newVisitor, registerVerifiedVisitor, signedInUserEmail } from './account-helpers';
import { emailField, frontAlert, frontHeading, openFrontDoor, passwordField, primary } from './console-auth-helpers';
import { CHROME_TIMEOUT_MS, consoleReady, openAccountMenu } from './console-helpers';
import { linkMatching, waitForMail } from './mail';
import { RESET_SUBJECT } from './mail-subjects';
import { SERVER_STEP_TIMEOUT_MS } from './timeouts';

test.describe.configure({ timeout: 120_000 });

const NEW_PASSWORD = 'smoke-new-pass-5678';
const RESET_LINK = /\/api\/auth\/reset-password\//;

test('a mailed reset link sets a new password: the old one stops working, the new one works and an older session ends', async ({ browser }) => {
  const signedInBefore = await registerVerifiedVisitor(browser, 'reset');
  const { address } = signedInBefore;
  expect(await signedInUserEmail(signedInBefore.page)).toBe(address);
  const other = await newVisitor(browser, address);
  const requestedAt = Date.now();

  await openFrontDoor(other.page);
  await other.page.locator('#auth-forgot').click();
  await other.page.locator('#cxr-email').fill(address);
  await other.page.locator('#cxr-submit').click();

  await expect(other.page.locator('#cxr-sent-body')).toContainText(`If an account exists for ${address}, a reset link is on its way.`, { timeout: SERVER_STEP_TIMEOUT_MS });
  const mail = await waitForMail({ to: address, after: requestedAt, subject: RESET_SUBJECT });
  expect(mail.text).toContain('The link works for one hour and only once.');
  await other.page.goto(linkMatching(mail, RESET_LINK));

  await other.page.locator('#cxr-password').fill(NEW_PASSWORD);
  await other.page.locator('#cxr-submit').click();
  await expect.poll(() => signedInUserEmail(other.page), { timeout: SERVER_STEP_TIMEOUT_MS }).toBe(address);
  await expect(other.page.locator('.cxc-canvas')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await expect(other.page.locator('#account-trigger')).toBeHidden();
  await other.page.getByRole('link', { name: /finish later/ }).click();
  await consoleReady(other.page);
  await expect(other.page.locator('#account-trigger')).toHaveAttribute('aria-label', `Account menu, ${address}`);
  const menu = await openAccountMenu(other.page);
  await menu.locator('#account-logout').click();
  await expect(frontHeading(other.page)).toHaveText('›sign in', { timeout: SERVER_STEP_TIMEOUT_MS });

  await emailField(other.page).fill(address);
  await passwordField(other.page).fill(PASSWORD);
  await primary(other.page).click();
  await expect(frontAlert(other.page)).toHaveText('Email or password is incorrect.', { timeout: SERVER_STEP_TIMEOUT_MS });
  await expect(other.page.locator('#account-trigger')).toHaveCount(0);
  expect(await signedInUserEmail(other.page)).toBe('');

  await passwordField(other.page).fill(NEW_PASSWORD);
  await primary(other.page).click();
  await expect.poll(() => signedInUserEmail(other.page), { timeout: SERVER_STEP_TIMEOUT_MS }).toBe(address);
  expect(await signedInUserEmail(other.page)).toBe(address);

  expect(await signedInUserEmail(signedInBefore.page)).toBe('');
  await signedInBefore.page.reload();
  await expect(signedInBefore.page.locator('.cxc-canvas')).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
  await expect(primary(signedInBefore.page)).toBeVisible();
  await expect(signedInBefore.page.locator('#account-trigger')).toHaveCount(0);
});
