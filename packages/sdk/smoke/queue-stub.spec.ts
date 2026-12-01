import { test, expect } from '@playwright/test';

const STUB_PAGE = `<!doctype html><html><head>
<script>window.Testosaurus = window.Testosaurus || { q: [] }; window.Testosaurus.init = function (o) { this.q.push(o); };</script>
<script src="/dist/testosaurus.js" defer></script>
</head><body>
<script>Testosaurus.init({ endpoint: 'http://localhost:5173', apiKey: 'pk' });</script>
</body></html>`;

test('queue stub makes the SDK work with defer script loading', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as Record<string, unknown>).turnstile = {
      render: () => 'w1',
      execute: async () => 'test-token',
      reset: () => {}
    };
  });
  await page.route('http://localhost:5173/api/config', (route) =>
    route.fulfill({ json: { mode: 'passive', turnstileSiteKey: '1x00000000000000000000AA', turnstileCData: 'pk_smoke' } })
  );
  await page.route('http://localhost:5173/stub.html', (route) => route.fulfill({ body: STUB_PAGE, contentType: 'text/html' }));
  await page.goto('http://localhost:5173/stub.html');
  await expect(page.locator('#testosaurus-root #fab')).toBeVisible();
  await expect(page.locator('#testosaurus-root #fab-body')).toHaveAttribute('src', /^data:image\/png;base64,/);
  await expect(page.locator('#testosaurus-root #fab-hands')).toHaveAttribute('src', /^data:image\/png;base64,/);
  expect(await page.evaluate(() => Object.keys((window as unknown as { Testosaurus: object }).Testosaurus))).toEqual(['init', 'open']);
});
