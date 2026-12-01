import { expect, test } from './console-bf-test';
import { noHorizontalOverflow, registerFreeConsoleVisitor, seedReports, consoleReady } from './console-helpers';
import { allowRequest, collectKey, denyRequest, enableConsole, startAgent, stateHeading, terminalLine } from './console-connect-result-helpers';
import { SERVER_STEP_TIMEOUT_MS } from './timeouts';

const TWO_POLLS_MS = 9000;
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
const ZOOMED = { width: 720, height: 450 };

test('an approved request shows the agent collecting, the widget and the first report, then opens the inbox', async ({ browser }) => {
  test.setTimeout(170_000);
  const visitor = await registerFreeConsoleVisitor(browser, 'cxt-app');
  const { page } = visitor;
  try {
    await enableConsole(page);
    const agent = startAgent('connected', { name: 'cxt-app', framework: 'vite', domains: ['localhost'] });
    await page.goto(agent.uri);
    await expect(stateHeading(page, /allow claude code to connect/i)).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
    await allowRequest(page);

    await expect(stateHeading(page, 'approved')).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
    await expect(page.locator('.cxt-state')).toContainText('approved for cxt-app');
    await expect(page.locator('.cxt-state')).toContainText('Claude Code is collecting the key');
    await expect(page.getByRole('button', { name: 'open the dashboard', exact: true })).toBeVisible();
    await expect(terminalLine(page, 'approved for cxt-app')).toBeVisible();
    await page.setViewportSize(PHONE);
    expect(await noHorizontalOverflow(page)).toBe(true);
    await page.setViewportSize(DESKTOP);

    const collected = collectKey(agent);
    expect(collected.status).toBe(200);
    await expect(stateHeading(page, 'claude code is connected')).toBeVisible({ timeout: TWO_POLLS_MS });
    await expect(page.locator('.cxt-card')).toContainText('key collected by Claude Code');
    await expect(terminalLine(page, 'key collected by Claude Code')).toBeVisible();
    await expect(page.locator('.cxt-card')).toContainText('waiting for the first report');
    await expect(page.locator('.cxt-card .cxt-next')).toContainText('next: open your app, click the feedback button and send anything.');
    await page.setViewportSize(PHONE);
    expect(await noHorizontalOverflow(page)).toBe(true);
    await page.setViewportSize(DESKTOP);

    const config = await page.request.get('/api/config', { headers: { 'x-api-key': visitor.token, origin: 'http://localhost:5173' } });
    expect(config.status()).toBe(200);
    await expect(page.locator('.cxt-card')).toContainText('widget seen on localhost:5173', { timeout: TWO_POLLS_MS });
    await expect(terminalLine(page, 'widget seen on localhost:5173')).toBeVisible();
    await expect(page.locator('.cxt-card .cxt-next')).toContainText('next: Open localhost:5173, click the feedback button and send anything.');

    await seedReports(page, visitor.token, ['cxt-app the checkout button does nothing']);
    await expect(page.locator('.cxt-card')).toContainText('first report in', { timeout: TWO_POLLS_MS });
    await expect(page.locator('.cxt-card')).not.toContainText('waiting for the first report');
    await expect(terminalLine(page, /^.*report [0-9a-f]{8}/)).toBeVisible();

    await page.getByRole('button', { name: 'Open the inbox', exact: true }).click();
    await consoleReady(page);
    expect(new URL(page.url()).searchParams.get('view')).toBe('inbox');
    expect(new URL(page.url()).searchParams.get('project')).toBe(visitor.projectId);
    await expect(stateHeading(page, 'claude code is connected')).toHaveCount(0);
  } finally {
    await visitor.context.close();
  }
});

test('a denied request says so and the dashboard shows the inbox, not the connect screen', async ({ browser }) => {
  test.setTimeout(120_000);
  const visitor = await registerFreeConsoleVisitor(browser, 'cxt-deny-app');
  const { page } = visitor;
  try {
    await enableConsole(page);
    const agent = startAgent('denied', { name: 'cxt-denied-app', framework: 'vite', domains: ['localhost'] });
    await page.goto(agent.uri);
    await expect(stateHeading(page, /allow claude code to connect/i)).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
    await denyRequest(page);
    await expect(stateHeading(page, 'request denied')).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
    await expect(page.locator('.cxt-state')).toContainText('Nothing was shared. Claude Code will see that you said no.');
    expect(collectKey(agent).body.error).toBe('access_denied');
    await page.setViewportSize(PHONE);
    expect(await noHorizontalOverflow(page)).toBe(true);
    await page.setViewportSize(ZOOMED);
    expect(await noHorizontalOverflow(page)).toBe(true);
    await expect(page.getByRole('button', { name: 'Open the dashboard', exact: true })).toBeVisible();
    await page.setViewportSize(DESKTOP);

    await page.goto('/dashboard/?ui=console');
    await consoleReady(page);
    await expect(page.locator('.cx-views a.ui-tab[aria-current="page"]')).toBeVisible();
    await expect(page.locator('main#view .cx-frame')).toBeVisible();
    expect(new URL(page.url()).searchParams.get('ui')).toBe('console');
    await expect(stateHeading(page, 'request denied')).toHaveCount(0);
    await expect(stateHeading(page, /allow claude code to connect/i)).toHaveCount(0);
  } finally {
    await visitor.context.close();
  }
});
