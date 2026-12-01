import { expect, test } from './console-bf-test';
import { CHROME_TIMEOUT_MS, boxOf, consoleUrl } from './console-helpers';
import { DESKTOP, PHONE, WIDGET_HOST, approveConnect, collectKey, expectNoHorizontalOverflow, expectTakeover, loadWidget, mintToken, params, registerOwnerWithoutApp, sendReport, startConnect } from './console-setup-helpers';

test.describe.configure({ timeout: 150_000 });

const POLL_WAIT_MS = 12_000;
const APP_NAME = 'Smoke Setup App';
const ONE_LINER = 'Add Testosaurus to this app by following http://127.0.0.1:8787/docs/connect.md (read it with curl -fsSL).';

test('1. a new owner chooses the agent path, watches the checklist follow an approval, a key, the widget and the first report, and opens the report', async ({ browser }) => {
  const visitor = await registerOwnerWithoutApp(browser);
  const { page } = visitor;
  try {
    await page.setViewportSize(DESKTOP);
    await page.goto(consoleUrl());
    await expect.poll(() => params(page).get('view'), { timeout: CHROME_TIMEOUT_MS }).toBe('setup');
    await expectTakeover(page);
    await expect(page.locator('.cxc-eyebrow')).toHaveText('■ setup');
    await expect(page.getByRole('heading', { name: 'add testosaurus to your app' })).toBeVisible();
    await expect(page.locator('.cxc-term-title')).toHaveText('setup');
    await expect(page.locator('.cxc-term-eyebrow')).toHaveText('live · this setup');
    await expect(page.locator('.cxc-term-body .cxc-line').first()).toContainText('setup started');
    await expect(page.locator('#cxp-option-agent')).toHaveAttribute('data-primary', 'true');
    await expect(page.locator('#cxp-option-manual')).toBeVisible();

    const baseline = page.waitForResponse((response) => response.url().includes('/api/connect/requests') && response.status() === 200);
    await page.locator('#cxp-option-agent').click();
    await expect(page.getByRole('heading', { name: 'paste this into claude code' })).toBeVisible();
    await expect(page.locator('.cxp-code code')).toHaveText(ONE_LINER);
    await baseline;

    const steps = page.locator('.cxp-steps');
    await expect(steps.locator('li[data-line="approve"]')).toContainText('approve the request (it opens in a new tab)');
    await expect(steps.locator('li[data-line="collect"]')).toContainText('waiting for your coding agent to collect its key');
    await expect(steps.locator('li[data-line="report"]')).toContainText('waiting for the first report');
    await expect(page.locator('.cxc-term-body .cxc-line').last()).toContainText('waiting for approval');

    const agent = await startConnect('flow', APP_NAME);
    const projectId = await approveConnect(page, agent, APP_NAME);
    await expect(steps.locator('li[data-line="approve"]')).toContainText(`✓ approved for ${APP_NAME}`, { timeout: POLL_WAIT_MS });
    await expect(steps.locator('li[data-line="collect"]')).toContainText('waiting for Claude Code to collect its key');
    await expect(page.locator('.cxc-term-title')).toHaveText(`setup · ${APP_NAME}`);

    await collectKey(agent);
    await expect(steps.locator('li[data-line="collect"]')).toContainText('✓ key collected by Claude Code', { timeout: POLL_WAIT_MS });

    const token = await mintToken(page, projectId);
    await loadWidget(page, token);
    await expect(steps.locator('li[data-line="widget"]')).toContainText(`✓ widget seen on ${WIDGET_HOST}`, { timeout: POLL_WAIT_MS });
    await expect(steps.locator('li[data-line="widget"]')).toBeVisible();

    await sendReport(page, token, 'Saving a recipe fails with a server error when I tap save');
    await expect(steps.locator('li[data-line="report"]')).toContainText('✓ first report in', { timeout: POLL_WAIT_MS });
    await expect(steps.locator('li[data-line="next"]')).toContainText('next: in a new Claude Code session run /mcp__testosaurus__fix_top_issue');
    await expect(steps.locator('li[data-line="next"]').getByRole('button', { name: 'copy command' })).toBeVisible();

    const card = page.locator('.moment-card');
    await expect(card).toBeVisible();
    await expect(card.locator('.moment-eyebrow')).toHaveText('first report');
    await expect(card.locator('.moment-headline')).toHaveText('First report in.');
    await expect(card.locator('.moment-body')).toContainText(`Your first report from ${APP_NAME} is in.`);
    await expect(page.locator('.cxc-term-body .cxc-line').last()).toContainText('report ');
    const lines = await page.locator('.cxc-term-body .cxc-line').allInnerTexts();
    expect(lines.some((line) => line.includes('approved for Smoke Setup App'))).toBe(true);
    expect(lines.some((line) => line.includes('key collected by Claude Code'))).toBe(true);
    expect(lines.some((line) => line.includes(`widget seen on ${WIDGET_HOST}`))).toBe(true);
    expect(await page.evaluate((id) => localStorage.getItem(`testosaurus.firstReportSeen.${id}`), projectId)).toBe('seen');
    expect(await page.evaluate(() => sessionStorage.getItem('testosaurus.connect'))).toBeNull();

    await card.getByRole('button', { name: 'Open it' }).click();
    await expect.poll(() => params(page).get('view'), { timeout: CHROME_TIMEOUT_MS }).toBe('inbox');
    expect(params(page).get('project')).toBe(projectId);
    expect(params(page).get('id')).toBeTruthy();
    await expect(page.locator('.cx-shell')).not.toHaveAttribute('data-takeover', '');
    await expect(page.locator('header.cx-topbar')).toBeVisible();
    await expect(page.locator('.moment-card')).toHaveCount(0);
  } finally {
    await visitor.context.close();
  }
});

test('2. finish later lands on the inbox that offers setup and a reload in the same session stays there', async ({ browser }) => {
  const visitor = await registerOwnerWithoutApp(browser);
  const { page } = visitor;
  try {
    await page.setViewportSize(DESKTOP);
    await page.goto(consoleUrl());
    await expect.poll(() => params(page).get('view'), { timeout: CHROME_TIMEOUT_MS }).toBe('setup');
    await expect(page.locator('.cxc-switch')).toContainText('you can come back to this · finish later →');
    await page.locator('.cxc-switch').getByRole('link', { name: 'finish later →' }).click();
    await expect.poll(() => params(page).get('view'), { timeout: CHROME_TIMEOUT_MS }).toBe('inbox');
    await expect(page.locator('.cx-shell')).not.toHaveAttribute('data-takeover', '');
    const setup = page.getByRole('link', { name: 'set up your app', exact: true });
    await expect(setup).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(setup).toHaveAttribute('href', /view=setup/);

    await page.reload();
    await expect.poll(() => params(page).get('view'), { timeout: CHROME_TIMEOUT_MS }).toBe('inbox');
    await expect(page.getByRole('link', { name: 'set up your app', exact: true })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    expect(await page.evaluate(() => sessionStorage.getItem('testosaurus.setupLater'))).toBe('1');
  } finally {
    await visitor.context.close();
  }
});

test('3. step 0 and the agent path have no horizontal overflow at 1280 and 390 and show the checklist without scrolling at 1280x800', async ({ browser }) => {
  const visitor = await registerOwnerWithoutApp(browser);
  const { page } = visitor;
  try {
    await page.setViewportSize(DESKTOP);
    await page.goto(consoleUrl());
    await expect.poll(() => params(page).get('view'), { timeout: CHROME_TIMEOUT_MS }).toBe('setup');
    await expect(page.locator('#cxp-option-agent')).toBeVisible();
    await expectNoHorizontalOverflow(page, 'step 0 at 1280');
    const agentOption = await boxOf(page.locator('#cxp-option-agent'));
    const manualOption = await boxOf(page.locator('#cxp-option-manual'));
    expect(agentOption.height).toBeGreaterThanOrEqual(96);
    expect(manualOption.height).toBeGreaterThanOrEqual(96);
    expect(agentOption.width).toBeCloseTo(manualOption.width, 0);
    expect(manualOption.top).toBeGreaterThan(agentOption.bottom - 1);

    await page.locator('#cxp-option-agent').click();
    await expect(page.locator('.cxp-steps')).toBeVisible();
    await expectNoHorizontalOverflow(page, 'agent path at 1280');
    const checklist = await boxOf(page.locator('.cxp-checklist'));
    expect(checklist.top).toBeGreaterThanOrEqual(0);
    expect(checklist.bottom).toBeLessThanOrEqual(DESKTOP.height);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    const links = await boxOf(page.locator('.cxp-links'));
    expect(links.bottom).toBeLessThanOrEqual(DESKTOP.height);

    await page.setViewportSize(PHONE);
    await expect(page.locator('.cxp-steps')).toBeVisible();
    await expectNoHorizontalOverflow(page, 'agent path at 390');
    await expect(page.locator('.cxc-term')).toBeHidden();

    await page.reload();
    await expect.poll(() => params(page).get('view'), { timeout: CHROME_TIMEOUT_MS }).toBe('setup');
    await expect(page.locator('#cxp-option-agent')).toBeVisible();
    await expectNoHorizontalOverflow(page, 'step 0 at 390');
    await expectTakeover(page);
  } finally {
    await visitor.context.close();
  }
});
