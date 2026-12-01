import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { signInThroughUi } from './account-helpers';
import { createApp } from './console-helpers';
import { SERVER_STEP_TIMEOUT_MS, WELCOME_BUBBLE_TIMEOUT_MS } from './timeouts';

function ipFor(email: string): string {
  let h = 0;
  for (const ch of email) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `203.0.113.${2 + (h % 249)}`;
}

async function signIn(page: Page, email: string): Promise<void> {
  await page.setExtraHTTPHeaders({ 'cf-connecting-ip': ipFor(email) });
  await signInThroughUi(page, email);
}

const THEME = {
  launcher: 'bubble',
  surface: 'light',
  consentStyle: 'checkboxes',
  accentColor: '#818cf8',
  title: 'Report a problem',
  placeholder: 'Tell us what broke',
  buttonLabel: 'Send it',
  welcomeMessage: 'Spotted something? Say it here.',
  tags: [
    { id: 'visual', label: 'visual' },
    { id: 'speed', label: 'speed' }
  ]
};

test('the server-driven theme renders the bubble launcher, light surface, wording, and tags', async ({ page }) => {
  await signIn(page, 'smoke-theme@testosaurus.local');
  const { id: projectId, token } = await createApp(page, 'Smoke Theme Project');
  const themed = await page.request.patch(`/api/projects/${projectId}`, { data: { widgetTheme: THEME } });
  expect(themed.status()).toBe(200);
  const themedBody = (await themed.json()) as { widgetTheme: { launcher: string; surface: string; accentColor: string } };
  expect(themedBody.widgetTheme).toMatchObject({ launcher: 'bubble', surface: 'light', accentColor: '#818cf8' });

  await page.setExtraHTTPHeaders({});
  await page.goto('/integration.html?token=' + token);

  const root = page.locator('#testosaurus-root #root');
  await expect(page.locator('#testosaurus-root #fab')).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
  await expect(page.locator('#testosaurus-root #fab.bubble')).toBeVisible();
  await expect(root).toHaveClass(/surface-light/);
  await expect(root).toHaveAttribute('style', /--tsto-accent:#818cf8/);
  await expect(page.locator('#testosaurus-root #welcome')).toContainText('Spotted something? Say it here.');
  await expect(page.locator('#testosaurus-root #welcome')).toBeVisible({ timeout: WELCOME_BUBBLE_TIMEOUT_MS });
  await page.screenshot({ path: 'test-results/widget-theme-launcher.png' });

  await page.locator('#testosaurus-root #fab').click();
  await expect(page.locator('#testosaurus-root #panel')).toBeVisible();
  await expect(page.locator('#testosaurus-root #header span')).toHaveText('Report a problem');
  await expect(page.locator('#testosaurus-root #raw')).toHaveAttribute('placeholder', 'Tell us what broke');
  await expect(page.locator('#testosaurus-root #submit span')).toHaveText('Send it');
  await expect(page.locator('#testosaurus-root .tag[data-tag="visual"]')).toBeVisible();
  await expect(page.locator('#testosaurus-root .tag[data-tag="speed"]')).toBeVisible();

  const inline = page.locator('#testosaurus-root #consent-inline');
  await expect(inline).toBeVisible();
  const shot = page.locator('#testosaurus-root [data-consent-toggle="screenshot"]');
  const video = page.locator('#testosaurus-root [data-consent-toggle="video"]');
  await expect(shot).not.toBeChecked();
  await expect(video).not.toBeChecked();
  await page.screenshot({ path: 'test-results/widget-theme-panel.png' });

  await shot.check();
  await expect(shot).toBeChecked();

  const raw = page.locator('#testosaurus-root #raw');
  await raw.fill('Themed inline consent report');
  await page.locator('#testosaurus-root #submit').click();
  await expect(page.getByText('Thanks — report sent')).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
});
