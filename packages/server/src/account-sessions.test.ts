import { describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import type { D1Database } from '@cloudflare/workers-types';
import { createApp } from './index';
import type { AppContext } from './index';
import { SANDBOX_BILLING_ENV, createTestD1, seedUser } from './test-members';
import { listUserSessions } from './account-sessions';
import type { Env } from './types';

const BASE = 'http://localhost:8787';

function sessionEnv(db: D1Database): Env {
  return { DB: db, AUTH_SECRET: 'sessions-test-secret-0123456789abcdefghijklmnop', APP_BASE_URL: BASE, ...SANDBOX_BILLING_ENV } as unknown as Env;
}

interface Login {
  app: Hono<AppContext>;
  cookie: string;
  userId: string;
}

async function signIn(db: D1Database, email: string, options: { userAgent?: string; ip?: string; userId?: string } = {}): Promise<Login> {
  const userId = options.userId ?? await seedUser(db, email, 'password123', 'Sessions');
  const app = createApp();
  const response = await app.request('/api/auth/sign-in/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(options.userAgent ? { 'user-agent': options.userAgent } : {}), ...(options.ip ? { 'cf-connecting-ip': options.ip } : {}) },
    body: JSON.stringify({ email, password: 'password123' })
  }, sessionEnv(db));
  expect(response.status).toBe(200);
  return { app, cookie: response.headers.get('set-cookie')!.split(';')[0], userId };
}

function request(login: Login, db: D1Database, path: string, method = 'GET'): Promise<Response> | Response {
  return login.app.request(path, { method, headers: { cookie: login.cookie } }, sessionEnv(db));
}

interface SessionItem {
  id: string;
  current: boolean;
  userAgent: string | null;
  createdAt: string;
  lastRefreshedAt: string;
  lastSeenAt: string | null;
}

async function listed(login: Login, db: D1Database): Promise<SessionItem[]> {
  const response = await request(login, db, '/api/account/sessions');
  expect(response.status).toBe(200);
  return ((await response.json()) as { items: SessionItem[] }).items;
}

async function sessionRows(db: D1Database, userId: string): Promise<Array<{ id: string; token: string; ipAddress: string | null }>> {
  return (await db.prepare('SELECT id, token, ipAddress FROM session WHERE userId = ? ORDER BY createdAt, id').bind(userId).all<{ id: string; token: string; ipAddress: string | null }>()).results;
}

describe('GET /api/account/sessions', () => {
  it('lists the signed-in user’s sessions with one marked current and never a token or address', async () => {
    const db = await createTestD1();
    const first = await signIn(db, 'sessions@x.test', { userAgent: 'Firefox on Linux', ip: '203.0.113.7' });
    const second = await signIn(db, 'sessions@x.test', { userAgent: 'Chrome on Android', ip: '203.0.113.8', userId: first.userId });
    const rows = await sessionRows(db, first.userId);
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.ipAddress !== null)).toBe(true);

    const response = await request(first, db, '/api/account/sessions');
    expect(response.status).toBe(200);
    const text = await response.text();
    const items = (JSON.parse(text) as { items: SessionItem[] }).items;
    expect(items).toHaveLength(2);
    expect(items.filter((item) => item.current)).toHaveLength(1);
    expect(items.find((item) => item.current)?.userAgent).toBe('Firefox on Linux');
    expect(items.find((item) => !item.current)?.userAgent).toBe('Chrome on Android');
    for (const item of items) {
      expect(Object.keys(item).sort()).toEqual(['createdAt', 'current', 'id', 'lastRefreshedAt', 'lastSeenAt', 'userAgent']);
      expect(rows.map((row) => row.id)).toContain(item.id);
    }
    expect(text).not.toMatch(/token|ipAddress/i);
    for (const row of rows) {
      expect(text).not.toContain(row.token);
      expect(text).not.toContain(row.ipAddress!);
    }
    expect((await listed(second, db)).find((item) => item.current)?.userAgent).toBe('Chrome on Android');
  });

  it('puts the most recently refreshed session first and reports updatedAt as lastRefreshedAt', async () => {
    const db = await createTestD1();
    const first = await signIn(db, 'order@x.test');
    await signIn(db, 'order@x.test', { userId: first.userId });
    const [older, newer] = await sessionRows(db, first.userId);
    const stamp = (id: string, createdAt: string, updatedAt: string) => db.prepare('UPDATE session SET createdAt = ?, updatedAt = ? WHERE id = ?').bind(createdAt, updatedAt, id).run();
    await stamp(older.id, '2026-10-01T10:00:00.000Z', '2026-10-05T10:00:00.000Z');
    await stamp(newer.id, '2026-10-02T10:00:00.000Z', '2026-10-03T10:00:00.000Z');
    const items = await listed(first, db);
    expect(items.map((item) => item.id)).toEqual([older.id, newer.id]);
    expect(items[0]).toMatchObject({ createdAt: '2026-10-01T10:00:00.000Z', lastRefreshedAt: '2026-10-05T10:00:00.000Z' });
  });

  it('leaves out expired sessions and other users’ sessions', async () => {
    const db = await createTestD1();
    const mine = await signIn(db, 'mine@x.test');
    await signIn(db, 'mine@x.test', { userId: mine.userId });
    const other = await signIn(db, 'other@x.test');
    const expiredId = (await listed(mine, db)).find((item) => !item.current)!.id;
    await db.prepare('UPDATE session SET expiresAt = ? WHERE id = ?').bind('2020-01-01T00:00:00.000Z', expiredId).run();
    const items = await listed(mine, db);
    expect(items.map((item) => item.id)).not.toContain(expiredId);
    expect(items).toHaveLength(1);
    expect(items[0].current).toBe(true);
    const otherItems = await listed(other, db);
    expect(otherItems).toHaveLength(1);
    expect(otherItems[0].current).toBe(true);
    expect(items.map((item) => item.id)).not.toContain(otherItems[0].id);
  });

  it('shows a workspace member only their own sessions', async () => {
    const db = await createTestD1();
    const owner = await signIn(db, 'ws-owner@x.test');
    const member = await signIn(db, 'ws-member@x.test');
    await db.prepare("INSERT INTO workspace_members (id, owner_id, user_id, email, role, status, invited_at, accepted_at) VALUES ('wm', ?, ?, 'ws-member@x.test', 'member', 'active', ?, ?)").bind(owner.userId, member.userId, new Date().toISOString(), new Date().toISOString()).run();
    const items = await listed(member, db);
    expect(items).toHaveLength(1);
    expect(items[0].current).toBe(true);
    const ownerIds = (await sessionRows(db, owner.userId)).map((row) => row.id);
    expect(ownerIds).not.toContain(items[0].id);
  });

  it('requires a signed-in session', async () => {
    const db = await createTestD1();
    const response = await createApp().request('/api/account/sessions', {}, sessionEnv(db));
    expect(response.status).toBe(401);
  });

  it('lists straight from the database with a current marker', async () => {
    const db = await createTestD1();
    const login = await signIn(db, 'direct@x.test');
    const [row] = await sessionRows(db, login.userId);
    const items = await listUserSessions(db, login.userId, row.id);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id: row.id, current: true });
    expect((await listUserSessions(db, login.userId, 'someone-else'))[0].current).toBe(false);
  });
});

describe('DELETE /api/account/sessions/:id', () => {
  it('revokes another session of the caller, which then loses access, while the caller keeps theirs', async () => {
    const db = await createTestD1();
    const here = await signIn(db, 'revoke@x.test');
    const there = await signIn(db, 'revoke@x.test', { userId: here.userId });
    expect((await request(there, db, '/api/usage')).status).toBe(200);
    const target = (await listed(here, db)).find((item) => !item.current)!;
    const response = await request(here, db, `/api/account/sessions/${target.id}`, 'DELETE');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect((await request(there, db, '/api/usage')).status).toBe(401);
    expect((await request(here, db, '/api/usage')).status).toBe(200);
    expect(await listed(here, db)).toHaveLength(1);
    expect(await sessionRows(db, here.userId)).toHaveLength(1);
  });

  it('refuses to end the current session and keeps it', async () => {
    const db = await createTestD1();
    const here = await signIn(db, 'current@x.test');
    const current = (await listed(here, db))[0];
    const response = await request(here, db, `/api/account/sessions/${current.id}`, 'DELETE');
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'Use log out to end this session.' });
    expect((await request(here, db, '/api/usage')).status).toBe(200);
  });

  it('answers 404 alike for another user’s session and for an unknown id, and leaves the other session valid', async () => {
    const db = await createTestD1();
    const mine = await signIn(db, 'caller@x.test');
    const theirs = await signIn(db, 'victim@x.test');
    const theirId = (await sessionRows(db, theirs.userId))[0].id;
    const foreign = await request(mine, db, `/api/account/sessions/${theirId}`, 'DELETE');
    const unknown = await request(mine, db, '/api/account/sessions/does-not-exist', 'DELETE');
    expect(foreign.status).toBe(404);
    expect(unknown.status).toBe(404);
    expect(await foreign.json()).toEqual(await unknown.json());
    expect((await request(theirs, db, '/api/usage')).status).toBe(200);
    expect(await sessionRows(db, theirs.userId)).toHaveLength(1);
  });

  it('answers 404 for an expired session of the caller', async () => {
    const db = await createTestD1();
    const here = await signIn(db, 'stale@x.test');
    await signIn(db, 'stale@x.test', { userId: here.userId });
    const target = (await listed(here, db)).find((item) => !item.current)!;
    await db.prepare('UPDATE session SET expiresAt = ? WHERE id = ?').bind('2020-01-01T00:00:00.000Z', target.id).run();
    expect((await request(here, db, `/api/account/sessions/${target.id}`, 'DELETE')).status).toBe(404);
  });

  it('requires a signed-in session', async () => {
    const db = await createTestD1();
    const response = await createApp().request('/api/account/sessions/anything', { method: 'DELETE' }, sessionEnv(db));
    expect(response.status).toBe(401);
  });
});
