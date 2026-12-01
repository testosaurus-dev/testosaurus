import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export const PULL_REQUEST = 'https://github.com/example-org/pocket-recipes/pull/14';

export interface SeededIssue {
  reportId: string;
  issueId: string;
  rawText: string;
}

interface ListedIssue {
  id: string;
  issue_id: string | null;
  raw_preview: string;
  title: string | null;
}

interface RpcBody {
  result?: { isError?: boolean; content?: Array<{ text: string }> };
  error?: { message: string };
}

const GROUPING_TIMEOUT_MS = 60_000;

async function readIssues(page: Page, projectId: string): Promise<SeededIssue[]> {
  const response = await page.request.get('/api/issues', { params: { project: projectId } });
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { items: ListedIssue[] };
  return body.items
    .filter((item) => item.issue_id !== null)
    .map((item) => ({ reportId: item.id, issueId: item.issue_id as string, rawText: item.title ?? item.raw_preview }));
}

export async function listedIssues(page: Page, projectId: string): Promise<SeededIssue[]> {
  await expect.poll(async () => (await readIssues(page, projectId)).length, { timeout: GROUPING_TIMEOUT_MS, message: 'the reports are grouped into issues' }).toBeGreaterThan(0);
  return readIssues(page, projectId);
}

export async function mintTriageKey(page: Page): Promise<string> {
  const minted = await page.request.post('/api/management/keys', { data: { name: 'Claude Code on my laptop', scope: 'triage' } });
  expect(minted.status()).toBeLessThan(300);
  const body = (await minted.json()) as Record<string, unknown>;
  const key = body.key ?? body.token ?? body.secret ?? Object.values(body).find((value) => typeof value === 'string' && value.length > 30);
  expect(typeof key).toBe('string');
  return key as string;
}

async function rpc(page: Page, key: string, method: string, params: unknown, id: number): Promise<RpcBody> {
  const response = await page.request.post('/mcp', {
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${key}`,
      'mcp-protocol-version': '2025-06-18'
    },
    data: { jsonrpc: '2.0', id, method, params }
  });
  const text = await response.text();
  try {
    return JSON.parse(text) as RpcBody;
  } catch {
    const line = text.match(/^data: (.*)$/m);
    return JSON.parse(line ? line[1] : '{}') as RpcBody;
  }
}

export async function recordFix(page: Page, key: string, issueId: string, options: { failing: boolean }): Promise<void> {
  await rpc(page, key, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: '2.1' } }, 1);
  const tests = [
    { command: 'npm test -- checkout', passed: true, note: '14 passed' },
    { command: 'npm run lint', passed: !options.failing, ...(options.failing ? { note: '1 error' } : {}) }
  ];
  const body = await rpc(page, key, 'tools/call', {
    name: 'record_fix',
    arguments: { issueId, state: 'proposed', summary: 'The checkout button handler was never attached. Attached it and added a regression test.', prUrl: PULL_REQUEST, commit: '3fa9c21', tests }
  }, 2);
  expect(body.error).toBeUndefined();
  expect(body.result?.isError).not.toBe(true);
}

export async function latestFixState(page: Page, issueId: string): Promise<string | null> {
  const response = await page.request.get(`/api/issues/${issueId}/fixes`);
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { fixes: Array<{ state: string }> };
  return body.fixes[0]?.state ?? null;
}

export async function reportStatus(page: Page, reportId: string): Promise<string> {
  const response = await page.request.get(`/api/submissions/${reportId}`);
  expect(response.status()).toBe(200);
  return ((await response.json()) as { status: string }).status;
}

export function rowText(issue: SeededIssue): string {
  return issue.rawText.slice(0, 40);
}
