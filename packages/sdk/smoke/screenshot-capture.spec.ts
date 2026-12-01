import { test, expect } from '@playwright/test';

const MODERN_COLOR_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>Checkout</title>
<style>
  :root { --brand: oklch(62% 0.19 255); --surface: oklch(98% 0.01 255); }
  body { margin: 0; background: var(--surface); color: color-mix(in oklab, var(--brand) 70%, black); font-family: sans-serif; }
  .card { margin: 32px; padding: 24px; border-radius: 12px; background: color-mix(in srgb, var(--brand) 15%, white); border: 2px solid lab(50% 40 59); }
  .pay { background: var(--brand); color: oklch(99% 0 0); border: 0; padding: 10px 16px; }
</style>
<script src="/dist/testosaurus.js"></script>
</head><body>
<div class="card"><h1>Checkout</h1><input id="card-number" aria-label="Card number"><button class="pay">Pay</button></div>
<script>Testosaurus.init({ endpoint: location.origin, apiKey: 'pk_smoke' });</script>
</body></html>`;

test('a page styled with oklch() and color-mix() yields a masked viewport screenshot', async ({ page }) => {
  const screenshots: Buffer[] = [];
  const uploadUrls: string[] = [];
  const submits: Array<{ grant?: string; context: { screenshotRef?: string; screenshotStatus?: string } }> = [];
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
  await page.route('**/api/report-grant*', (route) =>
    route.fulfill({ status: 201, json: { grant: 'grant-1', tickets: { screenshot: 'ticket-shot', replay: 'ticket-replay' } } })
  );
  await page.route('**/api/screenshot*', (route) => {
    uploadUrls.push(route.request().url());
    screenshots.push(route.request().postDataBuffer() ?? Buffer.alloc(0));
    return route.fulfill({ json: { key: 'shots/demo/modern.png' } });
  });
  await page.route('**/api/submit*', (route) => {
    submits.push(route.request().postDataJSON());
    return route.fulfill({ json: { id: 'abc', ok: true } });
  });
  await page.route('http://localhost:5173/modern-colors.html', (route) => route.fulfill({ body: MODERN_COLOR_PAGE, contentType: 'text/html' }));
  await page.goto('http://localhost:5173/modern-colors.html');
  await page.getByLabel('Card number').fill('4242 4242 4242 4242');
  await page.locator('#testosaurus-root #fab').click();
  await page.locator('#testosaurus-root #consent-shot').click();
  await page.getByPlaceholder('What happened? What frustrated you?').fill('The pay button does nothing');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Thanks — report sent')).toBeVisible();
  expect(screenshots).toHaveLength(1);
  expect(screenshots[0].subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(screenshots[0].length).toBeLessThan(2 * 1024 * 1024);
  expect(submits[0].context).toMatchObject({ screenshotRef: 'shots/demo/modern.png', screenshotStatus: 'ok' });
  expect(new URL(uploadUrls[0]).searchParams.get('ticket')).toBe('ticket-shot');
  expect(submits[0].grant).toBe('grant-1');
});
