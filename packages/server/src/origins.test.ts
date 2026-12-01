import { describe, expect, it, vi } from 'vitest';
import { originsRouter } from './origins';
import { createApp } from './index';
import { addOrigin, listOrigins } from './db/origins';
import { createTestD1, seedUser } from './test-members';
import type { Env } from './types';
import { stepUpThroughRoute, TEST_OPERATOR_TOTP_SECRET } from './operator-test-kit';

const session = { user: { id: 'u1', email: 'a@x.test' }, session: { id: 's1', expiresAt: new Date() } };
const auth = { api: { getSession: vi.fn().mockResolvedValue(session) } } as never;
const noSession = { api: { getSession: vi.fn().mockResolvedValue(null) } } as never;

const OPERATOR: Partial<Env> = { OPERATOR_USER_IDS: 'u1', OPERATOR_TOTP_SECRET: TEST_OPERATOR_TOTP_SECRET };

function makeEnv(overrides: Partial<Env> = {}, rows: Array<Record<string, unknown>> = [], emailVerified = 1, steppedUp = true) {
  const calls: Array<{ sql: string; args: unknown[] }> = [];
  const db = {
    prepare(sql: string) {
      return {
        bind(...args: unknown[]) {
          return {
            async run() {
              calls.push({ sql, args });
              return { meta: { changes: 1 } };
            },
            async first() {
              calls.push({ sql, args });
              if (sql.includes('FROM operator_step_ups')) return steppedUp ? { found: 1 } : null;
              return sql.includes('FROM user') ? { emailVerified } : null;
            },
            async all() {
              calls.push({ sql, args });
              return { results: rows };
            }
          };
        }
      };
    }
  };
  return { env: { DB: db, ...overrides, calls } as unknown as Env & { calls: Array<{ sql: string; args: unknown[] }> }, calls };
}

describe('GET /api/origins', () => {
  it('lists the allowed origins from the DB', async () => {
    const { env } = makeEnv(OPERATOR, [{ origin: 'https://a.com' }, { origin: 'https://b.com' }]);
    const res = await originsRouter(auth as never).request('/origins', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: string[] };
    expect(body.items).toEqual(['https://a.com', 'https://b.com']);
  });

  it('is session-guarded', async () => {
    const { env } = makeEnv();
    const res = await originsRouter(noSession).request('/origins', {}, env);
    expect(res.status).toBe(401);
  });
});

describe('POST /api/origins', () => {
  it('adds an allowed origin and returns ok', async () => {
    const { env, calls } = makeEnv(OPERATOR);
    const res = await originsRouter(auth as never).request(
      '/origins',
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ origin: 'https://a.com' }) },
      env
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    const ins = calls.find((c) => c.sql.includes('INSERT') && c.sql.includes('allowed_origins'));
    expect(ins).toBeDefined();
    expect(ins!.args[0]).toBe('https://a.com');
  });

  it('returns 400 for a malformed origin', async () => {
    const { env, calls } = makeEnv(OPERATOR);
    const res = await originsRouter(auth as never).request(
      '/origins',
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ origin: 'not-a-url' }) },
      env
    );
    expect(res.status).toBe(400);
    expect(calls.some((c) => c.sql.includes('INSERT') && c.sql.includes('allowed_origins'))).toBe(false);
  });

  it('stores the normalized origin without a path or trailing slash', async () => {
    const { env, calls } = makeEnv(OPERATOR);
    const res = await originsRouter(auth as never).request(
      '/origins',
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ origin: 'https://app.example.com/' }) },
      env
    );
    expect(res.status).toBe(200);
    const ins = calls.find((c) => c.sql.includes('INSERT') && c.sql.includes('allowed_origins'));
    expect(ins).toBeDefined();
    expect(ins!.args[0]).toBe('https://app.example.com');
  });

  it('returns 400 for a non-http origin', async () => {
    const { env } = makeEnv(OPERATOR);
    const res = await originsRouter(auth as never).request(
      '/origins',
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ origin: 'ftp://x.com' }) },
      env
    );
    expect(res.status).toBe(400);
  });

  it('is session-guarded', async () => {
    const { env } = makeEnv();
    const res = await originsRouter(noSession).request(
      '/origins',
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ origin: 'https://a.com' }) },
      env
    );
    expect(res.status).toBe(401);
  });
});

describe('DELETE /api/origins/:origin', () => {
  it('removes an allowed origin and returns ok', async () => {
    const { env, calls } = makeEnv(OPERATOR);
    const res = await originsRouter(auth as never).request(`/origins/${encodeURIComponent('https://a.com')}`, { method: 'DELETE' }, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    const del = calls.find((c) => c.sql.includes('DELETE FROM allowed_origins'));
    expect(del).toBeDefined();
    expect(del!.args[0]).toBe('https://a.com');
  });

  it('is session-guarded', async () => {
    const { env } = makeEnv();
    const res = await originsRouter(noSession).request(`/origins/${encodeURIComponent('https://a.com')}`, { method: 'DELETE' }, env);
    expect(res.status).toBe(401);
  });
});

describe('account origins are operator-only', () => {
  const requests: Array<[string, RequestInit]> = [
    ['/origins', {}],
    ['/origins', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ origin: 'https://evil.example' }) }],
    [`/origins/${encodeURIComponent('https://a.com')}`, { method: 'DELETE' }]
  ];

  it('answers 403 with no-store to a non-operator session and runs no allowed_origins SQL', async () => {
    for (const operatorIds of [undefined, 'someone-else']) {
      for (const [path, init] of requests) {
        const { env, calls } = makeEnv({ OPERATOR_USER_IDS: operatorIds }, [{ origin: 'https://a.com' }]);
        const res = await originsRouter(auth as never).request(path, init, env);
        expect(res.status).toBe(403);
        expect(res.headers.get('cache-control')).toBe('no-store');
        expect(await res.json()).toEqual({ error: 'Platform operator access required' });
        expect(calls.filter((c) => c.sql.includes('allowed_origins'))).toEqual([]);
      }
    }
  });

  it('answers 403 to a listed operator whose email is not verified', async () => {
    for (const [path, init] of requests) {
      const { env, calls } = makeEnv(OPERATOR, [{ origin: 'https://a.com' }], 0);
      const res = await originsRouter(auth as never).request(path, init, env);
      expect(res.status).toBe(403);
      expect(calls.filter((c) => c.sql.includes('allowed_origins'))).toEqual([]);
    }
  });

  it('answers 403 to an operator who has not entered an authenticator code and runs no allowed_origins SQL', async () => {
    for (const [path, init] of requests) {
      const { env, calls } = makeEnv(OPERATOR, [{ origin: 'https://a.com' }], 1, false);
      const res = await originsRouter(auth as never).request(path, init, env);
      expect(res.status).toBe(403);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(await res.json()).toEqual({ error: 'Enter your authenticator code to use operator tools', code: 'operator_step_up_required' });
      expect(calls.filter((c) => c.sql.includes('allowed_origins'))).toEqual([]);
    }
  });

  it('answers 403 to an operator when the server has no operator secret', async () => {
    for (const [path, init] of requests) {
      const { env, calls } = makeEnv({ OPERATOR_USER_IDS: 'u1' }, [{ origin: 'https://a.com' }]);
      const res = await originsRouter(auth as never).request(path, init, env);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: 'Operator codes are not set up on this server', code: 'operator_step_up_unavailable' });
      expect(calls.filter((c) => c.sql.includes('allowed_origins'))).toEqual([]);
    }
  });
});

describe('/api/origins in the app', () => {
  async function signedIn(operator: 'none' | 'self') {
    const db = await createTestD1();
    const userId = await seedUser(db, 'tenant@x.test', 'password123', 'Tenant');
    await db.prepare('UPDATE user SET emailVerified = 1 WHERE id = ?').bind(userId).run();
    await addOrigin(db, 'https://other-tenant.example');
    const env = {
      DB: db,
      AUTH_SECRET: 'test-secret-0123456789abcdefghijklmnop',
      APP_BASE_URL: 'http://localhost:8787',
      OPERATOR_USER_IDS: operator === 'self' ? userId : 'someone-else',
      OPERATOR_TOTP_SECRET: TEST_OPERATOR_TOTP_SECRET,
      SCREENSHOTS: {} as Env['SCREENSHOTS'],
      RATE_LIMITER: { limit: async () => ({ success: true }) }
    } as unknown as Env;
    const app = createApp();
    const signIn = await app.request('/api/auth/sign-in/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'tenant@x.test', password: 'password123' })
    }, env);
    expect(signIn.status).toBe(200);
    const cookie = signIn.headers.get('set-cookie')!.split(';')[0];
    if (operator === 'self') expect((await stepUpThroughRoute(app, env, cookie)).status).toBe(200);
    return { app, db, env, cookie };
  }

  it('refuses a signed-in tenant who is not a platform operator and leaves the table untouched', async () => {
    const { app, db, env, cookie } = await signedIn('none');
    const list = await app.request('/api/origins', { headers: { cookie } }, env);
    expect(list.status).toBe(403);
    expect(await list.text()).not.toContain('other-tenant.example');
    const add = await app.request('/api/origins', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ origin: '*' }) }, env);
    expect(add.status).toBe(403);
    const remove = await app.request(`/api/origins/${encodeURIComponent('https://other-tenant.example')}`, { method: 'DELETE', headers: { cookie } }, env);
    expect(remove.status).toBe(403);
    expect(await listOrigins(db)).toEqual(['https://other-tenant.example']);
  });

  it('lets the verified platform operator manage platform origins', async () => {
    const { app, db, env, cookie } = await signedIn('self');
    const list = await app.request('/api/origins', { headers: { cookie } }, env);
    expect(list.status).toBe(200);
    expect(await list.json()).toEqual({ items: ['https://other-tenant.example'] });
    const add = await app.request('/api/origins', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ origin: 'https://ops.example' }) }, env);
    expect(add.status).toBe(200);
    expect(await listOrigins(db)).toEqual(['https://other-tenant.example', 'https://ops.example']);
  });
});
