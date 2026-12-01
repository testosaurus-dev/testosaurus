import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { SERVER_STEP_TIMEOUT_MS } from './timeouts';

const FEEDBACK_PLACEHOLDER = 'What happened? What frustrated you?';

async function declineConsents(page: Page): Promise<void> {
  const consentScreen = page.locator('#testosaurus-root #consent-screen');
  if (await consentScreen.isVisible()) {
    await consentScreen.locator('#consent-skip').click();
    return;
  }
  const screenshotConsent = page.locator('#testosaurus-root #consent');
  const replayConsent = page.locator('#testosaurus-root #replay-consent');
  if (await screenshotConsent.isVisible()) {
    await screenshotConsent.getByRole('button', { name: 'No thanks' }).click();
  }
  if (await replayConsent.isVisible()) {
    await replayConsent.getByRole('button', { name: 'No thanks' }).click();
  }
}

export async function openFeedbackPanel(page: Page): Promise<void> {
  const root = page.locator('#testosaurus-root');
  await expect(root.locator('#fab')).toBeVisible({ timeout: SERVER_STEP_TIMEOUT_MS });
  await root.locator('#fab').click();
  await expect(root.locator('#panel')).toBeVisible();
  await declineConsents(page);
  await expect(page.getByPlaceholder(FEEDBACK_PLACEHOLDER)).toBeVisible();
}
