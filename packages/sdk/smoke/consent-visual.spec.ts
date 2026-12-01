import { test, expect, type Page } from '@playwright/test';

type ConsentStyle = 'wizard' | 'checkboxes' | 'prompts';

const SCREENSHOT_OPTIONS = { animations: 'disabled' as const };

test.skip(process.platform !== 'win32', 'consent baselines are captured on win32');

test.use({ viewport: { width: 1280, height: 800 } });

async function openWidgetWithConsentStyle(page: Page, consentStyle: ConsentStyle): Promise<void> {
  await page.addInitScript(() => {
    (window as unknown as Record<string, unknown>).turnstile = {
      render: () => 'w1',
      execute: async () => 'test-token',
      reset: () => {}
    };
    localStorage.setItem('testosaurus:welcome-seen', 'true');
  });
  await page.route('**/api/config*', (route) =>
    route.fulfill({ json: { mode: 'passive', turnstileSiteKey: '1x00000000000000000000AA', turnstileCData: 'pk_smoke', theme: { consentStyle } } })
  );
  await page.goto('/demo.html');
  await page.locator('#testosaurus-root #fab').click();
}

test('wizard consent step baselines the three choices', async ({ page }) => {
  await openWidgetWithConsentStyle(page, 'wizard');
  const panel = page.locator('#testosaurus-root #panel');
  await expect(page.locator('#testosaurus-root #consent-screen')).toBeVisible();
  await expect(page.locator('#testosaurus-root #consent-accept')).toBeVisible();
  await expect(page.locator('#testosaurus-root #consent-shot')).toBeVisible();
  await expect(page.locator('#testosaurus-root #consent-skip')).toBeVisible();
  await expect(panel).toHaveScreenshot('consent-wizard-choices.png', SCREENSHOT_OPTIONS);
});

test('wizard accept-recording choice reveals the form and grants both captures', async ({ page }) => {
  await openWidgetWithConsentStyle(page, 'wizard');
  await page.locator('#testosaurus-root #consent-accept').click();
  await expect(page.locator('#testosaurus-root #consent-screen')).toBeHidden();
  await expect(page.locator('#testosaurus-root #panel-form')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('testosaurus:screenshot-consent'))).toBe('true');
  expect(await page.evaluate(() => localStorage.getItem('testosaurus:replay-consent'))).toBe('true');
  await expect(page.locator('#testosaurus-root #panel')).toHaveScreenshot('consent-wizard-accepted.png', SCREENSHOT_OPTIONS);
});

test('wizard screenshot-only choice reveals the form and grants only screenshots', async ({ page }) => {
  await openWidgetWithConsentStyle(page, 'wizard');
  await page.locator('#testosaurus-root #consent-shot').click();
  await expect(page.locator('#testosaurus-root #consent-screen')).toBeHidden();
  await expect(page.locator('#testosaurus-root #panel-form')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('testosaurus:screenshot-consent'))).toBe('true');
  expect(await page.evaluate(() => localStorage.getItem('testosaurus:replay-consent'))).toBe('false');
  await expect(page.locator('#testosaurus-root #panel')).toHaveScreenshot('consent-wizard-screenshot-only.png', SCREENSHOT_OPTIONS);
});

test('wizard skip choice reveals the form and declines both captures', async ({ page }) => {
  await openWidgetWithConsentStyle(page, 'wizard');
  await page.locator('#testosaurus-root #consent-skip').click();
  await expect(page.locator('#testosaurus-root #consent-screen')).toBeHidden();
  await expect(page.locator('#testosaurus-root #panel-form')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('testosaurus:screenshot-consent'))).toBe('false');
  expect(await page.evaluate(() => localStorage.getItem('testosaurus:replay-consent'))).toBe('false');
  await expect(page.locator('#testosaurus-root #panel')).toHaveScreenshot('consent-wizard-skipped.png', SCREENSHOT_OPTIONS);
});

test('checkboxes consent style baselines the inline opt-in rows', async ({ page }) => {
  await openWidgetWithConsentStyle(page, 'checkboxes');
  await expect(page.locator('#testosaurus-root #consent-inline')).toBeVisible();
  await expect(page.locator('#testosaurus-root #consent-screen')).toBeHidden();
  await expect(page.locator('#testosaurus-root #panel')).toHaveScreenshot('consent-checkboxes-rows.png', SCREENSHOT_OPTIONS);
});

test('prompts consent style baselines the consent cards', async ({ page }) => {
  await openWidgetWithConsentStyle(page, 'prompts');
  await expect(page.locator('#testosaurus-root #consent')).toBeVisible();
  await expect(page.locator('#testosaurus-root #replay-consent')).toBeVisible();
  await expect(page.locator('#testosaurus-root #root')).toHaveScreenshot('consent-prompts-cards.png', SCREENSHOT_OPTIONS);
});
