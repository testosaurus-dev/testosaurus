import { describe, expect, it } from 'vitest';
import { createTestD1 } from './test-members';
import { getJson, send, seedIssue, seedProject, seedReport, sessionEnv, signIn } from './data-lane-kit';
import type { Login } from './data-lane-kit';
import { buildFilters } from './submission-filters';
import { issueStatusSchema } from './routes-issues';
import { createManagementKey } from './db/management-keys';
import { createApp } from './index';

async function seedWork(db: Awaited<ReturnType<typeof createTestD1>>, projectId: string): Promise<void> {
  await seedReport(db, projectId, 'new-a', 'new', 'i-new');
  await seedIssue(db, projectId, 'i-new', 'new-a', 'new');
  await seedReport(db, projectId, 'raised-a', 'raised', 'i-raised');
  await seedIssue(db, projectId, 'i-raised', 'raised-a', 'raised');
  await seedReport(db, projectId, 'done-a', 'resolved', 'i-done');
  await seedIssue(db, projectId, 'i-done', 'done-a', 'resolved');
  await seedReport(db, projectId, 'dismissed-a', 'dismissed', 'i-dismissed');
  await seedIssue(db, projectId, 'i-dismissed', 'dismissed-a', 'dismissed');
  await seedReport(db, projectId, 'loose-new', 'new', null);
  await seedReport(db, projectId, 'loose-raised', 'raised', null);
  await seedReport(db, projectId, 'loose-done', 'resolved', null);
}

async function setup(): Promise<Login> {
  const db = await createTestD1();
  const owner = await signIn(db, 'open@x.test');
  await seedProject(db, 'p1', owner.userId);
  await seedWork(db, 'p1');
  return owner;
}

describe('status=open', () => {
  it('adds a clause without bound arguments', () => {
    const open = buildFilters(new URLSearchParams('status=open'), 'owner');
    const closed = buildFilters(new URLSearchParams('status=resolved'), 'owner');
    expect(open.clauses).toContain("status IN ('new','raised')");
    expect(open.args).toEqual(['owner']);
    expect(closed.args).toEqual(['owner', 'resolved']);
  });

  it('means new plus sent to a tracker on /api/issues and leaves status=new alone', async () => {
    const owner = await setup();
    const open = await getJson<{ items: Array<{ id: string; status: string }>; total: number }>(owner, '/api/issues?project=p1&status=open');
    expect(open.status).toBe(200);
    expect(open.body.items.map((item) => item.status).sort()).toEqual(['new', 'new', 'raised', 'raised']);
    expect(open.body.items.map((item) => item.id).sort()).toEqual(['loose-new', 'loose-raised', 'new-a', 'raised-a']);
    expect(open.body.total).toBe(4);
    const fresh = await getJson<{ items: Array<{ id: string }>; total: number }>(owner, '/api/issues?project=p1&status=new');
    expect(fresh.body.items.map((item) => item.id).sort()).toEqual(['loose-new', 'new-a']);
    expect(fresh.body.total).toBe(2);
  });

  it('means new plus sent to a tracker on /api/submissions', async () => {
    const owner = await setup();
    const open = await getJson<{ items: Array<{ id: string; status: string }>; total: number }>(owner, '/api/submissions?project=p1&status=open');
    expect(open.status).toBe(200);
    expect(open.body.items.map((item) => item.id).sort()).toEqual(['loose-new', 'loose-raised', 'new-a', 'raised-a']);
    expect(open.body.total).toBe(4);
    const fresh = await getJson<{ items: Array<{ id: string }> }>(owner, '/api/submissions?project=p1&status=new');
    expect(fresh.body.items.map((item) => item.id).sort()).toEqual(['loose-new', 'new-a']);
  });

  it('means new plus sent to a tracker on /api/export', async () => {
    const owner = await setup();
    const response = await send(owner, '/api/export?project=p1&status=open');
    expect(response.status).toBe(200);
    const lines = (await response.text()).trim().split('\n').map((line) => JSON.parse(line) as { id: string; status: string });
    expect(lines.map((line) => line.id).sort()).toEqual(['loose-new', 'loose-raised', 'new-a', 'raised-a']);
    const fresh = (await (await send(owner, '/api/export?project=p1&status=new')).text()).trim().split('\n').map((line) => (JSON.parse(line) as { id: string }).id).sort();
    expect(fresh).toEqual(['loose-new', 'new-a']);
  });

  it('is counted by the console status openIssues', async () => {
    const owner = await setup();
    const result = await getJson<{ openIssues: number }>(owner, '/api/console/status?project=p1');
    expect(result.body.openIssues).toBe(4);
  });
});

describe('the MCP status schemas', () => {
  it('still reject open on list_reports and list_issues', async () => {
    const db = await createTestD1();
    const ownerId = (await signIn(db, 'mcp-open@x.test')).userId;
    const key = await createManagementKey(db, ownerId, 'ci');
    const env = sessionEnv(db, { SCREENSHOTS: {}, MCP_LIMITER: { limit: async () => ({ success: true }) } });
    for (const name of ['list_reports', 'list_issues']) {
      const res = await createApp().request('/mcp', {
        method: 'POST',
        headers: { authorization: `Bearer ${key.key}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-03-26' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { status: 'open' } } })
      }, env);
      const body = (await res.json()) as { result: { isError?: boolean } };
      expect(body.result.isError, name).toBe(true);
    }
  });

  it('still reject open on the issue status change', () => {
    expect(issueStatusSchema.safeParse({ expectedRevision: 1, status: 'open' }).success).toBe(false);
    expect(issueStatusSchema.safeParse({ expectedRevision: 1, status: 'new' }).success).toBe(true);
  });
});
