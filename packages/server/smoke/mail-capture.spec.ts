import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { PASSWORD, newVisitor, uniqueAddress, VERIFY_LINK } from './account-helpers';
import { linkMatching, waitForMail } from './mail';
import { VERIFICATION_SUBJECT as SUBJECT } from './mail-subjects';

const ORIGIN = 'http://127.0.0.1:8787';

async function signUpByApi(page: Page, address: string): Promise<void> {
  const res = await page.request.post('/api/auth/sign-up/email', {
    data: { email: address, password: PASSWORD, name: 'Capture Probe', callbackURL: '/dashboard/' },
    headers: { origin: ORIGIN }
  });
  expect(res.status()).toBe(200);
}

async function resendByApi(page: Page, address: string): Promise<void> {
  const res = await page.request.post('/api/auth/send-verification-email', { data: { email: address, callbackURL: '/dashboard/' }, headers: { origin: ORIGIN } });
  expect(res.status()).toBe(200);
}

test('a sent mail is captured with its recipient, subject, text and links', async ({ browser }) => {
  const { page, address } = await newVisitor(browser, uniqueAddress('capture'));
  const since = Date.now();
  await signUpByApi(page, address);

  const mail = await waitForMail({ to: address.toUpperCase(), after: since, subject: SUBJECT });

  expect(mail.to).toEqual([address]);
  expect(mail.subject).toBe(SUBJECT);
  expect(mail.text).toContain('Confirm your email to finish creating your Testosaurus account.');
  expect(mail.html).toContain('<h1');
  expect(mail.receivedAt).toBeGreaterThanOrEqual(since);
  const link = linkMatching(mail, VERIFY_LINK);
  expect(link).toMatch(/^http:\/\/127\.0\.0\.1:8787\/api\/auth\/verify-email\?token=[^&]+&callbackURL=/);
  expect(mail.links).toContain(link);
  expect(mail.text).toContain(`If the button does not work, open this link: ${link}`);
});

test('the newest mail for a recipient wins and older ones or other recipients are ignored', async ({ browser }) => {
  const { page, address } = await newVisitor(browser, uniqueAddress('capture'));
  const since = Date.now();
  await signUpByApi(page, address);
  const first = await waitForMail({ to: address, after: since });
  const resentAt = Date.now();
  await resendByApi(page, address);
  const second = await waitForMail({ to: address, after: resentAt });

  expect(second.receivedAt).toBeGreaterThan(first.receivedAt);
  expect(second.subject).toBe(SUBJECT);
  const newest = await waitForMail({ to: address, after: since });
  expect(newest.receivedAt).toBe(second.receivedAt);
  expect(linkMatching(newest, VERIFY_LINK)).toBe(linkMatching(second, VERIFY_LINK));
  await expect(waitForMail({ to: uniqueAddress('nobody'), after: since, timeoutMs: 300 })).rejects.toThrow('Timed out after 300 ms');
});

test('waiting for a mail that never comes fails with a message that names what was awaited', async ({ browser }) => {
  const { page, address } = await newVisitor(browser, uniqueAddress('capture'));
  const since = Date.now();
  await signUpByApi(page, address);
  const mail = await waitForMail({ to: address, after: since });

  const outcome = waitForMail({ to: address, after: mail.receivedAt + 60_000, subject: SUBJECT, timeoutMs: 400 });

  await expect(outcome).rejects.toThrow(`Timed out after 400 ms waiting for an email to ${address} with subject "${SUBJECT}"`);
  await expect(outcome).rejects.toThrow(`to ${address}: ${SUBJECT}`);
  await expect(waitForMail({ to: address, after: since, subject: /Reset your/, timeoutMs: 300 })).rejects.toThrow('with subject /Reset your/');
});
