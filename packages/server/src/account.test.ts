import { afterEach, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { hashPassword } from 'better-auth/crypto';
import { accountRoutes, deleteUserAccount } from './account';
import { SANDBOX_BILLING_ENV, createTestBindings, seedUser, withD1Batch } from './test-members';
import type { TestBindings } from './test-members';
import { applyPlanSync, upsertStripeCustomer } from './db/billing';
import { encryptSecret } from './integrations-shared';
import type { Env } from './types';

const session = { user: { id: 'u1', email: 'a@x.test' }, session: { id: 's1', expiresAt: new Date() } };
const auth = { api: { getSession: vi.fn().mockResolvedValue(session) } } as never;

type DbRow = Record<string, unknown> | Array<Record<string, unknown>> | null;

function makeEnv(overrides: Partial<Env> = {}, dbRows: Record<string, DbRow> = {}) {
  const calls: Array<{ sql: string; args: unknown[] }> = [];
  const db = withD1Batch({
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
              const hit = Object.entries(dbRows).find(([key]) => sql.includes(key));
              return (hit?.[1] ?? null) as Record<string, unknown> | null;
            },
            async all() {
              calls.push({ sql, args });
              const hit = Object.entries(dbRows).find(([key]) => sql.includes(key));
              const val = hit?.[1];
              return { results: Array.isArray(val) ? (val as Array<Record<string, unknown>>) : [] };
            }
          };
        }
      };
    }
  });
  return { env: { DB: db, ...overrides, calls } as unknown as Env & { calls: Array<{ sql: string; args: unknown[] }> }, calls };
}

describe('POST /api/account/delete', () => {
  it('rejects an unauthenticated request with 401', async () => {
    const { env } = makeEnv();
    const res = await accountRoutes({ api: { getSession: vi.fn().mockResolvedValue(null) } } as never)
      .request('/account/delete', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }, env);
    expect(res.status).toBe(401);
  });

  it('rejects a wrong password with 400', async () => {
    const stored = await hashPassword('different-password');
    const { env } = makeEnv({}, { 'FROM account': { password: stored } });
    const res = await accountRoutes(auth as never).request('/account/delete', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: 'wrong', phrase: 'delete everything' })
    }, env);
    expect(res.status).toBe(400);
    expect((await res.json()) as { error: string }).toEqual({ error: 'wrong password' });
  });

  it('rejects a wrong phrase with 400', async () => {
    const stored = await hashPassword('whatever');
    const { env } = makeEnv({}, { 'FROM account': { password: stored } });
    const res = await accountRoutes(auth as never).request('/account/delete', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: 'whatever', phrase: 'nope' })
    }, env);
    expect(res.status).toBe(400);
  });

  it('accepts a correct password and phrase with 200', async () => {
    const stored = await hashPassword('correct-pw');
    const { env, calls } = makeEnv({}, { 'FROM account': { password: stored } });
    const res = await accountRoutes(auth as never).request('/account/delete', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: 'correct-pw', phrase: '  DELETE EVERYTHING  ' })
    }, env);
    expect(res.status).toBe(200);
    expect((await res.json()) as { ok: boolean }).toEqual({ ok: true });
    const q = calls.find((c) => c.sql.includes('SELECT password FROM account'));
    expect(q?.args).toEqual(['u1', 'credential']);
  });

  it('deletes all business data and the user on success', async () => {
    const bindings = await createTestBindings();
    const userId = await seedUser(bindings.DB, 'a@x.test', 'pw', 'A');
    const now = new Date().toISOString();
    await bindings.DB.prepare('INSERT INTO projects (id, owner_id, name, created_at, turnstile_sitekey, turnstile_source) VALUES (?, ?, ?, ?, ?, ?)').bind('p1', userId, 'P1', now, '0x4AAAAAAAAUTOKEY0000000', 'auto').run();
    await bindings.DB.prepare('INSERT INTO app_tokens (id, project_id, token, created_at) VALUES (?, ?, ?, ?)').bind('t1', 'p1', 'tok-1', now).run();
    await bindings.DB.prepare('INSERT INTO submissions (id, project, client_key, raw, context, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind('s1', 'p1', 'ck', 'raw', '{}', now).run();
    await bindings.DB.prepare('INSERT INTO uploads (ref, project, kind, size, submission_id, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind('shots/p1/a.png', 'p1', 'shots', 3, 's1', now).run();
    await bindings.DB.prepare('INSERT INTO invites (code, created_by, created_at) VALUES (?, ?, ?)').bind('inv-1', userId, now).run();
    await bindings.SCREENSHOTS.put('shots/p1/a.png', new Uint8Array([1, 2, 3]));
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const env = { ...bindings, TURNSTILE_API_TOKEN: 'token', TURNSTILE_ACCOUNT_ID: 'acct-1' } as unknown as Env;
    const ownerAuth = { api: { getSession: vi.fn().mockResolvedValue({ user: { id: userId, email: 'a@x.test' }, session: { id: 's1', expiresAt: new Date() } }) } };
    const res = await accountRoutes(ownerAuth as never).request('/account/delete', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: 'pw', phrase: 'delete everything' })
    }, env);
    expect(res.status).toBe(200);
    expect(await bindings.SCREENSHOTS.head('shots/p1/a.png')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('https://api.cloudflare.com/client/v4/accounts/acct-1/challenges/widgets/0x4AAAAAAAAUTOKEY0000000', expect.objectContaining({ method: 'DELETE' }));
    const count = async (sql: string) => Number(((await bindings.DB.prepare(sql).first()) as { c: number }).c);
    expect(await count('SELECT COUNT(*) AS c FROM app_tokens')).toBe(0);
    expect(await count('SELECT COUNT(*) AS c FROM submissions')).toBe(0);
    expect(await count('SELECT COUNT(*) AS c FROM uploads')).toBe(0);
    expect(await count('SELECT COUNT(*) AS c FROM projects')).toBe(0);
    expect(await count('SELECT COUNT(*) AS c FROM invites')).toBe(0);
    expect(await count('SELECT COUNT(*) AS c FROM issue_object_deletions')).toBe(0);
    expect(await count('SELECT COUNT(*) AS c FROM user')).toBe(0);
    vi.unstubAllGlobals();
  });

  it('never touches a Turnstile widget for BYOK projects when deleting the account', async () => {
    const bindings = await createTestBindings();
    const userId = await seedUser(bindings.DB, 'b@x.test', 'pw', 'B');
    const now = new Date().toISOString();
    const insert = 'INSERT INTO projects (id, owner_id, name, created_at, turnstile_sitekey, turnstile_secret, turnstile_source) VALUES (?, ?, ?, ?, ?, ?, ?)';
    await bindings.DB.prepare(insert).bind('p-byok', userId, 'Byok', now, '0x4AAAAAAABYOKKEY0000000', 'secret', 'byok').run();
    await bindings.DB.prepare(insert).bind('p-path', userId, 'Path', now, '../../d1/database/x', 'secret', 'byok').run();
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const env = { ...bindings, TURNSTILE_API_TOKEN: 'token', TURNSTILE_ACCOUNT_ID: 'acct-1' } as unknown as Env;
    await deleteUserAccount(env, userId);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(Number(((await bindings.DB.prepare('SELECT COUNT(*) AS c FROM projects').first()) as { c: number }).c)).toBe(0);
    expect(await bindings.DB.prepare('SELECT id FROM user WHERE id = ?').bind(userId).first()).toBeNull();
    vi.unstubAllGlobals();
  });
});

const AUTH_SECRET = 'account-test-secret';

interface FetchCall {
  url: string;
  method: string;
  body: string;
  headers: Record<string, string>;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function stubFetch(override: (call: FetchCall) => Response | undefined = () => undefined): FetchCall[] {
  const calls: FetchCall[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const call = { url, method: init?.method ?? 'GET', body: typeof init?.body === 'string' ? init.body : '', headers: (init?.headers as Record<string, string> | undefined) ?? {} };
    calls.push(call);
    const custom = override(call);
    if (custom) return custom;
    const path = url.startsWith('https://api.stripe.com') ? new URL(url).pathname : '';
    if (call.method === 'GET' && path === '/v1/subscriptions') return json({ object: 'list', has_more: false, data: [{ id: 'sub_live', status: 'active', livemode: false }, { id: 'sub_old', status: 'canceled', livemode: false }] });
    if (call.method === 'DELETE' && path.startsWith('/v1/subscriptions/')) return json({ id: path.split('/').pop(), status: 'canceled', livemode: false });
    if (call.method === 'GET' && path === '/v1/checkout/sessions') return json({ object: 'list', has_more: false, data: [{ id: 'cs_open', status: 'open', livemode: false }] });
    if (path.endsWith('/expire')) return json({ id: 'cs_open', status: 'expired', livemode: false });
    if (url.startsWith('https://api.stripe.com')) return json({ error: { message: 'unexpected' } }, 400);
    return new Response(null, { status: 204 });
  }));
  return calls;
}

function stripeCalls(calls: FetchCall[]): FetchCall[] {
  return calls.filter((call) => call.url.startsWith('https://api.stripe.com'));
}

async function seedOwner(): Promise<{ bindings: TestBindings; userId: string }> {
  const bindings = await createTestBindings();
  const userId = await seedUser(bindings.DB, 'owner@x.test', 'pw', 'Owner');
  return { bindings, userId };
}

function billingEnv(bindings: TestBindings, overrides: Record<string, unknown> = {}): Env {
  return { ...bindings, ...SANDBOX_BILLING_ENV, AUTH_SECRET, GH_CLIENT_ID: 'gh_client', GH_CLIENT_SECRET: 'gh_secret', LIN_CLIENT_ID: 'lin_client', LIN_CLIENT_SECRET: 'lin_secret', BILLING_LIMITER: { limit: async () => ({ success: true }) }, ...overrides } as unknown as Env;
}

function stripeSteps(calls: FetchCall[]): string[] {
  return stripeCalls(calls).map((call) => `${call.method} ${new URL(call.url).pathname}`);
}

async function userExists(db: D1Database, userId: string): Promise<boolean> {
  return (await db.prepare('SELECT id FROM user WHERE id = ?').bind(userId).first()) !== null;
}

function ownerAuth(userId: string) {
  return { api: { getSession: vi.fn().mockResolvedValue({ user: { id: userId, email: 'owner@x.test' }, session: { id: 's1', expiresAt: new Date() } }) } } as never;
}

async function requestDelete(env: Env, userId: string, extra: Record<string, unknown> = {}): Promise<Response> {
  return accountRoutes(ownerAuth(userId)).request('/account/delete', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password: 'pw', phrase: 'delete everything', ...extra })
  }, env);
}

async function seedPro(db: D1Database, userId: string): Promise<void> {
  await upsertStripeCustomer(db, userId, 'cus_owner');
  await applyPlanSync(db, userId, 'pro', 'sub_live');
}

async function seedProject(db: D1Database, userId: string, id = 'p1', name = 'Shop'): Promise<void> {
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind(id, userId, name, new Date().toISOString()).run();
}

async function count(db: D1Database, sql: string, ...args: unknown[]): Promise<number> {
  return Number(((await db.prepare(sql).bind(...args).first()) as { c: number }).c);
}

async function auditPayloads(db: D1Database, action: string): Promise<Array<Record<string, unknown>>> {
  const rows = await db.prepare('SELECT payload_json FROM billing_audit WHERE action = ?').bind(action).all<{ payload_json: string }>();
  return rows.results.map((row) => JSON.parse(row.payload_json) as Record<string, unknown>);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('account deletion stops Stripe billing', () => {
  it('expires open checkouts, then cancels every live subscription before deleting the user', async () => {
    const { bindings, userId } = await seedOwner();
    await seedPro(bindings.DB, userId);
    const calls = stubFetch();
    const res = await requestDelete(billingEnv(bindings), userId);
    expect(res.status).toBe(200);
    expect(stripeSteps(calls)).toEqual([
      'GET /v1/checkout/sessions',
      'POST /v1/checkout/sessions/cs_open/expire',
      'GET /v1/subscriptions',
      'DELETE /v1/subscriptions/sub_live'
    ]);
    const stripe = stripeCalls(calls);
    const cancels = stripe.filter((call) => call.method === 'DELETE');
    expect(cancels[0].headers['idempotency-key']).toBe(`account-delete:${userId}:sub_live`);
    expect(new URLSearchParams(cancels[0].body).get('prorate')).toBe('false');
    expect(new URLSearchParams(cancels[0].body).get('invoice_now')).toBe('false');
    const subscriptionList = new URL(stripe.find((call) => call.method === 'GET' && new URL(call.url).pathname === '/v1/subscriptions')!.url);
    expect(subscriptionList.searchParams.get('customer')).toBe('cus_owner');
    expect(subscriptionList.searchParams.get('status')).toBe('all');
    expect(await userExists(bindings.DB, userId)).toBe(false);
    expect(await auditPayloads(bindings.DB, 'account-delete.billing-stop-started')).toEqual([expect.objectContaining({ customer: 'cus_owner', storedSubscription: 'sub_live', openCheckoutSessions: ['cs_open'] })]);
    expect(await auditPayloads(bindings.DB, 'account-delete.billing-stopped')).toEqual([expect.objectContaining({ customer: 'cus_owner', canceledSubscriptions: ['sub_live'], expiredCheckoutSessions: ['cs_open'], forfeitedBalanceMicros: 0 })]);
  });

  it('records what was already stopped when a later Stripe call fails, and the retry cancels only what is left', async () => {
    const { bindings, userId } = await seedOwner();
    await seedPro(bindings.DB, userId);
    let canceled = false;
    const subscriptions = () => json({ object: 'list', has_more: false, data: [{ id: 'sub_a', status: canceled ? 'canceled' : 'active', livemode: false }, { id: 'sub_live', status: 'active', livemode: false }] });
    const first = stubFetch((call) => {
      if (call.method === 'GET' && new URL(call.url).pathname === '/v1/subscriptions') return subscriptions();
      if (call.method === 'DELETE' && call.url.endsWith('/sub_a')) canceled = true;
      return call.method === 'DELETE' && call.url.endsWith('/sub_live') ? json({ error: { message: 'boom' } }, 500) : undefined;
    });
    const failed = await requestDelete(billingEnv(bindings), userId);
    expect(failed.status).toBe(502);
    expect(await userExists(bindings.DB, userId)).toBe(true);
    expect(await auditPayloads(bindings.DB, 'account-delete.billing-stop-started')).toHaveLength(1);
    expect(await auditPayloads(bindings.DB, 'account-delete.billing-stop-failed')).toEqual([expect.objectContaining({ customer: 'cus_owner', canceledSubscriptions: ['sub_a'], expiredCheckoutSessions: ['cs_open'], status: 500 })]);
    const retry = stubFetch((call) => (call.method === 'GET' && new URL(call.url).pathname === '/v1/subscriptions' ? subscriptions() : undefined));
    const finished = await requestDelete(billingEnv(bindings), userId);
    expect(finished.status).toBe(200);
    expect(stripeSteps(retry).filter((step) => step.includes('payment_methods'))).toEqual([]);
    expect(stripeSteps(retry).filter((step) => step.startsWith('DELETE'))).toEqual(['DELETE /v1/subscriptions/sub_live']);
    expect(await userExists(bindings.DB, userId)).toBe(false);
  });

  it('answers 502 and deletes nothing when Stripe fails to cancel', async () => {
    const { bindings, userId } = await seedOwner();
    await seedPro(bindings.DB, userId);
    await seedProject(bindings.DB, userId);
    stubFetch((call) => (call.method === 'DELETE' ? json({ error: { message: 'boom' } }, 500) : undefined));
    const res = await requestDelete(billingEnv(bindings), userId);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'Could not cancel your subscription; nothing was deleted. Retry or cancel it from Billing first.', code: 'billing_stop_failed' });
    expect(await bindings.DB.prepare('SELECT id FROM user WHERE id = ?').bind(userId).first()).not.toBeNull();
    expect(await count(bindings.DB, 'SELECT COUNT(*) AS c FROM projects WHERE owner_id = ?', userId)).toBe(1);
    expect(await count(bindings.DB, 'SELECT COUNT(*) AS c FROM billing_state WHERE user_id = ?', userId)).toBe(1);
  });

  it('answers 409 and deletes nothing when the Stripe key does not match the billing mode', async () => {
    const { bindings, userId } = await seedOwner();
    await seedPro(bindings.DB, userId);
    const calls = stubFetch();
    const res = await requestDelete(billingEnv(bindings, { BILLING_MODE: 'live' }), userId);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: 'billing_unavailable' });
    expect(calls).toHaveLength(0);
    expect(await bindings.DB.prepare('SELECT id FROM user WHERE id = ?').bind(userId).first()).not.toBeNull();
  });

  it('makes no Stripe call for a free owner', async () => {
    const { bindings, userId } = await seedOwner();
    const calls = stubFetch();
    const res = await requestDelete(billingEnv(bindings), userId);
    expect(res.status).toBe(200);
    expect(stripeCalls(calls)).toHaveLength(0);
    expect(await bindings.DB.prepare('SELECT id FROM user WHERE id = ?').bind(userId).first()).toBeNull();
  });

  it('treats a subscription Stripe no longer knows as already canceled', async () => {
    const { bindings, userId } = await seedOwner();
    await seedPro(bindings.DB, userId);
    const calls = stubFetch((call) => (call.method === 'DELETE' ? json({ error: { message: 'No such subscription' } }, 404) : undefined));
    const res = await requestDelete(billingEnv(bindings), userId);
    expect(res.status).toBe(200);
    expect(stripeCalls(calls).filter((call) => call.method === 'DELETE')).toHaveLength(1);
    expect(await bindings.DB.prepare('SELECT id FROM user WHERE id = ?').bind(userId).first()).toBeNull();
  });
});

describe('account deletion preflight', () => {
  it('refuses to forfeit purchased credit silently and deletes with an audited forfeit when confirmed', async () => {
    const { bindings, userId } = await seedOwner();
    await seedPro(bindings.DB, userId);
    await bindings.DB.prepare('UPDATE billing_state SET balance_micros = 12000000 WHERE user_id = ?').bind(userId).run();
    const calls = stubFetch();
    const refused = await requestDelete(billingEnv(bindings), userId);
    expect(refused.status).toBe(409);
    const body = (await refused.json()) as { error: string; code: string };
    expect(body.code).toBe('purchased_balance');
    expect(body.error).toContain('€12');
    expect(body.error).toContain('support@localhost');
    expect(calls).toHaveLength(0);
    const accepted = await requestDelete(billingEnv(bindings), userId, { forfeitBalance: true });
    expect(accepted.status).toBe(200);
    expect(await bindings.DB.prepare('SELECT id FROM user WHERE id = ?').bind(userId).first()).toBeNull();
    expect(await auditPayloads(bindings.DB, 'account-delete.billing-stopped')).toEqual([expect.objectContaining({ forfeitedBalanceMicros: 12000000 })]);
    const journal = await bindings.DB.prepare("SELECT available_delta_micros FROM accounting_credit_journal WHERE owner_id = ? AND kind = 'correction'").bind(userId).first<{ available_delta_micros: number }>();
    expect(journal?.available_delta_micros).toBe(-12000000);
  });

  it('names a blocked project and refuses before any Stripe call or project deletion', async () => {
    const { bindings, userId } = await seedOwner();
    await seedPro(bindings.DB, userId);
    await seedProject(bindings.DB, userId, 'p1', 'Shop');
    await seedProject(bindings.DB, userId, 'p2', 'Blog');
    const now = new Date().toISOString();
    await bindings.DB.prepare("INSERT INTO issue_groups (id, project_id, status, created_at, last_seen_at) VALUES ('g1', 'p2', 'new', ?, ?)").bind(now, now).run();
    await bindings.DB.prepare("INSERT INTO issue_links (issue_id, provider, destination, state, created_at, updated_at) VALUES ('g1', 'github', 'a/b', 'uncertain', ?, ?)").bind(now, now).run();
    await bindings.DB.prepare("INSERT INTO coding_runs (id, owner_id, project_id, submission_id, issue_id, role_slug, role_json, repo, base_sha, period, status, max_run_micros, refunded, created_at, updated_at, expires_at) VALUES ('run-1', ?, 'p2', 's1', 'g1', 'fixer', '{}', 'a/b', ?, '2026-10', 'editing', 1000000, 0, ?, ?, ?)").bind(userId, 'b'.repeat(40), now, now, now).run();
    const calls = stubFetch();
    const res = await requestDelete(billingEnv(bindings), userId);
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error: string; code: string };
    expect(body.code).toBe('project_blocked');
    expect(body.error).toContain('Blog');
    expect(body.error).toContain('coding run');
    expect(body.error).not.toContain('tracker issue');
    expect(calls).toHaveLength(0);
    expect(await count(bindings.DB, 'SELECT COUNT(*) AS c FROM projects WHERE owner_id = ?', userId)).toBe(2);
  });

  it('previews the subscription, renewal date, balance and blockers for the delete dialog', async () => {
    const { bindings, userId } = await seedOwner();
    await seedPro(bindings.DB, userId);
    await bindings.DB.prepare('UPDATE billing_state SET balance_micros = 3500000 WHERE user_id = ?').bind(userId).run();
    const calls = stubFetch((call) => (call.method === 'GET' && call.url.includes('/v1/subscriptions/sub_live') ? json({ id: 'sub_live', status: 'active', livemode: false, items: { data: [{ id: 'si_pro', current_period_end: 1_800_000_000 }] } }) : undefined));
    const res = await accountRoutes(ownerAuth(userId)).request('/account/deletion', {}, billingEnv(bindings));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      blocker: null,
      billing: { subscription: true, renewsAt: new Date(1_800_000_000 * 1000).toISOString(), balanceMicros: 3500000 }
    });
    expect(stripeCalls(calls).every((call) => call.method === 'GET')).toBe(true);
  });

  it('leaves the renewal date empty without asking Stripe when the billing rate limit is spent', async () => {
    const { bindings, userId } = await seedOwner();
    await seedPro(bindings.DB, userId);
    const calls = stubFetch();
    const res = await accountRoutes(ownerAuth(userId)).request('/account/deletion', {}, billingEnv(bindings, { BILLING_LIMITER: { limit: async () => ({ success: false }) } }));
    expect(res.status).toBe(200);
    expect(((await res.json()) as { billing: { renewsAt: string | null } }).billing.renewsAt).toBeNull();
    expect(stripeCalls(calls)).toHaveLength(0);
  });

  it('is blocked only by purchased balance and apps, never by leftover funding or accounting rows', async () => {
    const { bindings, userId } = await seedOwner();
    await seedPro(bindings.DB, userId);
    const now = new Date().toISOString();
    await bindings.DB.prepare("INSERT INTO billing_funding_purchases (id, user_id, kind, micros, status, month, created_at, updated_at) VALUES ('fp1', ?, 'automatic', 5000000, 'processing', ?, ?, ?)").bind(userId, now.slice(0, 7), now, now).run();
    await bindings.DB.prepare("INSERT INTO accounting_inbox (id, account_id, livemode, event_id, event_type, payload_json, evidence_hash, state, next_attempt_at, created_at, updated_at) VALUES ('inbox1', 'acct_test1', 0, 'evt_old', 'invoice.paid', ?, 'hash', 'pending', ?, ?, ?)")
      .bind(JSON.stringify({ data: { object: { customer: 'cus_owner' } } }), now, now, now)
      .run();
    stubFetch();
    const res = await requestDelete(billingEnv(bindings), userId);
    expect(res.status).toBe(200);
    expect(await userExists(bindings.DB, userId)).toBe(false);
  });
});

describe('account deletion removes personal data', () => {
  async function seedPersonalData(db: D1Database, userId: string): Promise<void> {
    const now = new Date().toISOString();
    await db.prepare("INSERT INTO integrations (owner_id, kind, config, created_at) VALUES (?, 'github', ?, ?)").bind(userId, JSON.stringify({ tokenEnc: await encryptSecret('gho_owner_token', { AUTH_SECRET } as never), tokenLast4: 'oken' }), now).run();
    await db.prepare("INSERT INTO integrations (owner_id, kind, config, created_at) VALUES (?, 'linear', ?, ?)").bind(userId, JSON.stringify({ tokenEnc: await encryptSecret('lin_owner_token', { AUTH_SECRET } as never), refreshEnc: await encryptSecret('lin_refresh', { AUTH_SECRET } as never), expiresAt: Date.now() + 3_600_000, tokenLast4: 'oken' }), now).run();
    await db.prepare("INSERT INTO activation_events (id, user_id, event, created_at) VALUES ('ae1', ?, 'signup', ?)").bind(userId, now).run();
    await db.prepare("INSERT INTO beta_invitations (id, token_hash, email, expires_at, created_at, created_by, claimed_by, claimed_at) VALUES ('bi1', 'hash-b', 'owner@x.test', ?, ?, 'op', ?, ?)").bind(now, now, userId, now).run();
    await db.prepare("INSERT INTO discount_invitations (id, token_hash, email, terms_version, created_at, expires_at, created_by, claimed_by, claimed_at) VALUES ('di1', 'hash-d', 'owner@x.test', 'v1', ?, ?, 'op', ?, ?)").bind(now, now, userId, now).run();
    await db.prepare("INSERT INTO referral_attributions (owner_id, id, signup_email, referrer_id, program, terms_version, reward_micros, friend_reward_micros, hold_days, promo_expiry_days, monthly_limit, accepted_at) VALUES (?, 'ra1', 'owner@x.test', 'someone-else', 'beta', 'v1', 0, 0, 0, 0, 0, ?)").bind(userId, now).run();
    await db.prepare("INSERT INTO accounting_profiles (id, owner_id, version, profile_json, created_at) VALUES ('prof_used', ?, 1, '{}', ?), ('prof_unused', ?, 2, '{}', ?)").bind(userId, now, userId, now).run();
    await db.prepare("INSERT INTO accounting_attempts (id, owner_id, attempt_id, kind, amount_micros, profile_snapshot_id, created_at) VALUES ('att1', ?, 'a1', 'topup', 5000000, 'prof_used', ?)").bind(userId, now).run();
  }

  it('deletes integrations and activation events, revokes each token once, blanks invitation emails and keeps accounting records', async () => {
    const { bindings, userId } = await seedOwner();
    await seedPersonalData(bindings.DB, userId);
    const calls = stubFetch();
    await deleteUserAccount(billingEnv(bindings), userId);
    const db = bindings.DB;
    expect(await count(db, 'SELECT COUNT(*) AS c FROM integrations WHERE owner_id = ?', userId)).toBe(0);
    expect(await count(db, 'SELECT COUNT(*) AS c FROM activation_events WHERE user_id = ?', userId)).toBe(0);
    const github = calls.filter((call) => call.url === 'https://api.github.com/applications/gh_client/grant');
    expect(github).toHaveLength(1);
    expect(github[0].method).toBe('DELETE');
    expect(JSON.parse(github[0].body)).toEqual({ access_token: 'gho_owner_token' });
    expect(github[0].headers.authorization).toBe(`Basic ${btoa('gh_client:gh_secret')}`);
    const linear = calls.filter((call) => call.url === 'https://api.linear.app/oauth/revoke');
    expect(linear.map((call) => Object.fromEntries(new URLSearchParams(call.body)))).toEqual([
      { token: 'lin_refresh', token_type_hint: 'refresh_token' },
      { token: 'lin_owner_token', token_type_hint: 'access_token' }
    ]);
    expect((await db.prepare("SELECT email FROM beta_invitations WHERE id = 'bi1'").first<{ email: string }>())?.email).toBe('');
    expect((await db.prepare("SELECT email FROM discount_invitations WHERE id = 'di1'").first<{ email: string }>())?.email).toBe('');
    expect((await db.prepare('SELECT signup_email FROM referral_attributions WHERE owner_id = ?').bind(userId).first<{ signup_email: string }>())?.signup_email).toBe('');
    expect((await db.prepare('SELECT id FROM accounting_profiles WHERE owner_id = ?').bind(userId).all<{ id: string }>()).results.map((row) => row.id)).toEqual(['prof_used']);
    expect(await count(db, 'SELECT COUNT(*) AS c FROM accounting_attempts WHERE owner_id = ?', userId)).toBe(1);
    expect(await db.prepare('SELECT id FROM user WHERE id = ?').bind(userId).first()).toBeNull();
  });

  it('finishes the deletion when a provider revoke fails', async () => {
    const { bindings, userId } = await seedOwner();
    await seedPersonalData(bindings.DB, userId);
    stubFetch((call) => (call.url.startsWith('https://api.github.com') ? json({ message: 'down' }, 500) : call.url.startsWith('https://api.linear.app') ? (() => { throw new Error('network'); })() : undefined));
    await deleteUserAccount(billingEnv(bindings), userId);
    expect(await count(bindings.DB, 'SELECT COUNT(*) AS c FROM integrations WHERE owner_id = ?', userId)).toBe(0);
    expect(await bindings.DB.prepare('SELECT id FROM user WHERE id = ?').bind(userId).first()).toBeNull();
  });
});
