import { test, expect } from '@playwright/test';
import { uniqueAddress } from './account-helpers';
import { boxOf, computed, noHorizontalOverflow } from './console-helpers';
import { inboxHeading, newMobileVisitor, resendButton, signUpUnderFlag } from './console-auth-inbox-helpers';

for (const scheme of ['light', 'dark'] as const) {
  test(`check your inbox at 390x844 has no horizontal overflow and touch-sized controls in the ${scheme} theme`, async ({ browser }) => {
    const { page, address } = await newMobileVisitor(browser, uniqueAddress(`phone-${scheme}`));
    await page.emulateMedia({ colorScheme: scheme });
    await signUpUnderFlag(page, address, 'Phone Tester');

    expect(await noHorizontalOverflow(page)).toBe(true);
    for (const selector of ['.cxv-live', '.cxv-body', '#inbox-resend', '#inbox-different']) {
      const box = await boxOf(page.locator(selector));
      expect(box.left).toBeGreaterThanOrEqual(15.5);
      expect(box.right).toBeLessThanOrEqual(374.5);
    }
    const resendBox = await boxOf(resendButton(page));
    const differentBox = await boxOf(page.locator('#inbox-different'));
    const sideBySide = Math.abs(resendBox.top - differentBox.top) < 2 && differentBox.left >= resendBox.right - 0.5;
    const stacked = differentBox.top >= resendBox.bottom - 0.5;
    expect(sideBySide || stacked).toBe(true);
    expect(resendBox.height).toBeGreaterThanOrEqual(44);
    expect((await boxOf(page.locator('#inbox-different'))).height).toBeGreaterThanOrEqual(44);
    expect(Number.parseFloat(await computed(page.locator('.cxv-live'), 'font-size'))).toBeGreaterThanOrEqual(12);
    await expect(inboxHeading(page)).toBeVisible();
  });
}
