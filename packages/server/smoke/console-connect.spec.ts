import { expect, test } from './console-bf-test';
import { pollToken, expectBarInReach, expectLastLineInInk, rootTheme, setAppearance, startConnect } from './console-connect-helpers';
import { CHROME_TIMEOUT_MS, boxOf, computed, focusedMatches, gotoConsole, noHorizontalOverflow, openMobileSession, registerFreeConsoleVisitor } from './console-helpers';

test.describe.configure({ timeout: 150_000 });

const APP = 'Pocket Recipes';
const AGENT_APP = { name: 'pocket-recipes-mobile', framework: 'vite', domains: ['localhost', 'recipes.example'] };
const TOUCH = 43.99;

test('a Free owner with one app gets the approval card on the canvas with the sticky bar in reach, and Allow sends it', async ({ browser }, testInfo) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  const agent = await startConnect('card', AGENT_APP);
  const code = agent.started.user_code;
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await page.goto(agent.started.verification_uri_complete);

    const heading = page.getByRole('heading', { name: 'allow claude code to connect?', exact: true });
    await expect(heading).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page).toHaveTitle('Allow Claude Code to connect? · Testosaurus');
    await expect(page.locator('#root')).toHaveAttribute('data-ui', 'console');
    await expect(page.locator('#claim-logout')).toHaveCount(0);
    await expect(page.locator('.cxc-eyebrow').first()).toHaveText('■ agent access request');
    await expect(page.locator('.cxn-code')).toHaveText(code);
    await expect(page.locator('.cxn-origin')).toContainText('from smoke-box');
    await expect(page.locator('.cxn-plan')).toHaveText(`Your Free plan includes one app, so Claude Code will use “${APP}” and add the addresses below to it.`);
    await expect(page.locator('.cxn-plan-link')).toHaveText('compare plans ↗');
    await expect(page.locator('.cxn-plan-link')).toHaveAttribute('href', '/docs/pricing');
    await expect(page.locator('input[name="cxn-app"]:checked')).toHaveValue(visitor.projectId);
    await expect(page.locator('input[name="cxn-host"]')).toHaveCount(2);
    await expect(page.locator('.cxn-host-sub')).toHaveText(['already allowed · every port', 'new · requested by Claude Code']);
    await expect(page.locator('.cxn-gets-text')).toHaveText("A triage key: it can read issues and reports in all your apps and record fixes. It can't change settings, delete data or spend credit.");
    await expect(page.locator('#cxn-account')).toHaveText(`allowing as ${visitor.address}`);
    await expect(page.locator('.cxc-switch')).toHaveText(`not ${visitor.address}? switch account`);

    await expect(page.locator('.cxc-line .cxc-text')).toHaveText([`request ${code} from claude-code`, 'approval page opened in this browser', `waiting for approval: ${code}`]);
    await expect(page.locator('.cxc-line .cxc-time')).toHaveCount(2);
    await expect(page.locator('.cxc-term-title')).toHaveText('~/your-app — claude');
    await expect(page.locator('.cxc-term-eyebrow')).toHaveText('live · this request');

    expect(await focusedMatches(page, 'h1')).toBe(true);
    await page.keyboard.press('Tab');
    expect(await focusedMatches(page, 'input[name="cxn-app"]')).toBe(true);

    expect(await computed(page.locator('.cxc-foot'), 'position')).toBe('sticky');
    const bar = await boxOf(page.locator('.cxn-bar'));
    expect(bar.height).toBeGreaterThanOrEqual(63.5);
    expect(bar.width).toBeGreaterThan(500);
    await expectBarInReach(page);
    expect(await noHorizontalOverflow(page)).toBe(true);
    const headingBox = await boxOf(page.locator('h1'));
    expect(headingBox.height).toBeLessThan(Number.parseFloat(await computed(page.locator('h1'), 'font-size')) * 1.8);
    expect(await computed(page.locator('.cxc-ink'), 'position')).toBe('sticky');
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expectLastLineInInk(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await testInfo.attach('card-1440', { body: await page.screenshot({ fullPage: false }), contentType: 'image/png' });

    await page.setViewportSize({ width: 1280, height: 720 });
    expect(await computed(page.locator('.cxc-ink'), 'position')).not.toBe('sticky');
    await expectLastLineInInk(page, false);
    await page.setViewportSize({ width: 720, height: 450 });
    await expectBarInReach(page);
    expect(await noHorizontalOverflow(page)).toBe(true);
    await page.setViewportSize({ width: 1440, height: 900 });

    const approve = page.waitForRequest((request) => request.url().endsWith('/api/connect/approve') && request.method() === 'POST');
    await page.locator('#cxn-allow').click();
    const sent = (await approve).postDataJSON() as { code: string; project: { id: string }; domains: string[]; confirmed_location: boolean; user_id: string };
    expect(sent).toMatchObject({ code, project: { id: visitor.projectId }, domains: ['localhost', 'recipes.example'], confirmed_location: false });
    expect(sent.user_id).toMatch(/\S/);

    await expect(page.locator('#cxn-card')).toHaveCount(0);
    await expect(heading).toHaveCount(0);
    await expect(page.locator('.cxn-bar')).toHaveCount(0);

    const collected = await pollToken(agent);
    expect(collected.status).toBe(200);
    expect(collected.body.project).toMatchObject({ id: visitor.projectId, name: APP, created: false });
    expect(collected.body.project?.domains).toEqual(['localhost', '127.0.0.1', 'recipes.example']);
  } finally {
    await visitor.context.close();
  }
});

test('on a phone code entry and the card fit in both themes, the bar stays in reach and Deny reaches the server', async ({ browser }, testInfo) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const agent = await startConnect('phone', AGENT_APP);
  const code = agent.started.user_code;
  await gotoConsole(visitor.page, { view: 'inbox', project: visitor.projectId });
  const session = await openMobileSession(browser, visitor);
  const { page } = session;
  try {
    await page.goto('/connect');
    await expect(page.getByRole('heading', { name: 'enter the code', exact: true })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    expect(await noHorizontalOverflow(page)).toBe(true);
    const field = page.locator('#cxn-code-input');
    expect(Number.parseFloat(await computed(field, 'font-size'))).toBeGreaterThanOrEqual(16);
    expect((await boxOf(page.locator('#cxn-code-submit'))).height).toBeGreaterThanOrEqual(TOUCH);
    await field.fill(code.toLowerCase().replace('-', ' '));
    await expect(field).toHaveValue(code);
    await field.press('Enter');

    const heading = page.getByRole('heading', { name: 'allow claude code to connect?', exact: true });
    await expect(heading).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxn-code')).toHaveText(code);
    for (const theme of ['light', 'dark'] as const) {
      if (theme === 'dark') {
        await setAppearance(page, 'dark');
        await expect(heading).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
      }
      expect(await rootTheme(page)).toBe(theme);
      expect(await noHorizontalOverflow(page)).toBe(true);
      await expectBarInReach(page);
      for (const locator of [page.locator('#cxn-allow'), page.locator('#cxn-deny'), page.locator('#cxn-add-button'), page.locator('.cxn-choice').first()]) {
        expect((await boxOf(locator)).height).toBeGreaterThanOrEqual(TOUCH);
      }
      expect(Number.parseFloat(await computed(page.locator('#cxn-add'), 'font-size'))).toBeGreaterThanOrEqual(16);
      await testInfo.attach(`card-390-${theme}`, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
    }

    const deny = page.waitForRequest((request) => request.url().endsWith('/api/connect/deny') && request.method() === 'POST');
    await page.locator('#cxn-deny').click();
    const sent = (await deny).postDataJSON() as { code: string; user_id: string };
    expect(sent.code).toBe(code);
    expect(sent.user_id).toMatch(/\S/);
    await expect(page.locator('#cxn-card')).toHaveCount(0);
    await expect(heading).toHaveCount(0);
    const refused = await pollToken(agent);
    expect(refused.status).toBe(400);
    expect(refused.body.error).toBe('access_denied');
  } finally {
    await session.context.close();
    await visitor.context.close();
  }
});

test('a code typed by hand in lower case is looked up, and a wrong one shows its error inline', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  const agent = await startConnect('manual', AGENT_APP);
  const code = agent.started.user_code;
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    await page.goto('/connect');
    await expect(page.getByRole('heading', { name: 'enter the code', exact: true })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxn-lede')).toHaveText('Type the code your terminal shows.');
    const field = page.locator('#cxn-code-input');
    await expect(field).toHaveAttribute('autocomplete', 'one-time-code');
    await expect(page.locator('#cxn-code-submit')).toContainText('Continue');

    await field.fill('bcdf');
    await page.locator('#cxn-code-submit').click();
    await expect(page.locator('#cxn-code-input-error')).toHaveText("That doesn't look like a code. It has 8 letters, like BCDF-GHJK.");

    await field.fill('bcdf ghjk');
    await expect(field).toHaveValue('BCDF-GHJK');
    await page.locator('#cxn-code-submit').click();
    await expect(page.locator('#cxn-code-input-error')).toHaveText('No request has that code. Check your terminal; if your agent showed a new code, enter that one.');
    await expect(page.getByRole('heading', { name: 'enter the code', exact: true })).toBeVisible();

    await field.fill(code.toLowerCase().replace('-', ' '));
    await expect(field).toHaveValue(code);
    await field.press('Enter');
    await expect(page.getByRole('heading', { name: 'allow claude code to connect?', exact: true })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxn-code')).toHaveText(code);
    await expect(page.locator('#cxn-code-input')).toHaveCount(0);
  } finally {
    await visitor.context.close();
  }
});
