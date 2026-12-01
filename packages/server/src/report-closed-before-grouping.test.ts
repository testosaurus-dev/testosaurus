import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Hono } from 'hono';
import type { D1Database } from '@cloudflare/workers-types';
import type { ContextSnapshot } from '@testosaurus/shared';
import { createApp } from './index';
import type { AppContext } from './index';
import { runDistillation } from './distill-pipeline';
import { withSubmissionIssue } from './issue-workflows';
import { IssueGroupError, acquireProjectIssueLease, attachSubmissionToIssue, createIssueForSubmission, getIssueForSubmission, getIssueGroup, releaseProjectIssueLease } from './db/issue-groups';
import { createTestD1, seedUser } from './test-env';
import type { Env } from './types';

const SECRET = 'closed-before-grouping-secret-0123456789abcdef';
const OK_REPORT = '{"title":"Checkout broken","category":"bug","severity":"low","summary":"Could not pay","steps":["clicked"]}';
const context: ContextSnapshot = {
  url: 'https://app.example.com/checkout',
  title: 'Checkout',
  userAgent: 'ua',
  viewport: { width: 800, height: 600 },
  language: 'en',
  console: []
};

interface World {
  ownerId: string;
  db: D1Database;
  env: Env;
  app: Hono<AppContext>;
  cookie: string;
}

interface ReportRow {
  status: string;
  issue_id: string | null;
}

let world: World;

async function createWorld(): Promise<World> {
  const db = await createTestD1();
  const ownerId = await seedUser(db, 'owner@x.test', 'password123', 'Owner');
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('p1', ownerId, 'Web app', new Date().toISOString()).run();
  const env = {
    DB: db,
    SCREENSHOTS: { get: async () => null },
    DISTILL_QUEUE: { send: async () => undefined },
    AUTH_SECRET: SECRET,
    APP_BASE_URL: 'http://localhost:8787',
    LLM_GATEWAY_BASE_URL: 'https://gw.example.com/v1',
    LLM_GATEWAY_KEY: 'sk-test',
    LLM_DEFAULT_MODEL: 'openai/gpt-4o-mini'
  } as unknown as Env;
  const app = createApp();
  const signIn = await app.request('/api/auth/sign-in/email', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'owner@x.test', password: 'password123' }) }, env);
  expect(signIn.status).toBe(200);
  return { ownerId, db, env, app, cookie: signIn.headers.get('set-cookie')!.split(';')[0] };
}

async function addReport(id: string, raw = 'The pay button does nothing'): Promise<void> {
  await world.db.prepare("INSERT INTO submissions (id, project, client_key, raw, context, distill_state, created_at) VALUES (?, 'p1', 'token', ?, ?, 'pending', ?)")
    .bind(id, raw, JSON.stringify(context), new Date().toISOString())
    .run();
}

async function analyze(id: string, raw = 'The pay button does nothing'): Promise<void> {
  expect(await runDistillation({ id, raw, context }, world.env)).toEqual({ action: 'ack' });
}

async function patchStatus(id: string, body: Record<string, unknown>): Promise<Response> {
  return world.app.request(`/api/submissions/${id}/status`, { method: 'PATCH', headers: { 'content-type': 'application/json', cookie: world.cookie }, body: JSON.stringify(body) }, world.env);
}

async function report(id: string): Promise<ReportRow> {
  return (await world.db.prepare('SELECT status, issue_id FROM submissions WHERE id = ?').bind(id).first<ReportRow>())!;
}

async function withLease<T>(work: (lease: NonNullable<Awaited<ReturnType<typeof acquireProjectIssueLease>>>) => Promise<T>): Promise<T> {
  const lease = await acquireProjectIssueLease(world.db, 'p1');
  try {
    return await work(lease!);
  } finally {
    await releaseProjectIssueLease(world.db, lease!);
  }
}

async function groupAlone(id: string): Promise<string> {
  return (await withLease((lease) => createIssueForSubmission(world.db, { lease, submissionId: id, fingerprint: `fp-${id}`, reason: 'No confident match to an open issue' }))).id;
}

function closeBeforeAttach(db: D1Database, submissionId: string): { db: D1Database; fired(): boolean } {
  let attaching = false;
  let done = false;
  const proxy = new Proxy(db, {
    get(target, property) {
      if (property === 'prepare') {
        return (sql: string) => {
          if (sql.includes('UPDATE issue_group_leases SET mutation_token = ?') && sql.includes('grouping_locked = 0')) attaching = true;
          return target.prepare(sql);
        };
      }
      if (property === 'batch') {
        return async (statements: Parameters<D1Database['batch']>[0]) => {
          if (attaching && !done) {
            done = true;
            await target.prepare("UPDATE submissions SET status = 'resolved' WHERE id = ?").bind(submissionId).run();
          }
          return target.batch(statements);
        };
      }
      const value = Reflect.get(target, property);
      return typeof value === 'function' ? value.bind(target) : value;
    }
  });
  return { db: proxy, fired: () => done };
}

function duplicateJoinsBeforeStatusUpdate(db: D1Database, duplicateId: string, issueId: string): { db: D1Database; fired(): boolean } {
  let updating = false;
  let done = false;
  const proxy = new Proxy(db, {
    get(target, property) {
      if (property === 'prepare') {
        return (sql: string) => {
          if (sql.includes('UPDATE issue_groups SET status = ?')) updating = true;
          return target.prepare(sql);
        };
      }
      if (property === 'batch') {
        return async (statements: Parameters<D1Database['batch']>[0]) => {
          if (updating && !done) {
            done = true;
            await withLease((lease) => attachSubmissionToIssue(target, { lease, submissionId: duplicateId, issueId, fingerprint: `fp-${duplicateId}`, reason: 'Same feedback', evidenceChanged: false }));
          }
          return target.batch(statements);
        };
      }
      const value = Reflect.get(target, property);
      return typeof value === 'function' ? value.bind(target) : value;
    }
  });
  return { db: proxy, fired: () => done };
}

beforeEach(async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: OK_REPORT } }] }), { status: 200 })));
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  world = await createWorld();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a report the owner closed before it was grouped', () => {
  it.each(['resolved', 'dismissed'])('stays %s in its own issue instead of joining the open issue it matches', async (status) => {
    await addReport('s1');
    await analyze('s1');
    const open = (await getIssueForSubmission(world.db, 's1'))!;
    await addReport('s2');
    expect((await patchStatus('s2', { status })).status).toBe(200);
    await analyze('s2');
    const closed = (await getIssueForSubmission(world.db, 's2'))!;
    expect(closed.id).not.toBe(open.id);
    expect(closed).toMatchObject({ status, report_count: 1 });
    expect(await report('s2')).toEqual({ status, issue_id: closed.id });
    expect(await getIssueGroup(world.db, open.id)).toMatchObject({ status: 'new', report_count: 1, revision: open.revision, evidence_revision: open.evidence_revision });
  });

  it('is refused by the database when the report is closed after the match was chosen', async () => {
    await addReport('s1');
    await addReport('s2');
    const open = await groupAlone('s1');
    await world.db.prepare("UPDATE submissions SET status = 'resolved' WHERE id = 's2'").run();
    const before = (await getIssueGroup(world.db, open))!;
    await expect(withLease((lease) => attachSubmissionToIssue(world.db, { lease, submissionId: 's2', issueId: open, fingerprint: 'fp-s2', reason: 'Same feedback', evidenceChanged: true }))).rejects.toBeInstanceOf(IssueGroupError);
    expect(await report('s2')).toEqual({ status: 'resolved', issue_id: null });
    expect(await getIssueGroup(world.db, open)).toEqual(before);
  });

  it('is regrouped into its own closed issue when it was closed while the pipeline was attaching it', async () => {
    await addReport('s1');
    await analyze('s1');
    const open = (await getIssueForSubmission(world.db, 's1'))!;
    await addReport('s2');
    const closing = closeBeforeAttach(world.db, 's2');
    expect(await runDistillation({ id: 's2', raw: 'The pay button does nothing', context }, { ...world.env, DB: closing.db })).toEqual({ action: 'ack' });
    expect(closing.fired()).toBe(true);
    const closed = (await getIssueForSubmission(world.db, 's2'))!;
    expect(closed.id).not.toBe(open.id);
    expect(closed.status).toBe('resolved');
    expect((await getIssueGroup(world.db, open.id))!.report_count).toBe(1);
  });
});

describe('a report workflow on a closed ungrouped report', () => {
  it('gives it its own closed issue instead of attaching it to the open issue it matches', async () => {
    await addReport('s1');
    await analyze('s1');
    const open = (await getIssueForSubmission(world.db, 's1'))!;
    await addReport('s2');
    expect((await patchStatus('s2', { status: 'resolved' })).status).toBe(200);
    const issue = await withSubmissionIssue(world.env, world.ownerId, 's2', async (found) => found);
    expect(issue.id).not.toBe(open.id);
    expect(issue).toMatchObject({ status: 'resolved', report_count: 1 });
    expect((await getIssueGroup(world.db, open.id))!.report_count).toBe(1);
  });
});

describe('closing a report that was grouped after the dashboard listed it as ungrouped', () => {
  it('resolves the report by closing the issue that only holds it', async () => {
    await addReport('s1');
    const issueId = await groupAlone('s1');
    const res = await patchStatus('s1', { status: 'resolved' });
    expect(res.status).toBe(200);
    expect(await getIssueGroup(world.db, issueId)).toMatchObject({ status: 'resolved' });
    expect(await report('s1')).toEqual({ status: 'resolved', issue_id: issueId });
  });

  it('dismisses it the same way', async () => {
    await addReport('s1');
    const issueId = await groupAlone('s1');
    expect((await patchStatus('s1', { status: 'dismissed' })).status).toBe(200);
    expect(await getIssueGroup(world.db, issueId)).toMatchObject({ status: 'dismissed' });
  });

  it('leaves an issue shared with other reports open and asks for a refresh', async () => {
    await addReport('s1');
    await addReport('s2');
    const issueId = await groupAlone('s1');
    await withLease((lease) => attachSubmissionToIssue(world.db, { lease, submissionId: 's2', issueId, fingerprint: 'fp-s2', reason: 'Same feedback', evidenceChanged: false }));
    const before = (await getIssueGroup(world.db, issueId))!;
    const res = await patchStatus('s2', { status: 'resolved' });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toContain('Refresh and retry');
    expect(await getIssueGroup(world.db, issueId)).toEqual(before);
    expect((await report('s2')).status).toBe('new');
  });

  it('does not close the issue for a duplicate that joined after the report was checked, even though the revision did not move', async () => {
    await addReport('s1');
    await addReport('s2');
    const issueId = await groupAlone('s1');
    const before = (await getIssueGroup(world.db, issueId))!;
    const racing = duplicateJoinsBeforeStatusUpdate(world.db, 's2', issueId);
    const res = await world.app.request('/api/submissions/s1/status', { method: 'PATCH', headers: { 'content-type': 'application/json', cookie: world.cookie }, body: JSON.stringify({ status: 'resolved' }) }, { ...world.env, DB: racing.db });
    expect(racing.fired()).toBe(true);
    expect(res.status).toBe(409);
    expect(await getIssueGroup(world.db, issueId)).toMatchObject({ status: 'new', report_count: 2, revision: before.revision });
    expect((await report('s1')).status).toBe('new');
    expect(await report('s2')).toEqual({ status: 'new', issue_id: issueId });
  });

  it('still requires the revision for any other change to a grouped report', async () => {
    await addReport('s1');
    const issueId = await groupAlone('s1');
    const res = await patchStatus('s1', { status: 'new' });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toContain('Current issue revision required');
    expect(await getIssueGroup(world.db, issueId)).toMatchObject({ status: 'new' });
  });

  it('still honours the revision when the client sends one', async () => {
    await addReport('s1');
    const issueId = await groupAlone('s1');
    const issue = (await getIssueGroup(world.db, issueId))!;
    expect((await patchStatus('s1', { status: 'resolved', expectedRevision: issue.revision + 5 })).status).toBe(409);
    expect((await patchStatus('s1', { status: 'resolved', expectedRevision: issue.revision })).status).toBe(200);
  });

  it('resolves a report that is still ungrouped', async () => {
    await addReport('s1');
    expect((await patchStatus('s1', { status: 'resolved' })).status).toBe(200);
    expect(await report('s1')).toEqual({ status: 'resolved', issue_id: null });
  });
});
