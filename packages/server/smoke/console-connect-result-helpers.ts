import { execFileSync } from 'node:child_process';
import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { clientIpFor } from './account-helpers';
import { consoleReady } from './console-helpers';

const BASE = 'http://127.0.0.1:8787';

export interface Answer {
  status: number;
  body: Record<string, any>;
}

export interface Agent {
  ip: string;
  deviceCode: string;
  userCode: string;
  uri: string;
}

function curlJson(path: string, payload: unknown, ip: string): Answer {
  const output = execFileSync(
    'curl',
    ['-sS', '-X', 'POST', `${BASE}${path}`, '-H', 'Content-Type: application/json', '-H', `cf-connecting-ip: ${ip}`, '--data-binary', '@-', '-w', '\n%{http_code}'],
    { input: JSON.stringify(payload), encoding: 'utf8' }
  );
  const split = output.lastIndexOf('\n');
  return { status: Number(output.slice(split + 1)), body: JSON.parse(output.slice(0, split)) as Record<string, any> };
}

export function startAgent(label: string, app: { name: string; framework: string; domains: string[] }): Agent {
  const ip = clientIpFor(`result-${label}-${Date.now()}`);
  const answer = curlJson('/api/v1/connect', { client: 'claude-code', device_name: 'smoke-box', app }, ip);
  expect(answer.status).toBe(200);
  return { ip, deviceCode: answer.body.device_code, userCode: answer.body.user_code, uri: answer.body.verification_uri_complete };
}

export function collectKey(agent: Agent): Answer {
  return curlJson('/api/v1/connect/token', { device_code: agent.deviceCode }, agent.ip);
}

export function stateHeading(page: Page, title: string | RegExp): Locator {
  return page.getByRole('heading', { name: title, exact: typeof title === 'string' });
}

export function terminalLine(page: Page, text: string | RegExp): Locator {
  return page.locator('.cxc-term .cxc-line').filter({ hasText: text });
}

export async function enableConsole(page: Page): Promise<void> {
  await page.goto('/dashboard/?ui=console');
  await consoleReady(page);
}

export async function allowRequest(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Allow', exact: true }).click();
}

export async function denyRequest(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'deny', exact: true }).click();
}
