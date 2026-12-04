import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  CHROME_TIMEOUT_MS,
  boxOf,
  computed,
  consoleUrl,
  gotoConsole,
  noHorizontalOverflow,
  openMobileSession,
  registerBetaConsoleVisitor,
  registerFreeConsoleVisitor,
  sheet
} from './console-helpers';
import type { ConsoleVisitor } from './console-helpers';
import { connectAgentKey, lineBoxes, openOperator, wordsWhole } from './console-agent-team-helpers';
import { enterCodeInDialog, stepUpOperator } from './operator-step-up';

test.describe.configure({ timeout: 120_000 });

const APP = 'Pocket Recipes';
const FREE_COPY = 'Free includes one seat. Teammates come with Pro or the beta.';

function params(page: Page): URLSearchParams {
  return new URL(page.url()).searchParams;
}

async function finish(visitor: Pick<ConsoleVisitor, 'context'>): Promise<void> {
  await visitor.context.close();
}

async function freeCannotAddSeats(page: Page): Promise<boolean> {
  const response = await page.request.get('/api/members');
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { seats: { plan: string; included: number; overageAllowed: boolean } };
  return body.seats.plan === 'free' && body.seats.included >= 0 && body.seats.included <= 1 && !body.seats.overageAllowed;
}

test('1. a free visitor connects an agent key, sees it used and revokes it', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'settings', section: 'agent', project: visitor.projectId });
    await expect(page.getByRole('heading', { level: 1, name: 'agent access', exact: true })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.getByRole('heading', { name: 'Connect a coding agent', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Access keys', exact: true })).toBeVisible();
    await expect(page.getByText('No access keys yet. Connect an agent above and its key appears here.')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.getByRole('heading', { name: 'Workspace settings' })).toHaveCount(0);
    await expect(page.getByText('Beta access')).toHaveCount(0);
    await expect(page.getByText('Delete account')).toHaveCount(0);

    await page.locator('#cxu-key-name').fill('smoke agent');
    await page.getByRole('button', { name: 'create key', exact: true }).click();
    const once = page.locator('.cxu-agent-once');
    await expect(once).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(once).toContainText("Copy it now. You won't see it again.");
    const key = (await once.locator('.cxu-agent-once-key').textContent()) ?? '';
    expect(key).toMatch(/^sk_/);
    const row = page.locator('tr[data-key]', { hasText: 'smoke agent' });
    await expect(row).toContainText('triage key', { timeout: CHROME_TIMEOUT_MS });
    await expect(row).toContainText('○ not used yet');
    await expect(row.locator('.agent-connection-active')).toHaveCount(0);

    const used = await page.request.get('/api/v1/config', { headers: { authorization: `Bearer ${key}` } });
    expect(used.status()).toBe(200);
    await page.reload();
    const reloaded = page.locator('tr[data-key]', { hasText: 'smoke agent' });
    await expect(reloaded).toContainText(/● active (<1|\d+) min ago/, { timeout: CHROME_TIMEOUT_MS });
    await expect(reloaded.locator('.agent-connection-active')).toHaveCount(1);
    await expect(page.locator('.cxu-agent-once')).toHaveCount(0);

    await reloaded.getByRole('button', { name: /^revoke/ }).click();
    const dialog = sheet(page, 'Revoke smoke agent?');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Your agent loses access at once.');
    await dialog.getByRole('button', { name: 'revoke key', exact: true }).click();
    await expect(page.locator('tr[data-key]', { hasText: 'smoke agent' })).toHaveCount(0, { timeout: CHROME_TIMEOUT_MS });
    await expect(page.getByText('No access keys yet. Connect an agent above and its key appears here.')).toBeVisible();
    const refused = await page.request.get('/api/v1/config', { headers: { authorization: `Bearer ${key}` } });
    expect(refused.status()).toBe(401);
  } finally {
    await finish(visitor);
  }
});

test('2. a free visitor sees the Free team copy and see plans lands on billing', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    const freeRule = await freeCannotAddSeats(page);
    await gotoConsole(page, { view: 'settings', section: 'team', project: visitor.projectId });
    await expect(page.getByRole('heading', { level: 1, name: 'team', exact: true })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('tr[data-key="owner"]')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    if (freeRule) {
      await expect(page.getByText(FREE_COPY)).toBeVisible();
      await expect(page.locator('#cxu-invite-email')).toHaveCount(0);
      await page.getByRole('link', { name: 'see plans', exact: true }).click();
      await expect.poll(() => params(page).get('section'), { timeout: CHROME_TIMEOUT_MS }).toBe('billing');
      expect(params(page).get('view')).toBe('settings');
    } else {
      await expect(page.locator('#cxu-invite-email')).toBeVisible();
      await expect(page.getByText(FREE_COPY)).toHaveCount(0);
    }
  } finally {
    await finish(visitor);
  }
});

test('3. a beta visitor invites a teammate, copies the link and revokes the invite', async ({ browser }) => {
  const visitor = await registerBetaConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'settings', section: 'team', project: visitor.projectId });
    await expect(page.getByText('Invite teammates. Each member uses one seat.')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.getByRole('meter', { name: 'seats' })).toHaveCount(0);
    await page.locator('#cxu-invite-email').fill('not an address');
    await page.getByRole('button', { name: 'invite', exact: true }).click();
    await expect(page.getByText('Enter a valid email address, like you@example.com.')).toBeVisible();
    await page.locator('#cxu-invite-email').fill('teammate@example.com');
    await page.getByRole('button', { name: 'invite', exact: true }).click();
    const pending = page.locator('.cxu-team-invite', { hasText: 'teammate@example.com' });
    await expect(pending).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(pending).toContainText('invited');
    await expect(pending.getByRole('button', { name: 'copy invite link', exact: true })).toBeVisible();

    await page.reload();
    const reloaded = page.locator('.cxu-team-invite', { hasText: 'teammate@example.com' });
    await expect(reloaded).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await reloaded.getByRole('button', { name: /^revoke/ }).click();
    const dialog = sheet(page, 'Revoke the invite for teammate@example.com?');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'revoke invite', exact: true }).click();
    await expect(page.locator('.cxu-team-invite', { hasText: 'teammate@example.com' })).toHaveCount(0, { timeout: CHROME_TIMEOUT_MS });
  } finally {
    await finish(visitor);
  }
});

test('4. at 390 px both pages have no horizontal overflow and the keys table stacks', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const minted = await visitor.page.request.post('/api/management/keys', { data: { name: 'phone smoke agent with a long name', scope: 'triage' } });
  expect(minted.status()).toBe(201);
  const mobile = await openMobileSession(browser, visitor);
  const { page } = mobile;
  try {
    await page.goto(consoleUrl({ view: 'settings', section: 'agent', project: visitor.projectId }));
    await expect(page.getByRole('heading', { level: 1, name: 'agent access', exact: true })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    const row = page.locator('tr[data-key]').first();
    await expect(row).toContainText('phone smoke agent with a long name', { timeout: CHROME_TIMEOUT_MS });
    expect(await noHorizontalOverflow(page)).toBe(true);
    expect(await computed(page.locator('.cxu-agent-keys thead'), 'position')).toBe('absolute');
    expect(await computed(row, 'display')).toBe('block');
    const table = await boxOf(page.locator('.cxu-agent-keys .cxk-table-wrap'));
    expect(table.right).toBeLessThanOrEqual(390);
    const revoke = await boxOf(row.getByRole('button', { name: /^revoke/ }));
    expect(revoke.height).toBeGreaterThanOrEqual(44);
    expect(revoke.right).toBeLessThanOrEqual(390);
    await page.locator('.cxu-agent-line').focus();
    expect(await noHorizontalOverflow(page)).toBe(true);

    await page.goto(consoleUrl({ view: 'settings', section: 'team', project: visitor.projectId }));
    await expect(page.getByRole('heading', { level: 1, name: 'team', exact: true })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('tr[data-key="owner"]')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    expect(await noHorizontalOverflow(page)).toBe(true);
  } finally {
    await mobile.context.close();
    await finish(visitor);
  }
});

test('5. keys keep their names whole at 1280 and at 200% zoom, a connected agent shows its slug and a manual key does not', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    const connectedName = await connectAgentKey(page, visitor.projectId, 'a-workstation-with-a-long-device-name');
    const manual = await page.request.post('/api/management/keys', { data: { name: 'manual smoke key with a long descriptive name', scope: 'triage' } });
    expect(manual.status()).toBe(201);

    for (const size of [{ width: 1280, height: 800, label: '1280' }, { width: 720, height: 450, label: '200% zoom' }]) {
      await page.setViewportSize({ width: size.width, height: size.height });
      await gotoConsole(page, { view: 'settings', section: 'agent', project: visitor.projectId });
      const connected = page.locator('tr[data-key]', { hasText: connectedName.slice(0, connectedName.lastIndexOf(' · ')) });
      await expect(connected).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
      await expect(connected.locator('.cxu-key-client')).toHaveText('claude-code');
      const manualRow = page.locator('tr[data-key]', { hasText: 'manual smoke key' });
      await expect(manualRow).toBeVisible();
      await expect(manualRow.locator('.cxu-key-client')).toHaveCount(0);
      await expect(page.locator('#cxu-agent-operator')).toHaveCount(0);
      for (const name of await page.locator('.cxu-agent-keys .cxu-key-name').all()) {
        expect(await wordsWhole(name), `${size.label}: ${await name.textContent()}`).toBe(true);
      }
      expect(await noHorizontalOverflow(page), size.label).toBe(true);
      const wrap = await boxOf(page.locator('.cxu-agent-keys .cxk-table-wrap'));
      expect(wrap.width, size.label).toBeLessThanOrEqual(760);
      const wrapScroll = await page.locator('.cxu-agent-keys .cxk-table-wrap').evaluate((node) => node.scrollWidth - node.clientWidth);
      expect(wrapScroll, `${size.label} table scrolls sideways`).toBeLessThanOrEqual(0);
      const stacked = (await computed(page.locator('.cxu-agent-keys thead'), 'position')) === 'absolute';
      expect(stacked, `${size.label} stacked`).toBe(size.width < 1000);
    }
  } finally {
    await finish(visitor);
  }
});

test('6. the members table keeps an address whole at 1280 and at 200% zoom', async ({ browser }) => {
  const visitor = await registerBetaConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    for (const size of [{ width: 1280, height: 800, label: '1280' }, { width: 720, height: 450, label: '200% zoom' }]) {
      await page.setViewportSize({ width: size.width, height: size.height });
      await gotoConsole(page, { view: 'settings', section: 'team', project: visitor.projectId });
      const owner = page.locator('tr[data-key="owner"]');
      await expect(owner).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
      await expect(owner.locator('.cxu-mono')).toHaveText(visitor.address);
      expect(await lineBoxes(owner.locator('.cxu-mono')), size.label).toBe(1);
      expect(await noHorizontalOverflow(page), size.label).toBe(true);
      const wrap = await boxOf(page.locator('.cxu-team .cxk-table-wrap').first());
      expect(wrap.width, size.label).toBeLessThanOrEqual(760);
      const scroll = await page.locator('.cxu-team .cxk-table-wrap').first().evaluate((node) => node.scrollWidth - node.clientWidth);
      expect(scroll, `${size.label} table scrolls sideways`).toBeLessThanOrEqual(0);
      const stacked = (await computed(page.locator('.cxu-team thead').first(), 'position')) === 'absolute';
      expect(stacked, `${size.label} stacked`).toBe(size.width < 1000);
    }
  } finally {
    await finish(visitor);
  }
});

test('7. an operator adds and removes a platform origin on the native list and a visitor never sees it', async ({ browser }) => {
  const operator = await openOperator(browser);
  const { page } = operator;
  const origin = `https://smoke-${Date.now().toString(36)}.example.test`;
  await stepUpOperator(page);
  try {
    await gotoConsole(page, { view: 'settings', section: 'agent', project: operator.projectId });
    const card = page.locator('#cxu-agent-operator');
    await expect(card.getByRole('heading', { name: 'Platform origins (operators)' })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(card.locator('#origins-section')).toHaveCount(0);
    await expect(card.locator('.btn-small')).toHaveCount(0);
    await expect(card.locator('table')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });

    await card.getByRole('button', { name: 'add origin', exact: true }).click();
    await expect(card.locator('#cxu-origin-error')).toHaveText('Enter an origin like https://app.example.com.');
    await card.getByLabel('origin', { exact: true }).fill('not an origin');
    await card.getByRole('button', { name: 'add origin', exact: true }).click();
    await expect(card.locator('#cxu-origin-error')).toHaveText('Enter an origin like https://app.example.com.');

    await card.getByLabel('origin', { exact: true }).fill(origin);
    await card.getByRole('button', { name: 'add origin', exact: true }).click();
    const row = card.locator('tr[data-key]', { hasText: origin });
    await expect(row).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(card.getByLabel('origin', { exact: true })).toHaveValue('');
    await page.reload();
    await expect(page.locator('#cxu-agent-operator tr[data-key]', { hasText: origin })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });

    await page.locator('#cxu-agent-operator').getByRole('button', { name: `remove ${origin}` }).click();
    const dialog = sheet(page, `Remove ${origin}?`);
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'remove origin', exact: true }).click();
    await expect(page.locator('#cxu-agent-operator tr[data-key]', { hasText: origin })).toHaveCount(0, { timeout: CHROME_TIMEOUT_MS });
    await page.reload();
    await expect(page.locator('#cxu-agent-operator table')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('#cxu-agent-operator tr[data-key]', { hasText: origin })).toHaveCount(0);
  } finally {
    await finish(operator);
  }
});

test('8. an operator without a code sees the origins locked and opens them with an authenticator code', async ({ browser }) => {
  const operator = await openOperator(browser);
  const { page } = operator;
  try {
    await gotoConsole(page, { view: 'settings', section: 'agent', project: operator.projectId });
    const card = page.locator('#cxu-agent-operator');
    await expect(card.getByText('Platform origins need your authenticator code.', { exact: true })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(card.locator('table')).toHaveCount(0);
    await expect(sheet(page, 'Enter your authenticator code')).toHaveCount(0);
    await card.getByRole('button', { name: 'enter code', exact: true }).click();
    await enterCodeInDialog(page);
    await expect(card.locator('table')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(card.getByText('Platform origins need your authenticator code.', { exact: true })).toHaveCount(0);
  } finally {
    await finish(operator);
  }
});
