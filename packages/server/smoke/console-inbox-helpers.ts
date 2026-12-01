import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { CHROME_TIMEOUT_MS, registerFreeConsoleVisitor, seedReports } from './console-helpers';
import type { ConsoleVisitor } from './console-helpers';

export const INBOX_APP = 'Pocket Recipes';

export const INBOX_REPORTS = [
  'Saving a recipe fails with a server error and the recipe is lost',
  'The timer keeps running after I leave the cooking screen'
];

export interface InboxIssue {
  id: string;
  issueId: string | null;
  title: string | null;
  reportCount: number;
}

export async function registerInboxVisitor(browser: Parameters<typeof registerFreeConsoleVisitor>[0], texts: string[] = INBOX_REPORTS): Promise<ConsoleVisitor> {
  const visitor = await registerFreeConsoleVisitor(browser, INBOX_APP);
  await seedReports(visitor.page, visitor.token, texts);
  return visitor;
}

export async function openIssues(page: Page, projectId: string, status = 'open'): Promise<InboxIssue[]> {
  const response = await page.request.get('/api/issues', { params: { project: projectId, status, sort: 'impact', perPage: '100' } });
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { items: Array<{ id: string; issue_id: string | null; title: string | null; report_count: number }> };
  return body.items.map((row) => ({ id: row.id, issueId: row.issue_id, title: row.title, reportCount: row.report_count }));
}

export async function settledIssues(page: Page, projectId: string, count: number): Promise<InboxIssue[]> {
  await expect
    .poll(
      async () => {
        const response = await page.request.get('/api/issues', { params: { project: projectId, perPage: '100' } });
        const body = (await response.json()) as { items: Array<{ issue_id: string | null; distill_state: string }> };
        return body.items.filter((row) => row.issue_id && row.distill_state !== 'pending' && row.distill_state !== 'processing').length;
      },
      { timeout: 60_000 }
    )
    .toBe(count);
  return openIssues(page, projectId);
}

export async function mintKey(page: Page, name: string, scope: 'full' | 'triage' | 'readonly'): Promise<string> {
  const minted = await page.request.post('/api/management/keys', { data: { name, scope } });
  expect(minted.status()).toBe(201);
  const body = (await minted.json()) as { key: string };
  return body.key;
}

export async function revokeKeys(page: Page): Promise<void> {
  const listed = await page.request.get('/api/management/keys');
  expect(listed.status()).toBe(200);
  const body = (await listed.json()) as { items: Array<{ id: string; revokedAt: string | null }> };
  for (const key of body.items.filter((item) => !item.revokedAt)) {
    const revoked = await page.request.delete(`/api/management/keys/${key.id}`);
    expect(revoked.status()).toBe(200);
  }
}

async function rpc(page: Page, key: string, method: string, params: Record<string, unknown>, id: number): Promise<{ result?: { isError?: boolean; content?: Array<{ text: string }> }; error?: unknown }> {
  const response = await page.request.post('/mcp', {
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${key}`, 'mcp-protocol-version': '2025-06-18' },
    data: { jsonrpc: '2.0', id, method, params }
  });
  expect(response.status()).toBe(200);
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    const data = /^data: (.*)$/m.exec(text);
    expect(data).not.toBeNull();
    return JSON.parse(data![1]);
  }
}

export async function recordProposedFix(page: Page, key: string, issueId: string): Promise<void> {
  await rpc(page, key, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: '2.1' } }, 1);
  const recorded = await rpc(page, key, 'tools/call', {
    name: 'record_fix',
    arguments: {
      issueId,
      state: 'proposed',
      summary: 'The save handler returned 501 because the route was still a stub. Implemented it and kept the editor draft so a failed save no longer loses the text.',
      prUrl: 'https://github.com/example-org/pocket-recipes/pull/14',
      commit: '3fa9c21',
      tests: [
        { command: 'npm test -- recipes', passed: true, note: '14 passed' },
        { command: 'npm run lint', passed: false, note: '1 error' }
      ]
    }
  }, 2);
  expect(recorded.error).toBeUndefined();
  expect(recorded.result?.isError).not.toBe(true);
}

export function inboxRows(page: Page): Locator {
  return page.locator('.cxi-row');
}

export async function inboxReady(page: Page, rows: number): Promise<void> {
  await expect(inboxRows(page)).toHaveCount(rows, { timeout: CHROME_TIMEOUT_MS });
  await expect(page.locator('.cxi-region')).not.toHaveAttribute('aria-busy', 'true');
}

export async function headLabels(page: Page): Promise<string[]> {
  return page.locator('.cxi-head-cell').allTextContents();
}

export async function tabbableInList(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const root = document.getElementById('root')?.shadowRoot;
    const list = root?.querySelector('.cxi-list');
    if (!list) return [];
    return Array.from(list.querySelectorAll<HTMLElement>('a[href], input, button, select, textarea, [tabindex]'))
      .filter((node) => node.tabIndex >= 0)
      .map((node) => `${node.tagName.toLowerCase()}${node.getAttribute('type') === 'checkbox' ? '[checkbox]' : ''}`);
  });
}

export async function tokenColor(page: Page, token: string, property: 'color' | 'background-color' = 'color'): Promise<string> {
  return page.evaluate(
    ([name, prop]) => {
      const root = document.getElementById('root')!.shadowRoot!;
      const probe = document.createElement('span');
      probe.style.setProperty(prop === 'color' ? 'color' : 'background-color', `var(${name})`);
      root.append(probe);
      const value = getComputedStyle(probe).getPropertyValue(prop);
      probe.remove();
      return value;
    },
    [token, property] as const
  );
}

export async function markPaneOpen(page: Page): Promise<void> {
  await page.evaluate(() => {
    const root = document.getElementById('root')!.shadowRoot!;
    const frame = root.querySelector('.cx-frame')!;
    frame.setAttribute('data-pane-open', 'true');
    const aside = document.createElement('aside');
    aside.className = 'cx-pane';
    frame.append(aside);
    window.dispatchEvent(new Event('resize'));
  });
}

export async function overflowingRows(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const root = document.getElementById('root')!.shadowRoot!;
    const found: string[] = [];
    for (const row of Array.from(root.querySelectorAll<HTMLElement>('.cxi-row'))) {
      const edge = row.getBoundingClientRect().right + 1;
      const wide = Array.from(row.querySelectorAll<HTMLElement>('*')).some((node) => node.getBoundingClientRect().right > edge);
      if (wide || row.scrollWidth > row.clientWidth + 1) found.push(row.dataset.id ?? '');
    }
    return found;
  });
}
