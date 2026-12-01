import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createTestD1, seedUser } from './test-env';
import { dashboardRoutes } from './dashboard';
import { insertIssueFix } from './db/issue-fixes';
import type { Env } from './types';

const NOW = '2026-10-11T08:00:00.000Z';

function authFor(userId: string): never {
  return { api: { getSession: vi.fn().mockResolvedValue({ user: { id: userId, email: `${userId}@x.test`, emailVerified: true }, session: { id: 's1', expiresAt: new Date() } }) } } as never;
}

describe('GET /issues/:id/fixes', () => {
  let db: D1Database;
  let env: Env;
  let ownerId: string;
  let otherId: string;

  beforeAll(async () => {
    db = await createTestD1();
    env = { DB: db } as unknown as Env;
    ownerId = await seedUser(db, 'owner@x.test', 'password-12345', 'Owner');
    otherId = await seedUser(db, 'other@x.test', 'password-12345', 'Other');
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('project-1', ownerId, 'App', NOW).run();
    for (const id of ['issue-1', 'issue-2']) {
      await db.prepare("INSERT INTO issue_groups (id, project_id, distill_state, created_at, last_seen_at) VALUES (?, 'project-1', 'done', ?, ?)").bind(id, NOW, NOW).run();
    }
    await db.prepare("INSERT INTO management_keys (id, owner_id, name, key_hash, prefix, readonly, created_at, scope) VALUES ('key-1', ?, 'Claude Code laptop', 'hash-1', 'abcd1234', 1, ?, 'triage')").bind(ownerId, NOW).run();
    for (let index = 1; index <= 7; index++) {
      await insertIssueFix(db, { issueId: 'issue-1', ownerId, projectId: 'project-1', keyId: 'key-1', userId: null, state: index === 7 ? 'shipped' : 'proposed', summary: `Attempt ${index}`, prUrl: null, commit: null, tests: [{ command: 'npm test', passed: true }] });
    }
  });

  function get(userId: string, path: string): Promise<Response> {
    return Promise.resolve(dashboardRoutes(authFor(userId)).request(path, {}, env));
  }

  it('returns the latest five fixes, newest first, with the key name and without cache', async () => {
    const res = await get(ownerId, '/issues/issue-1/fixes');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = (await res.json()) as { fixes: Array<{ summary: string; state: string; keyName: string; tests: unknown[] }>; total: number };
    expect(body.fixes.map((fix) => fix.summary)).toEqual(['Attempt 7', 'Attempt 6', 'Attempt 5', 'Attempt 4', 'Attempt 3']);
    expect(body.fixes[0]).toMatchObject({ state: 'shipped', keyName: 'Claude Code laptop', tests: [{ command: 'npm test', passed: true }] });
  });

  it('counts every recorded fix of the issue, not only the five returned', async () => {
    const body = (await (await get(ownerId, '/issues/issue-1/fixes')).json()) as { fixes: unknown[]; total: number };
    expect(body.fixes).toHaveLength(5);
    expect(body.total).toBe(7);
  });

  it('counts fixes recorded under issues merged into this one', async () => {
    await db.prepare("INSERT INTO issue_groups (id, project_id, distill_state, created_at, last_seen_at) VALUES ('issue-4', 'project-1', 'done', ?, ?)").bind(NOW, NOW).run();
    await db.prepare("INSERT INTO issue_groups (id, project_id, distill_state, merged_into_id, created_at, last_seen_at) VALUES ('issue-5', 'project-1', 'done', 'issue-4', ?, ?)").bind(NOW, NOW).run();
    await insertIssueFix(db, { issueId: 'issue-5', ownerId, projectId: 'project-1', keyId: 'key-1', userId: null, state: 'proposed', summary: 'Merged attempt', prUrl: null, commit: null, tests: [] });
    const body = (await (await get(ownerId, '/issues/issue-4/fixes')).json()) as { fixes: Array<{ summary: string }>; total: number };
    expect(body.fixes.map((fix) => fix.summary)).toEqual(['Merged attempt']);
    expect(body.total).toBe(1);
  });

  it('returns an empty list for an issue without a recorded fix', async () => {
    const res = await get(ownerId, '/issues/issue-2/fixes');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ fixes: [], total: 0 });
  });

  it('answers 404 for an unknown issue and for another account’s issue', async () => {
    expect((await get(ownerId, '/issues/missing/fixes')).status).toBe(404);
    const foreign = await get(otherId, '/issues/issue-1/fixes');
    expect(foreign.status).toBe(404);
    expect(JSON.stringify(await foreign.json())).not.toContain('Attempt');
  });

  it('requires a signed-in session', async () => {
    const anonymous = { api: { getSession: vi.fn().mockResolvedValue(null) } } as never;
    const res = await Promise.resolve(dashboardRoutes(anonymous).request('/issues/issue-1/fixes', {}, env));
    expect(res.status).toBe(401);
  });
});

describe('Testosaurus rows and fix_merge over REST', () => {
  let local: D1Database;
  let localEnv: Env;
  let ownerId: string;

  beforeAll(async () => {
    local = await createTestD1();
    localEnv = { DB: local } as unknown as Env;
    ownerId = await seedUser(local, 'rest@x.test', 'password-12345', 'Rest Owner');
    await local.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('project-t', ownerId, 'App', NOW).run();
    const context = JSON.stringify({ url: 'https://app.example.com/', console: [] });
    for (const id of ['issue-t', 'issue-u']) {
      await local.prepare("INSERT INTO submissions (id, project, client_key, raw, context, distill_state, created_at, issue_id) VALUES (?, 'project-t', 'key', 'Report', ?, 'done', ?, ?)").bind(`${id}-r1`, context, NOW, id).run();
      await local.prepare("INSERT INTO issue_groups (id, project_id, representative_submission_id, distill_state, evidence_revision, analyzed_evidence_revision, created_at, last_seen_at) VALUES (?, 'project-t', ?, 'done', 1, 1, ?, ?)").bind(id, `${id}-r1`, NOW, NOW).run();
    }
    await local.prepare("INSERT INTO issue_fixes (id, issue_id, owner_id, project, key_id, user_id, state, summary, pr_url, tests_json, created_at, source) VALUES ('bridge-t', 'issue-t', ?, 'project-t', NULL, NULL, 'proposed', 'Testosaurus opened a draft pull request for this issue.', 'https://github.com/o/r/pull/9', '[]', ?, 'coding_run')").bind(ownerId, NOW).run();
    await local.prepare("INSERT INTO fix_merge_checks (fix_id, issue_id, owner_id, project_id, repo, pr_number, next_check_at, created_at) VALUES ('bridge-t', 'issue-t', ?, 'project-t', 'o/r', 9, ?, ?)").bind(ownerId, NOW, NOW).run();
  });

  function request(path: string): Promise<Response> {
    return Promise.resolve(dashboardRoutes(authFor(ownerId)).request(path, {}, localEnv));
  }

  async function listItem(issueId: string): Promise<Record<string, unknown>> {
    const body = (await (await request('/issues?perPage=50')).json()) as { items: Array<Record<string, unknown>> };
    return body.items.find((item) => item.issue_id === issueId)!;
  }

  it('R1 names Testosaurus as keyName and carries source on /issues/:id/fixes', async () => {
    const body = (await (await request('/issues/issue-t/fixes')).json()) as { fixes: Array<Record<string, unknown>> };
    expect(body.fixes[0]).toMatchObject({ id: 'bridge-t', keyName: 'Testosaurus', keyId: null, userName: null, source: 'coding_run' });
    expect(Object.keys(body.fixes[0]).sort()).toEqual(['commit', 'createdAt', 'id', 'issueId', 'keyClient', 'keyId', 'keyName', 'prUrl', 'source', 'state', 'summary', 'tests', 'userId', 'userName']);
  });

  it('R1 shows Testosaurus as the agent of the list item', async () => {
    expect(await listItem('issue-t')).toMatchObject({ fix_state: 'proposed', fix_agent: 'Testosaurus', fix_client: null });
  });

  it('R4 puts fix_merge on GET /issues items and GET /issues/:id', async () => {
    expect((await listItem('issue-t')).fix_merge).toEqual({ state: 'open', mergedAt: null, base: null });
    expect((await listItem('issue-u')).fix_merge).toBeNull();
    const detail = (await (await request('/issues/issue-t')).json()) as { fix_merge: unknown };
    expect(detail.fix_merge).toEqual({ state: 'open', mergedAt: null, base: null });
    const plain = (await (await request('/issues/issue-u')).json()) as { fix_merge: unknown };
    expect(plain.fix_merge).toBeNull();
  });

  it('R3 drops a closed proposal from fix_state, the proposed filter and its count, and keeps it in the history', async () => {
    expect(((await (await request('/issues?fix=proposed&perPage=50')).json()) as { total: number }).total).toBe(1);
    await local.prepare("UPDATE fix_merge_checks SET outcome = 'closed', base_ref = 'main' WHERE fix_id = 'bridge-t'").run();
    const closed = await listItem('issue-t');
    expect(closed).toMatchObject({ fix_state: null, fix_agent: null, fix_merge: { state: 'closed', mergedAt: null, base: 'main' } });
    const filtered = (await (await request('/issues?fix=proposed&perPage=50')).json()) as { total: number; items: unknown[] };
    expect(filtered.total).toBe(0);
    expect(filtered.items).toEqual([]);
    const history = (await (await request('/issues/issue-t/fixes')).json()) as { fixes: Array<{ id: string }>; total: number };
    expect(history.fixes.map((fix) => fix.id)).toEqual(['bridge-t']);
    expect(history.total).toBe(1);
    const recent = (await (await request('/fixes/recent?limit=5')).json()) as { items: Array<{ id: string; agent: string }> };
    expect(recent.items).toEqual([expect.objectContaining({ id: 'bridge-t', agent: 'Testosaurus' })]);
  });
});
