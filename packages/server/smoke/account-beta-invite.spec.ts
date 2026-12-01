import { expect, test } from './console-bf-test';
import { PASSWORD, newVisitor, openVerificationLink, signedInUserEmail, uniqueAddress, verificationMail } from './account-helpers';
import { fillSignUpCanvas, frontHeading } from './console-auth-helpers';
import { inboxHeading } from './console-auth-inbox-helpers';
import { createInvitation, invitationUrl, signInOperator } from './console-claim-helpers';
import { CHROME_TIMEOUT_MS, consoleUrl } from './console-helpers';
import { SERVER_STEP_TIMEOUT_MS } from './timeouts';

test.describe.configure({ timeout: 120_000 });

test('an operator invites a tester whose verification link carries the invitation, so the new tab claims beta access and the operator sees it claimed', async ({ browser }) => {
  const operator = await signInOperator(browser);
  const tester = await newVisitor(browser, uniqueAddress('beta'));
  try {
    const token = await createInvitation(operator, tester.address);

    await tester.page.goto(invitationUrl(token));
    await expect(frontHeading(tester.page)).toHaveText("›you're invited to the beta", { timeout: CHROME_TIMEOUT_MS });
    const signedUpAt = Date.now();
    await fillSignUpCanvas(tester.page, 'Beta Tester', tester.address, PASSWORD);
    await expect(inboxHeading(tester.page)).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
    expect(await signedInUserEmail(tester.page)).toBe('');

    const mail = await verificationMail(tester.address, signedUpAt);
    expect(mail.links.some((link) => link.includes('betaInvite%3D'))).toBe(true);
    const verifyTab = await tester.context.newPage();
    await openVerificationLink(verifyTab, mail);

    await expect(frontHeading(verifyTab)).toHaveText('›claim beta access', { timeout: CHROME_TIMEOUT_MS });
    await verifyTab.getByRole('button', { name: 'Claim beta access' }).click();
    await expect(verifyTab.locator('.cxc-canvas[data-ink="moment"]')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });

    const access = (await (await verifyTab.request.get('/api/account/access')).json()) as { access: { kind: string } | null; emailVerified: boolean };
    expect(access.emailVerified).toBe(true);
    expect(access.access?.kind).toBe('beta');

    await operator.page.goto(consoleUrl({ view: 'beta' }));
    await expect(operator.page.locator('.beta-directory-row', { hasText: tester.address })).toContainText('Claimed', { timeout: SERVER_STEP_TIMEOUT_MS });
  } finally {
    await tester.context.close();
    await operator.context.close();
  }
});
