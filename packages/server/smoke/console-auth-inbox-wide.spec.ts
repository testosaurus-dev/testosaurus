import { test, expect } from '@playwright/test';
import { uniqueAddress } from './account-helpers';
import { noHorizontalOverflow } from './console-helpers';
import { expectInsidePaper, inboxHeading, newViewportVisitor, signUpUnderFlag } from './console-auth-inbox-helpers';

const VIEWPORTS = [
  { name: '1440x900', width: 1440, height: 900, touch: false },
  { name: '720x450 (200% zoom)', width: 720, height: 450, touch: false }
];

for (const viewport of VIEWPORTS) {
  test(`check your inbox at ${viewport.name} has no horizontal overflow and every control inside the paper`, async ({ browser }) => {
    const { page, address } = await newViewportVisitor(browser, uniqueAddress(`wide-${viewport.width}`), viewport);
    await signUpUnderFlag(page, address, 'Wide Tester');

    expect(await noHorizontalOverflow(page)).toBe(true);
    await expectInsidePaper(page, ['.cxv-live', '.cxv-body', '#inbox-resend', '#inbox-different', '.cxv-limit']);
    await expect(inboxHeading(page)).toBeVisible();
  });
}
