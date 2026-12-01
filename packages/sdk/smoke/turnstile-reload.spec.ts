import { test, expect } from '@playwright/test';

declare global {
  interface Window {
    turnstileCalls?: number;
  }
}

test('a verification request lost to an iframe reload is asked again and the report is still sent', async ({ page }) => {
  const submits: Array<{ raw: string }> = [];
  await page.addInitScript(() => {
    (window as unknown as Record<string, unknown>).turnstile = {
      render: () => 'w1',
      execute: async () => {
        window.parent.turnstileCalls = (window.parent.turnstileCalls ?? 0) + 1;
        if (window.parent.turnstileCalls === 1) return new Promise<string>(() => {});
        return 'test-token';
      },
      reset: () => {}
    };
  });
  await page.route('https://challenges.cloudflare.com/**', (route) => route.abort());
  await page.route('**/api/config*', (route) => route.fulfill({ json: { mode: 'passive', turnstileSiteKey: '1x00000000000000000000AA', turnstileCData: 'pk_smoke' } }));
  await page.route('**/api/submit*', (route) => {
    submits.push(route.request().postDataJSON());
    return route.fulfill({ json: { id: 'abc', ok: true } });
  });
  await page.goto('/demo.html');
  await page.locator('#testosaurus-root #fab').click();
  await page.locator('#testosaurus-root #consent-skip').click();
  await page.getByPlaceholder('What happened? What frustrated you?').fill('The pay button does nothing');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect.poll(() => page.evaluate(() => window.turnstileCalls ?? 0)).toBe(1);
  await page.evaluate(() => {
    const iframe = document.getElementById('testosaurus-root')?.shadowRoot?.querySelector('iframe');
    iframe?.parentElement?.appendChild(iframe);
  });
  await expect(page.getByText('Thanks — report sent')).toBeVisible();
  expect(await page.evaluate(() => window.turnstileCalls)).toBe(2);
  expect(submits).toHaveLength(1);
});
