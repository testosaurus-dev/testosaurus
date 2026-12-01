import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

const CHUNK_PATH = /\/testosaurus-(screenshot|replay)\.js$/;
const CHUNK_URL = /\/testosaurus-(screenshot|replay)\.js(\?.*)?$/;
const CROSS_ORIGIN_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Embedding app</title>
<script src="http://cdn.test/dist/testosaurus.js"></script>
</head><body><h1>Embedding app</h1>
<script>Testosaurus.init({ endpoint: 'http://app.test', apiKey: 'pk_smoke' });</script>
</body></html>`;

interface Reported {
  chunks: string[];
  submits: Array<{ grant?: string; context: { screenshotRef?: string; screenshotStatus?: string; replayRef?: string } }>;
  uploads: string[];
  grants: number;
  replays: number;
}

async function prepare(page: Page): Promise<Reported> {
  const reported: Reported = { chunks: [], submits: [], uploads: [], grants: 0, replays: 0 };
  page.on('request', (request) => {
    if (CHUNK_PATH.test(new URL(request.url()).pathname)) reported.chunks.push(request.url());
  });
  await page.addInitScript(() => {
    (window as unknown as Record<string, unknown>).turnstile = {
      render: () => 'w1',
      execute: async () => 'test-token',
      reset: () => {}
    };
  });
  await page.route('https://challenges.cloudflare.com/**', (route) => route.abort());
  await page.route('**/api/config*', (route) => route.fulfill({ json: { mode: 'passive', turnstileSiteKey: '1x00000000000000000000AA', turnstileCData: 'pk_smoke' } }));
  await page.route('**/api/report-grant*', (route) => {
    reported.grants += 1;
    return route.fulfill({ status: 201, json: { grant: 'grant-1', tickets: { screenshot: 'ticket-shot', replay: 'ticket-replay' } } });
  });
  await page.route('**/api/screenshot*', (route) => {
    reported.uploads.push(route.request().url());
    return route.fulfill({ json: { key: 'shots/demo/lazy.png' } });
  });
  await page.route('**/api/replay*', (route) => {
    reported.uploads.push(route.request().url());
    reported.replays += 1;
    return route.fulfill({ json: { key: 'replays/demo/lazy.json' } });
  });
  await page.route('**/api/submit*', (route) => {
    reported.submits.push(route.request().postDataJSON());
    return route.fulfill({ json: { id: 'abc', ok: true } });
  });
  return reported;
}

async function sendReport(page: Page, choice: 'consent-accept' | 'consent-skip'): Promise<void> {
  await page.locator('#testosaurus-root #fab').click();
  await page.locator(`#testosaurus-root #${choice}`).click();
  await page.getByPlaceholder('What happened? What frustrated you?').fill('The pay button does nothing');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Thanks — report sent')).toBeVisible();
}

test('downloads neither the screenshot nor the replay library for a report without consent', async ({ page }) => {
  const reported = await prepare(page);
  await page.goto('/demo.html');
  await expect(page.locator('#testosaurus-root #fab')).toBeVisible();
  await sendReport(page, 'consent-skip');
  expect(reported.chunks).toEqual([]);
  expect(reported.submits).toHaveLength(1);
  expect(reported.submits[0].context.screenshotStatus).toBeUndefined();
  expect(reported.grants).toBe(0);
  expect(reported.uploads).toEqual([]);
});

test('downloads each library next to the script, only once the tester agreed and the library is needed', async ({ page }) => {
  const reported = await prepare(page);
  await page.goto('/demo.html');
  await expect(page.locator('#testosaurus-root #fab')).toBeVisible();
  expect(reported.chunks).toEqual([]);
  await page.locator('#testosaurus-root #fab').click();
  await page.locator('#testosaurus-root #consent-accept').click();
  await expect.poll(() => reported.chunks.some((url) => url.includes('testosaurus-replay.js'))).toBe(true);
  expect(reported.chunks.some((url) => url.includes('testosaurus-screenshot.js'))).toBe(false);
  await page.getByPlaceholder('What happened? What frustrated you?').fill('The pay button does nothing');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Thanks — report sent')).toBeVisible();
  expect(reported.chunks.map((url) => new URL(url).pathname).sort()).toEqual(['/dist/testosaurus-replay.js', '/dist/testosaurus-screenshot.js']);
  for (const url of reported.chunks) expect(new URL(url).searchParams.get('v')).toMatch(/^[0-9a-f]{12}$/);
  expect(reported.submits[0].context).toMatchObject({ screenshotRef: 'shots/demo/lazy.png', screenshotStatus: 'ok', replayRef: 'replays/demo/lazy.json' });
  expect(reported.replays).toBe(1);
  expect(reported.grants).toBe(1);
  expect(reported.uploads.map((url) => new URL(url).searchParams.get('ticket')).sort()).toEqual(['ticket-replay', 'ticket-shot']);
  expect(reported.submits[0].grant).toBe('grant-1');
});

test('loads the libraries from the host of the script, not from the page that embeds it', async ({ page }) => {
  const reported = await prepare(page);
  await page.route('http://app.test/', (route) => route.fulfill({ body: CROSS_ORIGIN_PAGE, contentType: 'text/html' }));
  await page.route('http://app.test/turnstile*', (route) =>
    route.fulfill({ body: readFileSync(join(process.cwd(), '..', 'server', 'public', 'turnstile.html')), contentType: 'text/html' })
  );
  await page.route('http://cdn.test/dist/*', (route) =>
    route.fulfill({ body: readFileSync(join(process.cwd(), 'dist', basename(new URL(route.request().url()).pathname))), contentType: 'text/javascript' })
  );
  await page.goto('http://app.test/');
  await expect(page.locator('#testosaurus-root #fab')).toBeVisible();
  await sendReport(page, 'consent-accept');
  expect(reported.chunks.length).toBeGreaterThan(0);
  for (const url of reported.chunks) expect(new URL(url).origin).toBe('http://cdn.test');
  expect(reported.submits[0].context.screenshotStatus).toBe('ok');
});

test('still sends the report and says the screenshot is missing when the libraries cannot be downloaded', async ({ page }) => {
  const reported = await prepare(page);
  await page.route(CHUNK_URL, (route) => route.abort());
  await page.goto('/demo.html');
  await expect(page.locator('#testosaurus-root #fab')).toBeVisible();
  await sendReport(page, 'consent-accept');
  expect(reported.submits).toHaveLength(1);
  expect(reported.submits[0].context.screenshotStatus).toBe('capture_failed');
  expect(reported.submits[0].context.screenshotRef).toBeUndefined();
  expect(reported.submits[0].context.replayRef).toBeUndefined();
  expect(reported.replays).toBe(0);
});
