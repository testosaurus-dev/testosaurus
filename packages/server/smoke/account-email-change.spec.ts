import { expect, test } from './console-bf-test';
import { PASSWORD, VERIFY_LINK, attemptSignIn, openVerificationLink, signInThroughUi, signedInUserEmail, uniqueAddress } from './account-helpers';
import { frontAlert, frontHeading } from './console-auth-helpers';
import { CHROME_TIMEOUT_MS, gotoConsole, openAccountMenu, registerFreeConsoleVisitor } from './console-helpers';
import { waitForMail } from './mail';
import { EMAIL_CHANGE_CONFIRM_SUBJECT, EMAIL_CHANGE_NOTICE_SUBJECT } from './mail-subjects';
import { SERVER_STEP_TIMEOUT_MS } from './timeouts';

test.describe.configure({ timeout: 120_000 });

test('changing the sign-in email mails the new address a confirmation, warns the old address, and the new address signs in once confirmed', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, 'Email Change App');
  const { page, address: oldAddress } = visitor;
  const newAddress = uniqueAddress('after');
  const requestedAt = Date.now();

  await gotoConsole(page, { view: 'settings', section: 'security', project: visitor.projectId });
  await page.locator('#cxu-sec-new-email').fill(newAddress);
  await page.locator('#cxu-sec-email-password').fill(PASSWORD);
  await page.locator('#cxu-sec-email').getByRole('button', { name: 'change email' }).click();
  await expect(page.locator('#cxu-sec-email .form-status')).toHaveText(`✓ Check ${newAddress} to confirm the change.`, { timeout: SERVER_STEP_TIMEOUT_MS });

  const confirmation = await waitForMail({ to: newAddress, after: requestedAt, subject: EMAIL_CHANGE_CONFIRM_SUBJECT });
  expect(confirmation.text).toContain('Confirm this address to make it your Testosaurus sign-in email.');
  expect(confirmation.text).toContain(oldAddress);
  const notice = await waitForMail({ to: oldAddress, after: requestedAt, subject: EMAIL_CHANGE_NOTICE_SUBJECT });
  expect(notice.text).toContain(`${newAddress[0]}…${newAddress.slice(newAddress.lastIndexOf('@'))}`);
  expect(notice.text).not.toContain(newAddress);
  expect(notice.links.some((link) => VERIFY_LINK.test(link))).toBe(false);
  expect(await signedInUserEmail(page)).toBe(oldAddress);

  await openVerificationLink(page, confirmation);

  await expect.poll(() => signedInUserEmail(page), { timeout: SERVER_STEP_TIMEOUT_MS }).toBe(newAddress);

  await gotoConsole(page, { view: 'settings', section: 'security', project: visitor.projectId });
  await expect(page.locator('#account-trigger')).toHaveAttribute('aria-label', `Account menu, ${newAddress}`, { timeout: CHROME_TIMEOUT_MS });
  const menu = await openAccountMenu(page);
  await menu.locator('#account-logout').click();
  await expect(frontHeading(page)).toHaveText('›sign in', { timeout: CHROME_TIMEOUT_MS });
  expect(await signedInUserEmail(page)).toBe('');

  await attemptSignIn(page, oldAddress);
  await expect(frontAlert(page)).toHaveText('Email or password is incorrect.', { timeout: SERVER_STEP_TIMEOUT_MS });
  await expect(page.locator('#account-trigger')).toHaveCount(0);

  await signInThroughUi(page, newAddress);
  await expect(page.locator('#account-trigger')).toHaveAttribute('aria-label', `Account menu, ${newAddress}`, { timeout: SERVER_STEP_TIMEOUT_MS });
  expect(await signedInUserEmail(page)).toBe(newAddress);
});
