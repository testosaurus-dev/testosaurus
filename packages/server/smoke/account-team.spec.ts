import { expect, test } from './console-bf-test';
import type { Browser } from '@playwright/test';
import { PASSWORD, newVisitor, openVerificationLink, signInThroughUi, signedInUserEmail, uniqueAddress, verificationMail } from './account-helpers';
import { emailField, fillSignUpCanvas, frontHeading, openFrontDoor } from './console-auth-helpers';
import { inboxHeading } from './console-auth-inbox-helpers';
import { CHROME_TIMEOUT_MS, consoleReady, createApp, gotoConsole } from './console-helpers';
import { linkMatching, waitForMail } from './mail';
import { memberInviteSubjectPattern } from './mail-subjects';
import { SERVER_STEP_TIMEOUT_MS } from './timeouts';

const OWNER = 'smoke-team-owner@testosaurus.local';
const OWNER_NAME = 'Smoke Team Owner';
const PROJECT = 'Team Smoke Project';

async function clearOwnerMembers(browser: Browser): Promise<void> {
  const owner = await newVisitor(browser, OWNER, uniqueAddress('owner'));
  try {
    const signIn = await owner.page.request.post('/api/auth/sign-in/email', { data: { email: OWNER, password: PASSWORD } });
    expect(signIn.status()).toBe(200);
    const listing = (await (await owner.page.request.get('/api/members')).json()) as { items: Array<{ id: string }> };
    for (const member of listing.items) {
      expect((await owner.page.request.delete(`/api/members/${member.id}`)).status()).toBe(200);
    }
  } finally {
    await owner.context.close();
  }
}

test.describe.configure({ timeout: 120_000 });

test.beforeEach(({ browser }) => clearOwnerMembers(browser));
test.afterEach(({ browser }) => clearOwnerMembers(browser));

test('an owner invites a teammate who signs up, verifies and joins a limited workspace they can leave again', async ({ browser }) => {
  const owner = await newVisitor(browser, OWNER, uniqueAddress('owner'));
  await signInThroughUi(owner.page, OWNER);
  await createApp(owner.page, PROJECT);
  const invitee = await newVisitor(browser, uniqueAddress('teammate'));

  const invitedAt = Date.now();
  const invited = await owner.page.request.post('/api/members', { data: { email: invitee.address } });
  expect(invited.status()).toBe(201);

  const invite = await waitForMail({ to: invitee.address, after: invitedAt, subject: memberInviteSubjectPattern(OWNER_NAME, OWNER) });
  expect(invite.text).toContain(`${OWNER_NAME} (${OWNER}) invited you to join their team.`);
  const inviteLink = linkMatching(invite, /\/dashboard\/\?invite=[0-9a-f]{32}$/);
  await invitee.page.goto(inviteLink);

  await expect(invitee.page.locator('.cxl-aside[role="status"]')).toHaveText(`You're joining the workspace of ${OWNER}.`, { timeout: SERVER_STEP_TIMEOUT_MS });
  await expect(frontHeading(invitee.page)).toHaveText('›join the workspace');
  await expect(emailField(invitee.page)).toHaveValue(invitee.address);
  const signedUpAt = Date.now();
  await fillSignUpCanvas(invitee.page, 'Team Mate', invitee.address, PASSWORD);
  await expect(inboxHeading(invitee.page)).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
  expect(await signedInUserEmail(invitee.page)).toBe('');

  const verifyPage = await invitee.context.newPage();

  const pageErrors: string[] = [];
  const billingRequests: string[] = [];
  const refusedAfterJoin: string[] = [];
  let joined = false;
  verifyPage.on('pageerror', (error) => pageErrors.push(error.message));
  verifyPage.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/billing/')) billingRequests.push(request.url());
  });
  verifyPage.on('response', (response) => {
    if (joined && response.status() === 403 && new URL(response.url()).pathname.startsWith('/api/')) refusedAfterJoin.push(`${response.request().method()} ${new URL(response.url()).pathname}`);
  });
  await openVerificationLink(verifyPage, await verificationMail(invitee.address, signedUpAt));
  expect(await signedInUserEmail(verifyPage)).toBe(invitee.address);
  await expect(verifyPage.getByRole('heading', { name: 'Join a Testosaurus workspace' })).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
  await expect(verifyPage.getByText(`${OWNER} invited you to their workspace.`)).toBeVisible();
  joined = true;
  await verifyPage.getByRole('button', { name: 'Join the workspace' }).click();
  await expect(verifyPage.getByRole('button', { name: new RegExp(`^App: ${PROJECT}`) })).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
  await expect.poll(() => new URL(verifyPage.url()).searchParams.get('view'), { timeout: CHROME_TIMEOUT_MS }).toBe('inbox');
  await consoleReady(verifyPage);
  await expect(verifyPage.locator('.cx-screen')).not.toHaveAttribute('aria-busy', 'true', { timeout: CHROME_TIMEOUT_MS });
  await expect(verifyPage.locator('footer.status-bar')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  expect(refusedAfterJoin).toEqual([]);
  joined = false;

  expect(billingRequests).toEqual([]);
  expect((await verifyPage.request.get('/api/members')).status()).toBe(403);
  expect((await verifyPage.request.get('/api/billing/state')).status()).toBe(403);
  const refusedInvite = await verifyPage.request.post('/api/members', { data: { email: uniqueAddress('outsider') } });
  expect(refusedInvite.status()).toBe(403);
  expect(await refusedInvite.json()).toEqual({ error: 'owner role required' });
  expect(pageErrors).toEqual([]);

  await gotoConsole(owner.page, { view: 'settings', section: 'team' });
  const ownerTable = owner.page.getByRole('table', { name: 'team members' });
  await expect(ownerTable.getByRole('row').filter({ hasText: invitee.address })).toContainText('member', { timeout: SERVER_STEP_TIMEOUT_MS });

  await gotoConsole(verifyPage, { view: 'settings', section: 'team' });
  await expect(verifyPage.locator('main#view')).toContainText(`${OWNER} manages this workspace.`);
  await verifyPage.getByRole('button', { name: 'leave workspace', exact: true }).click();
  await Promise.all([
    verifyPage.waitForEvent('load'),
    verifyPage.getByRole('dialog').getByRole('button', { name: 'leave workspace', exact: true }).click()
  ]);
  await expect(verifyPage.locator('#account-trigger')).toBeAttached({ timeout: SERVER_STEP_TIMEOUT_MS });
  expect(await signedInUserEmail(verifyPage)).toBe(invitee.address);
  await expect.poll(async () => (await verifyPage.request.get('/api/members')).status(), { timeout: SERVER_STEP_TIMEOUT_MS }).toBe(200);

  await gotoConsole(owner.page, { view: 'settings', section: 'team' });
  await expect(owner.page.getByRole('table', { name: 'team members' })).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
  await expect(owner.page.locator('main#view')).not.toContainText(invitee.address);
});

test('a signed-out visitor with a dead invite link is told the invitation cannot be found', async ({ browser }) => {
  const visitor = await newVisitor(browser, uniqueAddress('stranger'));
  try {
    const preview = await visitor.page.request.get(`/api/members/invite?token=${'f'.repeat(32)}`);
    expect(preview.status()).toBe(404);
    expect(await preview.json()).toEqual({ error: 'invite not found' });
    await openFrontDoor(visitor.page, { invite: 'f'.repeat(32) });
    await expect(visitor.page.locator('.cxl-aside[role="status"]')).toHaveText('This workspace invitation could not be found. Ask the person who invited you for a new one.', { timeout: SERVER_STEP_TIMEOUT_MS });
    await expect(emailField(visitor.page)).toHaveValue('');
  } finally {
    await visitor.context.close();
  }
});
