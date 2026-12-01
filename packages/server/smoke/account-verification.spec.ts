import { expect, test } from './console-bf-test';
import { PASSWORD, attemptSignIn, newVisitor, openVerificationLink, registerVerifiedVisitor, signedInUserEmail, uniqueAddress, VERIFY_LINK, verificationMail } from './account-helpers';
import { emailField, fillSignUpCanvas, frontAlert, frontNote, openFrontDoor, passwordField, primary } from './console-auth-helpers';
import { inboxHeading } from './console-auth-inbox-helpers';
import { createApp } from './console-helpers';
import { linkMatching } from './mail';
import { SERVER_STEP_TIMEOUT_MS } from './timeouts';

test.describe.configure({ timeout: 120_000 });

test('signing up asks to check the inbox, stays signed out until the mailed link is opened, then signs in with the email verified', async ({ browser }) => {
  const { page, address } = await newVisitor(browser, uniqueAddress('signup'));
  const since = Date.now();

  await openFrontDoor(page, { auth: 'signup' });
  await fillSignUpCanvas(page, 'Sign Up Tester', address, PASSWORD);

  await expect(inboxHeading(page)).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
  await expect(page.locator('.cxv-body')).toContainText(`We sent a link to ${address}.`);
  await expect(page.locator('#account-trigger')).toHaveCount(0);
  expect(await signedInUserEmail(page)).toBe('');

  const mail = await verificationMail(address, since);
  const link = linkMatching(mail, VERIFY_LINK);
  expect(mail.text).toContain('Confirm your email to finish creating your Testosaurus account.');
  expect(mail.text).toContain("If you didn't sign up, ignore this email.");
  expect(mail.text).toContain(`If the button does not work, open this link: ${link}`);
  expect(mail.html).toContain('If the button does not work, open this link:');
  expect(await signedInUserEmail(page)).toBe('');

  await openVerificationLink(page, mail);

  await expect(page).toHaveURL(/\/dashboard\//);
  await expect.poll(() => signedInUserEmail(page), { timeout: SERVER_STEP_TIMEOUT_MS }).toBe(address);
  await expect(page.locator('#account-trigger')).toBeAttached({ timeout: SERVER_STEP_TIMEOUT_MS });
  const session = (await (await page.request.get('/api/auth/get-session')).json()) as { user: { email: string; emailVerified: boolean } };
  expect(session.user).toMatchObject({ email: address, emailVerified: true });
  const access = (await (await page.request.get('/api/account/access')).json()) as { emailVerified: boolean };
  expect(access.emailVerified).toBe(true);
});

test('signing in before verifying asks to confirm the email, and a new link is mailed that is newer and works', async ({ browser }) => {
  const { page, address } = await newVisitor(browser, uniqueAddress('unverified'));
  const registeredAt = Date.now();
  await openFrontDoor(page, { auth: 'signup' });
  await fillSignUpCanvas(page, 'Unverified Tester', address, PASSWORD);
  await expect(inboxHeading(page)).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
  await verificationMail(address, registeredAt);

  const signInAt = Date.now();
  await attemptSignIn(page, address);

  await expect(frontAlert(page)).toContainText('Confirm your email first.', { timeout: SERVER_STEP_TIMEOUT_MS });
  await expect(page.locator('#account-trigger')).toHaveCount(0);
  expect(await signedInUserEmail(page)).toBe('');
  const mailedOnSignIn = await verificationMail(address, signInAt);

  const resendAt = Date.now();
  await page.getByRole('button', { name: 'send a new link' }).click();

  await expect(inboxHeading(page)).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
  await expect(page.locator('.cxv-body')).toContainText(`If ${address} still needs confirming, a new link is on its way.`, { timeout: SERVER_STEP_TIMEOUT_MS });
  const resent = await verificationMail(address, resendAt);
  expect(resent.receivedAt).toBeGreaterThan(mailedOnSignIn.receivedAt);
  expect(await signedInUserEmail(page)).toBe('');

  await openVerificationLink(page, resent);

  await expect.poll(() => signedInUserEmail(page), { timeout: SERVER_STEP_TIMEOUT_MS }).toBe(address);
  await expect(page.locator('#account-trigger')).toBeAttached({ timeout: SERVER_STEP_TIMEOUT_MS });
});

test('a confirmation link opened in another browser confirms the address but signs nobody in', async ({ browser }) => {
  const applicant = await newVisitor(browser, uniqueAddress('applicant'));
  const since = Date.now();
  await openFrontDoor(applicant.page, { auth: 'signup' });
  await fillSignUpCanvas(applicant.page, 'Applicant', applicant.address, PASSWORD);
  await expect(inboxHeading(applicant.page)).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
  const mail = await verificationMail(applicant.address, since);

  const bystander = await registerVerifiedVisitor(browser, 'bystander');
  await createApp(bystander.page, 'Bystander App');
  await openVerificationLink(bystander.page, mail);

  await expect(bystander.page.locator('#cx-toasts')).toContainText(`email confirmed · you're still signed in as ${bystander.address}`, { timeout: SERVER_STEP_TIMEOUT_MS });
  expect(await signedInUserEmail(bystander.page)).toBe(bystander.address);

  const stranger = await newVisitor(browser, uniqueAddress('stranger'));
  await openVerificationLink(stranger.page, mail);

  await expect(frontNote(stranger.page)).toHaveText('Email confirmed. Sign in to continue.', { timeout: SERVER_STEP_TIMEOUT_MS });
  expect(await signedInUserEmail(stranger.page)).toBe('');

  await emailField(stranger.page).fill(applicant.address);
  await passwordField(stranger.page).fill(PASSWORD);
  await primary(stranger.page).click();

  await expect.poll(() => signedInUserEmail(stranger.page), { timeout: SERVER_STEP_TIMEOUT_MS }).toBe(applicant.address);
  await expect(stranger.page.locator('#account-trigger')).toBeAttached({ timeout: SERVER_STEP_TIMEOUT_MS });
  expect(await signedInUserEmail(bystander.page)).toBe(bystander.address);
});
