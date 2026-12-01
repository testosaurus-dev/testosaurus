import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createTestD1, seedUser } from './test-env';
import { dashboardRoutes } from './dashboard';
import { insertIssueFix, prepareIssueFix } from './db/issue-fixes';
import { markIssueFixShipped, readIssueFixes } from './issue-fixes';
import { deleteUserAccount } from './account';
import type { Env } from './types';

const NOW = '2026-10-17T08:00:00.000Z';

function authFor(userId: string, verified = true): never {
  return { api: { getSession: vi.fn().mockResolvedValue({ user: { id: userId, email: `${userId}@x.test`, emailVerified: verified }, session: { id: 's1', expiresAt: new Date() } }) } } as never;
}

interface FixResponse {
  fix: { id: string; issueId: string; state: string; summary: string; keyId: string | null; keyName: string | null; userId: string | null; userName: string | null; tests: unknown[] };
  issue?: { id: string; status: string; revision: number };
}

describe('POST /issues/:id/fixes', () => {
  let db: D1Database;
  let env: Env;
  let ownerId: string;
  let memberId: string;
  let strangerId: string;

  beforeEach(async () => {
    db = await createTestD1();
    env = { DB: db } as unknown as Env;
    ownerId = await seedUser(db, 'owner@x.test', 'password-12345', 'Owner Olive');
    memberId = await seedUser(db, 'member@x.test', 'password-12345', 'Member Max');
    strangerId = await seedUser(db, 'stranger@x.test', 'password-12345', 'Stranger');
    await db.prepare("INSERT INTO workspace_members (id, owner_id, user_id, email, role, status, invited_at, accepted_at) VALUES ('m1', ?, ?, 'member@x.test', 'member', 'active', ?, ?)").bind(ownerId, memberId, NOW, NOW).run();
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('project-1', ownerId, 'App', NOW).run();
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('project-2', strangerId, 'Other app', NOW).run();
    for (const [id, projectId] of [['issue-1', 'project-1'], ['issue-2', 'project-1'], ['issue-3', 'project-2']]) {
      await db.prepare("INSERT INTO issue_groups (id, project_id, distill_state, created_at, last_seen_at) VALUES (?, ?, 'done', ?, ?)").bind(id, projectId, NOW, NOW).run();
    }
    await db.prepare("INSERT INTO management_keys (id, owner_id, name, key_hash, prefix, readonly, created_at, scope) VALUES ('key-1', ?, 'Claude Code laptop', 'hash-1', 'abcd1234', 0, ?, 'triage')").bind(ownerId, NOW).run();
  });

  function post(userId: string, issueId: string, body: unknown, verified = true, contentType: string | null = 'application/json'): Promise<Response> {
    return Promise.resolve(dashboardRoutes(authFor(userId, verified)).request(`/issues/${issueId}/fixes`, { method: 'POST', headers: contentType ? { 'content-type': contentType } : {}, body: JSON.stringify(body) }, env));
  }

  async function shippedAudits(): Promise<number> {
    return (await db.prepare("SELECT COUNT(*) AS c FROM management_audit WHERE action = 'dashboard.issue.fix_shipped'").first<{ c: number }>())!.c;
  }

  async function fixRows(issueId = 'issue-1'): Promise<Array<{ id: string; owner_id: string; project: string; key_id: string | null; user_id: string | null; state: string; summary: string; tests_json: string }>> {
    return (await db.prepare('SELECT id, owner_id, project, key_id, user_id, state, summary, tests_json FROM issue_fixes WHERE issue_id = ? ORDER BY rowid').bind(issueId).all<{ id: string; owner_id: string; project: string; key_id: string | null; user_id: string | null; state: string; summary: string; tests_json: string }>()).results;
  }

  it('records a shipped fix attributed to the signed-in user, not to a key, and leaves the issue open', async () => {
    const res = await post(ownerId, 'issue-1', {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as FixResponse;
    expect(body.fix).toMatchObject({ issueId: 'issue-1', state: 'shipped', summary: 'Marked as shipped from the dashboard.', keyId: null, keyName: null, userId: ownerId, userName: 'Owner Olive', tests: [] });
    expect(body.issue).toBeUndefined();
    expect(await fixRows()).toEqual([expect.objectContaining({ owner_id: ownerId, project: 'project-1', key_id: null, user_id: ownerId, state: 'shipped' })]);
    expect(await db.prepare('SELECT status, revision FROM issue_groups WHERE id = ?').bind('issue-1').first()).toMatchObject({ status: 'new', revision: 1 });
  });

  it('stores a summary the user typed', async () => {
    const res = await post(ownerId, 'issue-1', { summary: '  Deployed in v1.4.2.  ' });
    expect(((await res.json()) as FixResponse).fix.summary).toBe('Deployed in v1.4.2.');
  });

  it('lets an active workspace member mark a fix shipped, attributed to that member in the owner’s workspace', async () => {
    const res = await post(memberId, 'issue-1', {});
    expect(res.status).toBe(200);
    expect(await fixRows()).toEqual([expect.objectContaining({ owner_id: ownerId, user_id: memberId, key_id: null })]);
  });

  it('refuses a member who was removed from the workspace', async () => {
    await db.prepare("UPDATE workspace_members SET status = 'removed', removed_at = ? WHERE id = 'm1'").bind(NOW).run();
    expect((await post(memberId, 'issue-1', {})).status).toBe(404);
    expect(await fixRows()).toEqual([]);
  });

  it('answers 404 for an issue in another workspace and stores nothing, even with resolve', async () => {
    expect((await post(ownerId, 'issue-3', {})).status).toBe(404);
    expect((await post(ownerId, 'issue-3', { resolve: true, expectedRevision: 1 })).status).toBe(404);
    expect((await post(strangerId, 'issue-1', {})).status).toBe(404);
    expect((await post(ownerId, 'missing', {})).status).toBe(404);
    expect(await fixRows('issue-3')).toEqual([]);
    expect(await fixRows('issue-1')).toEqual([]);
    expect(await db.prepare('SELECT status, revision FROM issue_groups WHERE id = ?').bind('issue-3').first()).toMatchObject({ status: 'new', revision: 1 });
  });

  it('requires a verified signed-in session', async () => {
    const anonymous = { api: { getSession: vi.fn().mockResolvedValue(null) } } as never;
    const res = await Promise.resolve(dashboardRoutes(anonymous).request('/issues/issue-1/fixes', { method: 'POST', body: '{}' }, env));
    expect(res.status).toBe(401);
    expect((await post(ownerId, 'issue-1', {}, false)).status).toBe(401);
    expect(await fixRows()).toEqual([]);
  });

  it('resolves the issue in the same step when asked with the current revision', async () => {
    const res = await post(ownerId, 'issue-1', { resolve: true, expectedRevision: 1 });
    expect(res.status).toBe(200);
    const body = (await res.json()) as FixResponse;
    expect(body.fix.state).toBe('shipped');
    expect(body.issue).toEqual({ id: 'issue-1', status: 'resolved', revision: 2 });
    expect(await db.prepare('SELECT status, revision FROM issue_groups WHERE id = ?').bind('issue-1').first()).toMatchObject({ status: 'resolved', revision: 2 });
    expect(await fixRows()).toHaveLength(1);
  });

  it('stores nothing and leaves the issue open when the revision is stale', async () => {
    const res = await post(ownerId, 'issue-1', { resolve: true, expectedRevision: 7 });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toBe('Issue changed or work on the app is in progress. Refresh and retry.');
    expect(await fixRows()).toEqual([]);
    expect(await db.prepare('SELECT status, revision FROM issue_groups WHERE id = ?').bind('issue-1').first()).toMatchObject({ status: 'new', revision: 1 });
    expect((await db.prepare("SELECT COUNT(*) AS c FROM management_audit WHERE action = 'dashboard.issue.fix_shipped'").first<{ c: number }>())?.c).toBe(0);
  });

  it('requires an expected revision to resolve', async () => {
    const res = await post(ownerId, 'issue-1', { resolve: true });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe('expectedRevision is required when resolve is true.');
    expect(await fixRows()).toEqual([]);
  });

  it('rejects state, key, tests and unknown fields from the browser', async () => {
    for (const body of [{ state: 'proposed' }, { keyId: 'key-1' }, { userId: memberId }, { tests: [] }, { summary: '' }, { summary: 'x'.repeat(2001) }, { resolve: 'yes' }, { expectedRevision: 0 }]) {
      expect((await post(ownerId, 'issue-1', body)).status).toBe(400);
    }
    expect((await Promise.resolve(dashboardRoutes(authFor(ownerId)).request('/issues/issue-1/fixes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{nope' }, env))).status).toBe(400);
    expect(await fixRows()).toEqual([]);
  });

  it('appends: earlier records stay untouched and the new one becomes the latest', async () => {
    const earlier = await insertIssueFix(db, { issueId: 'issue-1', ownerId, projectId: 'project-1', keyId: 'key-1', userId: null, state: 'proposed', summary: 'Agent proposal.', prUrl: 'https://github.com/o/r/pull/1', commit: 'abcdef1', tests: [{ command: 'npm test', passed: true }] });
    const before = await fixRows();
    await post(memberId, 'issue-1', {});
    await post(ownerId, 'issue-1', {});
    const after = await fixRows();
    expect(after).toHaveLength(3);
    expect(after[0]).toEqual(before[0]);
    expect(after.map((row) => [row.state, row.user_id])).toEqual([['proposed', null], ['shipped', memberId], ['shipped', ownerId]]);
    const listed = (await (await Promise.resolve(dashboardRoutes(authFor(ownerId)).request('/issues/issue-1/fixes', {}, env))).json()) as { fixes: Array<{ id: string; state: string; userName: string | null; keyName: string | null }>; total: number };
    expect(listed.total).toBe(3);
    expect(listed.fixes[0]).toMatchObject({ state: 'shipped', userName: 'Owner Olive', keyName: null });
    expect(listed.fixes[2]).toMatchObject({ id: earlier.id, state: 'proposed', userName: null, keyName: 'Claude Code laptop' });
  });

  it('carries the proposed fix’s pull request and commit into the shipped record, never its tests', async () => {
    await insertIssueFix(db, { issueId: 'issue-1', ownerId, projectId: 'project-1', keyId: 'key-1', userId: null, state: 'proposed', summary: 'Older proposal.', prUrl: 'https://github.com/o/r/pull/1', commit: '1111111', tests: [] });
    await insertIssueFix(db, { issueId: 'issue-1', ownerId, projectId: 'project-1', keyId: 'key-1', userId: null, state: 'proposed', summary: 'Latest proposal.', prUrl: 'https://github.com/o/r/pull/2', commit: 'abcdef1', tests: [{ command: 'npm test', passed: true }] });
    const res = await post(ownerId, 'issue-1', { resolve: true, expectedRevision: 1 });
    const body = (await res.json()) as FixResponse & { fix: { prUrl: string | null; commit: string | null } };
    expect(body.fix).toMatchObject({ state: 'shipped', summary: 'Marked as shipped from the dashboard.', prUrl: 'https://github.com/o/r/pull/2', commit: 'abcdef1', tests: [] });
    const listed = (await (await Promise.resolve(dashboardRoutes(authFor(ownerId)).request('/issues/issue-1/fixes', {}, env))).json()) as { fixes: Array<{ state: string; prUrl: string | null; commit: string | null; tests: unknown[] }>; total: number };
    expect(listed.total).toBe(3);
    expect(listed.fixes.map((fix) => [fix.state, fix.prUrl, fix.commit, fix.tests.length])).toEqual([
      ['shipped', 'https://github.com/o/r/pull/2', 'abcdef1', 0],
      ['proposed', 'https://github.com/o/r/pull/2', 'abcdef1', 1],
      ['proposed', 'https://github.com/o/r/pull/1', '1111111', 0]
    ]);
  });

  it('copies only what the latest proposal holds and leaves the link empty when there is no proposal', async () => {
    const plain = (await (await post(ownerId, 'issue-1', {})).json()) as FixResponse & { fix: { prUrl: string | null; commit: string | null } };
    expect(plain.fix).toMatchObject({ prUrl: null, commit: null });
    await insertIssueFix(db, { issueId: 'issue-2', ownerId, projectId: 'project-1', keyId: 'key-1', userId: null, state: 'proposed', summary: 'Patch only.', prUrl: null, commit: 'abcdef1', tests: [] });
    const partial = (await (await post(ownerId, 'issue-2', {})).json()) as FixResponse & { fix: { prUrl: string | null; commit: string | null } };
    expect(partial.fix).toMatchObject({ prUrl: null, commit: 'abcdef1' });
  });

  it('copies the proposal of a merged issue family onto the surviving issue', async () => {
    await insertIssueFix(db, { issueId: 'issue-1', ownerId, projectId: 'project-1', keyId: 'key-1', userId: null, state: 'proposed', summary: 'Child proposal.', prUrl: 'https://github.com/o/r/pull/9', commit: 'abcdef9', tests: [] });
    await db.prepare("UPDATE issue_groups SET merged_into_id = 'issue-2' WHERE id = 'issue-1'").run();
    const res = await post(ownerId, 'issue-2', {});
    expect(((await res.json()) as FixResponse & { fix: { prUrl: string | null } }).fix.prUrl).toBe('https://github.com/o/r/pull/9');
  });

  it('shows the carried pull request and commit in the MCP issue detail too', async () => {
    await insertIssueFix(db, { issueId: 'issue-1', ownerId, projectId: 'project-1', keyId: 'key-1', userId: null, state: 'proposed', summary: 'Agent proposal.', prUrl: 'https://github.com/o/r/pull/3', commit: 'abcdef3', tests: [] });
    await post(ownerId, 'issue-1', {});
    const fixes = (await readIssueFixes(db, ownerId, 'issue-1')).fixes;
    expect(fixes[0]).toMatchObject({ state: 'shipped', prUrl: 'https://github.com/o/r/pull/3', commit: 'abcdef3' });
  });

  it('has no route to change or remove a fix record', async () => {
    const created = (await (await post(ownerId, 'issue-1', {})).json()) as FixResponse;
    const app = dashboardRoutes(authFor(ownerId));
    for (const method of ['PUT', 'PATCH', 'DELETE']) {
      const res = await Promise.resolve(app.request(`/issues/issue-1/fixes/${created.fix.id}`, { method, body: '{}' }, env));
      expect(res.status).toBe(404);
    }
    expect(await fixRows()).toHaveLength(1);
  });

  it('writes an audit entry naming the user, not a key', async () => {
    const created = (await (await post(memberId, 'issue-1', { resolve: true, expectedRevision: 1 })).json()) as FixResponse;
    const audit = await db.prepare("SELECT key_id, target, payload_json FROM management_audit WHERE action = 'dashboard.issue.fix_shipped'").all<{ key_id: string | null; target: string; payload_json: string }>();
    expect(audit.results).toHaveLength(1);
    expect(audit.results[0].key_id).toBeNull();
    expect(audit.results[0].target).toBe('issue-1');
    expect(JSON.parse(audit.results[0].payload_json)).toEqual({ fixId: created.fix.id, state: 'shipped', resolved: true, userId: memberId });
  });

  it('attaches a fix recorded under a merged issue id to the surviving issue', async () => {
    await db.prepare("UPDATE issue_groups SET merged_into_id = 'issue-2' WHERE id = 'issue-1'").run();
    const res = await post(ownerId, 'issue-1', {});
    expect(((await res.json()) as FixResponse).fix.issueId).toBe('issue-2');
    const stale = await post(ownerId, 'issue-1', { resolve: true, expectedRevision: 1 });
    expect(stale.status).toBe(409);
    expect(await fixRows('issue-2')).toHaveLength(1);
  });

  it('lets only one of two resolves at the same revision store a fix and an audit entry', async () => {
    expect((await post(ownerId, 'issue-1', { resolve: true, expectedRevision: 1 })).status).toBe(200);
    const late = await post(memberId, 'issue-1', { resolve: true, expectedRevision: 1 });
    expect(late.status).toBe(409);
    expect(await fixRows()).toHaveLength(1);
    expect(await shippedAudits()).toBe(1);
    expect(await db.prepare('SELECT status, revision FROM issue_groups WHERE id = ?').bind('issue-1').first()).toMatchObject({ status: 'resolved', revision: 2 });
  });

  it('shows a member’s display name, never the email, and a fixed label for a blank name', async () => {
    await db.prepare('UPDATE user SET name = ? WHERE id = ?').bind('   ', memberId).run();
    const blank = (await (await post(memberId, 'issue-1', {})).json()) as FixResponse;
    expect(blank.fix.userName).toBe('Workspace member');
    await db.prepare('UPDATE user SET name = ? WHERE id = ?').bind(`  ${'N'.repeat(300)}  `, memberId).run();
    const long = (await (await post(memberId, 'issue-1', {})).json()) as FixResponse;
    expect(long.fix.userName).toBe('N'.repeat(160));
    const listed = await (await Promise.resolve(dashboardRoutes(authFor(ownerId)).request('/issues/issue-1/fixes', {}, env))).text();
    expect(listed).not.toContain('@');
  });

  it('refuses anything that is not JSON before touching the issue', async () => {
    for (const contentType of ['text/plain', 'application/x-www-form-urlencoded', null]) {
      const res = await post(ownerId, 'issue-1', { resolve: true, expectedRevision: 1 }, true, contentType);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'JSON is required' });
    }
    expect((await post(ownerId, 'issue-1', {}, true, 'application/json; charset=utf-8')).status).toBe(200);
    expect(await fixRows()).toHaveLength(1);
    expect(await db.prepare('SELECT status FROM issue_groups WHERE id = ?').bind('issue-1').first()).toMatchObject({ status: 'new' });
  });

  it('answers 403 and stores nothing when the actor is no longer part of the workspace', async () => {
    await expect(markIssueFixShipped(env, ownerId, strangerId, 'issue-1', {})).rejects.toMatchObject({ status: 403 });
    await expect(markIssueFixShipped(env, ownerId, strangerId, 'issue-1', { resolve: true, expectedRevision: 1 })).rejects.toMatchObject({ status: 403 });
    expect(await fixRows()).toEqual([]);
    expect(await shippedAudits()).toBe(0);
    expect(await db.prepare('SELECT status, revision FROM issue_groups WHERE id = ?').bind('issue-1').first()).toMatchObject({ status: 'new', revision: 1 });
  });

  it('inserts nothing at the database level for an actor outside the workspace', async () => {
    const { statements } = prepareIssueFix(db, { issueId: 'issue-1', ownerId, projectId: 'project-1', keyId: null, userId: strangerId, state: 'shipped', summary: 'x', prUrl: null, commit: null, tests: [] }, { audit: { keyId: null, action: 'dashboard.issue.fix_shipped', payload: {} } });
    await db.batch(statements);
    expect(await fixRows()).toEqual([]);
    expect(await shippedAudits()).toBe(0);
  });

  it('writes the audit entry in the same step as the fix', async () => {
    const { id, statements } = prepareIssueFix(db, { issueId: 'issue-1', ownerId, projectId: 'project-1', keyId: null, userId: memberId, state: 'shipped', summary: 'x', prUrl: null, commit: null, tests: [] }, { audit: { keyId: null, action: 'dashboard.issue.fix_shipped', payload: { userId: memberId } } });
    expect(statements).toHaveLength(2);
    await db.batch(statements);
    expect((await fixRows()).map((row) => row.id)).toEqual([id]);
    expect(await shippedAudits()).toBe(1);
  });

  it('keeps a member’s fix with an empty user when that member deletes the account', async () => {
    await post(memberId, 'issue-1', {});
    await deleteUserAccount(env, memberId);
    expect(await db.prepare('SELECT id FROM user WHERE id = ?').bind(memberId).first()).toBeNull();
    expect(await fixRows()).toEqual([expect.objectContaining({ state: 'shipped', user_id: null })]);
    const listed = (await (await Promise.resolve(dashboardRoutes(authFor(ownerId)).request('/issues/issue-1/fixes', {}, env))).json()) as { fixes: Array<{ userId: string | null; userName: string | null }> };
    expect(listed.fixes[0]).toMatchObject({ userId: null, userName: null });
  });
});
