import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'smol-toml';
import type { D1Database } from '@cloudflare/workers-types';
import { createApp } from './index';
import { createAuth } from './auth';
import { createTestD1, seedUser } from './test-members';
import { stepUpThroughRoute, testOperatorCode, TEST_OPERATOR_TOTP_SECRET } from './operator-test-kit';
import { OPERATOR_STEP_UP_TTL_MS } from './operator-step-up';
import type { Env } from './types';

const BASE = 'http://localhost:8787';
const SESSION_SECRET = 'operator-step-up-test-secret-0123456789abcdef';
const srcRoot = fileURLToPath(new URL('.', import.meta.url));
const serverRoot = join(srcRoot, '..');

const REQUIRED = { error: 'Enter your authenticator code to use operator tools', code: 'operator_step_up_required' };
const UNAVAILABLE = { error: 'Operator codes are not set up on this server', code: 'operator_step_up_unavailable' };
const INVALID = { error: 'That code is not valid', code: 'operator_step_up_invalid' };

type App = ReturnType<typeof createApp>;

interface Fixture {
  app: App;
  db: D1Database;
  env: Env;
  operatorId: string;
  signIn: (email: string) => Promise<string>;
}

async function fixture(extra: Partial<Env> = {}): Promise<Fixture> {
  const db = await createTestD1();
  const operatorId = await seedUser(db, 'operator@x.test', 'password123', 'Operator');
  await seedUser(db, 'tester@x.test', 'password123', 'Tester');
  const env = { DB: db, AUTH_SECRET: SESSION_SECRET, APP_BASE_URL: BASE, OPERATOR_USER_IDS: operatorId, OPERATOR_TOTP_SECRET: TEST_OPERATOR_TOTP_SECRET, ...extra } as unknown as Env;
  const app = createApp();
  const signIn = async (email: string): Promise<string> => {
    const res = await app.request('/api/auth/sign-in/email', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'password123' }) }, env);
    expect(res.status).toBe(200);
    return res.headers.get('set-cookie')!.split(';')[0];
  };
  return { app, db, env, operatorId, signIn };
}

async function sessionIdFor(db: D1Database, cookie: string): Promise<string> {
  const token = decodeURIComponent(cookie.slice(cookie.indexOf('=') + 1)).split('.')[0];
  const row = await db.prepare('SELECT id FROM session WHERE token = ?').bind(token).first<{ id: string }>();
  if (!row) throw new Error('no session for cookie');
  return row.id;
}

function postCode(app: App, env: Env, cookie: string, code: string): Promise<Response> {
  return Promise.resolve(app.request('/api/operator/step-up', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: BASE, cookie },
    body: JSON.stringify({ code })
  }, env));
}

function wrongCode(code: string): string {
  return `${code.slice(0, 5)}${(Number(code[5]) + 5) % 10}`;
}

async function stepUpRows(db: D1Database): Promise<Array<{ session_id: string; user_id: string; expires_at: string }>> {
  return (await db.prepare('SELECT session_id, user_id, expires_at FROM operator_step_ups').all<{ session_id: string; user_id: string; expires_at: string }>()).results;
}

async function attemptRows(db: D1Database): Promise<number> {
  return (await db.prepare('SELECT COUNT(*) AS n FROM operator_step_up_attempts').first<number>('n')) ?? 0;
}

function getBeta(app: App, env: Env, cookie: string): Promise<Response> {
  return Promise.resolve(app.request('/api/operator/beta', { headers: { cookie } }, env));
}

function operatorPowerRoutes(): Array<{ method: string; path: string }> {
  const seen = new Set<string>();
  const routes: Array<{ method: string; path: string }> = [];
  for (const route of createApp().routes) {
    if (route.method === 'ALL' || !/^\/api\/(operator|ops|origins)(\/|$)/.test(route.path) || route.path === '/api/operator/step-up') continue;
    const key = `${route.method} ${route.path}`;
    if (seen.has(key)) continue;
    seen.add(key);
    routes.push({ method: route.method, path: route.path.replace(/:[^/]+/g, 'x') });
  }
  return routes;
}

function callPower(app: App, env: Env, cookie: string, route: { method: string; path: string }): Promise<Response> {
  const withBody = route.method !== 'GET' && route.method !== 'HEAD';
  return Promise.resolve(app.request(route.path, {
    method: route.method,
    headers: withBody ? { cookie, 'content-type': 'application/json', origin: BASE } : { cookie },
    ...(withBody ? { body: '{}' } : {})
  }, env));
}

async function sourceFiles(dir: string, prefix = ''): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const name = `${prefix}${entry.name}`;
    if (entry.isDirectory()) {
      if (entry.name !== 'dashboard-app') files.push(...(await sourceFiles(join(dir, entry.name), `${name}/`)));
    } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
      files.push(name);
    }
  }
  return files;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('POST /api/operator/step-up', () => {
  it('refuses a non-operator and stores nothing', async () => {
    const { app, db, env, signIn } = await fixture();
    const tester = await signIn('tester@x.test');
    const res = await postCode(app, env, tester, await testOperatorCode());
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'Platform operator access required' });
    expect(await stepUpRows(db)).toHaveLength(0);
    expect(await attemptRows(db)).toBe(0);
  });

  it('steps up the session for 12 hours with the right code', async () => {
    const { app, db, env, operatorId, signIn } = await fixture();
    const cookie = await signIn('operator@x.test');
    const before = Date.now();
    const res = await stepUpThroughRoute(app, env, cookie);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { steppedUp: boolean; expiresAt: string };
    expect(body.steppedUp).toBe(true);
    expect(Math.abs(Date.parse(body.expiresAt) - (before + OPERATOR_STEP_UP_TTL_MS))).toBeLessThan(5_000);
    expect(await stepUpRows(db)).toEqual([{ session_id: await sessionIdFor(db, cookie), user_id: operatorId, expires_at: body.expiresAt }]);
    expect((await getBeta(app, env, cookie)).status).toBe(200);
  });

  it('answers 400 to a wrong code', async () => {
    const { app, db, env, signIn } = await fixture();
    const cookie = await signIn('operator@x.test');
    const res = await postCode(app, env, cookie, wrongCode(await testOperatorCode()));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual(INVALID);
    expect(await stepUpRows(db)).toHaveLength(0);
  });

  it('accepts each code step only once, platform-wide', async () => {
    const { app, env, signIn } = await fixture();
    const first = await signIn('operator@x.test');
    const second = await signIn('operator@x.test');
    const code = await testOperatorCode();
    expect((await postCode(app, env, first, code)).status).toBe(200);
    const replay = await postCode(app, env, second, code);
    expect(replay.status).toBe(400);
    expect(await replay.json()).toEqual(INVALID);
    expect((await stepUpThroughRoute(app, env, second, 1)).status).toBe(200);
    expect((await stepUpThroughRoute(app, env, second, 3)).status).toBe(400);
  });

  it('limits attempts to 5 a minute and clears the counter on success', async () => {
    const { app, db, env, signIn } = await fixture();
    const cookie = await signIn('operator@x.test');
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect((await postCode(app, env, cookie, wrongCode(await testOperatorCode()))).status).toBe(400);
    }
    const limited = await stepUpThroughRoute(app, env, cookie);
    expect(limited.status).toBe(429);
    expect(limited.headers.get('Retry-After')).toBe('60');
    expect(await limited.json()).toEqual({ error: 'Too many codes; wait a minute and try again', code: 'rate_limited' });
    await db.prepare('UPDATE operator_step_up_attempts SET window_started_at = ?').bind(new Date(Date.now() - 61_000).toISOString()).run();
    expect((await stepUpThroughRoute(app, env, cookie)).status).toBe(200);
    expect(await attemptRows(db)).toBe(0);
  });

  it('limits attempts to 20 a day', async () => {
    const { app, db, env, operatorId, signIn } = await fixture();
    const cookie = await signIn('operator@x.test');
    const now = Date.now();
    await db.prepare('INSERT INTO operator_step_up_attempts (user_id, window_started_at, attempts, day_started_at, day_attempts) VALUES (?, ?, 1, ?, 20)')
      .bind(operatorId, new Date(now - 120_000).toISOString(), new Date(now - 3_600_000).toISOString())
      .run();
    const limited = await stepUpThroughRoute(app, env, cookie);
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual({ error: 'Too many codes today; operator tools stay locked for up to 24 hours', code: 'rate_limited' });
    const retryAfter = Number(limited.headers.get('Retry-After'));
    expect(retryAfter).toBeGreaterThanOrEqual(82_000);
    expect(retryAfter).toBeLessThanOrEqual(82_800);
    await db.prepare('UPDATE operator_step_up_attempts SET day_started_at = ?').bind(new Date(Date.now() - 25 * 3_600_000).toISOString()).run();
    expect((await stepUpThroughRoute(app, env, cookie)).status).toBe(200);
  });

  it.each([['not valid base32', 'NOT-BASE32!'], ['too short', 'JBSWY3DPEHPK3PXP']])('fails closed when the secret is %s and logs it only on this route', async (_label, secret) => {
    const { app, env, signIn } = await fixture({ OPERATOR_TOTP_SECRET: secret });
    const cookie = await signIn('operator@x.test');
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const gated = await getBeta(app, env, cookie);
    expect(gated.status).toBe(403);
    expect(await gated.json()).toEqual(UNAVAILABLE);
    expect(errors.mock.calls.some((call) => String(call[0]).includes('operator_step_up.secret_invalid'))).toBe(false);
    const res = await stepUpThroughRoute(app, env, cookie);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual(UNAVAILABLE);
    expect(errors.mock.calls.filter((call) => String(call[0]).includes('operator_step_up.secret_invalid'))).toHaveLength(1);
  });

  it('does not log when the secret is simply unset', async () => {
    const { app, env, signIn } = await fixture({ OPERATOR_TOTP_SECRET: undefined });
    const cookie = await signIn('operator@x.test');
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await stepUpThroughRoute(app, env, cookie);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual(UNAVAILABLE);
    expect(errors.mock.calls.some((call) => String(call[0]).includes('operator_step_up.secret_invalid'))).toBe(false);
  });
});

describe('operator powers need a step-up', () => {
  it('finds every operator power and refuses each one without a step-up', async () => {
    const routes = operatorPowerRoutes();
    expect(routes.length).toBeGreaterThanOrEqual(17);
    const { app, db, env, signIn } = await fixture();
    const cookie = await signIn('operator@x.test');
    for (const route of routes) {
      const res = await callPower(app, env, cookie, route);
      expect(res.status, `${route.method} ${route.path}`).toBe(403);
      expect(await res.json(), `${route.method} ${route.path}`).toEqual(REQUIRED);
    }
    expect(await db.prepare('SELECT COUNT(*) AS n FROM beta_invitations').first<number>('n')).toBe(0);
  });

  it('refuses every operator power and the step-up itself without a secret', async () => {
    const routes = operatorPowerRoutes();
    const { app, env, signIn } = await fixture({ OPERATOR_TOTP_SECRET: undefined });
    const cookie = await signIn('operator@x.test');
    for (const route of routes) {
      const res = await callPower(app, env, cookie, route);
      expect(res.status, `${route.method} ${route.path}`).toBe(403);
      expect(await res.json(), `${route.method} ${route.path}`).toEqual(UNAVAILABLE);
    }
    const stepUp = await postCode(app, env, cookie, await testOperatorCode());
    expect(stepUp.status).toBe(403);
    expect(await stepUp.json()).toEqual(UNAVAILABLE);
  });

  it('pins every operator check in the server source', async () => {
    const counts: Record<string, number> = {};
    for (const file of await sourceFiles(srcRoot)) {
      const found = readFileSync(join(srcRoot, file), 'utf8').match(/\b(isPlatformOperator|requirePlatformOperator)\b/g)?.length ?? 0;
      if (found > 0) counts[file] = found;
    }
    expect(counts, 'A new operator check must be classified: a power needs requireOperatorStepUp, a harmless hint does not. Then update this list.').toEqual({
      'account-access.ts': 1,
      'account-access-routes.ts': 3,
      'offers-routes.ts': 2,
      'dashboard.ts': 4,
      'origins.ts': 2,
      'projects.ts': 2
    });
  });

  it('still tells an operator without a step-up that they are an operator', async () => {
    const { app, env, signIn } = await fixture();
    const cookie = await signIn('operator@x.test');
    const res = await app.request('/api/account/access', { headers: { cookie } }, env);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { operator: boolean }).operator).toBe(true);
  });

  it('binds the step-up to the session that entered the code', async () => {
    const { app, env, signIn } = await fixture();
    const first = await signIn('operator@x.test');
    const second = await signIn('operator@x.test');
    expect((await stepUpThroughRoute(app, env, first)).status).toBe(200);
    expect((await getBeta(app, env, first)).status).toBe(200);
    const other = await getBeta(app, env, second);
    expect(other.status).toBe(403);
    expect(await other.json()).toEqual(REQUIRED);
  });

  it('expires the step-up', async () => {
    const { app, db, env, signIn } = await fixture();
    const cookie = await signIn('operator@x.test');
    expect((await stepUpThroughRoute(app, env, cookie)).status).toBe(200);
    await db.prepare('UPDATE operator_step_ups SET expires_at = ?').bind(new Date(Date.now() - 1_000).toISOString()).run();
    const res = await getBeta(app, env, cookie);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual(REQUIRED);
  });

  it('drops the step-up with its session', async () => {
    const { app, db, env, signIn } = await fixture();
    const cookie = await signIn('operator@x.test');
    expect((await stepUpThroughRoute(app, env, cookie)).status).toBe(200);
    await db.prepare('DELETE FROM session WHERE id = ?').bind(await sessionIdFor(db, cookie)).run();
    expect(await stepUpRows(db)).toHaveLength(0);
  });

  it('drops the step-up on sign-out', async () => {
    const { app, db, env, signIn } = await fixture();
    const cookie = await signIn('operator@x.test');
    expect((await stepUpThroughRoute(app, env, cookie)).status).toBe(200);
    expect(await stepUpRows(db)).toHaveLength(1);
    const signOut = await createAuth(env).handler(new Request(`${BASE}/api/auth/sign-out`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: '{}'
    }));
    expect(signOut.status).toBe(200);
    expect(await stepUpRows(db)).toHaveLength(0);
  });

  it('keeps unknown operator paths at 404', async () => {
    const { app, env, signIn } = await fixture();
    const cookie = await signIn('operator@x.test');
    expect((await app.request('/api/operator/accounting', { headers: { cookie } }, env)).status).toBe(404);
  });
});

describe('operator step-up configuration', () => {
  const toml = parse(readFileSync(join(serverRoot, 'wrangler.toml'), 'utf8')) as {
    vars: Record<string, unknown>;
    env: { smoke: { vars: Record<string, unknown> } };
  };

  it('sends operator mail to the role mailbox', () => {
    expect(toml.vars.OPERATOR_EMAIL).toBe('ops@testosaurus.dev');
    expect(toml.env.smoke.vars.OPERATOR_EMAIL).toBe('ops@testosaurus.dev');
  });

  it('keeps the production secret out of [vars] and gives smoke the public test seed', () => {
    expect(Object.hasOwn(toml.vars, 'OPERATOR_TOTP_SECRET')).toBe(false);
    expect(toml.env.smoke.vars.OPERATOR_TOTP_SECRET).toBe(TEST_OPERATOR_TOTP_SECRET);
  });
});
