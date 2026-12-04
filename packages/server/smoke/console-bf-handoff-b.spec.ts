import { expect, test } from './console-bf-test';
import { PASSWORD, newVisitor, uniqueAddress } from './account-helpers';
import { latestVerificationLink, inboxHeading } from './console-auth-inbox-helpers';
import { fillSignIn, fillSignUpCanvas, frontAlert, frontHeading, openFrontDoor, signedOutVisitor } from './console-auth-helpers';
import { createInvitation, invitationUrl, signInOperator } from './console-claim-helpers';
import { allowRequest, collectKey, startAgent, stateHeading } from './console-connect-result-helpers';
import { CHROME_TIMEOUT_MS, consoleReady, registerFreeConsoleVisitor } from './console-helpers';
import { SERVER_STEP_TIMEOUT_MS } from './timeouts';

test.describe.configure({ timeout: 150_000 });

test('a connect code while signed out: sign in to approve, allow, collected, connected, open the inbox, and the stored request is gone', async ({ browser }) => {
  const owner = await registerFreeConsoleVisitor(browser, 'Hand Connect');
  const visitor = await signedOutVisitor(browser, 'bf-connect', owner.address);
  const { page } = visitor;
  try {
    const agent = startAgent('handoff', { name: 'hand-connect', framework: 'vite', domains: ['localhost'] });
    await openFrontDoor(page);
    await page.goto(agent.uri);
    await expect(frontHeading(page)).toHaveText('›sign in to approve', { timeout: CHROME_TIMEOUT_MS });
    expect(await page.evaluate(() => sessionStorage.getItem('testosaurus.connect'))).not.toBeNull();
    await fillSignIn(page, owner.address, PASSWORD);

    await expect(stateHeading(page, /allow claude code to connect/i)).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
    await allowRequest(page);
    await expect(stateHeading(page, 'approved')).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
    expect(collectKey(agent).status).toBe(200);
    await expect(stateHeading(page, 'claude code is connected')).toBeVisible({ timeout: 12_000 });

    await page.getByRole('button', { name: 'Open the inbox', exact: true }).click();
    await consoleReady(page);
    const landed = new URL(page.url());
    expect(landed.searchParams.get('view')).toBe('inbox');
    expect(landed.searchParams.get('project')).toBe(owner.projectId);

    await page.goto('/dashboard/?ui=console');
    await consoleReady(page);
    await expect(page.locator('.cx-views a.ui-tab[aria-current="page"]')).toContainText('inbox');
    await expect(stateHeading(page, 'claude code is connected')).toHaveCount(0);
    await expect(stateHeading(page, /allow claude code to connect/i)).toHaveCount(0);
    expect(await page.evaluate(() => sessionStorage.getItem('testosaurus.connect'))).toBeNull();
  } finally {
    await visitor.context.close();
    await owner.context.close();
  }
});

test('a beta invitation while signed out: landing with the three lines, sign up, confirm, claim, ready, set up the first app', async ({ browser }) => {
  const address = uniqueAddress('bf-beta');
  const operator = await signInOperator(browser);
  const visitor = await newVisitor(browser, address);
  const { context, page } = visitor;
  try {
    const token = await createInvitation(operator, address);
    await page.goto(invitationUrl(token));
    await expect(frontHeading(page)).toHaveText("›you're invited to the beta", { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxl-promise')).toHaveText(/^Founder beta: Pro-level access free until .+\. No card needed\.$/);
    const checks = page.locator('.cxl-checks li');
    await expect(checks).toHaveCount(3);
    await expect(checks.nth(0)).toHaveText(/^✓\s*10 apps and unlimited teammates$/);
    await expect(checks.nth(1)).toHaveText(/^✓\s*1,000 AI-sorted reports a month, up to 10,000 stored$/);
    await expect(checks.nth(2)).toHaveText(/^✓\s*A .+ grant for managed coding runs$/);

    const signedUpAt = Date.now();
    await fillSignUpCanvas(page, 'Beta Hand Off', address, PASSWORD);
    await expect(inboxHeading(page)).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
    const link = await latestVerificationLink(address, signedUpAt);
    const opener = await context.newPage();
    await opener.goto(link);

    await expect(opener.locator('.cxc-paper h1')).toHaveText('›claim beta access', { timeout: CHROME_TIMEOUT_MS });
    await opener.getByRole('button', { name: 'Claim beta access' }).click();
    await expect(opener.locator('.cxc-canvas[data-ink="moment"]')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(opener.locator('.cxb-headline')).toContainText("You're in. Pro until");
    await opener.getByRole('button', { name: 'Set up your first app' }).click();
    await expect.poll(() => new URL(opener.url()).searchParams.get('view'), { timeout: CHROME_TIMEOUT_MS }).toBe('setup');
    expect(new URL(opener.url()).searchParams.has('betaInvite')).toBe(false);
    await expect(opener.locator('#account-trigger')).toHaveCount(0);
  } finally {
    await operator.context.close();
    await context.close();
  }
});

test('an unverified sign-in offers a new link, check your inbox sends it and words the status conditionally', async ({ browser }) => {
  const visitor = await newVisitor(browser, uniqueAddress('bf-unverified'));
  const { page, address } = visitor;
  try {
    const signUp = await page.request.post('/api/auth/sign-up/email', { data: { email: address, password: PASSWORD, name: 'Unverified', callbackURL: '/dashboard/' } });
    expect(signUp.status()).toBe(200);
    await page.goto('/dashboard/?ui=console');
    await expect(frontHeading(page)).toHaveText('›sign in', { timeout: CHROME_TIMEOUT_MS });
    const sentAt = Date.now();
    await fillSignIn(page, address, PASSWORD);
    await expect(frontAlert(page)).toContainText('Confirm your email first.', { timeout: SERVER_STEP_TIMEOUT_MS });
    await page.getByRole('button', { name: 'send a new link' }).click();
    await expect(inboxHeading(page)).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
    await expect(page.locator('.cxv-body')).toHaveText(`If ${address} still needs confirming, a new link is on its way. It works for one hour. Open it in this browser and this page continues by itself.`, { timeout: SERVER_STEP_TIMEOUT_MS });
    await expect(page.locator('#inbox-resend')).toHaveAttribute('aria-disabled', 'true');
    await latestVerificationLink(address, sentAt);
  } finally {
    await visitor.context.close();
  }
});
