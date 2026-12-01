import { test, expect } from '@playwright/test';
import type { Locator } from '@playwright/test';
import { CHROME_TIMEOUT_MS, computed, gotoConsole, noHorizontalOverflow, openMobileSession, registerFreeConsoleVisitor } from './console-helpers';

test.describe.configure({ timeout: 150_000 });

const APP = 'Pocket Recipes';
const FIXES_INTRO = "Only needed if you want Testosaurus to open fixes through GitHub Actions. Your own coding agent over MCP doesn't need this.";

async function tokenColor(locator: Locator, token: string): Promise<string> {
  return locator.evaluate((node, name) => {
    const probe = document.createElement('span');
    probe.style.color = `var(${name})`;
    node.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, token);
}

async function firstChoice(select: Locator): Promise<string> {
  const values = await select.locator('option').evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value));
  const choice = values.find((value) => value !== '');
  expect(choice).toBeTruthy();
  return choice as string;
}

test('ai analysis: models by task, a saved choice that survives a reload, and the two advanced sections', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'settings', section: 'ai', project: visitor.projectId });
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('›ai analysis', { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxa-ai')).toBeVisible();
    await expect(page.locator('.settings-tabs')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'App settings' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'AI models by task' })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    const summarize = page.locator('#cxa-ai-default');
    await expect(summarize.locator('option').first()).toHaveText('Testosaurus default');
    await expect(summarize).toHaveValue('');
    await expect(page.locator('#cxa-ai-default-current')).toHaveText(/^currently [^/]+$/);
    await expect(page.getByLabel('Analyse new reports with AI')).toBeChecked();

    const choice = await firstChoice(summarize);
    await summarize.selectOption(choice);
    await expect(page.locator('#cxa-ai-default-current')).toBeHidden();
    await page.getByRole('button', { name: 'save', exact: true }).click();
    await expect(page.locator('.cxa-ai .form-status')).toHaveText('✓ saved', { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxa-ai .form-alert')).toHaveText('');

    await page.reload();
    await expect(page.locator('#cxa-ai-default')).toHaveValue(choice, { timeout: CHROME_TIMEOUT_MS });

    const categories = page.locator('#cxa-ai-categories');
    const fixes = page.locator('#cxa-ai-fixes');
    await expect(categories).not.toHaveAttribute('open', '');
    await expect(fixes).not.toHaveAttribute('open', '');
    await expect(page.locator('#cxa-ai-fixes-intro')).toBeHidden();
    await categories.locator('summary').click();
    await expect(page.getByRole('button', { name: 'add a category role', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'auto-assign', exact: true })).toBeVisible();
    await fixes.locator('summary').click();
    await expect(page.locator('#cxa-ai-fixes-intro')).toHaveText(FIXES_INTRO);
    await expect(page.getByRole('button', { name: 'Preview GitHub workflow', exact: true })).toBeVisible();

    const copy = (await page.locator('.cxa-ai').textContent())?.toLowerCase() ?? '';
    for (const word of ['server default', 'distill']) expect(copy).not.toContain(word);
  } finally {
    await visitor.context.close();
  }
});

test('ai analysis: console links and fields look like the console, not the classic page', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'settings', section: 'ai', project: visitor.projectId });
    await expect(page.locator('#cxa-ai-default')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    const text = await tokenColor(page.locator('.cxa-ai'), '--text');
    const signal = await tokenColor(page.locator('.cxa-ai'), '--signal-text');
    const links = await page.locator('.cxa-ai a').all();
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(await computed(link, 'color')).toBe(text);
      expect(await computed(link, 'color')).not.toBe(signal);
    }
    expect(Number.parseFloat(await computed(page.locator('#cxa-ai-default'), 'min-height'))).toBeGreaterThanOrEqual(40);
    expect(await computed(page.locator('#cxa-ai-default'), 'border-top-color')).not.toBe('rgba(0, 0, 0, 0)');
  } finally {
    await visitor.context.close();
  }
});

test('on a phone ai analysis fits the screen, with the advanced sections open', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const session = await openMobileSession(browser, visitor);
  const { page } = session;
  try {
    await gotoConsole(page, { view: 'settings', section: 'ai', project: visitor.projectId });
    await expect(page.locator('#cxa-ai-default')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    expect(await noHorizontalOverflow(page), 'overflow on ai analysis').toBe(true);
    await page.locator('#cxa-ai-categories summary').click();
    await page.locator('#cxa-ai-fixes summary').click();
    await page.locator('#cxa-ai-new-fix-role').fill('Fixer');
    await page.locator('#cxa-ai-add-fix-role').click();
    await expect(page.locator('.cxa-ai-fix-role')).toBeVisible();
    await page.locator('#coding-workflow-preview').scrollIntoViewIfNeeded();
    expect(await noHorizontalOverflow(page), 'overflow on ai analysis with advanced sections open').toBe(true);
  } finally {
    await session.context.close();
    await visitor.context.close();
  }
});
