import { expect } from '@playwright/test';
import type { Browser, BrowserContext, Locator, Page } from '@playwright/test';
import { clientIpFor, registerVerifiedVisitor } from './account-helpers';
import type { Visitor } from './account-helpers';
import { steppedUpOperator } from './operator-step-up';
import { SERVER_STEP_TIMEOUT_MS } from './timeouts';

const LISTED_ORIGIN = 'http://127.0.0.1:8787';

export const CHROME_TIMEOUT_MS = SERVER_STEP_TIMEOUT_MS;

export interface ConsoleVisitor extends Visitor {
  appName: string;
  projectId: string;
  token: string;
}

export interface ConsoleVisitorOptions {
  reports?: number;
}

export function consoleUrl(params: Record<string, string | null | undefined> = {}): string {
  const query = new URLSearchParams({ ui: 'console' });
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined) query.set(key, value);
  }
  return `/dashboard/?${query.toString()}`;
}

export async function createApp(page: Page, name: string): Promise<{ id: string; token: string }> {
  const created = await page.request.post('/api/projects', { data: { name } });
  expect(created.status()).toBe(201);
  const project = (await created.json()) as { id: string };
  const minted = await page.request.post(`/api/projects/${project.id}/tokens`, { data: { name: 'smoke' } });
  expect(minted.status()).toBe(201);
  const { token } = (await minted.json()) as { token: string };
  const patched = await page.request.patch(`/api/projects/${project.id}`, { data: { domains: 'localhost, 127.0.0.1' } });
  expect(patched.status()).toBe(200);
  return { id: project.id, token };
}

export async function seedReports(page: Page, token: string, texts: string[]): Promise<void> {
  for (const raw of texts) {
    const submitted = await page.request.post('/api/submit', {
      headers: { 'x-api-key': token, origin: LISTED_ORIGIN },
      data: {
        raw,
        context: { url: 'https://app.example.com/checkout', title: 'Checkout', userAgent: 'ua', viewport: { width: 1440, height: 900 }, language: 'en', console: [] },
        turnstileToken: 'test-token',
        hp: ''
      }
    });
    expect(submitted.status()).toBe(201);
  }
}

export function reportTexts(prefix: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) => `${prefix} report ${index + 1} checkout button does nothing`);
}

export async function registerFreeConsoleVisitor(browser: Browser, appName: string, options: ConsoleVisitorOptions = {}): Promise<ConsoleVisitor> {
  const reports = options.reports ?? 0;
  expect(reports).toBeLessThanOrEqual(2);
  const visitor = await registerVerifiedVisitor(browser, 'console-free');
  const app = await createApp(visitor.page, appName);
  await seedReports(visitor.page, app.token, reportTexts(appName, reports));
  return { ...visitor, appName, projectId: app.id, token: app.token };
}

export async function registerBetaConsoleVisitor(browser: Browser, appName: string, options: ConsoleVisitorOptions & { extraApps?: string[] } = {}): Promise<ConsoleVisitor> {
  const tester = await registerVerifiedVisitor(browser, 'console-beta');
  const operator = await steppedUpOperator(browser);
  try {
    const invited = await operator.page.request.post('/api/operator/beta/invites', { data: { email: tester.address } });
    expect(invited.status()).toBe(201);
    const { claimUrl } = (await invited.json()) as { claimUrl: string };
    const betaInvite = new URL(claimUrl).searchParams.get('betaInvite') ?? '';
    expect(betaInvite).toMatch(/^[0-9a-f]{64}$/);
    const claimed = await tester.page.request.post('/api/beta/claim', { data: { token: betaInvite } });
    expect(claimed.status()).toBe(200);
  } finally {
    await operator.context.close();
  }
  const app = await createApp(tester.page, appName);
  for (const extra of options.extraApps ?? []) await createApp(tester.page, extra);
  await seedReports(tester.page, app.token, reportTexts(appName, options.reports ?? 0));
  return { ...tester, appName, projectId: app.id, token: app.token };
}

export async function consoleReady(page: Page): Promise<void> {
  await expect(page.locator('#account-trigger')).toBeVisible({ timeout: CHROME_TIMEOUT_MS });
  await expect(page.locator('.cx-views a.ui-tab[aria-current="page"]')).toBeAttached({ timeout: CHROME_TIMEOUT_MS });
  await expect(page.locator('main#view .cx-frame > *').first()).toBeAttached({ timeout: CHROME_TIMEOUT_MS });
}

export async function gotoConsole(page: Page, params: Record<string, string | null | undefined> = {}): Promise<void> {
  await page.goto(consoleUrl(params));
  await consoleReady(page);
}

export async function reloadConsole(page: Page): Promise<void> {
  await page.reload();
  await consoleReady(page);
}

export async function settled(locator: Locator): Promise<void> {
  await locator.evaluate((node) => Promise.all(node.getAnimations().map((animation) => animation.finished.catch(() => undefined))).then(() => undefined));
}

export async function reportAllowance(page: Page): Promise<number> {
  const response = await page.request.get('/api/usage');
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { allowance: number };
  return body.allowance;
}

export async function waitForInboxCount(page: Page, count: number): Promise<void> {
  await expect(page.locator('.cx-views a.ui-tab', { hasText: 'inbox' })).toHaveAttribute('aria-label', `inbox, ${count} open`, { timeout: CHROME_TIMEOUT_MS });
}

export async function historyLength(page: Page): Promise<number> {
  return page.evaluate(() => window.history.length);
}

export async function noHorizontalOverflow(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
}

export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

export async function fontsLoaded(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await Promise.all([document.fonts.load('400 16px "Inter"'), document.fonts.load('400 16px "JetBrains Mono"')]);
    await document.fonts.ready;
  });
}

export async function boxOf(locator: Locator): Promise<Box> {
  return locator.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height };
  });
}

export async function computed(locator: Locator, property: string): Promise<string> {
  return locator.evaluate((node, name) => getComputedStyle(node).getPropertyValue(name), property);
}

export async function focusedLabel(page: Page): Promise<string> {
  return page.evaluate(() => {
    const host = document.getElementById('root');
    const active = host?.shadowRoot?.activeElement ?? document.activeElement;
    if (!active) return '';
    const aria = active.getAttribute('aria-label');
    if (aria) return aria;
    return (active.textContent ?? '').replace(/\s+/g, ' ').trim();
  });
}

export async function focusedMatches(page: Page, selector: string): Promise<boolean> {
  return page.evaluate((sel) => {
    const host = document.getElementById('root');
    const active = host?.shadowRoot?.activeElement;
    return active ? active.matches(sel) : false;
  }, selector);
}

export function sheet(page: Page, name: string): Locator {
  return page.getByRole('dialog', { name, exact: true });
}

export function palette(page: Page): Locator {
  return page.getByRole('dialog', { name: 'Search and commands', exact: true });
}

export async function openAccountMenu(page: Page): Promise<Locator> {
  await page.locator('#account-trigger').click();
  const menu = page.locator('#account-menu');
  await expect(menu).toBeVisible();
  return menu;
}

export async function setMotionReduced(page: Page): Promise<void> {
  const menu = await openAccountMenu(page);
  await menu.getByRole('group', { name: 'motion' }).getByRole('button', { name: 'reduced', exact: true }).click();
  await expect(page.locator('#root')).toHaveAttribute('data-motion', 'reduced');
  await page.keyboard.press('Escape');
}

export interface MobileSession {
  context: BrowserContext;
  page: Page;
}

export async function openMobileSession(browser: Browser, visitor: ConsoleVisitor): Promise<MobileSession> {
  const storageState = await visitor.context.storageState();
  const context = await browser.newContext({
    storageState,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    extraHTTPHeaders: { 'cf-connecting-ip': clientIpFor(visitor.address) }
  });
  return { context, page: await context.newPage() };
}
