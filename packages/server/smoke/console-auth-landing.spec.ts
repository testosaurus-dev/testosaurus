import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from './console-bf-test';
import { clientIpFor, uniqueAddress } from './account-helpers';
import { CHROME_TIMEOUT_MS } from './console-helpers';
import { frontDoorUrl, frontHeading, operatorInvite, openFrontDoor, primary, signedOutVisitor } from './console-auth-helpers';

test.describe.configure({ timeout: 120_000 });

const LINES_MODULE = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'dashboard-app', 'console-beta-lines.ts');
const LINES_ARE_STUB = /\b_preview\b/.test(readFileSync(LINES_MODULE, 'utf8'));
const USER_CODE = /^[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4}$/;

test('a beta invitation opened signed out shows the landing with the masked address', async ({ browser }) => {
  const visitor = await signedOutVisitor(browser, 'landing-beta');
  const { page, address } = visitor;
  try {
    const token = await operatorInvite(browser, address);
    await page.goto(frontDoorUrl({ betaInvite: token }));
    await expect(page.locator('.cxc-paper .cxc-eyebrow')).toHaveText('■ beta invitation', { timeout: CHROME_TIMEOUT_MS });
    await expect(frontHeading(page)).toHaveText("›you're invited to the beta");
    const hint = page.locator('.cxc-paper .cxl-for');
    await expect(hint).toHaveText(/^This invitation is for .+@example\.test\.$/);
    expect(await hint.innerText()).not.toContain(address);
    await expect(page.getByLabel('email', { exact: true })).toHaveValue('');
    await expect(primary(page)).toHaveText(/Join the beta/);
    await expect(page.locator('.cxc-switch a')).toHaveText('already have an account? sign in to claim →');
    expect(new URL(page.url()).searchParams.has('betaInvite')).toBe(false);
    if (!LINES_ARE_STUB) {
      await expect(page.locator('.cxc-paper .cxl-promise')).toHaveText(/^Founder beta: Pro-level access free until .+\. No card needed\.$/);
      await expect(page.locator('.cxc-paper .cxl-checks li')).toHaveCount(3);
    }
  } finally {
    await visitor.context.close();
  }
});

test('a stored connect request shows "sign in to approve" with the agent name', async ({ browser }) => {
  const visitor = await signedOutVisitor(browser, 'landing-connect');
  const { page } = visitor;
  try {
    const started = await page.request.post('/api/v1/connect', {
      headers: { 'cf-connecting-ip': clientIpFor(uniqueAddress('landing-agent')) },
      data: { client: 'claude-code', device_name: 'smoke-box', app: { name: 'smoke-app', framework: 'vite', domains: ['localhost'] } }
    });
    expect(started.status()).toBe(200);
    const { user_code: code, verification_uri_complete: link } = (await started.json()) as { user_code: string; verification_uri_complete: string };
    expect(code).toMatch(USER_CODE);
    await openFrontDoor(page);
    await page.goto(link);
    await expect(frontHeading(page)).toHaveText('›sign in to approve', { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxc-paper .cxl-promise')).toHaveText('Claude Code is waiting to connect. Sign in to the account it should use.');
    await expect(page.locator('.cxc-switch a')).toHaveText('new here? start free →');
    expect(new URL(page.url()).searchParams.has('connect')).toBe(false);
    const stored = await page.evaluate(() => sessionStorage.getItem('testosaurus.connect'));
    expect(JSON.parse(stored ?? '{}')).toEqual({ code: code.replace('-', ''), agent: 'claude-code' });
  } finally {
    await visitor.context.close();
  }
});
