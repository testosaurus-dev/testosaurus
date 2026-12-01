import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { clientIpFor } from './account-helpers';
import { boxOf } from './console-helpers';

export const BASE = 'http://127.0.0.1:8787';
export const USER_CODE = /^[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4}$/;

export interface Started {
  device_code: string;
  user_code: string;
  verification_uri: string;
  verification_uri_complete: string;
}

export interface ConnectAgent {
  ip: string;
  started: Started;
}

export interface AgentApp {
  name: string;
  framework: string;
  domains: string[];
}

export interface TokenAnswer {
  status: number;
  body: { error?: string; project?: { id: string; name: string; created: boolean; domains: string[] } };
}

async function post(path: string, payload: unknown, ip: string): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
    body: JSON.stringify(payload)
  });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

export async function startConnect(label: string, app: AgentApp, deviceName = 'smoke-box'): Promise<ConnectAgent> {
  const ip = clientIpFor(`console-connect-${label}-${Date.now()}`);
  const answer = await post('/api/v1/connect', { client: 'claude-code', device_name: deviceName, app }, ip);
  expect(answer.status).toBe(200);
  const started = answer.body as unknown as Started;
  expect(started.user_code).toMatch(USER_CODE);
  return { ip, started };
}

export async function pollToken(agent: ConnectAgent): Promise<TokenAnswer> {
  const answer = await post('/api/v1/connect/token', { device_code: agent.started.device_code }, agent.ip);
  return answer as TokenAnswer;
}

export function barLocators(page: Page): { bar: Locator; allow: Locator; deny: Locator } {
  return { bar: page.locator('.cxn-bar'), allow: page.locator('#cxn-allow'), deny: page.locator('#cxn-deny') };
}

export async function expectBarInReach(page: Page): Promise<void> {
  const viewport = page.viewportSize();
  expect(viewport).not.toBeNull();
  const { bar, allow, deny } = barLocators(page);
  for (const scroll of ['top', 'bottom'] as const) {
    await page.evaluate((where) => window.scrollTo(0, where === 'top' ? 0 : document.documentElement.scrollHeight), scroll);
    for (const locator of [bar, allow, deny]) {
      const box = await boxOf(locator);
      expect(box.top, `${scroll} top`).toBeGreaterThanOrEqual(-0.5);
      expect(box.bottom, `${scroll} bottom`).toBeLessThanOrEqual(viewport!.height + 0.5);
      expect(box.left).toBeGreaterThanOrEqual(-0.5);
      expect(box.right).toBeLessThanOrEqual(viewport!.width + 0.5);
    }
  }
  await page.evaluate(() => window.scrollTo(0, 0));
}

export async function rootTheme(page: Page): Promise<string | null> {
  return page.locator('#root').getAttribute('data-theme');
}

export async function setAppearance(page: Page, appearance: 'light' | 'dark'): Promise<void> {
  await page.evaluate((value) => localStorage.setItem('testosaurus.appearance', value), appearance);
  await page.reload();
}

export async function expectLastLineInInk(page: Page, insideViewport = true): Promise<void> {
  const viewport = page.viewportSize();
  expect(viewport).not.toBeNull();
  const line = await boxOf(page.locator('.cxc-line').last());
  const ink = await boxOf(page.locator('.cxc-ink'));
  expect(line.top).toBeGreaterThanOrEqual(ink.top - 0.5);
  expect(line.bottom).toBeLessThanOrEqual(ink.bottom + 0.5);
  if (insideViewport) {
    expect(line.top).toBeGreaterThanOrEqual(-0.5);
    expect(line.bottom).toBeLessThanOrEqual(viewport!.height + 0.5);
  }
}
