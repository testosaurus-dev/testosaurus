import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as Record<string, unknown>).turnstile = {
      render: () => 'w1',
      execute: async () => 'test-token',
      reset: () => {}
    };
  });
  await page.route('**/api/config*', (route) =>
    route.fulfill({ json: { mode: 'passive', turnstileSiteKey: '1x00000000000000000000AA', turnstileCData: 'pk_smoke' } })
  );
  await page.route('**/api/submit*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'abc', ok: true }) })
  );
  await page.route('**/api/report-grant*', (route) =>
    route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ grant: 'grant-1', tickets: { screenshot: 'ticket-shot', replay: 'ticket-replay' } }) })
  );
  await page.route('**/api/screenshot*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ key: 'shots/demo/x.png' }) })
  );
  await page.goto('/demo.html');
});

async function declineConsents(page: import('@playwright/test').Page): Promise<void> {
  const screen = page.locator('#testosaurus-root #consent-screen');
  if (await screen.isVisible()) {
    await screen.locator('#consent-skip').click();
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

test('FAB mounts and opens the panel', async ({ page }) => {
  const fab = page.locator('#testosaurus-root #fab');
  await expect(fab).toBeVisible();
  await fab.click();
  await expect(page.locator('#testosaurus-root #consent-screen')).toBeVisible();
  await expect(page.locator('#testosaurus-root #fab.open')).toBeVisible();
  await page.locator('#testosaurus-root #consent-accept').click();
  await expect(page.getByPlaceholder('What happened? What frustrated you?')).toBeVisible();
});

test('consent step appears on first panel open and accepting persists the choice', async ({ page }) => {
  await page.locator('#testosaurus-root #fab').click();
  const screen = page.locator('#testosaurus-root #consent-screen');
  await expect(screen).toBeVisible();
  await screen.locator('#consent-accept').click();
  await expect(screen).toBeHidden();
  await expect(page.locator('#testosaurus-root #panel-form')).toBeVisible();
  const stored = await page.evaluate(() => localStorage.getItem('testosaurus:screenshot-consent'));
  expect(stored).toBe('true');
});

test('submitting a report shows the confirmation', async ({ page }) => {
  await page.locator('#testosaurus-root #fab').click();
  await declineConsents(page);
  await page.getByPlaceholder('What happened? What frustrated you?').fill('The checkout button does nothing');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Thanks \u2014 report sent')).toBeVisible();
});

test('a report with a screenshot asks for one grant, uploads with its ticket and submits the grant', async ({ page }) => {
  const grants: unknown[] = [];
  const uploads: string[] = [];
  const submits: Array<Record<string, unknown>> = [];
  await page.route('**/api/report-grant*', (route) => {
    grants.push(route.request().postDataJSON());
    return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ grant: 'grant-1', tickets: { screenshot: 'ticket-shot', replay: 'ticket-replay' } }) });
  });
  await page.route('**/api/screenshot*', (route) => {
    uploads.push(route.request().url());
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ key: 'shots/demo/x.png' }) });
  });
  await page.route('**/api/submit*', (route) => {
    submits.push(route.request().postDataJSON());
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'abc', ok: true }) });
  });
  await page.locator('#testosaurus-root #fab').click();
  await page.locator('#testosaurus-root #consent-shot').click();
  await page.getByPlaceholder('What happened? What frustrated you?').fill('The checkout button does nothing');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Thanks \u2014 report sent')).toBeVisible();
  expect(grants).toHaveLength(1);
  expect(grants[0]).toMatchObject({ turnstileToken: 'test-token', attachments: expect.arrayContaining(['screenshot']) });
  expect(uploads).toHaveLength(1);
  expect(new URL(uploads[0]).searchParams.get('ticket')).toBe('ticket-shot');
  expect(submits).toHaveLength(1);
  expect(submits[0]).toMatchObject({ grant: 'grant-1' });
  expect(submits[0]).not.toHaveProperty('turnstileToken');
});
