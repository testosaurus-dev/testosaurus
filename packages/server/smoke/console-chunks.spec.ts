import { expect, test } from '@playwright/test';
import type { Page, Request } from '@playwright/test';
import { newVisitor, uniqueAddress } from './account-helpers';
import { test as guarded } from './console-bf-test';
import { startConnect } from './console-connect-helpers';
import { seedEvidenceReport } from './console-gf-helpers-a';
import { CHROME_TIMEOUT_MS, consoleUrl, gotoConsole, noHorizontalOverflow, openAccountMenu, palette, registerFreeConsoleVisitor } from './console-helpers';
import { openEvidenceTab } from './console-issue-parts-helpers';
import { launcherCard, openWidget } from './console-widget-helpers';

test.describe.configure({ timeout: 170_000 });

const APP = 'Pocket Recipes';
const AGENT_APP = { name: 'pocket-recipes-mobile', framework: 'vite', domains: ['localhost'] };
const NOT_FOUND_HTML = '<!doctype html><html><head><title>Not found</title></head><body><h1>Not found</h1></body></html>';
const MARKER_KEY = 'testosaurus.chunkReload';
const HINT_KEY = 'testosaurus.signedIn';
const NEW_VERSION = 'A new version is available.';

interface ChunkResponse {
  url: string;
  status: number;
  type: string;
}

function trackChunks(page: Page): ChunkResponse[] {
  const seen: ChunkResponse[] = [];
  page.on('response', (response) => {
    if (response.url().includes('/dashboard/chunks/')) seen.push({ url: response.url(), status: response.status(), type: response.headers()['content-type'] ?? '' });
  });
  return seen;
}

function trackNavigations(page: Page): { count(): number } {
  let count = 0;
  page.on('domcontentloaded', () => {
    count += 1;
  });
  return { count: () => count };
}

function trackPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

async function blockChunk(page: Page, name: string): Promise<{ hits(): number }> {
  let hits = 0;
  await page.route(new RegExp(`/dashboard/chunks/${name}-[A-Za-z0-9_]+\\.js(\\?.*)?$`), (route) => {
    hits += 1;
    return route.fulfill({ status: 404, contentType: 'text/html; charset=utf-8', body: NOT_FOUND_HTML });
  });
  return { hits: () => hits };
}

function settingsNav(page: Page) {
  return page.getByRole('navigation', { name: 'Settings sections', exact: true });
}

function chunkNamed(chunks: ChunkResponse[], prefix: string): ChunkResponse | undefined {
  return chunks.find((chunk) => new RegExp(`/dashboard/chunks/${prefix}-[A-Za-z0-9_]+\\.js`).test(chunk.url));
}

function shellRequests(requests: Request[]): Request[] {
  return requests.filter((request) => /\/dashboard\/chunks\/console-shell-[A-Za-z0-9_]+\.js/.test(request.url()));
}

function luminance(color: string): number {
  const [r, g, b] = (color.match(/[\d.]+/g) ?? ['0', '0', '0']).slice(0, 3).map((part) => {
    const value = Number(part) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

guarded('1. the lazy screens and the replay load their chunks on demand, each as JavaScript with a 200', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  const chunks = trackChunks(page);
  const pageErrors = trackPageErrors(page);
  try {
    const reportId = await seedEvidenceReport(browser, page, visitor.token, 'Saving a recipe fails with a server error and the recipe is lost', 21);
    await gotoConsole(page, { view: 'settings', section: 'general', project: visitor.projectId });
    expect(chunkNamed(chunks, 'console-shell'), 'the shell chunk').toBeDefined();
    for (const lazy of ['console-settings-install', 'console-settings-widget', 'console-settings-ai', 'console-settings-data', 'console-settings-billing', 'console-setup', 'replaySection']) {
      expect(chunkNamed(chunks, lazy), `${lazy} is not fetched before its screen opens`).toBeUndefined();
    }

    const screens: Array<{ label: string; heading: string; chunk: string }> = [
      { label: 'install & domains', heading: 'install & domains', chunk: 'console-settings-install' },
      { label: 'widget', heading: 'widget', chunk: 'console-settings-widget' },
      { label: 'ai analysis', heading: 'ai analysis', chunk: 'console-settings-ai' },
      { label: 'data', heading: 'data', chunk: 'console-settings-data' },
      { label: 'billing & usage', heading: 'billing & usage', chunk: 'console-settings-billing' }
    ];
    for (const screen of screens) {
      await settingsNav(page).getByRole('link', { name: screen.label, exact: true }).click();
      await expect(page.locator('main#view h1').first()).toContainText(screen.heading, { timeout: CHROME_TIMEOUT_MS });
      await expect.poll(() => chunkNamed(chunks, screen.chunk)?.status, { timeout: CHROME_TIMEOUT_MS, message: screen.chunk }).toBe(200);
    }

    await page.goto(consoleUrl({ view: 'setup', project: visitor.projectId }));
    await expect(page.locator('main#view h1').first()).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect.poll(() => chunkNamed(chunks, 'console-setup')?.status, { timeout: CHROME_TIMEOUT_MS }).toBe(200);

    await gotoConsole(page, { view: 'inbox', project: visitor.projectId, id: reportId });
    await openEvidenceTab(page, /^replay/);
    await expect(page.locator('.rr-player')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect.poll(() => chunkNamed(chunks, 'replaySection')?.status, { timeout: CHROME_TIMEOUT_MS }).toBe(200);

    expect(chunks.length).toBeGreaterThan(5);
    for (const chunk of chunks) {
      expect(chunk.status, chunk.url).toBe(200);
      expect(chunk.type, chunk.url).toMatch(/javascript/);
    }
    expect(pageErrors).toEqual([]);
  } finally {
    await visitor.context.close();
  }
});

test('2. a missing screen chunk reloads once, then shows the new-version block while the top bar, palette and other screens keep working', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  const pageErrors = trackPageErrors(page);
  const navigations = trackNavigations(page);
  try {
    await gotoConsole(page, { view: 'settings', section: 'general', project: visitor.projectId });
    const blocked = await blockChunk(page, 'console-settings-billing');
    const before = navigations.count();
    await settingsNav(page).getByRole('link', { name: 'billing & usage', exact: true }).click();

    const block = page.locator('.cx-screen .load-error');
    await expect(block).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(block).toContainText(NEW_VERSION);
    await expect(block.getByRole('button', { name: /^reload/i })).toBeVisible();
    expect(navigations.count() - before, 'reloads after the click').toBe(1);
    expect(blocked.hits()).toBeGreaterThanOrEqual(2);
    expect(Number(await page.evaluate((key) => sessionStorage.getItem(key), MARKER_KEY))).toBeGreaterThan(0);

    await page.waitForTimeout(1500);
    expect(navigations.count() - before, 'no further reload while the block is up').toBe(1);

    await page.keyboard.press('Control+k');
    await expect(palette(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(palette(page)).toHaveCount(0);
    await expect(page.locator('#account-trigger')).toBeVisible();

    await settingsNav(page).getByRole('link', { name: 'general', exact: true }).click();
    await expect(page.locator('main#view h1').first()).toContainText('general', { timeout: CHROME_TIMEOUT_MS });
    await expect(block).toHaveCount(0);
    expect(navigations.count() - before, 'no reload after moving to another screen').toBe(1);
    expect(pageErrors).toEqual([]);
  } finally {
    await visitor.context.close();
  }
});

test('3. an unsaved form is never thrown away without asking: staying keeps it and loads nothing, discarding reloads once and ends on the new-version block', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  const pageErrors = trackPageErrors(page);
  const navigations = trackNavigations(page);
  try {
    await openWidget(page, visitor.projectId);
    await launcherCard(page, 'pill').click();
    await expect(page.locator('#cxw-save')).toBeEnabled();
    const blocked = await blockChunk(page, 'console-settings-billing');
    const before = navigations.count();

    await settingsNav(page).getByRole('link', { name: 'billing & usage', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Leave without saving?' });
    await expect(dialog).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await dialog.getByRole('button', { name: 'stay' }).click();
    await expect(dialog).toHaveCount(0);
    await page.waitForTimeout(1000);
    expect(navigations.count() - before, 'no reload after staying').toBe(0);
    expect(blocked.hits(), 'the billing chunk is not asked for after staying').toBe(0);
    await expect(page.locator('#cxw-save')).toBeEnabled();
    await expect(launcherCard(page, 'pill')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.load-error')).toHaveCount(0);

    await settingsNav(page).getByRole('link', { name: 'billing & usage', exact: true }).click();
    await page.getByRole('dialog', { name: 'Leave without saving?' }).getByRole('button', { name: 'discard changes', exact: true }).click();
    const block = page.locator('.cx-screen .load-error');
    await expect(block).toContainText(NEW_VERSION, { timeout: CHROME_TIMEOUT_MS });
    expect(navigations.count() - before, 'one reload after discarding').toBe(1);
    await expect(page.locator('#account-trigger')).toBeVisible();
    await settingsNav(page).getByRole('link', { name: 'widget', exact: true }).click();
    await expect(page.locator('main#view h1').first()).toContainText('widget', { timeout: CHROME_TIMEOUT_MS });
    expect(navigations.count() - before).toBe(1);
    expect(pageErrors).toEqual([]);
  } finally {
    await visitor.context.close();
  }
});

test('4. a missing connect chunk and a missing claim chunk each reload once and end on the front-door failure page', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  const pageErrors = trackPageErrors(page);
  try {
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId });
    const agent = await startConnect('chunks', AGENT_APP);
    await blockChunk(page, 'console-connect');
    const connectNavigations = trackNavigations(page);
    await page.goto(agent.started.verification_uri_complete);
    const failure = page.locator('[data-front-failure]');
    await expect(failure).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(failure.locator('h1')).toContainText("couldn't open this page");
    await expect(failure.locator('#front-retry')).toBeVisible();
    await page.waitForTimeout(1500);
    expect(connectNavigations.count() - 1, 'reloads after the connect link opened').toBe(1);
    await expect(page.locator('.cx-shell')).toHaveCount(0);

    const claimPage = await visitor.context.newPage();
    const claimErrors = trackPageErrors(claimPage);
    await blockChunk(claimPage, 'console-claim');
    const claimNavigations = trackNavigations(claimPage);
    await claimPage.goto(`/dashboard/?betaInvite=${'a'.repeat(64)}`);
    const claimFailure = claimPage.locator('[data-front-failure]');
    await expect(claimFailure).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await claimPage.waitForTimeout(1500);
    expect(claimNavigations.count() - 1, 'reloads after the claim link opened').toBe(1);
    await expect(claimPage.locator('.cx-shell')).toHaveCount(0);
    expect(claimErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  } finally {
    await visitor.context.close();
  }
});

test('5. a failed static chunk of the entry leaves the index.html fallback text, readable in both themes at a phone width', async ({ browser }) => {
  const visitor = await newVisitor(browser, uniqueAddress('chunks-entry'));
  const { page } = visitor;
  try {
    const index = await page.request.get('/dashboard/');
    const preloads = [...(await index.text()).matchAll(/<link rel="modulepreload" href="\.\/(chunks\/[^"]+\.js)"/g)].map((match) => match[1]);
    const target = preloads.length > 0 ? preloads[0].replace(/^chunks\//, '').replace(/-[A-Za-z0-9_]+\.js$/, '') : null;
    if (target === null) await page.route(/\/dashboard\/app\.js(\?.*)?$/, (route) => route.fulfill({ status: 404, contentType: 'text/html; charset=utf-8', body: NOT_FOUND_HTML }));
    else await blockChunk(page, target);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/dashboard/', { waitUntil: 'commit' });
    const fallback = page.locator('#root > p.boot-fallback');
    await expect(fallback).toBeAttached();
    expect(await fallback.evaluate((node) => getComputedStyle(node).visibility)).toBe('hidden');
    await expect(fallback).toBeVisible({ timeout: 15_000 });
    await expect(fallback).toContainText('If this page stays empty, reload. If it keeps happening, write to support@testosaurus.dev.');
    await expect(fallback.getByRole('link', { name: 'support@testosaurus.dev' })).toHaveAttribute('href', 'mailto:support@testosaurus.dev');
    expect(await page.evaluate(() => document.getElementById('root')?.shadowRoot ?? null)).toBeNull();
    await expect(page.locator('#auth-email')).toHaveCount(0);
    expect(await noHorizontalOverflow(page)).toBe(true);
    const box = await fallback.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390.5);

    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      const colors = await fallback.evaluate((node) => ({ text: getComputedStyle(node).color, back: getComputedStyle(document.body).backgroundColor === 'rgba(0, 0, 0, 0)' ? getComputedStyle(document.documentElement).backgroundColor : getComputedStyle(document.body).backgroundColor }));
      expect(contrast(colors.text, colors.back), `${scheme} contrast`).toBeGreaterThanOrEqual(4.5);
    }
  } finally {
    await visitor.context.close();
  }
});

guarded('6. the shell chunk is warmed on the first sign-in focus and, for a returning visitor, before the session check answers', async ({ browser }) => {
  const signedOut = await newVisitor(browser, uniqueAddress('chunks-warm'));
  const returning = await registerFreeConsoleVisitor(browser, APP);
  try {
    const cold = signedOut.page;
    const coldRequests: Request[] = [];
    cold.on('request', (request) => coldRequests.push(request));
    await cold.goto('/dashboard/');
    await expect(cold.locator('#auth-email')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await cold.waitForTimeout(800);
    expect(shellRequests(coldRequests), 'no shell chunk before any focus').toHaveLength(0);
    expect(await cold.locator('#root > p.boot-fallback').count()).toBe(1);
    expect(await cold.locator('#root > p.boot-fallback').boundingBox(), 'the fallback text is never drawn once the app is up').toBeNull();
    await cold.locator('#auth-email').focus();
    await expect.poll(() => shellRequests(coldRequests).length, { timeout: CHROME_TIMEOUT_MS }).toBe(1);
    await cold.locator('#auth-password').focus();
    await cold.locator('#auth-email').focus();
    await cold.waitForTimeout(800);
    expect(shellRequests(coldRequests), 'one request however often the fields take focus').toHaveLength(1);
    expect(await cold.evaluate((key) => localStorage.getItem(key), HINT_KEY)).toBeNull();

    const warm = returning.page;
    await gotoConsole(warm, { view: 'inbox', project: returning.projectId });
    expect(await warm.evaluate((key) => localStorage.getItem(key), HINT_KEY)).toBe('1');
    const warmRequests: Request[] = [];
    warm.on('request', (request) => warmRequests.push(request));
    let shellAskedBeforeSession = false;
    await warm.route('**/api/auth/get-session', async (route) => {
      const deadline = Date.now() + 4000;
      while (shellRequests(warmRequests).length === 0 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 25));
      shellAskedBeforeSession = shellRequests(warmRequests).length > 0;
      await route.continue();
    });
    await warm.goto(consoleUrl({ view: 'inbox', project: returning.projectId }));
    await expect(warm.locator('#account-trigger')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    expect(shellAskedBeforeSession, 'the shell chunk was requested before the session check answered').toBe(true);
    await warm.unroute('**/api/auth/get-session');

    await openAccountMenu(warm);
    await warm.locator('#account-logout').click();
    await expect(warm.locator('#auth-email')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    expect(await warm.evaluate((key) => localStorage.getItem(key), HINT_KEY), 'the hint goes when the session ends').toBeNull();
  } finally {
    await signedOut.context.close();
    await returning.context.close();
  }
});

test('7. a missing replay chunk reloads once, then the replay tab says a new version is available while the rest of the issue keeps working', async ({ browser }) => {
  const visitor = await registerFreeConsoleVisitor(browser, APP);
  const { page } = visitor;
  const pageErrors = trackPageErrors(page);
  const navigations = trackNavigations(page);
  try {
    const reportId = await seedEvidenceReport(browser, page, visitor.token, 'Saving a recipe fails with a server error and the recipe is lost', 22);
    await gotoConsole(page, { view: 'inbox', project: visitor.projectId, id: reportId });
    const blocked = await blockChunk(page, 'replaySection');
    const before = navigations.count();
    await openEvidenceTab(page, /^replay/);
    await expect.poll(() => navigations.count() - before, { timeout: CHROME_TIMEOUT_MS }).toBe(1);

    await openEvidenceTab(page, /^replay/);
    const block = page.locator('section.cxe-evidence .load-error');
    await expect(block).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
    await expect(block).toContainText(NEW_VERSION);
    await expect(block.getByRole('button', { name: /^reload/i })).toBeVisible();
    expect(blocked.hits()).toBeGreaterThanOrEqual(2);
    await page.waitForTimeout(1500);
    expect(navigations.count() - before, 'no further reload while the block is up').toBe(1);

    await page.locator('section.cxe-evidence').getByRole('tab', { name: 'context' }).click();
    await expect(page.locator('section.cxe-evidence')).toContainText('1440×900');
    await expect(page.locator('#account-trigger')).toBeVisible();
    expect(pageErrors).toEqual([]);
  } finally {
    await visitor.context.close();
  }
});
