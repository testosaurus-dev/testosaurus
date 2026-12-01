import { expect } from '@playwright/test';
import type { Browser, Locator, Page } from '@playwright/test';
import { PASSWORD, clientIpFor, newVisitor, signInThroughUi, uniqueAddress } from './account-helpers';
import type { Visitor } from './account-helpers';
import { createApp } from './console-helpers';

const OPERATOR = 'smoke-operator@testosaurus.local';

export interface OperatorVisitor extends Visitor {
  projectId: string;
}

export async function openOperator(browser: Browser): Promise<OperatorVisitor> {
  const operator = await newVisitor(browser, OPERATOR, uniqueAddress('operator'));
  await signInThroughUi(operator.page, OPERATOR, PASSWORD);
  const app = await createApp(operator.page, 'Operator Smoke App');
  return { ...operator, projectId: app.id };
}

export async function connectAgentKey(page: Page, projectId: string, deviceName: string): Promise<string> {
  const session = await page.request.get('/api/auth/get-session');
  const userId = ((await session.json()) as { user: { id: string } }).user.id;
  const ip = clientIpFor(`agent-${deviceName}-${Date.now()}`);
  const started = await page.request.post('/api/v1/connect', {
    headers: { 'cf-connecting-ip': ip },
    data: { client: 'claude-code', device_name: deviceName, app: { name: 'Pocket Recipes', framework: 'next-app', domains: ['app.example.com'] } }
  });
  expect(started.status()).toBe(200);
  const request = (await started.json()) as { device_code: string; user_code: string };
  const approved = await page.request.post('/api/connect/approve', {
    data: { code: request.user_code, user_id: userId, project: { id: projectId }, domains: ['app.example.com'] }
  });
  expect(approved.status()).toBe(200);
  const collected = await page.request.post('/api/v1/connect/token', { headers: { 'cf-connecting-ip': ip }, data: { device_code: request.device_code } });
  expect(collected.status()).toBe(200);
  const body = (await collected.json()) as { management_key: { name: string } };
  return body.management_key.name;
}

export async function lineBoxes(locator: Locator): Promise<number> {
  return locator.evaluate((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const tops = new Set(Array.from(range.getClientRects()).filter((rect) => rect.width > 0).map((rect) => Math.round(rect.top)));
    return tops.size;
  });
}

export async function wordsWhole(locator: Locator): Promise<boolean> {
  return locator.evaluate((node) => {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let text = walker.nextNode(); text !== null; text = walker.nextNode()) {
      const value = text.textContent ?? '';
      for (const word of value.matchAll(/[^\s-]+-?/g)) {
        const range = document.createRange();
        range.setStart(text, word.index ?? 0);
        range.setEnd(text, (word.index ?? 0) + word[0].length);
        const tops = new Set(Array.from(range.getClientRects()).filter((rect) => rect.width > 0).map((rect) => Math.round(rect.top)));
        if (tops.size > 1) return false;
      }
    }
    return true;
  });
}
