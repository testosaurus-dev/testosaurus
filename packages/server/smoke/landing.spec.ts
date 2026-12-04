import { test, expect } from '@playwright/test';

test('the landing page renders and the embedded widget mounts', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'The report-a-problem button that gets bugs fixed.', level: 1, exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Start free' }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Small install. Big context.', exact: true })).toBeVisible();
  const pricing = page.getByRole('region', { name: 'Start small. Scale when you’re ready.', exact: true });
  await expect(pricing.getByRole('heading', { name: 'Free', exact: true })).toBeVisible();
  await expect(pricing.getByRole('heading', { name: 'Pro', exact: true })).toBeVisible();

  const fab = page.locator('#testosaurus-root #fab');
  await expect(fab).toBeVisible();
});

const CONNECT_LINE = 'Add Testosaurus to this app by following https://testosaurus.dev/docs/connect.md (read it with curl -fsSL).';

test('the landing page offers the connect one-liner in the hero and on the first install tab', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');

  const hero = page.locator('.mk-hero-connect');
  await expect(hero.getByText('Building with a coding agent? Paste this into it:')).toBeVisible();
  await expect(hero.locator('code')).toHaveText(CONNECT_LINE);
  await hero.getByRole('button', { name: 'Copy' }).click();
  await expect(hero.getByRole('status')).toHaveText('Copied to clipboard.');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(CONNECT_LINE);

  const install = page.locator('#install');
  await expect(install.getByRole('tab', { name: 'Coding agent' })).toHaveAttribute('aria-selected', 'true');
  await expect(install.locator('#install-agent-code')).toHaveText(CONNECT_LINE);
  await install.locator('[data-copy-source="install-agent-code"]').click();
  await expect(install.locator('#install-status')).toHaveText('Copied to clipboard.');
  await install.getByRole('tab', { name: 'Script tag' }).click();
  await expect(install.locator('#install-script-code')).toContainText('testosaurus.js?v=');
});

test('the embedded widget panel opens from the landing page', async ({ page }) => {
  await page.goto('/');

  const fab = page.locator('#testosaurus-root #fab');
  await fab.click();
  const wizard = page.locator('#testosaurus-root #consent-screen');
  await expect(wizard).toBeVisible();
  await wizard.locator('#consent-skip').click();
  await expect(page.getByPlaceholder('What happened? What frustrated you?')).toBeVisible();
});

test('the docs site renders with the sidebar and search', async ({ page }) => {
  await page.goto('/docs/quickstart.html');

  await expect(page.getByRole('heading', { name: 'Quickstart' })).toBeVisible();
  await expect(page.locator('#docs-sidebar').getByRole('link', { name: 'API reference', exact: true })).toBeVisible();
  await expect(page.getByLabel('Search docs')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Get started', exact: false })).toHaveCount(0);
});
