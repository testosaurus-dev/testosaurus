import { test, expect } from '@playwright/test';
import { CHROME_TIMEOUT_MS, consoleReady, gotoConsole, registerFreeConsoleVisitor, reloadConsole } from './console-helpers';
import type { ConsoleVisitor } from './console-helpers';
import { listedIssues, rowText } from './console-issue-helpers';
import type { SeededIssue } from './console-issue-helpers';
import { pane } from './console-inbox-open-helpers';

test.describe.configure({ mode: 'serial', timeout: 150_000 });

const APP = 'Pocket Recipes';
const ISSUE_URL = 'https://github.com/you/app/issues/1';

let visitor: ConsoleVisitor;
let issue: SeededIssue;

test.afterAll(async () => {
  await visitor?.context.close();
});

test('0. a visitor with one report and no tracker', async ({ browser }) => {
  visitor = await registerFreeConsoleVisitor(browser, APP, { reports: 1 });
  issue = (await listedIssues(visitor.page, visitor.projectId))[0];
});

test('1. link an existing issue marks the report as sent and the link survives a reload', async () => {
  const { page } = visitor;
  await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
  await page.locator('main#view').getByText(rowText(issue)).first().click();
  await expect(pane(page)).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  const more = page.locator('#cxs-more');
  await expect(more).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await more.click();
  const menu = page.getByRole('menu', { name: 'more', exact: true });
  await expect(menu).toBeVisible();
  await menu.getByRole('menuitem', { name: 'link an existing issue…', exact: true }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Link an existing issue' })).toBeVisible();
  const statusRequests: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PATCH' && /\/api\/submissions\/[^/]+\/status$/.test(new URL(request.url()).pathname)) statusRequests.push(request.url());
  });
  const input = dialog.locator('#cxe-link-url');
  await input.fill('not a link');
  await dialog.getByRole('button', { name: 'link issue' }).click();
  await expect(dialog.locator('.field-error')).toHaveText('Enter an http or https address.');
  expect(statusRequests).toEqual([]);

  await input.fill(ISSUE_URL);
  await dialog.getByRole('button', { name: 'link issue' }).click();
  await expect(page.locator('.cx-toast-text', { hasText: 'linked the issue' })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await expect(dialog).toHaveCount(0);
  const line = pane(page).locator('.cxs-state-line a');
  await expect(line).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  const facts = await line.evaluate((node) => ({ text: (node.textContent ?? '').trim(), href: node.getAttribute('href') }));
  expect(facts).toEqual({ text: 'sent to GitHub · #1 ↗', href: ISSUE_URL });

  await reloadConsole(page);
  const again = page.locator('.cxs-state-line a');
  await expect(again).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  expect(await again.getAttribute('href')).toBe(ISSUE_URL);

  await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
  await page.locator('#inbox-status').click();
  await page.locator('#inbox-status-opt-raised').click();
  await expect(page.locator('main#view').getByText(rowText(issue)).first()).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
});

test('2. workspace section links open the team page, account & security and agent access', async () => {
  const { page } = visitor;
  const cases = [
    { search: '?view=workspace&section=team', section: 'team', heading: /team$/i },
    { search: '?view=workspace&section=security', section: 'security', heading: /account & security$/i },
    { search: '?view=workspace', section: 'agent', heading: /agent access$/i }
  ] as const;
  for (const { search, section, heading } of cases) {
    await page.goto(`/dashboard/${search}`);
    await consoleReady(page);
    await expect.poll(() => new URL(page.url()).searchParams.get('view'), { timeout: CHROME_TIMEOUT_MS }).toBe('settings');
    expect(new URL(page.url()).searchParams.get('section'), search).toBe(section);
    const current = page.locator('.cx-subnav-link[aria-current="page"]');
    await expect(current, search).toHaveAttribute('data-section', section, { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('h1').first(), search).toHaveText(heading, { timeout: CHROME_TIMEOUT_MS });
  }
});
