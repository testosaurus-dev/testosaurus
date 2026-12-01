import { expect } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { clientIpFor, registerVerifiedVisitor, uniqueAddress } from './account-helpers';
import type { Visitor } from './account-helpers';
import { boxOf, noHorizontalOverflow } from './console-helpers';

const BASE = 'http://127.0.0.1:8787';
export const WIDGET_ORIGIN = 'http://localhost:5174';
export const WIDGET_HOST = 'localhost:5174';
export const DESKTOP = { width: 1280, height: 800 };
export const PHONE = { width: 390, height: 844 };

export interface SmokeAgent {
  deviceCode: string;
  userCode: string;
  ip: string;
}

export async function registerOwnerWithoutApp(browser: Browser): Promise<Visitor> {
  return registerVerifiedVisitor(browser, 'console-setup');
}

export function params(page: Page): URLSearchParams {
  return new URL(page.url()).searchParams;
}

export async function startConnect(label: string, appName: string): Promise<SmokeAgent> {
  const ip = clientIpFor(`setup-agent-${label}-${uniqueAddress('ip')}`);
  const answer = await fetch(`${BASE}/api/v1/connect`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
    body: JSON.stringify({ client: 'claude-code', device_name: 'smoke-box', app: { name: appName, framework: 'vite', domains: ['localhost'] } })
  });
  expect(answer.status).toBe(200);
  const body = (await answer.json()) as { device_code: string; user_code: string };
  return { deviceCode: body.device_code, userCode: body.user_code, ip };
}

export async function approveConnect(page: Page, agent: SmokeAgent, appName: string): Promise<string> {
  const session = await page.request.get('/api/auth/get-session');
  const { user } = (await session.json()) as { user: { id: string } };
  const approved = await page.request.post('/api/connect/approve', {
    data: { code: agent.userCode, project: { create: { name: appName } }, domains: ['localhost'], confirmed_location: true, user_id: user.id }
  });
  expect(approved.status()).toBe(200);
  const body = (await approved.json()) as { status: string; project: { id: string; name: string } };
  expect(body.status).toBe('approved');
  return body.project.id;
}

export async function collectKey(agent: SmokeAgent): Promise<void> {
  const answer = await fetch(`${BASE}/api/v1/connect/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': agent.ip },
    body: JSON.stringify({ device_code: agent.deviceCode })
  });
  expect(answer.status).toBe(200);
}

export async function mintToken(page: Page, projectId: string): Promise<string> {
  const minted = await page.request.post(`/api/projects/${projectId}/tokens`, { data: { name: 'smoke' } });
  expect(minted.status()).toBe(201);
  return ((await minted.json()) as { token: string }).token;
}

export async function loadWidget(page: Page, token: string): Promise<void> {
  const loaded = await page.request.get('/api/config', { headers: { 'x-api-key': token, origin: WIDGET_ORIGIN } });
  expect(loaded.status()).toBe(200);
}

export async function sendReport(page: Page, token: string, raw: string): Promise<void> {
  const submitted = await page.request.post('/api/submit', {
    headers: { 'x-api-key': token, origin: WIDGET_ORIGIN },
    data: {
      raw,
      context: { url: 'http://localhost:5174/recipes/new', title: 'New recipe', userAgent: 'ua', viewport: { width: 1440, height: 900 }, language: 'en', console: [] },
      turnstileToken: 'test-token',
      hp: ''
    }
  });
  expect(submitted.status()).toBe(201);
}

export async function expectTakeover(page: Page): Promise<void> {
  await expect(page.locator('.cx-shell')).toHaveAttribute('data-takeover', '');
  for (const selector of ['header.cx-topbar', '.cx-tabbar', 'footer.status-bar']) {
    const box = await boxOf(page.locator(selector).first());
    expect(box.height, selector).toBe(0);
  }
}

export async function expectNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  expect(await noHorizontalOverflow(page), `${label} overflows horizontally`).toBe(true);
}
