import { test, expect } from '@playwright/test';
import { uniqueAddress } from './account-helpers';
import { boxOf, noHorizontalOverflow } from './console-helpers';
import { POLL_WINDOW_MS, latestVerificationLink, newMobileVisitor, signUpUnderFlag } from './console-auth-inbox-helpers';

test('confirmed at 390x844 has a full-width primary of at least 44 px and no horizontal overflow', async ({ browser }) => {
  const { context, page, address } = await newMobileVisitor(browser, uniqueAddress('phone-confirmed'));
  const signedUpAt = Date.now();
  await signUpUnderFlag(page, address, 'Phone Confirmed');
  const link = await latestVerificationLink(address, signedUpAt);
  const opener = await context.newPage();
  await opener.goto(link);
  await page.bringToFront();

  await expect(page.getByRole('heading', { name: 'confirmed' })).toBeVisible({ timeout: POLL_WINDOW_MS });
  expect(await noHorizontalOverflow(page)).toBe(true);
  const primary = page.locator('#inbox-continue');
  const box = await boxOf(primary);
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.left).toBeGreaterThanOrEqual(15.5);
  expect(box.right).toBeLessThanOrEqual(374.5);
  expect(box.width).toBeGreaterThanOrEqual(300);
});
