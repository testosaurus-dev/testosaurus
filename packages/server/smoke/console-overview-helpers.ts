import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { CHROME_TIMEOUT_MS } from './console-helpers';

const MCP_VERSION = '2025-06-18';

export async function mintTriageKey(page: Page, name: string): Promise<string> {
  const minted = await page.request.post('/api/management/keys', { data: { name, scope: 'triage' } });
  expect(minted.status()).toBe(201);
  const body = (await minted.json()) as { key: string };
  expect(body.key).toBeTruthy();
  return body.key;
}

export async function mcpCall(page: Page, key: string, method: string, params: Record<string, unknown>, id: number): Promise<unknown> {
  const response = await page.request.post('/mcp', {
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${key}`, 'mcp-protocol-version': MCP_VERSION },
    data: { jsonrpc: '2.0', id, method, params }
  });
  expect(response.status()).toBe(200);
  const raw = await response.text();
  const line = raw.match(/^data: (.*)$/m);
  return JSON.parse(line ? line[1] : raw);
}

export async function firstIssueId(page: Page, projectId: string): Promise<string> {
  let issueId: string | null = null;
  await expect
    .poll(
      async () => {
        const listed = await page.request.get(`/api/issues?project=${projectId}&status=open&perPage=1`);
        const body = (await listed.json()) as { items: Array<{ issue_id?: string | null }> };
        issueId = body.items[0]?.issue_id ?? null;
        return issueId;
      },
      { timeout: CHROME_TIMEOUT_MS }
    )
    .not.toBeNull();
  return issueId as unknown as string;
}

export async function recordProposedFix(page: Page, key: string, issueId: string, failingCheck = false): Promise<void> {
  await mcpCall(page, key, 'initialize', { protocolVersion: MCP_VERSION, capabilities: {}, clientInfo: { name: 'claude-code', version: '2.1' } }, 1);
  const recorded = (await mcpCall(
    page,
    key,
    'tools/call',
    {
      name: 'record_fix',
      arguments: {
        issueId,
        state: 'proposed',
        summary: 'The checkout handler returned early when the cart was empty. Guarded the handler and added a regression test for the empty cart.',
        prUrl: 'https://github.com/example-org/shop/pull/14',
        commit: '3fa9c21',
        tests: failingCheck
          ? [{ command: 'npm test -- checkout', passed: true, note: '14 passed' }, { command: 'npm run lint', passed: false, note: '1 error' }]
          : [{ command: 'npm test -- checkout', passed: true, note: '14 passed' }]
      }
    },
    2
  )) as { result?: { isError?: boolean }; error?: unknown };
  expect(recorded.error).toBeUndefined();
  expect(recorded.result?.isError).not.toBe(true);
}
