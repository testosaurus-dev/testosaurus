import { test, expect } from '@playwright/test';
import { PASSWORD, VERIFY_LINK, attemptSignIn, signedInUserEmail, uniqueAddress } from './account-helpers';
import { frontAlert } from './console-auth-helpers';
import { waitForMail } from './mail';
import { EMAIL_CHANGE_CONFIRM_SUBJECT } from './mail-subjects';
import { CHROME_TIMEOUT_MS, boxOf, computed, gotoConsole, noHorizontalOverflow, openMobileSession, registerFreeConsoleVisitor } from './console-helpers';
import { capture, inBothThemes, signInFromAnotherDevice, signInStatus } from './console-account-security-helpers';
import { SERVER_STEP_TIMEOUT_MS } from './timeouts';

test.describe.configure({ timeout: 120_000 });

const APP = 'Pocket Recipes';
const NEXT_PASSWORD = 'smoke-pass-5678';

test('1. the page shows the four cards and no placeholder button', async ({ browser }, testInfo) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'settings', section: 'security', project: visitor.projectId });
    const root = page.locator('.cxu-sec');
    await expect(root).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(root.getByRole('heading', { level: 1 })).toContainText('account & security');
    await expect(root.locator('.ui-page-scope')).toHaveText(`you · ${visitor.address}`);
    await expect(root.locator('section.cxk-card > .cxk-card-head h2')).toHaveText(['Email', 'Password', 'Devices', 'Delete account']);
    await expect(root.getByRole('button', { name: /change email or password/i })).toHaveCount(0);
    await expect(root.locator('#cxu-sec-email .cxu-sec-address')).toHaveText(visitor.address);
    await expect(root.locator('.cxu-sec-device')).toHaveCount(1);
    await expect(root.locator('.cxu-sec-device')).toContainText('this device');
    await expect(page.locator('#account-panel')).toHaveCount(0);
    await expect(page.locator('.cx-subnav a[aria-current="page"]')).toHaveText('account & security');
    await capture(page, testInfo, 'security-desktop');
  } finally {
    await visitor.context.close();
  }
});

test('2. a wrong current password is reported on that field; the right one changes the password for good', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'settings', section: 'security', project: visitor.projectId });
    await page.locator('#cxu-sec-current-password').fill('not-the-password');
    await page.locator('#cxu-sec-new-password').fill(NEXT_PASSWORD);
    await page.locator('#cxu-sec-password').getByRole('button', { name: 'change password' }).click();
    await expect(page.locator('#cxu-sec-current-password-error')).toHaveText('That password is incorrect.', { timeout: SERVER_STEP_TIMEOUT_MS });
    await expect(page.locator('#cxu-sec-current-password')).toHaveAttribute('aria-invalid', 'true');
    expect(await signInStatus(browser, visitor.address, PASSWORD)).toBe(200);

    await page.locator('#cxu-sec-current-password').fill(PASSWORD);
    await page.locator('#cxu-sec-password').getByRole('button', { name: 'change password' }).click();
    await expect(page.locator('#cxu-sec-password .form-status')).toHaveText('✓ Password changed. Your other devices were signed out.', { timeout: SERVER_STEP_TIMEOUT_MS });
    await expect(page.locator('#cxu-sec-current-password')).toHaveValue('');
    expect(await signInStatus(browser, visitor.address, PASSWORD)).not.toBe(200);
    expect(await signInStatus(browser, visitor.address, NEXT_PASSWORD)).toBe(200);
    expect(await signedInUserEmail(page)).toBe(visitor.address);
  } finally {
    await visitor.context.close();
  }
});

test('3. a second device appears in the list with the age of its last request and signing it out ends its session', async ({ browser }, testInfo) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  const second = await signInFromAnotherDevice(browser, visitor.address);
  try {
    expect(second.status).toBe(200);
    await gotoConsole(page, { view: 'settings', section: 'security', project: visitor.projectId });
    const rows = page.locator('.cxu-sec-device');
    await expect(rows).toHaveCount(2, { timeout: CHROME_TIMEOUT_MS });
    await expect(rows.first()).toContainText('this device');
    const other = rows.filter({ hasNotText: 'this device' });
    await expect(other).toHaveCount(1);
    await expect(other).toContainText('active in the last day');
    await expect(other).not.toContainText('ago');

    expect((await second.context.request.get('/api/usage')).status()).toBe(200);
    await expect(async () => {
      await page.reload();
      await expect(rows).toHaveCount(2, { timeout: CHROME_TIMEOUT_MS });
      await expect(rows.filter({ hasNotText: 'this device' })).toContainText(/active (just now|\d+ min ago|\d+ h ago)/, { timeout: 2000 });
    }).toPass({ timeout: 45_000 });
    await expect(rows.first()).toContainText('this device');
    await expect(page.locator('#cxu-sec-devices')).not.toContainText(/in the last day/);
    await capture(page, testInfo, 'security-devices-seen');
    await rows.filter({ hasNotText: 'this device' }).getByRole('button', { name: /sign out/ }).click();
    await expect(rows).toHaveCount(1, { timeout: SERVER_STEP_TIMEOUT_MS });
    await expect(page.locator('#cx-toasts')).toContainText('signed out that device');
    expect((await second.context.request.get('/api/usage')).status()).toBe(401);
    expect((await page.request.get('/api/usage')).status()).toBe(200);
  } finally {
    await second.context.close();
    await visitor.context.close();
  }
});

test('3b. sign out everywhere else ends the other sessions and keeps this one', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  const second = await signInFromAnotherDevice(browser, visitor.address);
  try {
    await gotoConsole(page, { view: 'settings', section: 'security', project: visitor.projectId });
    await expect(page.locator('.cxu-sec-device')).toHaveCount(2, { timeout: CHROME_TIMEOUT_MS });
    await page.locator('#cxu-sec-devices').getByRole('button', { name: 'sign out everywhere else' }).click();
    await expect(page.locator('#cxu-sec-devices .cxk-status')).toHaveText('✓ Signed out of your other devices.', { timeout: SERVER_STEP_TIMEOUT_MS });
    await expect(page.locator('.cxu-sec-device')).toHaveCount(1);
    expect((await second.context.request.get('/api/usage')).status()).toBe(401);
    expect((await page.request.get('/api/usage')).status()).toBe(200);
  } finally {
    await second.context.close();
    await visitor.context.close();
  }
});

test('4. changing the email mails the new address and says to check it', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  const newAddress = uniqueAddress('after');
  try {
    await gotoConsole(page, { view: 'settings', section: 'security', project: visitor.projectId });
    await page.locator('#cxu-sec-new-email').fill('nope');
    await page.locator('#cxu-sec-email').getByRole('button', { name: 'change email' }).click();
    await expect(page.locator('#cxu-sec-new-email-error')).toHaveText('Enter a valid email address, like you@example.com.');
    await expect(page.locator('#cxu-sec-email-password-error')).toHaveText('Enter your password to confirm.');

    const requestedAt = Date.now();
    await page.locator('#cxu-sec-new-email').fill(newAddress);
    await page.locator('#cxu-sec-email-password').fill('wrong-password-1');
    await page.locator('#cxu-sec-email').getByRole('button', { name: 'change email' }).click();
    await expect(page.locator('#cxu-sec-email-password-error')).toHaveText('That password is incorrect.', { timeout: SERVER_STEP_TIMEOUT_MS });

    await page.locator('#cxu-sec-email-password').fill(PASSWORD);
    await page.locator('#cxu-sec-email').getByRole('button', { name: 'change email' }).click();
    await expect(page.locator('#cxu-sec-email .form-status')).toHaveText(`✓ Check ${newAddress} to confirm the change.`, { timeout: SERVER_STEP_TIMEOUT_MS });
    const mail = await waitForMail({ to: newAddress, after: requestedAt, subject: EMAIL_CHANGE_CONFIRM_SUBJECT });
    expect(mail.links.some((link) => VERIFY_LINK.test(link))).toBe(true);
    expect(await signedInUserEmail(page)).toBe(visitor.address);
  } finally {
    await visitor.context.close();
  }
});

test('5. delete account: the modal has the ink Testo tile, stays blocked until the phrase is typed and then deletes the account', async ({ browser }, testInfo) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'settings', section: 'security', project: visitor.projectId });
    const open = page.locator('#cxu-sec-delete').getByRole('button', { name: 'delete account' });
    await open.click();
    const dialog = page.getByRole('dialog', { name: 'Delete your account?' });
    await expect(dialog).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(dialog.locator('.mdl-eyebrow')).toHaveText('delete account');
    const tile = dialog.locator('.cxu-del-tile');
    await expect(tile).toBeVisible();
    expect(await computed(tile, 'background-color')).not.toBe('rgba(0, 0, 0, 0)');
    const image = tile.locator('img');
    await expect(image).toHaveAttribute('src', '/assets/testo/testo-error.png');
    await expect(image).toHaveAttribute('alt', '');
    await expect.poll(() => image.evaluate((node) => (node as HTMLImageElement).naturalWidth), { timeout: CHROME_TIMEOUT_MS }).toBeGreaterThan(0);
    const tileBox = await boxOf(tile);
    expect(Math.round(tileBox.width)).toBe(96);
    expect(Math.round(tileBox.height)).toBe(96);
    await expect(dialog.locator('#cxu-del-password')).toBeFocused();
    await capture(page, testInfo, 'delete-modal-desktop');

    const confirm = dialog.getByRole('button', { name: 'delete my account' });
    await expect(confirm).toHaveAttribute('aria-disabled', 'true');
    await dialog.locator('#cxu-del-password').fill('not-the-password');
    await confirm.click({ force: true });
    expect(await signedInUserEmail(page)).toBe(visitor.address);
    await dialog.locator('.mdl-input').fill('delete everythin');
    await expect(confirm).toHaveAttribute('aria-disabled', 'true');
    await dialog.locator('.mdl-input').fill('delete everything');
    await expect(confirm).not.toHaveAttribute('aria-disabled', 'true');
    await confirm.click();
    await expect(dialog.locator('.mdl-error')).toHaveText('That password is incorrect.', { timeout: SERVER_STEP_TIMEOUT_MS });
    expect(await signedInUserEmail(page)).toBe(visitor.address);

    await dialog.locator('#cxu-del-password').fill(PASSWORD);
    await confirm.click();
    await page.waitForURL(/\/deleted/, { timeout: SERVER_STEP_TIMEOUT_MS });
    await expect(page.getByRole('heading', { name: 'Your account has been deleted.' })).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
    expect(await signedInUserEmail(page)).toBe('');
    expect(await signInStatus(browser, visitor.address, PASSWORD)).not.toBe(200);
    await attemptSignIn(page, visitor.address);
    await expect(frontAlert(page)).toHaveText('Email or password is incorrect.', { timeout: SERVER_STEP_TIMEOUT_MS });
    await expect(page.locator('#account-trigger')).toHaveCount(0);
  } finally {
    await visitor.context.close();
  }
});

test('5b. Escape closes the delete modal and puts focus back on the button', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'settings', section: 'security', project: visitor.projectId });
    const open = page.locator('#cxu-sec-delete').getByRole('button', { name: 'delete account' });
    await open.click();
    await expect(page.getByRole('dialog', { name: 'Delete your account?' })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Delete your account?' })).toHaveCount(0);
    await expect(open).toBeFocused();
  } finally {
    await visitor.context.close();
  }
});

test('6. at 390px there is no sideways scroll and the delete modal is a bottom sheet', async ({ browser }, testInfo) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const mobile = await openMobileSession(browser, visitor);
  const { page } = mobile;
  try {
    await gotoConsole(page, { view: 'settings', section: 'security', project: visitor.projectId });
    await expect(page.locator('.cxu-sec')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    expect(await noHorizontalOverflow(page)).toBe(true);
    for (const id of ['cxu-sec-new-email', 'cxu-sec-new-password']) {
      const box = await boxOf(page.locator(`#${id}`));
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.right).toBeLessThanOrEqual(390);
    }
    expect(Number.parseFloat(await computed(page.locator('#cxu-sec-new-email'), 'font-size'))).toBeGreaterThanOrEqual(16);
    await inBothThemes(page, testInfo, 'security-390');

    await page.locator('#cxu-sec-delete').getByRole('button', { name: 'delete account' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete your account?' });
    await expect(dialog).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    const viewport = page.viewportSize()!;
    await expect.poll(async () => Math.abs((await boxOf(dialog.locator('.mdl'))).bottom - viewport.height), { timeout: CHROME_TIMEOUT_MS }).toBeLessThanOrEqual(1);
    const panel = await boxOf(dialog.locator('.mdl'));
    expect(Math.round(panel.width)).toBe(viewport.width);
    expect(panel.left).toBe(0);
    expect(await noHorizontalOverflow(page)).toBe(true);
    await inBothThemes(page, testInfo, 'delete-modal-390');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  } finally {
    await mobile.context.close();
    await visitor.context.close();
  }
});
