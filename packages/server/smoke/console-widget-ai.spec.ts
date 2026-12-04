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

test('ai analysis on Free: the sorting model is included, no picker, and the fixes section stays', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'settings', section: 'ai', project: visitor.projectId });
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('›ai analysis', { timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('.cxa-ai')).toBeVisible();
    await expect(page.locator('.settings-tabs')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'App settings' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'AI sorting' })).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(page.locator('#cxa-ai-locked')).toHaveText(/^AI sorting uses .+ and is included in your plan\.$/);
    await expect(page.locator('#cxa-ai-default')).toHaveCount(0);
    await expect(page.locator('#cxa-ai-vision')).toHaveCount(0);
    await expect(page.locator('#cxa-ai-categories')).toHaveCount(0);
    await expect(page.getByLabel('Analyse new reports with AI')).toBeChecked();

    const fixes = page.locator('#cxa-ai-fixes');
    await expect(fixes).not.toHaveAttribute('open', '');
    await expect(page.locator('#cxa-ai-fixes-intro')).toBeHidden();
    await fixes.locator('summary').click();
    await expect(page.locator('#cxa-ai-fixes-intro')).toHaveText(FIXES_INTRO);
    await expect(page.getByRole('button', { name: 'Preview GitHub workflow', exact: true })).toBeVisible();

    const copy = (await page.locator('.cxa-ai').textContent())?.toLowerCase() ?? '';
    for (const word of ['server default', 'distill', 'credit']) expect(copy).not.toContain(word);
  } finally {
    await visitor.context.close();
  }
});

test('ai analysis: console links look like the console, not the classic page', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  try {
    await gotoConsole(page, { view: 'settings', section: 'ai', project: visitor.projectId });
    await expect(page.locator('#cxa-ai-locked')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    const text = await tokenColor(page.locator('.cxa-ai'), '--text');
    const signal = await tokenColor(page.locator('.cxa-ai'), '--signal-text');
    const links = await page.locator('.cxa-ai a').all();
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(await computed(link, 'color')).toBe(text);
      expect(await computed(link, 'color')).not.toBe(signal);
    }
  } finally {
    await visitor.context.close();
  }
});

test('on a phone ai analysis fits the screen, with the fixes section open', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const session = await openMobileSession(browser, visitor);
  const { page } = session;
  try {
    await gotoConsole(page, { view: 'settings', section: 'ai', project: visitor.projectId });
    await expect(page.locator('#cxa-ai-locked')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    expect(await noHorizontalOverflow(page), 'overflow on ai analysis').toBe(true);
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
