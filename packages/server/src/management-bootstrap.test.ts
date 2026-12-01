import { describe, expect, it, vi } from 'vitest';
import { createTestD1, seedUser } from './test-env';
import { createApp } from './index';
import {
  BOOTSTRAP_MAX_LIVE,
  BOOTSTRAP_TTL_MS,
  consumeBootstrapToken,
  createBootstrapToken,
  resolveLiveBootstrapOwner
} from './db/management-bootstrap';
import { hashKey, resolveManagementKey } from './db/management-keys';
import { bootstrapRoutes } from './management-bootstrap';
import { addOrigin } from './db/origins';
import type { Env } from './types';

const allow = { limit: async () => ({ success: true }) };

function appEnv(db: Awaited<ReturnType<typeof createTestD1>>): Env {
  return {
    DB: db,
    AUTH_SECRET: 'test-secret-0123456789abcdefghijklmnop',
    APP_BASE_URL: 'http://localhost:8787',
    SCREENSHOTS: {} as Env['SCREENSHOTS'],
    RATE_LIMITER: allow,
    BOOTSTRAP_LIMITER: allow,
    API_V1_LIMITER: allow,
    PLAN_PROJECT_LIMIT_FREE: '50'
  } as unknown as Env;
}

describe('db/management-bootstrap', () => {
  it('createBootstrapToken returns an st_ token once with a 30-minute expiry', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'bt1@x.test', 'password123', 'BT');
    const minted = await createBootstrapToken(db, ownerId, 'enable origin');
    expect(minted.key).toMatch(/^st_[0-9a-f]{48}$/);
    const row = (await db.prepare('SELECT token_hash, intent_json, created_at, expires_at, used_at FROM bootstrap_tokens WHERE id = ?')
      .bind(minted.id)
      .first()) as { token_hash: string; intent_json: string | null; created_at: string; expires_at: string; used_at: string | null };
    expect(row.token_hash).toBe(await hashKey(minted.key));
    expect(row.token_hash).not.toContain(minted.key);
    expect(JSON.parse(row.intent_json ?? 'null')).toBe('enable origin');
    expect(row.used_at).toBeNull();
    expect(row.expires_at).toBe(minted.expiresAt);
    const ttl = new Date(row.expires_at).getTime() - new Date(row.created_at).getTime();
    expect(ttl).toBeGreaterThanOrEqual(BOOTSTRAP_TTL_MS);
    expect(ttl).toBeLessThanOrEqual(BOOTSTRAP_TTL_MS + 5000);
  });

  it('consumeBootstrapToken consumes once; reuse and live-resolution return null', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'bt2@x.test', 'password123', 'BT');
    const minted = await createBootstrapToken(db, ownerId, null);
    expect(await resolveLiveBootstrapOwner(db, minted.key)).toBe(ownerId);
    expect(await consumeBootstrapToken(db, minted.key)).toEqual({ id: minted.id, ownerId, intent: null });
    expect(await consumeBootstrapToken(db, minted.key)).toBeNull();
    expect(await resolveLiveBootstrapOwner(db, minted.key)).toBeNull();
    const row = (await db.prepare('SELECT used_at FROM bootstrap_tokens WHERE id = ?')
      .bind(minted.id)
      .first()) as { used_at: string | null };
    expect(row.used_at).not.toBeNull();
  });

  it('consumeBootstrapToken returns the intent the token was minted with, or null', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'bt-intent@x.test', 'password123', 'BT');
    const withIntent = await createBootstrapToken(db, ownerId, 'Allow app.example.com on project my-app');
    const without = await createBootstrapToken(db, ownerId, null);
    expect(await consumeBootstrapToken(db, withIntent.key)).toEqual({ id: withIntent.id, ownerId, intent: 'Allow app.example.com on project my-app' });
    expect(await consumeBootstrapToken(db, without.key)).toEqual({ id: without.id, ownerId, intent: null });
  });

  it('consumeBootstrapToken returns null for an expired token', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'bt3@x.test', 'password123', 'BT');
    const raw = 'st_' + 'a'.repeat(48);
    await db.prepare(
      'INSERT INTO bootstrap_tokens (id, owner_id, token_hash, intent_json, created_at, expires_at, used_at) VALUES (?, ?, ?, ?, ?, ?, NULL)'
    )
      .bind('bt-expired', ownerId, await hashKey(raw), null, new Date(Date.now() - 60_000).toISOString(), new Date(Date.now() - 1_000).toISOString())
      .run();
    expect(await resolveLiveBootstrapOwner(db, raw)).toBeNull();
    expect(await consumeBootstrapToken(db, raw)).toBeNull();
  });

  it('consumeBootstrapToken returns null for an unknown token', async () => {
    const db = await createTestD1();
    expect(await consumeBootstrapToken(db, 'st_' + 'b'.repeat(48))).toBeNull();
  });

  it('createBootstrapToken caps live tokens at 5 and invalidates the oldest on a new mint', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'bt4@x.test', 'password123', 'BT');
    const first = await createBootstrapToken(db, ownerId, null);
    for (let i = 1; i < BOOTSTRAP_MAX_LIVE; i++) {
      await createBootstrapToken(db, ownerId, null);
    }
    const live = (await db.prepare(
      'SELECT id FROM bootstrap_tokens WHERE owner_id = ? AND used_at IS NULL AND expires_at > ?'
    ).bind(ownerId, new Date().toISOString()).all()) as { results: Array<{ id: string }> };
    expect(live.results).toHaveLength(BOOTSTRAP_MAX_LIVE);
    const sixth = await createBootstrapToken(db, ownerId, null);
    const firstRow = (await db.prepare('SELECT used_at FROM bootstrap_tokens WHERE id = ?')
      .bind(first.id)
      .first()) as { used_at: string | null };
    expect(firstRow.used_at).not.toBeNull();
    const liveAfter = (await db.prepare(
      'SELECT id FROM bootstrap_tokens WHERE owner_id = ? AND used_at IS NULL AND expires_at > ?'
    ).bind(ownerId, new Date().toISOString()).all()) as { results: Array<{ id: string }> };
    expect(liveAfter.results).toHaveLength(BOOTSTRAP_MAX_LIVE);
    expect(liveAfter.results.some((r) => r.id === sixth.id)).toBe(true);
  });
});

describe('POST /api/v1/bootstrap', () => {
  it('consumes a token and mints exactly one usable sk_ key with audit rows', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'bt5@x.test', 'password123', 'BT');
    await addOrigin(db, 'https://another-tenant.example');
    const minted = await createBootstrapToken(db, ownerId, 'enable app.example.com');
    const env = { DB: db, BOOTSTRAP_LIMITER: allow } as never;
    const res = await bootstrapRoutes().request('/v1/bootstrap', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + minted.key }
    }, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { key: string; readonly: boolean; scope: string; account: { projects: Array<{ id: string; name: string; domains: string[] }> } };
    expect(body.key).toMatch(/^sk_[0-9a-f]{48}$/);
    expect(body.readonly).toBe(false);
    expect(body.scope).toBe('full');
    expect(body.account).toEqual({ projects: [] });
    const info = await resolveManagementKey(db, body.key);
    expect(info).not.toBeNull();
    expect(info!.ownerId).toBe(ownerId);
    const keyRow = (await db.prepare('SELECT key_hash FROM management_keys WHERE id = ?')
      .bind(info!.id)
      .first()) as { key_hash: string };
    expect(keyRow.key_hash).not.toContain(body.key);
    expect((await db.prepare('SELECT COUNT(*) AS c FROM management_audit WHERE action = ?')
      .bind('bootstrap.consumed').first())?.c).toBe(1);
    expect((await db.prepare('SELECT COUNT(*) AS c FROM management_audit WHERE action = ?')
      .bind('key.minted').first())?.c).toBe(1);
    expect(await resolveLiveBootstrapOwner(db, minted.key)).toBeNull();
  });

  it('mints a Triage key named for the date when the token has no intent, and PUT /api/v1/config refuses it', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'bt-ro@x.test', 'password123', 'BT');
    const minted = await createBootstrapToken(db, ownerId, null);
    const app = createApp();
    const env = appEnv(db);
    const res = await app.request('/api/v1/bootstrap', { method: 'POST', headers: { authorization: 'Bearer ' + minted.key } }, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { key: string; readonly: boolean; scope: string };
    expect(body.readonly).toBe(true);
    expect(body.scope).toBe('triage');
    const row = (await db.prepare('SELECT name, readonly, scope FROM management_keys WHERE owner_id = ?').bind(ownerId).first()) as { name: string; readonly: number; scope: string };
    expect(row).toEqual({ name: `agent triage ${new Date().toISOString().slice(0, 10)}`, readonly: 1, scope: 'triage' });
    const audit = (await db.prepare("SELECT payload_json FROM management_audit WHERE action = 'key.minted'").first()) as { payload_json: string };
    expect(JSON.parse(audit.payload_json)).toEqual({ name: row.name, readonly: true, scope: 'triage' });
    const put = await app.request('/api/v1/config', {
      method: 'PUT',
      headers: { authorization: 'Bearer ' + body.key, 'content-type': 'application/json' },
      body: JSON.stringify({ version: 1, projects: [{ name: 'app', create: true }] })
    }, env);
    expect(put.status).toBe(403);
    expect(await put.json()).toEqual({ error: 'readonly key' });
    expect((await db.prepare('SELECT COUNT(*) AS c FROM projects').first())?.c).toBe(0);
    const get = await app.request('/api/v1/config', { headers: { authorization: 'Bearer ' + body.key } }, env);
    expect(get.status).toBe(200);
  });

  it('lets the key minted without an intent record a fix over MCP and still refuses apply_config', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'bt-fix@x.test', 'password123', 'BT');
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, domains) VALUES (?, ?, ?, ?, ?)').bind('project-a', ownerId, 'App', new Date().toISOString(), 'shop.example.com').run();
    const distilled = JSON.stringify({ title: 'Pay fails', category: 'bug', severity: 'high', summary: 'Pay fails', steps: ['Click pay'] });
    const context = JSON.stringify({ url: 'https://shop.example.com/pay', title: 'Pay', userAgent: 'UA', viewport: { width: 1, height: 1 }, language: 'en', console: [] });
    const now = new Date().toISOString();
    await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, distilled, distill_state, created_at, issue_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind('s-0', 'project-a', 'key', 'Pay fails', context, distilled, 'done', now, 'issue-a').run();
    await db.prepare("INSERT INTO issue_groups (id, project_id, representative_submission_id, distilled, distill_state, evidence_revision, analyzed_evidence_revision, created_at, last_seen_at) VALUES (?, ?, ?, ?, 'done', 1, 1, ?, ?)")
      .bind('issue-a', 'project-a', 's-0', distilled, now, now).run();
    const minted = await createBootstrapToken(db, ownerId, null);
    const app = createApp();
    const env = { ...appEnv(db), MCP_LIMITER: allow, DISTILL_QUEUE: { send: async () => undefined } } as unknown as Env;
    const bootstrap = await app.request('/api/v1/bootstrap', { method: 'POST', headers: { authorization: 'Bearer ' + minted.key } }, env);
    const { key } = (await bootstrap.json()) as { key: string };
    async function call(name: string, args: Record<string, unknown>): Promise<{ isError: boolean; text: string }> {
      const res = await app.request('/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-03-26', authorization: `Bearer ${key}` },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })
      }, env);
      const result = ((await res.json()) as { result: { isError?: boolean; content: Array<{ text: string }> } }).result;
      return { isError: result.isError === true, text: result.content[0].text };
    }
    const fix = await call('record_fix', { issueId: 'issue-a', state: 'proposed', summary: 'Guarded the empty cart before totalling.' });
    expect(fix.isError).toBe(false);
    expect((await db.prepare('SELECT COUNT(*) AS c FROM issue_fixes').first())?.c).toBe(1);
    const denied = await call('apply_config', { config: { version: 1, projects: [{ name: 'app', create: true }] } });
    expect(denied).toEqual({ isError: true, text: 'readonly key' });
  });

  it('mints a writable key named for the date when the token has an intent, and PUT /api/v1/config applies', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'bt-rw@x.test', 'password123', 'BT');
    const minted = await createBootstrapToken(db, ownerId, 'Allow app.example.com on project app');
    const app = createApp();
    const env = appEnv(db);
    const res = await app.request('/api/v1/bootstrap', { method: 'POST', headers: { authorization: 'Bearer ' + minted.key } }, env);
    const body = (await res.json()) as { key: string; readonly: boolean; scope: string };
    expect(body.readonly).toBe(false);
    expect(body.scope).toBe('full');
    const row = (await db.prepare('SELECT name, readonly, scope FROM management_keys WHERE owner_id = ?').bind(ownerId).first()) as { name: string; readonly: number; scope: string };
    expect(row).toEqual({ name: `agent setup ${new Date().toISOString().slice(0, 10)}`, readonly: 0, scope: 'full' });
    const audit = (await db.prepare("SELECT payload_json FROM management_audit WHERE action = 'key.minted'").first()) as { payload_json: string };
    expect(JSON.parse(audit.payload_json)).toEqual({ name: row.name, readonly: false, scope: 'full' });
    const put = await app.request('/api/v1/config', {
      method: 'PUT',
      headers: { authorization: 'Bearer ' + body.key, 'content-type': 'application/json' },
      body: JSON.stringify({ version: 1, projects: [{ name: 'app', create: true, domains: ['app.example.com'] }] })
    }, env);
    expect(put.status).toBe(200);
  });

  it('lists the account projects with their id, name and domains and no origins', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'bt-proj@x.test', 'password123', 'BT');
    const other = await seedUser(db, 'bt-proj-other@x.test', 'password123', 'BT');
    await addOrigin(db, 'https://another-tenant.example');
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, domains) VALUES (?, ?, ?, ?, ?)').bind('p-web', ownerId, 'web', new Date().toISOString(), 'https://app.example.com, www.example.com').run();
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('p-bare', ownerId, 'bare', new Date().toISOString()).run();
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('p-theirs', other, 'theirs', new Date().toISOString()).run();
    const minted = await createBootstrapToken(db, ownerId, null);
    const res = await bootstrapRoutes().request('/v1/bootstrap', { method: 'POST', headers: { authorization: 'Bearer ' + minted.key } }, { DB: db, BOOTSTRAP_LIMITER: allow } as never);
    const text = await res.text();
    expect(JSON.parse(text).account).toEqual({
      projects: [
        { id: 'p-bare', name: 'bare', domains: [] },
        { id: 'p-web', name: 'web', domains: ['app.example.com', 'www.example.com'] }
      ]
    });
    expect(text).not.toContain('another-tenant.example');
    expect(text).not.toContain('theirs');
    expect(JSON.parse(text)).not.toHaveProperty('account.origins');
  });

  it('returns identical 401s for reused, expired, unknown, and malformed tokens', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'bt6@x.test', 'password123', 'BT');
    const reused = await createBootstrapToken(db, ownerId, null);
    const expiredRaw = 'st_' + 'c'.repeat(48);
    await db.prepare(
      'INSERT INTO bootstrap_tokens (id, owner_id, token_hash, intent_json, created_at, expires_at, used_at) VALUES (?, ?, ?, ?, ?, ?, NULL)'
    )
      .bind('bt-expired-route', ownerId, await hashKey(expiredRaw), null, new Date(Date.now() - 120_000).toISOString(), new Date(Date.now() - 60_000).toISOString())
      .run();
    const env = { DB: db, BOOTSTRAP_LIMITER: allow } as never;
    const router = bootstrapRoutes();
    await router.request('/v1/bootstrap', { method: 'POST', headers: { authorization: 'Bearer ' + reused.key } }, env);
    const cases: Array<{ name: string; headers: Record<string, string> }> = [
      { name: 'reused', headers: { authorization: 'Bearer ' + reused.key } },
      { name: 'expired', headers: { authorization: 'Bearer ' + expiredRaw } },
      { name: 'unknown', headers: { authorization: 'Bearer ' + 'st_' + 'd'.repeat(48) } },
      { name: 'missing', headers: {} },
      { name: 'malformed', headers: { authorization: 'Bearer not-a-token' } },
      { name: 'wrong prefix', headers: { authorization: 'Bearer sk_' + 'e'.repeat(48) } }
    ];
    for (const c of cases) {
      const res = await router.request('/v1/bootstrap', { method: 'POST', headers: c.headers }, env);
      expect(res.status, c.name).toBe(401);
      expect(await res.json(), c.name).toEqual({ error: 'unauthorized' });
    }
  });

  it('rate limits at 5/min per account', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'bt7@x.test', 'password123', 'BT');
    const a = await createBootstrapToken(db, ownerId, null);
    const b = await createBootstrapToken(db, ownerId, null);
    const limiter = { limit: vi.fn().mockResolvedValueOnce({ success: true }).mockResolvedValueOnce({ success: false }) };
    const env = { DB: db, BOOTSTRAP_LIMITER: limiter } as never;
    const router = bootstrapRoutes();
    const first = await router.request('/v1/bootstrap', { method: 'POST', headers: { authorization: 'Bearer ' + a.key } }, env);
    expect(first.status).toBe(200);
    const second = await router.request('/v1/bootstrap', { method: 'POST', headers: { authorization: 'Bearer ' + b.key } }, env);
    expect(second.status).toBe(429);
    expect(limiter.limit).toHaveBeenCalledTimes(2);
    expect(limiter.limit).toHaveBeenCalledWith({ key: ownerId });
    expect(await resolveLiveBootstrapOwner(db, b.key)).toBe(ownerId);
  });

  it('is mounted on the app without CORS headers on /api/v1/*', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'bt8@x.test', 'password123', 'BT');
    const minted = await createBootstrapToken(db, ownerId, null);
    const env = {
      DB: db,
      AUTH_SECRET: 'test-secret-0123456789abcdefghijklmnop',
      APP_BASE_URL: 'http://localhost:8787',
      SCREENSHOTS: {} as Env['SCREENSHOTS'],
      RATE_LIMITER: allow,
      BOOTSTRAP_LIMITER: allow
    } as unknown as Env;
    const app = createApp();
    const res = await app.request('/api/v1/bootstrap', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + minted.key, origin: 'https://evil.example' }
    }, env);
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });
});
