import { describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createTestD1 } from './test-members';
import { getJson, send, seedIssue, seedProject, seedReport, sessionEnv, signIn } from './data-lane-kit';
import type { Login } from './data-lane-kit';
import { createManagementKey } from './db/management-keys';
import { createApp } from './index';

interface World {
  db: D1Database;
  owner: Login;
  codexKey: string;
  plainKey: string;
  codexSecret: string;
}

async function insertFix(db: D1Database, ownerId: string, id: string, issueId: string, keyId: string | null, userId: string | null, createdAt: string): Promise<void> {
  await db.prepare("INSERT INTO issue_fixes (id, issue_id, owner_id, project, key_id, user_id, state, summary, tests_json, created_at) VALUES (?, ?, ?, 'p1', ?, ?, 'proposed', 'A fix', '[]', ?)")
    .bind(id, issueId, ownerId, keyId, userId, createdAt).run();
}

async function setup(): Promise<World> {
  const db = await createTestD1();
  const owner = await signIn(db, 'fixclient@x.test');
  await seedProject(db, 'p1', owner.userId);
  for (const [issue, report] of [['i-codex', 'r-codex'], ['i-plain', 'r-plain'], ['i-user', 'r-user'], ['i-none', 'r-none']]) {
    await seedReport(db, 'p1', report, 'new', issue);
    await seedIssue(db, 'p1', issue, report, 'new');
  }
  await seedReport(db, 'p1', 'loose', 'new', null);
  const codex = await createManagementKey(db, owner.userId, 'Codex laptop');
  const plain = await createManagementKey(db, owner.userId, 'Old key');
  await db.prepare("UPDATE management_keys SET client = 'codex' WHERE id = ?").bind(codex.id).run();
  await insertFix(db, owner.userId, 'f-codex', 'i-codex', codex.id, null, '2026-10-06T10:00:00.000Z');
  await insertFix(db, owner.userId, 'f-plain', 'i-plain', plain.id, null, '2026-10-06T11:00:00.000Z');
  await insertFix(db, owner.userId, 'f-user', 'i-user', null, owner.userId, '2026-10-06T12:00:00.000Z');
  return { db, owner, codexKey: codex.id, plainKey: plain.id, codexSecret: codex.key };
}

describe('fix_client on the dashboard lists', () => {
  it('names the client of the latest fix key on /api/issues items, null otherwise', async () => {
    const { owner } = await setup();
    const { body } = await getJson<{ items: Array<{ id: string; fix_client: string | null; fix_state: string | null; fix_agent: string | null }> }>(owner, '/api/issues?project=p1&perPage=50');
    const byId = new Map(body.items.map((item) => [item.id, item]));
    expect(byId.get('r-codex')).toMatchObject({ fix_client: 'codex', fix_state: 'proposed', fix_agent: 'Codex laptop' });
    expect(byId.get('r-plain')).toMatchObject({ fix_client: null, fix_agent: 'Old key' });
    expect(byId.get('r-user')?.fix_client).toBeNull();
    expect(byId.get('r-none')).toMatchObject({ fix_client: null, fix_state: null });
    expect(byId.get('loose')?.fix_client).toBeNull();
  });

  it('names the client on /api/submissions items too', async () => {
    const { owner } = await setup();
    const { body } = await getJson<{ items: Array<{ id: string; fix_client: string | null }> }>(owner, '/api/submissions?project=p1&perPage=50');
    const byId = new Map(body.items.map((item) => [item.id, item]));
    expect(byId.get('r-codex')?.fix_client).toBe('codex');
    expect(byId.get('r-plain')?.fix_client).toBeNull();
    expect(byId.get('r-none')?.fix_client).toBeNull();
    expect(byId.get('loose')?.fix_client).toBeNull();
  });

  it('follows the latest fix when a newer one comes from a key without a client', async () => {
    const { db, owner, plainKey } = await setup();
    await insertFix(db, owner.userId, 'f-newer', 'i-codex', plainKey, null, '2026-10-07T10:00:00.000Z');
    const { body } = await getJson<{ items: Array<{ id: string; fix_client: string | null }> }>(owner, '/api/issues?project=p1&perPage=50');
    expect(body.items.find((item) => item.id === 'r-codex')?.fix_client).toBeNull();
  });
});

describe('client on recent fixes and keyClient on issue fixes', () => {
  it('adds client to /api/fixes/recent items', async () => {
    const { owner } = await setup();
    const { body } = await getJson<{ items: Array<{ id: string; client: string | null; agent: string | null }> }>(owner, '/api/fixes/recent?limit=20');
    const byId = new Map(body.items.map((item) => [item.id, item]));
    expect(byId.get('f-codex')).toMatchObject({ client: 'codex', agent: 'Codex laptop' });
    expect(byId.get('f-plain')?.client).toBeNull();
    expect(byId.get('f-user')?.client).toBeNull();
  });

  it('adds keyClient to the fixes of an issue and keeps every existing field', async () => {
    const { owner } = await setup();
    const codex = await getJson<{ fixes: Array<Record<string, unknown>>; total: number }>(owner, '/api/issues/i-codex/fixes');
    expect(codex.body.total).toBe(1);
    expect(codex.body.fixes[0]).toMatchObject({ id: 'f-codex', keyName: 'Codex laptop', keyClient: 'codex', state: 'proposed', summary: 'A fix' });
    expect(Object.keys(codex.body.fixes[0]).sort()).toEqual(['commit', 'createdAt', 'id', 'issueId', 'keyClient', 'keyId', 'keyName', 'prUrl', 'source', 'state', 'summary', 'tests', 'userId', 'userName']);
    expect((await getJson<{ fixes: Array<{ keyClient: string | null }> }>(owner, '/api/issues/i-plain/fixes')).body.fixes[0].keyClient).toBeNull();
    expect((await getJson<{ fixes: Array<{ keyClient: string | null }> }>(owner, '/api/issues/i-user/fixes')).body.fixes[0].keyClient).toBeNull();
  });

  it('adds keyClient to the answer of shipping a fix from the dashboard', async () => {
    const { owner } = await setup();
    const response = await send(owner, '/api/issues/i-none/fixes', { method: 'POST', body: { summary: 'Shipped it' } });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { fix: Record<string, unknown> };
    expect(body.fix).toMatchObject({ state: 'shipped', summary: 'Shipped it', keyId: null, keyClient: null });
  });
});

describe('MCP output keeps its fields apart from source', () => {
  const FIX_KEYS = ['commit', 'createdAt', 'id', 'issueId', 'keyId', 'keyName', 'prUrl', 'source', 'state', 'summary', 'tests', 'userId', 'userName'];

  async function tool(world: World, name: string, args: Record<string, unknown>): Promise<string> {
    const env = sessionEnv(world.db, { SCREENSHOTS: {}, MCP_LIMITER: { limit: async () => ({ success: true }) } });
    const response = await createApp().request('/mcp', {
      method: 'POST',
      headers: { authorization: `Bearer ${world.codexSecret}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-03-26' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })
    }, env);
    const body = (await response.json()) as { result: { content: Array<{ text: string }> } };
    return body.result.content[0].text;
  }

  it('leaves keyClient and fix_client out of get_issue, list_issues and record_fix', async () => {
    const world = await setup();
    const detail = await tool(world, 'get_issue', { issueId: 'i-codex' });
    expect(detail).not.toMatch(/keyClient|"client"/);
    const fixes = (JSON.parse(detail) as { fixes: Array<Record<string, unknown>> }).fixes;
    expect(Object.keys(fixes[0]).sort()).toEqual(FIX_KEYS);
    const list = await tool(world, 'list_issues', { project: 'p1' });
    expect(list).not.toMatch(/fix_client|keyClient|"client"/);
    expect(list).toContain('"fix_state"');
    const recorded = await tool(world, 'record_fix', { issueId: 'i-none', state: 'proposed', summary: 'From Codex' });
    expect(recorded).not.toMatch(/keyClient|"client"/);
    expect(Object.keys((JSON.parse(recorded) as { fix: Record<string, unknown> }).fix).sort()).toEqual(FIX_KEYS);
  });
});
