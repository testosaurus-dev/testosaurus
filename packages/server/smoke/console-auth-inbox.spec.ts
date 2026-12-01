import { expect, test } from './console-bf-test';
import { uniqueAddress, newVisitor } from './account-helpers';
import {
  POLL_WINDOW_MS, latestVerificationLink, limitSentence, resendAfterCooldown, resendButton, signUpUnderFlag, statusLine
} from './console-auth-inbox-helpers';
import { SERVER_STEP_TIMEOUT_MS } from './timeouts';

test('sign-up lands on check your inbox, a resend is worded as conditional, and opening the mailed link here confirms this tab', async ({ browser }) => {
  const { context, page, address } = await newVisitor(browser, uniqueAddress('inbox'));
  const signedUpAt = Date.now();
  await signUpUnderFlag(page, address, 'Inbox Tester');

  await expect(page.locator('.cxv-body')).toHaveText(`We sent a link to ${address}. It works for one hour. Open it in this browser and this page continues by itself. If you already have an account, sign in or reset your password.`);
  await expect(page.locator('.cxv-live')).toContainText('… waiting for you to confirm');
  await expect(page.locator('.cxv-live')).toContainText('checks every 3 s');
  await expect(page.locator('.cxv-limit')).toHaveText('We send up to 3 confirmation emails to one address a day.');
  await expect(page.locator('.cxc-steps [aria-current="step"]')).toContainText('2 confirm email');
  await latestVerificationLink(address, signedUpAt);

  const resentAt = Date.now();
  await resendButton(page).click();
  await expect(statusLine(page)).toContainText(`✓ If ${address} still needs confirming, a new link is on its way (`, { timeout: SERVER_STEP_TIMEOUT_MS });
  await expect(statusLine(page)).toContainText('Check spam too.');
  await expect(statusLine(page)).not.toContainText('Sent again');
  await expect(resendButton(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(resendButton(page)).toContainText(/resend in 0:\d\d|resend in 1:00/);

  const link = await latestVerificationLink(address, resentAt);
  const opener = await context.newPage();
  await opener.goto(link);
  await page.bringToFront();

  await expect(page.getByRole('heading', { name: 'confirmed' })).toBeVisible({ timeout: POLL_WINDOW_MS });
  await expect(page.locator('.cxv-body')).toHaveText('Your email is confirmed.');
  await page.getByRole('button', { name: /^Continue setup/ }).click();
  await expect(page).toHaveURL(/view=setup/, { timeout: SERVER_STEP_TIMEOUT_MS });
});

test('the sign-up and two resends reach the limit sentence, the button goes away, and the server agrees', async ({ browser }) => {
  const { page, address } = await newVisitor(browser, uniqueAddress('limit'));
  await page.clock.install();
  await signUpUnderFlag(page, address, 'Limit Tester');

  await resendButton(page).click();
  await expect(statusLine(page)).toContainText('a new link is on its way', { timeout: SERVER_STEP_TIMEOUT_MS });
  await resendAfterCooldown(page);

  await expect(statusLine(page)).toContainText(`✓ If ${address} still needs confirming, a new link is on its way (`, { timeout: SERVER_STEP_TIMEOUT_MS });
  await expect(statusLine(page)).toContainText(limitSentence(address));
  await expect(page.locator('#inbox-different')).toBeFocused();
  await expect(resendButton(page)).toHaveCount(0);
  await expect(page.locator('.cxv-limit')).toHaveText('We send up to 3 confirmation emails to one address a day.');

  const fourth = await page.request.post('/api/auth/send-verification-email', { data: { email: address, callbackURL: '/dashboard/' }, headers: { origin: 'http://127.0.0.1:8787' } });
  expect(fourth.status()).toBe(429);
  expect(((await fourth.json()) as { code: string }).code).toBe('VERIFICATION_LIMIT');
});
