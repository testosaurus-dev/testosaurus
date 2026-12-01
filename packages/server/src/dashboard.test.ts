import { describe, expect, it, vi } from 'vitest';
import { dashboardRoutes } from './dashboard';
import { createApp } from './index';
import { createTestBindings, createTestD1, seedUser } from './test-members';
import type { TestBindings } from './test-members';
import { hashKey } from './db/management-keys';
import type { Env } from './types';
import { TEST_OPERATOR_TOTP_SECRET } from './operator-test-kit';

const session = { user: { id: 'u1', email: 'a@x.test' }, session: { id: 's1', expiresAt: new Date() } };
const auth = { api: { getSession: vi.fn().mockResolvedValue(session) } } as never;
const noSession = { api: { getSession: vi.fn().mockResolvedValue(null) } } as never;

function makeEnv(overrides: Partial<Env> = {}, rows: Record<string, Record<string, unknown> | Array<Record<string, unknown>> | null> = {}) {
  const calls: Array<{ sql: string; args: unknown[] }> = [];
  const queue = { send: vi.fn().mockResolvedValue({}) };
  const db = {
    prepare(sql: string) {
      return {
        bind(...args: unknown[]) {
          return {
            async run() {
              calls.push({ sql, args });
              const hit = Object.entries(rows).find(([key]) => sql.includes(key));
              return { meta: { changes: hit?.[1] === null ? 0 : 1 } };
            },
            async first() {
              calls.push({ sql, args });
              const hit = Object.entries(rows).find(([key]) => sql.includes(key));
              const val = hit?.[1];
              return (Array.isArray(val) ? null : (val ?? null)) as Record<string, unknown> | null;
            },
            async all() {
              calls.push({ sql, args });
              const hit = Object.entries(rows).find(([key]) => sql.includes(key));
              const val = hit?.[1];
              if (Array.isArray(val)) return { results: val as Array<Record<string, unknown>> };
              return { results: [] };
            }
          };
        }
      };
    }
  };
  return {
    env: {
      DB: db,
      DISTILL_QUEUE: queue,
      SCREENSHOTS: {} as Env['SCREENSHOTS'],
      RATE_LIMITER: { limit: async () => ({ success: true }) },
      MINT_LIMITER: { limit: async () => ({ success: true }) },
      BOOTSTRAP_LIMITER: { limit: async () => ({ success: true }) },
      ...overrides,
      calls,
      queue
    } as unknown as Env & { calls: Array<{ sql: string; args: unknown[] }>; queue: typeof queue },
    calls,
    queue
  };
}

async function seedOwnerWorkspace(): Promise<{ bindings: TestBindings; env: Env; ownerAuth: never }> {
  const bindings = await createTestBindings();
  const userId = await seedUser(bindings.DB, 'owner@x.test', 'password123', 'Owner');
  await bindings.DB.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('p1', userId, 'Demo', new Date().toISOString()).run();
  const ownerAuth = { api: { getSession: vi.fn().mockResolvedValue({ user: { id: userId, email: 'owner@x.test' }, session: { id: 's1', expiresAt: new Date() } }) } } as never;
  return { bindings, env: { ...bindings } as unknown as Env, ownerAuth };
}

async function seedUploadObject(bindings: TestBindings, ref: string, kind: string, submissionId: string | null): Promise<void> {
  await bindings.DB.prepare('INSERT INTO uploads (ref, project, kind, size, submission_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(ref, 'p1', kind, 3, submissionId, new Date().toISOString())
    .run();
  await bindings.SCREENSHOTS.put(ref, new Uint8Array([1, 2, 3]));
}

async function seedSubmissionRow(bindings: TestBindings, id: string, context: Record<string, unknown>): Promise<void> {
  await bindings.DB.prepare('INSERT INTO submissions (id, project, client_key, raw, context, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, 'p1', 'ck', 'feedback', JSON.stringify(context), new Date().toISOString())
    .run();
}

async function countRows(bindings: TestBindings, sql: string, ...args: unknown[]): Promise<number> {
  const row = (await bindings.DB.prepare(sql).bind(...args).first()) as { c: number };
  return Number(row.c);
}

describe('POST /api/submissions/:id/re-distill', () => {
  it('re-enqueues and resets state to pending for an owned submission', async () => {
    const { env, calls, queue } = makeEnv({}, { 'FROM submissions': { id: 'sub1', raw: 'feedback', context: '{"url":"https://x"}' } });
    const res = await dashboardRoutes(auth as never).request('/submissions/sub1/re-distill', { method: 'POST' }, env);
    expect(res.status).toBe(200);
    expect(queue.send).toHaveBeenCalledWith({ id: 'sub1', raw: 'feedback', context: { url: 'https://x' } });
    const upd = calls.find((c) => c.sql.includes('UPDATE submissions'));
    expect(upd!.sql).toContain("distill_state = 'pending'");
  });

  it('returns 404 when the submission is not owned', async () => {
    const { env } = makeEnv({}, { 'FROM submissions': null });
    const res = await dashboardRoutes(auth as never).request('/submissions/sub1/re-distill', { method: 'POST' }, env);
    expect(res.status).toBe(404);
  });
});

describe('GET /api/export', () => {
  it('streams ndjson of the owner submissions', async () => {
    const rows = [
      { id: 's1', project: 'p1', project_name: 'Demo', raw: 'bug', context: '{"url":"https://x"}', distilled: '{"title":"t","category":"bug","severity":"high","summary":"s","steps":[]}', distill_state: 'done', status: 'new', created_at: '2026-08-01T00:00:00Z' },
      { id: 's2', project: 'p2', project_name: 'Other', raw: 'idea', context: '{"url":"https://y"}', distilled: null, distill_state: 'pending', status: 'new', created_at: '2026-08-02T00:00:00Z' }
    ];
    const { env } = makeEnv({}, { 'FROM submissions': rows });
    const res = await dashboardRoutes(auth as never).request('/export', {}, env);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/x-ndjson');
    const text = await res.text();
    const lines = text.trim().split('\n');
    expect(lines.length).toBe(2);
    const first = JSON.parse(lines[0]);
    expect(first.id).toBe('s1');
    expect(first.project).toBe('Demo');
    expect(first.distilled.category).toBe('bug');
  });

  it('filters by an owned project', async () => {
    const rows = [{ id: 's1', project: 'p1', project_name: 'Demo', raw: 'bug', context: '{}', distilled: null, distill_state: 'pending', status: 'new', created_at: '2026-08-01T00:00:00Z' }];
    const { env } = makeEnv({}, { 'FROM submissions': rows });
    const res = await dashboardRoutes(auth as never).request('/export?project=p1', {}, env);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text.trim().split('\n').length).toBe(1);
  });
});

describe('GET /api/ops/*', () => {
  const OPS_PATHS = ['/ops/rate-limits', '/ops/metrics'];
  const opsRows = (emailVerified: number, steppedUp = true) => ({
    'SELECT emailVerified FROM user': { emailVerified },
    'FROM operator_step_ups': steppedUp ? { found: 1 } : null,
    'FROM rate_limit_events': [
      { scope: 'ip', key: '1.2.3.4', created_at: '2026-08-15T00:00:00Z' },
      { scope: 'token', key: 't1', created_at: '2026-08-15T00:00:01Z' }
    ]
  });

  it('answers 403 with no-store to a signed-in user who is not a platform operator and reads no ops data', async () => {
    for (const operatorIds of [undefined, '', 'someone-else, other']) {
      for (const path of OPS_PATHS) {
        const { env, calls } = makeEnv({ OPERATOR_USER_IDS: operatorIds }, opsRows(1));
        const res = await dashboardRoutes(auth as never).request(path, {}, env);
        expect(res.status).toBe(403);
        expect(res.headers.get('cache-control')).toBe('no-store');
        expect(await res.json()).toEqual({ error: 'Platform operator access required' });
        expect(calls.some((c) => c.sql.includes('rate_limit_events') || c.sql.includes('billing_state'))).toBe(false);
      }
    }
  });

  it('answers 403 to a listed operator whose email is not verified', async () => {
    for (const path of OPS_PATHS) {
      const { env, calls } = makeEnv({ OPERATOR_USER_IDS: 'u1' }, opsRows(0));
      const res = await dashboardRoutes(auth as never).request(path, {}, env);
      expect(res.status).toBe(403);
      expect(calls.some((c) => c.sql.includes('rate_limit_events'))).toBe(false);
    }
  });

  it('returns recent rate-limit events to a verified platform operator', async () => {
    const { env } = makeEnv({ OPERATOR_USER_IDS: 'other, u1', OPERATOR_TOTP_SECRET: TEST_OPERATOR_TOTP_SECRET }, opsRows(1));
    const res = await dashboardRoutes(auth as never).request('/ops/rate-limits', {}, env);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = (await res.json()) as { events: Array<{ scope: string; key: string }> };
    expect(body.events).toHaveLength(2);
    expect(body.events[0].scope).toBe('ip');
  });

  it('answers 403 to a verified operator who has not entered an authenticator code and reads no ops data', async () => {
    for (const path of OPS_PATHS) {
      const { env, calls } = makeEnv({ OPERATOR_USER_IDS: 'u1', OPERATOR_TOTP_SECRET: TEST_OPERATOR_TOTP_SECRET }, opsRows(1, false));
      const res = await dashboardRoutes(auth as never).request(path, {}, env);
      expect(res.status).toBe(403);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(await res.json()).toEqual({ error: 'Enter your authenticator code to use operator tools', code: 'operator_step_up_required' });
      expect(calls.some((c) => c.sql.includes('rate_limit_events') || c.sql.includes('billing_state'))).toBe(false);
    }
  });

  it('answers 403 to a verified operator when the server has no operator secret', async () => {
    for (const path of OPS_PATHS) {
      const { env, calls } = makeEnv({ OPERATOR_USER_IDS: 'u1' }, opsRows(1));
      const res = await dashboardRoutes(auth as never).request(path, {}, env);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: 'Operator codes are not set up on this server', code: 'operator_step_up_unavailable' });
      expect(calls.some((c) => c.sql.includes('rate_limit_events') || c.sql.includes('billing_state'))).toBe(false);
    }
  });

  it('is session-guarded before the operator check', async () => {
    for (const path of OPS_PATHS) {
      const { env, calls } = makeEnv({ OPERATOR_USER_IDS: 'u1' }, opsRows(1));
      const res = await dashboardRoutes(noSession).request(path, {}, env);
      expect(res.status).toBe(401);
      expect(calls).toEqual([]);
    }
  });
});

describe('GET /api/onboarding', () => {
  it('returns hasProjects false when the user has no projects', async () => {
    const { env } = makeEnv({}, { 'COUNT(*)': { c: 0 } });
    const res = await dashboardRoutes(auth as never).request('/onboarding', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { hasProjects: boolean };
    expect(body.hasProjects).toBe(false);
  });

  it('returns hasProjects true when the user has projects', async () => {
    const { env } = makeEnv({}, { 'COUNT(*)': { c: 1 } });
    const res = await dashboardRoutes(auth as never).request('/onboarding', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { hasProjects: boolean };
    expect(body.hasProjects).toBe(true);
  });

  it('is session-guarded', async () => {
    const { env } = makeEnv();
    const res = await dashboardRoutes(noSession).request('/onboarding', {}, env);
    expect(res.status).toBe(401);
  });

  it('still answers a workspace member who is not a platform operator', async () => {
    const { bindings, env } = await seedOwnerWorkspace();
    const memberId = await seedUser(bindings.DB, 'member@x.test', 'password123', 'Member');
    await bindings.DB.prepare('UPDATE user SET emailVerified = 1 WHERE id = ?').bind(memberId).run();
    const owner = (await bindings.DB.prepare('SELECT owner_id FROM projects WHERE id = ?').bind('p1').first()) as { owner_id: string };
    await bindings.DB.prepare("INSERT INTO workspace_members (id, owner_id, user_id, email, role, status, invited_at, accepted_at) VALUES (?, ?, ?, ?, 'member', 'active', ?, ?)")
      .bind('wm1', owner.owner_id, memberId, 'member@x.test', new Date().toISOString(), new Date().toISOString())
      .run();
    const memberAuth = { api: { getSession: vi.fn().mockResolvedValue({ user: { id: memberId, email: 'member@x.test' }, session: { id: 's2', expiresAt: new Date() } }) } } as never;
    const operatorEnv = { ...env, OPERATOR_USER_IDS: owner.owner_id } as Env;
    const res = await dashboardRoutes(memberAuth).request('/onboarding', {}, operatorEnv);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ hasProjects: true });
    const ops = await dashboardRoutes(memberAuth).request('/ops/metrics', {}, operatorEnv);
    expect(ops.status).toBe(403);
  });
});

describe('POST /api/storage/cleanup', () => {
  it('deletes orphaned uploads and reports the count', async () => {
    const { bindings, env, ownerAuth } = await seedOwnerWorkspace();
    await seedSubmissionRow(bindings, 'kept', { url: 'https://x' });
    await seedUploadObject(bindings, 'shots/p1/old1.png', 'shots', null);
    await seedUploadObject(bindings, 'replays/p1/old2.json', 'replays', 'gone');
    await seedUploadObject(bindings, 'shots/p1/kept.png', 'shots', 'kept');
    await bindings.DB.prepare('UPDATE uploads SET created_at = ? WHERE ref = ?').bind(new Date(Date.now() - 72 * 3_600_000).toISOString(), 'shots/p1/old1.png').run();
    const res = await dashboardRoutes(ownerAuth).request('/storage/cleanup', { method: 'POST' }, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { removed: number };
    expect(body.removed).toBe(2);
    expect(await bindings.SCREENSHOTS.head('shots/p1/old1.png')).toBeNull();
    expect(await bindings.SCREENSHOTS.head('replays/p1/old2.json')).toBeNull();
    expect(await bindings.SCREENSHOTS.head('shots/p1/kept.png')).not.toBeNull();
    const remaining = await bindings.DB.prepare('SELECT ref FROM uploads ORDER BY ref').all<{ ref: string }>();
    expect(remaining.results.map((row) => row.ref)).toEqual(['shots/p1/kept.png']);
    expect(await countRows(bindings, 'SELECT COUNT(*) AS c FROM issue_object_deletions')).toBe(0);
  });
});

describe('GET /api/storage/top', () => {
  it('returns the largest uploads for the owner', async () => {
    const { env } = makeEnv({}, {
      'FROM uploads u': [
        { ref: 'shots/demo/a.png', project: 'p1', kind: 'screenshot', size: 5000, submission_id: 's1', created_at: '2026-08-15T00:00:00Z' },
        { ref: 'replays/demo/b.json', project: 'p1', kind: 'replay', size: 2000, submission_id: 's2', created_at: '2026-08-15T00:00:01Z' }
      ]
    });
    const res = await dashboardRoutes(auth as never).request('/storage/top', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: Array<{ ref: string; size: number }> };
    expect(body.items).toHaveLength(2);
    expect(body.items[0].ref).toBe('shots/demo/a.png');
  });

  it('scopes to a project when project is given', async () => {
    const { env, calls } = makeEnv({}, {
      'FROM uploads u': [
        { ref: 'shots/demo/a.png', project: 'p1', kind: 'screenshot', size: 5000, submission_id: 's1', created_at: '2026-08-15T00:00:00Z' }
      ]
    });
    const res = await dashboardRoutes(auth as never).request('/storage/top?project=p1', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: Array<{ ref: string }> };
    expect(body.items).toHaveLength(1);
    const top = calls.find((c) => c.sql.includes('FROM uploads u'));
    expect(top!.sql).toContain('u.project = ?');
    expect(top!.args).toContain('p1');
  });
});

describe('DELETE /api/storage/objects/:ref', () => {
  it('deletes the R2 object and the uploads row for an owned ref', async () => {
    const { bindings, env, ownerAuth } = await seedOwnerWorkspace();
    await seedUploadObject(bindings, 'shots/p1/a.png', 'shots', null);
    await seedUploadObject(bindings, 'shots/p1/b.png', 'shots', null);
    await bindings.DB.prepare('UPDATE uploads SET created_at = ? WHERE ref = ?').bind(new Date(Date.now() - 72 * 3_600_000).toISOString(), 'shots/p1/a.png').run();
    const res = await dashboardRoutes(ownerAuth).request('/storage/objects/shots%2Fp1%2Fa.png', { method: 'DELETE' }, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body).toEqual({ ok: true });
    expect(await bindings.SCREENSHOTS.head('shots/p1/a.png')).toBeNull();
    expect(await bindings.SCREENSHOTS.head('shots/p1/b.png')).not.toBeNull();
    const remaining = await bindings.DB.prepare('SELECT ref FROM uploads ORDER BY ref').all<{ ref: string }>();
    expect(remaining.results.map((row) => row.ref)).toEqual(['shots/p1/b.png']);
    expect(await countRows(bindings, 'SELECT COUNT(*) AS c FROM issue_object_deletions')).toBe(0);
  });

  it('returns 404 without deleting for an unowned or unknown ref', async () => {
    const del = vi.fn().mockResolvedValue(undefined);
    const { env } = makeEnv(
      { SCREENSHOTS: { delete: del } as unknown as Env['SCREENSHOTS'] },
      { 'FROM uploads u': null }
    );
    const res = await dashboardRoutes(auth as never).request('/storage/objects/shots%2Fother%2Fa.png', { method: 'DELETE' }, env);
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: string };
    expect(body).toEqual({ error: 'object not found' });
    expect(del).not.toHaveBeenCalled();
  });

  it('is session-guarded', async () => {
    const { env } = makeEnv();
    const res = await dashboardRoutes(noSession).request('/storage/objects/shots%2Fdemo%2Fa.png', { method: 'DELETE' }, env);
    expect(res.status).toBe(401);
  });
});

describe('GET /api/submissions list query params', () => {
  it('applies q as a literal case-insensitive substring match across raw, title, and summary', async () => {
    const { env, calls } = makeEnv();
    await dashboardRoutes(auth as never).request('/submissions?q=50%25_off', {}, env);
    const list = calls.find((c) => c.sql.includes('SELECT submissions.id'));
    expect(list!.sql).toContain('instr(lower(submissions.raw),lower(?)) > 0');
    expect(list!.sql).toContain(`instr(lower(json_extract(distilled, '$.title')),lower(?)) > 0`);
    expect(list!.sql).toContain(`instr(lower(json_extract(distilled, '$.summary')),lower(?)) > 0`);
    expect(list!.sql).not.toContain('LIKE');
    const termArgs = list!.args.filter((a) => a === '50%_off');
    expect(termArgs.length).toBe(3);
  });

  it('matches q literally against stored rows, treating % and _ as plain characters', async () => {
    const { bindings, env, ownerAuth } = await seedOwnerWorkspace();
    const now = new Date().toISOString();
    await bindings.DB.prepare('INSERT INTO submissions (id, project, client_key, raw, context, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind('hit', 'p1', 'ck', 'Get 50%_OFF today', '{}', now).run();
    await bindings.DB.prepare('INSERT INTO submissions (id, project, client_key, raw, context, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind('miss', 'p1', 'ck', 'Get 50 xx off today', '{}', now).run();
    const res = await dashboardRoutes(ownerAuth).request('/submissions?q=50%25_off', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ids: string[] };
    expect(body.ids).toEqual(['hit']);
  });

  it('applies from/to as created_at range clauses in UTC', async () => {
    const { env, calls } = makeEnv();
    await dashboardRoutes(auth as never).request('/submissions?from=2026-08-01&to=2026-08-05', {}, env);
    const list = calls.find((c) => c.sql.includes('SELECT submissions.id'));
    expect(list!.sql).toContain('submissions.created_at >= ?');
    expect(list!.sql).toContain('submissions.created_at <= ?');
    expect(list!.args).toContain('2026-08-01T00:00:00.000Z');
    expect(list!.args).toContain('2026-08-05T23:59:59.999Z');
  });

  it('orders by the whitelisted sort column and dir', async () => {
    const { env, calls } = makeEnv();
    await dashboardRoutes(auth as never).request('/submissions?sort=severity&dir=asc', {}, env);
    const list = calls.find((c) => c.sql.includes('SELECT submissions.id'));
    expect(list!.sql).toContain(`ORDER BY CASE json_extract(distilled, '$.severity') WHEN 'critical' THEN 4 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 WHEN 'low' THEN 1 ELSE 0 END ASC, submissions.created_at DESC, submissions.id DESC`);
  });

  it('falls back to created desc for unknown or missing sort', async () => {
    const { env, calls } = makeEnv();
    await dashboardRoutes(auth as never).request('/submissions?sort=raw', {}, env);
    const list = calls.find((c) => c.sql.includes('SELECT submissions.id'));
    expect(list!.sql).toContain('ORDER BY submissions.created_at DESC, submissions.created_at DESC');
    const { env: env2, calls: calls2 } = makeEnv();
    await dashboardRoutes(auth as never).request('/submissions', {}, env2);
    const list2 = calls2.find((c) => c.sql.includes('SELECT submissions.id'));
    expect(list2!.sql).toContain('ORDER BY submissions.created_at DESC, submissions.created_at DESC');
  });
});

describe('PATCH /api/submissions/:id/status', () => {
  it('updates the status for an owned submission', async () => {
    const { env, calls } = makeEnv({}, { 'SELECT raised_ref': { raised_ref: null }, 'UPDATE submissions': { ok: true } });
    const res = await dashboardRoutes(auth as never).request(
      '/submissions/sub1/status',
      { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: 'resolved' }) },
      env
    );
    expect(res.status).toBe(200);
    const upd = calls.find((c) => c.sql.includes('UPDATE submissions'));
    expect(upd!.args).toContain('resolved');
    expect(upd!.args).toContain(null);
  });

  it('preserves raised_ref when resolving a raised submission', async () => {
    const { env, calls } = makeEnv({}, { 'SELECT raised_ref': { raised_ref: 'https://github.com/a/b/issues/1' } });
    const res = await dashboardRoutes(auth as never).request(
      '/submissions/sub1/status',
      { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: 'resolved' }) },
      env
    );
    expect(res.status).toBe(200);
    const upd = calls.find((c) => c.sql.includes('UPDATE submissions'));
    expect(upd!.args).toContain('resolved');
    expect(upd!.args).toContain('https://github.com/a/b/issues/1');
  });

  it('stores raised_ref when raising with a URL', async () => {
    const { env, calls } = makeEnv({}, { 'UPDATE submissions': { ok: true } });
    const res = await dashboardRoutes(auth as never).request(
      '/submissions/sub1/status',
      { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: 'raised', ref: 'https://github.com/a/b/issues/12' }) },
      env
    );
    expect(res.status).toBe(200);
    const upd = calls.find((c) => c.sql.includes('UPDATE submissions'));
    expect(upd!.args).toContain('raised');
    expect(upd!.args).toContain('https://github.com/a/b/issues/12');
  });

  it('clears raised_ref when reopening to new', async () => {
    const { env, calls } = makeEnv({}, { 'UPDATE submissions': { ok: true } });
    const res = await dashboardRoutes(auth as never).request(
      '/submissions/sub1/status',
      { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: 'new' }) },
      env
    );
    expect(res.status).toBe(200);
    const upd = calls.find((c) => c.sql.includes('UPDATE submissions'));
    expect(upd!.args).toContain('new');
    expect(upd!.args).toContain(null);
  });

  it('returns 400 for an invalid status', async () => {
    const { env } = makeEnv();
    const res = await dashboardRoutes(auth as never).request(
      '/submissions/sub1/status',
      { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: 'bogus' }) },
      env
    );
    expect(res.status).toBe(400);
  });

  it('returns 400 for raised without an http(s) ref', async () => {
    const { env } = makeEnv();
    const noRef = await dashboardRoutes(auth as never).request(
      '/submissions/sub1/status',
      { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: 'raised' }) },
      env
    );
    expect(noRef.status).toBe(400);
    const badRef = await dashboardRoutes(auth as never).request(
      '/submissions/sub1/status',
      { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: 'raised', ref: 'not a url' }) },
      env
    );
    expect(badRef.status).toBe(400);
  });

  it('returns 404 for a not-owned submission', async () => {
    const { env } = makeEnv({}, { 'UPDATE submissions': null });
    const res = await dashboardRoutes(auth as never).request(
      '/submissions/sub1/status',
      { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: 'resolved' }) },
      env
    );
    expect(res.status).toBe(404);
  });
});

describe('GET /api/submissions list ids + raised_ref', () => {
  it('returns the full filtered id list and raised_ref per item', async () => {
    const rows = [
      { id: 's1', project: 'p1', created_at: '2026-08-01T00:00:00Z', status: 'new', distill_state: 'done', category: 'bug', severity: 'high', title: 't1', raised_ref: null },
      { id: 's2', project: 'p1', created_at: '2026-08-02T00:00:00Z', status: 'raised', distill_state: 'done', category: 'bug', severity: 'low', title: 't2', raised_ref: 'https://github.com/a/b/issues/1' }
    ];
    const { env, calls } = makeEnv({}, { 'SELECT submissions.id': rows });
    const res = await dashboardRoutes(auth as never).request('/submissions', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: Array<{ raised_ref: string | null }>; ids: string[] };
    expect(body.ids).toEqual(['s1', 's2']);
    expect(body.items[1].raised_ref).toBe('https://github.com/a/b/issues/1');
    const idsQuery = calls.find((c) => c.sql.includes('SELECT submissions.id') && !c.sql.includes('OFFSET'));
    expect(idsQuery).toBeDefined();
  });

  it('ids query shares the list ORDER BY and WHERE for sort and q', async () => {
    const { env, calls } = makeEnv();
    await dashboardRoutes(auth as never).request('/submissions?sort=severity&q=checkout', {}, env);
    const list = calls.find((c) => c.sql.includes('SELECT submissions.id') && c.sql.includes('OFFSET'));
    const idsQuery = calls.find((c) => c.sql.includes('SELECT submissions.id') && !c.sql.includes('OFFSET'));
    expect(idsQuery!.sql).toContain(`ORDER BY CASE json_extract(distilled, '$.severity') WHEN 'critical' THEN 4 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 WHEN 'low' THEN 1 ELSE 0 END DESC, submissions.created_at DESC, submissions.id DESC`);
    expect(idsQuery!.sql).toContain('instr(lower(submissions.raw),lower(?)) > 0');
    expect(idsQuery!.sql).toContain(`instr(lower(json_extract(distilled, '$.summary')),lower(?)) > 0`);
    expect(idsQuery!.args.filter((a) => a === 'checkout').length).toBe(3);
    expect(list!.sql).toContain(`ORDER BY CASE json_extract(distilled, '$.severity') WHEN 'critical' THEN 4 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 WHEN 'low' THEN 1 ELSE 0 END DESC, submissions.created_at DESC, submissions.id DESC LIMIT ? OFFSET ?`);
  });
});

describe('GET /api/insights', () => {
  it('returns trend series, top urls, console issues, and undistilled rate', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const rows = [
      { date: yesterday, count: 3 },
      { date: today, count: 5 }
    ];
    const { env, calls } = makeEnv({}, { 'GROUP BY date': rows });
    const res = await dashboardRoutes(auth as never).request('/insights', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      trend: { days: number; series: Array<{ date: string; count: number }> };
      urls: Array<{ url: string; count: number }>;
      consoleIssues: number;
      undistilled: number;
      total: number;
    };
    expect(Array.isArray(body.urls)).toBe(true);
    expect(typeof body.consoleIssues).toBe('number');
    expect(typeof body.undistilled).toBe('number');
    expect(typeof body.total).toBe('number');
    expect(body.trend.days).toBe(30);
    expect(body.trend.series.length).toBe(30);
    expect(body.trend.series[body.trend.series.length - 1]).toEqual({ date: today, count: 5 });

    const ownerScoped = calls.filter((c) => c.sql.includes('SELECT') && c.sql.includes('projects.owner_id = ?'));
    // trend + urls + console + undistilled + total + failures tail + category/severity/status breakdowns
    expect(ownerScoped.length).toBe(13);
    const urlQuery = calls.find((c) => c.sql.includes('json_extract(context') && c.sql.includes('$.url'));
    expect(urlQuery!.sql).toContain('LIMIT 8');
    const consoleQuery = calls.find((c) => c.sql.includes('json_each'));
    expect(consoleQuery!.sql).toContain('COUNT(DISTINCT submissions.id)');
  });

  it('GET /insights scopes aggregates to a project when project is given', async () => {
    const { env, calls } = makeEnv();
    const res = await dashboardRoutes(auth as never).request('/insights?days=7&project=p1', {}, env);
    expect(res.status).toBe(200);
    expect(calls.some((c) => c.sql.includes('AND submissions.project = ?'))).toBe(true);
  });

  it('is session-guarded', async () => {
    const { env } = makeEnv();
    const res = await dashboardRoutes(noSession).request('/insights', {}, env);
    expect(res.status).toBe(401);
  });
});

describe('DELETE /api/submissions/:id', () => {
  it('deletes the submission, its r2 objects, and the uploads rows', async () => {
    const { bindings, env, ownerAuth } = await seedOwnerWorkspace();
    await seedSubmissionRow(bindings, 'sub1', { url: 'https://x', screenshotRef: 'shots/p1/s.png', replayRef: 'replays/p1/r.json' });
    await seedSubmissionRow(bindings, 'sub2', { url: 'https://y' });
    await seedUploadObject(bindings, 'shots/p1/s.png', 'shots', 'sub1');
    await seedUploadObject(bindings, 'replays/p1/r.json', 'replays', 'sub1');
    await seedUploadObject(bindings, 'shots/p1/other.png', 'shots', 'sub2');
    const res = await dashboardRoutes(ownerAuth).request('/submissions/sub1', { method: 'DELETE' }, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(await bindings.SCREENSHOTS.head('shots/p1/s.png')).toBeNull();
    expect(await bindings.SCREENSHOTS.head('replays/p1/r.json')).toBeNull();
    expect(await bindings.SCREENSHOTS.head('shots/p1/other.png')).not.toBeNull();
    const uploads = await bindings.DB.prepare('SELECT ref FROM uploads ORDER BY ref').all<{ ref: string }>();
    expect(uploads.results.map((row) => row.ref)).toEqual(['shots/p1/other.png']);
    const submissions = await bindings.DB.prepare('SELECT id FROM submissions ORDER BY id').all<{ id: string }>();
    expect(submissions.results.map((row) => row.id)).toEqual(['sub2']);
    expect(await countRows(bindings, 'SELECT COUNT(*) AS c FROM issue_object_deletions')).toBe(0);
  });

  it('returns 404 for a not-owned submission', async () => {
    const { env } = makeEnv({}, { 'SELECT id, context FROM submissions': null });
    const res = await dashboardRoutes(auth as never).request('/submissions/sub1', { method: 'DELETE' }, env);
    expect(res.status).toBe(404);
  });
});

describe('GET /api/storage', () => {
  it('returns used bytes, object count, and quota', async () => {
    const { env } = makeEnv(
      { RESOURCE_INCLUDED_STORAGE_FREE: '0.09765625' } as unknown as Partial<Env>,
      { 'COALESCE(SUM(size)': { used: 4400000, objects: 12 } }
    );
    const res = await dashboardRoutes(auth as never).request('/storage', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { usedBytes: number; objectCount: number; quotaBytes: number };
    expect(body.usedBytes).toBe(4400000);
    expect(body.objectCount).toBe(12);
    expect(body.quotaBytes).toBe(104857600);
  });

  it('GET /storage scopes to a project when project is given', async () => {
    const { env, calls } = makeEnv();
    const res = await dashboardRoutes(auth as never).request('/storage?project=p1', {}, env);
    expect(res.status).toBe(200);
    expect(calls.some((c) => c.sql.includes('WHERE project = ?'))).toBe(true);
  });

  it('is session-guarded', async () => {
    const { env } = makeEnv();
    const res = await dashboardRoutes(noSession).request('/storage', {}, env);
    expect(res.status).toBe(401);
  });
});

describe('GET /api/insights failures tail', () => {
  it('returns the last failed distillations with project and error', async () => {
    const rows = [
      { id: 's1', project: 'P', error: 'LLM 400', created_at: '2026-08-02T00:00:00Z' },
      { id: 's2', project: 'P', error: null, created_at: '2026-08-01T00:00:00Z' }
    ];
    const { env, calls } = makeEnv({}, { "distill_state = 'failed'": rows });
    const res = await dashboardRoutes(auth as never).request('/insights', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { failures: Array<{ id: string; project: string; error: string | null; created_at: string }> };
    expect(body.failures).toEqual([
      { id: 's1', project: 'P', error: 'LLM 400', created_at: '2026-08-02T00:00:00Z' },
      { id: 's2', project: 'P', error: null, created_at: '2026-08-01T00:00:00Z' }
    ]);
    const q = calls.find((c) => c.sql.includes("distill_state = 'failed'"));
    expect(q).toBeDefined();
    expect(q!.sql).toContain('LIMIT 10');
  });

  it('scopes failures to a project when project is given', async () => {
    const { env, calls } = makeEnv({}, { "distill_state = 'failed'": [] });
    const res = await dashboardRoutes(auth as never).request('/insights?project=p1', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { failures: unknown[] };
    expect(body.failures).toEqual([]);
    const q = calls.find((c) => c.sql.includes("distill_state = 'failed'"));
    expect(q!.args).toContain('p1');
  });

  it('returns an empty array when nothing has failed', async () => {
    const { env } = makeEnv({}, { "distill_state = 'failed'": [] });
    const res = await dashboardRoutes(auth as never).request('/insights', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { failures: unknown[] };
    expect(body.failures).toEqual([]);
  });
});

describe('GET /api/insights project health + recurring', () => {
  it('returns per-project health cards with last7 and categories', async () => {
    const day = (n: number) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
    const { env } = makeEnv({}, {
      'COUNT(submissions.id) AS total': [
        { id: 'p1', name: 'P1', total: 5, open: 2 }
      ],
      'AS project, substr(submissions.created_at, 1, 10)': [
        { project: 'p1', date: day(6), c: 2 },
        { project: 'p1', date: day(4), c: 3 }
      ],
      'AS category, COUNT(1)': [
        { project: 'p1', category: 'bug', c: 3 },
        { project: 'p1', category: 'idea', c: 2 }
      ]
    });
    const res = await dashboardRoutes(auth as never).request('/insights', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { projects: Array<{ id: string; name: string; total: number; open: number; last7: Array<{ date: string; count: number }>; categories: Record<string, number> }> };
    expect(body.projects).toHaveLength(1);
    expect(body.projects[0]).toMatchObject({ id: 'p1', name: 'P1', total: 5, open: 2, categories: { bug: 3, idea: 2 } });
    expect(body.projects[0].last7).toHaveLength(7);
    expect(body.projects[0].last7.find((d) => d.date === day(6))?.count).toBe(2);
    expect(body.projects[0].last7.find((d) => d.date === day(4))?.count).toBe(3);
  });

  it('returns empty arrays when no projects or recurring issues exist', async () => {
    const { env } = makeEnv();
    const res = await dashboardRoutes(auth as never).request('/insights', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { projects: unknown[]; recurring: unknown[] };
    expect(body.projects).toEqual([]);
    expect(body.recurring).toEqual([]);
  });
});

describe('GET /api/submissions list console_issue flag', () => {
  it('maps the console_issue column into items', async () => {
    const rows = [
      { id: 's1', project: 'p1', created_at: '2026-08-01T00:00:00Z', status: 'new', distill_state: 'done', category: 'bug', severity: 'high', title: 't1', raised_ref: null, console_issue: 1 },
      { id: 's2', project: 'p1', created_at: '2026-08-02T00:00:00Z', status: 'new', distill_state: 'done', category: 'bug', severity: 'low', title: 't2', raised_ref: null, console_issue: 0 }
    ];
    const { env, calls } = makeEnv({}, { 'SELECT submissions.id': rows });
    const res = await dashboardRoutes(auth as never).request('/submissions', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: Array<{ console_issue: boolean }> };
    expect(body.items[0].console_issue).toBe(true);
    expect(body.items[1].console_issue).toBe(false);
    const list = calls.find((c) => c.sql.includes('SELECT submissions.id') && c.sql.includes('LIMIT'));
    expect(list!.sql).toContain('console_issue');
  });
});

describe('management keys API (dashboard surface)', () => {
  it('rejects anonymous requests with 401', async () => {
    const db = await createTestD1();
    const env = {
      DB: db,
      AUTH_SECRET: 'test-secret-0123456789abcdefghijklmnop',
      APP_BASE_URL: 'http://localhost:8787',
      MINT_LIMITER: { limit: async () => ({ success: true }) },
      BOOTSTRAP_LIMITER: { limit: async () => ({ success: true }) }
    } as unknown as Env;
    const res = await createApp().request('/api/management/keys', {}, env);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'unauthorized' });
  });

  it('lists, mints (plaintext once), and revokes keys end to end for a signed-in session', async () => {
    const db = await createTestD1();
    await seedUser(db, 'mgmt@x.test', 'password123', 'Mgmt');
    const env = {
      DB: db,
      AUTH_SECRET: 'test-secret-0123456789abcdefghijklmnop',
      APP_BASE_URL: 'http://localhost:8787',
      SCREENSHOTS: {} as Env['SCREENSHOTS'],
      RATE_LIMITER: { limit: async () => ({ success: true }) },
      MINT_LIMITER: { limit: async () => ({ success: true }) },
      BOOTSTRAP_LIMITER: { limit: async () => ({ success: true }) }
    } as unknown as Env;
    const app = createApp();
    const signIn = await app.request('/api/auth/sign-in/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'mgmt@x.test', password: 'password123' })
    }, env);
    expect(signIn.status).toBe(200);
    const cookie = signIn.headers.get('set-cookie')!.split(';')[0];

    const list = await app.request('/api/management/keys', { headers: { cookie } }, env);
    expect(list.status).toBe(200);
    expect(await list.json()).toEqual({ items: [] });

    const mint = await app.request('/api/management/keys', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ name: 'ci' })
    }, env);
    expect(mint.status).toBe(201);
    const minted = (await mint.json()) as { id: string; key: string; prefix: string };
    expect(minted.key).toMatch(/^sk_[0-9a-f]{48}$/);

    const list2 = await app.request('/api/management/keys', { headers: { cookie } }, env);
    expect(list2.status).toBe(200);
    const body2 = (await list2.json()) as { items: Array<{ id: string; prefix: string; revokedAt: string | null }> };
    expect(body2.items).toHaveLength(1);
    expect(body2.items[0].id).toBe(minted.id);
    expect(body2.items[0].prefix).toBe(minted.prefix);
    expect(JSON.stringify(body2)).not.toContain(minted.key);

    const del = await app.request(`/api/management/keys/${minted.id}`, { method: 'DELETE', headers: { cookie } }, env);
    expect(del.status).toBe(200);

    const list3 = await app.request('/api/management/keys', { headers: { cookie } }, env);
    const body3 = (await list3.json()) as { items: Array<{ revokedAt: string | null }> };
    expect(body3.items[0].revokedAt).not.toBeNull();
  });
});

describe('POST /api/management/bootstrap (dashboard surface)', () => {
  it('rejects anonymous requests with 401', async () => {
    const db = await createTestD1();
    const env = {
      DB: db,
      AUTH_SECRET: 'test-secret-0123456789abcdefghijklmnop',
      APP_BASE_URL: 'http://localhost:8787',
      MINT_LIMITER: { limit: async () => ({ success: true }) }
    } as unknown as Env;
    const res = await createApp().request('/api/management/bootstrap', { method: 'POST' }, env);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'unauthorized' });
  });

  it('mints an st_ token for a signed-in session, storing only the hash and the intent', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'boot@x.test', 'password123', 'Boot');
    const env = {
      DB: db,
      AUTH_SECRET: 'test-secret-0123456789abcdefghijklmnop',
      APP_BASE_URL: 'http://localhost:8787',
      MINT_LIMITER: { limit: async () => ({ success: true }) }
    } as unknown as Env;
    const app = createApp();
    const signIn = await app.request('/api/auth/sign-in/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'boot@x.test', password: 'password123' })
    }, env);
    expect(signIn.status).toBe(200);
    const cookie = signIn.headers.get('set-cookie')!.split(';')[0];

    const mint = await app.request('/api/management/bootstrap', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ intent: 'Add origin https://app.example.com' })
    }, env);
    expect(mint.status).toBe(201);
    const minted = (await mint.json()) as { token: string; expiresAt: string };
    expect(minted.token).toMatch(/^st_[0-9a-f]{48}$/);
    expect(Number.isNaN(Date.parse(minted.expiresAt))).toBe(false);

    const row = (await db.prepare(
      'SELECT owner_id, token_hash, intent_json, used_at FROM bootstrap_tokens WHERE id = (SELECT id FROM bootstrap_tokens WHERE owner_id = ? LIMIT 1)'
    )
      .bind(ownerId)
      .first()) as { owner_id: string; token_hash: string; intent_json: string | null; used_at: string | null };
    expect(row.owner_id).toBe(ownerId);
    expect(row.token_hash).toBe(await hashKey(minted.token));
    expect(row.intent_json).toBe(JSON.stringify('Add origin https://app.example.com'));
    expect(row.used_at).toBeNull();
    expect(JSON.stringify(minted)).not.toContain(row.token_hash);
  });

  it('coerces a blank or non-string intent to null', async () => {
    const db = await createTestD1();
    await seedUser(db, 'boot2@x.test', 'password123', 'Boot2');
    const env = {
      DB: db,
      AUTH_SECRET: 'test-secret-0123456789abcdefghijklmnop',
      APP_BASE_URL: 'http://localhost:8787',
      MINT_LIMITER: { limit: async () => ({ success: true }) }
    } as unknown as Env;
    const app = createApp();
    const signIn = await app.request('/api/auth/sign-in/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'boot2@x.test', password: 'password123' })
    }, env);
    const cookie = signIn.headers.get('set-cookie')!.split(';')[0];
    const mint = await app.request('/api/management/bootstrap', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ intent: '   ' })
    }, env);
    expect(mint.status).toBe(201);
    const rows = (await db.prepare('SELECT intent_json FROM bootstrap_tokens').bind().all()) as { results: Array<{ intent_json: string | null }> };
    expect(rows.results[0].intent_json).toBeNull();
  });
});
