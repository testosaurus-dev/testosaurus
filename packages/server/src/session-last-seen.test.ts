import { describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createTestD1 } from './test-members';
import { getJson, send, signIn } from './data-lane-kit';
import type { Login } from './data-lane-kit';
import { recordSessionSeen } from './session-last-seen';
import { listUserSessions } from './account-sessions';

const MINUTE = 60_000;

async function lastSeen(db: D1Database, userId: string): Promise<Array<{ id: string; lastSeenAt: string | null }>> {
  return (await db.prepare('SELECT id, lastSeenAt FROM session WHERE userId = ? ORDER BY createdAt, id').bind(userId).all<{ id: string; lastSeenAt: string | null }>()).results;
}

function failingWrites(db: D1Database): D1Database {
  return new Proxy(db, {
    get(target, property) {
      if (property === 'prepare') {
        return (sql: string) => {
          if (sql.startsWith('UPDATE session SET lastSeenAt')) throw new Error('d1 down');
          return target.prepare(sql);
        };
      }
      const value = Reflect.get(target, property);
      return typeof value === 'function' ? value.bind(target) : value;
    }
  });
}

describe('recordSessionSeen', () => {
  it('writes when null, skips inside 15 minutes and writes again after', async () => {
    const db = await createTestD1();
    const login = await signIn(db, 'seen-direct@x.test');
    const [{ id }] = await lastSeen(db, login.userId);
    const t0 = new Date('2026-10-20T10:00:00.000Z');
    await recordSessionSeen(db, id, t0);
    expect((await lastSeen(db, login.userId))[0].lastSeenAt).toBe(t0.toISOString());
    await recordSessionSeen(db, id, new Date(t0.getTime() + 14 * MINUTE));
    expect((await lastSeen(db, login.userId))[0].lastSeenAt).toBe(t0.toISOString());
    const later = new Date(t0.getTime() + 16 * MINUTE);
    await recordSessionSeen(db, id, later);
    expect((await lastSeen(db, login.userId))[0].lastSeenAt).toBe(later.toISOString());
  });

  it('stores the same text format Better Auth uses for its other date columns', async () => {
    const db = await createTestD1();
    const login = await signIn(db, 'seen-format@x.test');
    const [{ id }] = await lastSeen(db, login.userId);
    await recordSessionSeen(db, id);
    const row = await db.prepare('SELECT createdAt, lastSeenAt, typeof(lastSeenAt) AS kind FROM session WHERE id = ?').bind(id).first<{ createdAt: string; lastSeenAt: string; kind: string }>();
    expect(row?.kind).toBe('text');
    expect(row?.lastSeenAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(row?.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it('leaves another session untouched', async () => {
    const db = await createTestD1();
    const first = await signIn(db, 'seen-two@x.test');
    await signIn(db, 'seen-two@x.test', {}, first.userId);
    const [one, two] = await lastSeen(db, first.userId);
    await recordSessionSeen(db, one.id);
    const after = await lastSeen(db, first.userId);
    expect(after.find((row) => row.id === one.id)?.lastSeenAt).not.toBeNull();
    expect(after.find((row) => row.id === two.id)?.lastSeenAt).toBeNull();
  });
});

describe('sessionGuard', () => {
  async function twoSessions(email: string): Promise<{ db: D1Database; one: Login; two: Login }> {
    const db = await createTestD1();
    const one = await signIn(db, email);
    const two = await signIn(db, email, {}, one.userId);
    return { db, one, two };
  }

  it('records the first guarded request and does not move the value on the next ones', async () => {
    const { db, one, two } = await twoSessions('seen-guard@x.test');
    expect((await lastSeen(db, one.userId)).every((row) => row.lastSeenAt === null)).toBe(true);
    expect((await send(one, '/api/usage')).status).toBe(200);
    const [first, second] = await lastSeen(db, one.userId);
    expect(Number.isNaN(Date.parse(first.lastSeenAt!))).toBe(false);
    expect(second.lastSeenAt).toBeNull();
    expect((await send(one, '/api/usage')).status).toBe(200);
    expect((await send(one, '/api/projects')).status).toBe(200);
    expect((await lastSeen(db, one.userId))[0].lastSeenAt).toBe(first.lastSeenAt);
    expect((await send(two, '/api/usage')).status).toBe(200);
    const both = await lastSeen(db, one.userId);
    expect(both[0].lastSeenAt).toBe(first.lastSeenAt);
    expect(both[1].lastSeenAt).not.toBeNull();
  });

  it('writes again once the stored value is older than 15 minutes', async () => {
    const { db, one } = await twoSessions('seen-stale@x.test');
    await send(one, '/api/usage');
    const [{ id }] = await lastSeen(db, one.userId);
    await db.prepare('UPDATE session SET lastSeenAt = ? WHERE id = ?').bind(new Date(Date.now() - 16 * MINUTE).toISOString(), id).run();
    await send(one, '/api/usage');
    const renewed = (await lastSeen(db, one.userId))[0].lastSeenAt!;
    expect(Date.parse(renewed)).toBeGreaterThan(Date.now() - MINUTE);
  });

  it('does not record anything for an unauthorized request', async () => {
    const { db, one } = await twoSessions('seen-anon@x.test');
    const response = await one.app.request('/api/usage', {}, one.env);
    expect(response.status).toBe(401);
    expect((await lastSeen(db, one.userId)).every((row) => row.lastSeenAt === null)).toBe(true);
  });

  it('answers the request when the write fails', async () => {
    const { db, one } = await twoSessions('seen-fail@x.test');
    const broken: Login = { ...one, env: { ...one.env, DB: failingWrites(db) } };
    const response = await send(broken, '/api/usage');
    expect(response.status).toBe(200);
    expect((await lastSeen(db, one.userId)).every((row) => row.lastSeenAt === null)).toBe(true);
  });

  it('hands the write to waitUntil when the runtime offers it', async () => {
    const { db, one } = await twoSessions('seen-wait@x.test');
    const pending: Array<Promise<unknown>> = [];
    const context = { waitUntil: (promise: Promise<unknown>) => { pending.push(promise); }, passThroughOnException: () => undefined } as unknown as ExecutionContext;
    const response = await one.app.request('/api/usage', { headers: { cookie: one.cookie } }, one.env, context);
    expect(response.status).toBe(200);
    expect(pending).toHaveLength(1);
    await Promise.all(pending);
    expect((await lastSeen(db, one.userId))[0].lastSeenAt).not.toBeNull();
  });
});

describe('GET /api/account/sessions lastSeenAt', () => {
  it('lists lastSeenAt: set for the session that made the request, null for one never used', async () => {
    const db = await createTestD1();
    const login = await signIn(db, 'seen-list@x.test');
    await signIn(db, 'seen-list@x.test', {}, login.userId);
    const { body } = await getJson<{ items: Array<{ current: boolean; lastSeenAt: string | null }> }>(login, '/api/account/sessions');
    expect(Number.isNaN(Date.parse(body.items.find((item) => item.current)!.lastSeenAt!))).toBe(false);
    expect(body.items.find((item) => !item.current)!.lastSeenAt).toBeNull();
  });

  it('orders by the last seen time, falling back to the refresh time', async () => {
    const db = await createTestD1();
    const first = await signIn(db, 'seen-order@x.test');
    await signIn(db, 'seen-order@x.test', {}, first.userId);
    await signIn(db, 'seen-order@x.test', {}, first.userId);
    const [a, b, c] = await lastSeen(db, first.userId);
    const stamp = (id: string, updatedAt: string, seen: string | null) => db.prepare('UPDATE session SET updatedAt = ?, lastSeenAt = ? WHERE id = ?').bind(updatedAt, seen, id).run();
    await stamp(a.id, '2026-10-05T10:00:00.000Z', null);
    await stamp(b.id, '2026-10-03T10:00:00.000Z', '2026-10-09T10:00:00.000Z');
    await stamp(c.id, '2026-10-07T10:00:00.000Z', '2026-10-01T10:00:00.000Z');
    const items = await listUserSessions(db, first.userId, a.id);
    expect(items.map((item) => item.id)).toEqual([b.id, a.id, c.id]);
    expect(items.map((item) => item.lastSeenAt)).toEqual(['2026-10-09T10:00:00.000Z', null, '2026-10-01T10:00:00.000Z']);
    expect(items.map((item) => item.lastRefreshedAt)).toEqual(['2026-10-03T10:00:00.000Z', '2026-10-05T10:00:00.000Z', '2026-10-07T10:00:00.000Z']);
  });

  it('still never returns the token or the address', async () => {
    const db = await createTestD1();
    const login = await signIn(db, 'seen-secret@x.test');
    await send(login, '/api/usage');
    const text = await (await send(login, '/api/account/sessions')).text();
    expect(text).not.toMatch(/token|ipAddress/i);
  });
});
