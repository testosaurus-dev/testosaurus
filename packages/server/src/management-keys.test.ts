import { describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import type { D1Database } from '@cloudflare/workers-types';
import { createTestD1, seedUser } from './test-members';
import {
  createManagementKey,
  hashKey,
  listManagementKeys,
  resolveManagementKey,
  revokeManagementKey
} from './db/management-keys';
import type { ManagementKeyInfo } from './db/management-keys';
import { recordAudit } from './db/management-audit';
import { bearerGuard, managementKeysRoutes } from './management-keys';
import type { Env } from './types';

const session = { user: { id: 'u1', email: 'a@x.test' }, session: { id: 's1', expiresAt: new Date() } };
const auth = { api: { getSession: vi.fn().mockResolvedValue(session) } } as never;
const noSession = { api: { getSession: vi.fn().mockResolvedValue(null) } } as never;
const allow = { limit: async () => ({ success: true }) };

function mockDb(rows: Record<string, unknown> = {}) {
  const calls: Array<{ sql: string; args: unknown[] }> = [];
  const db = {
    prepare(sql: string) {
      return {
        bind(...args: unknown[]) {
          return {
            async run() {
              calls.push({ sql, args });
              const hit = Object.entries(rows).find(([key]) => sql.includes(key));
              return { meta: { changes: hit === undefined ? 1 : hit[1] === null ? 0 : 1 } };
            },
            async first() {
              calls.push({ sql, args });
              const hit = Object.entries(rows).find(([key]) => sql.includes(key));
              return (hit?.[1] ?? null) as Record<string, unknown> | null;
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
  return { db: db as unknown as D1Database, calls };
}

function guardApp() {
  const app = new Hono<{ Bindings: Env; Variables: { keyInfo: ManagementKeyInfo } }>();
  app.use('*', bearerGuard());
  app.get('/probe', (c) => c.json(c.get('keyInfo')));
  return app;
}

describe('0022 migration', () => {
  it('applies the management tables to a fresh database', async () => {
    const db = await createTestD1();
    const tables = (await db.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('management_keys', 'management_audit', 'bootstrap_tokens') ORDER BY name"
    ).bind().all()) as { results: Array<{ name: string }> };
    expect(tables.results.map((r) => r.name)).toEqual(['bootstrap_tokens', 'management_audit', 'management_keys']);
  });
});

describe('db/management-keys', () => {
  it('hashKey produces a stable 64-char lowercase hex digest', async () => {
    const h = await hashKey('sk_abc');
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashKey('sk_abc')).toBe(h);
    expect(await hashKey('sk_abd')).not.toBe(h);
  });

  it('createManagementKey stores only the hash and an 8-char prefix', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'mk1@x.test', 'password123', 'MK');
    const minted = await createManagementKey(db, ownerId, 'ci');
    expect(minted.key).toMatch(/^sk_[0-9a-f]{48}$/);
    expect(minted.prefix).toBe(minted.key.slice(3, 11));
    expect(minted.readonly).toBe(false);
    const row = (await db.prepare('SELECT key_hash, prefix, name, owner_id, readonly FROM management_keys WHERE id = ?')
      .bind(minted.id)
      .first()) as { key_hash: string; prefix: string; name: string; owner_id: string; readonly: number };
    expect(row.key_hash).toBe(await hashKey(minted.key));
    expect(row.key_hash).not.toContain(minted.key);
    expect(row.prefix).toBe(minted.prefix);
    expect(row.name).toBe('ci');
    expect(row.owner_id).toBe(ownerId);
    expect(Number(row.readonly)).toBe(0);
  });

  it('createManagementKey stores the readonly flag when requested', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'mk1r@x.test', 'password123', 'MK');
    const minted = await createManagementKey(db, ownerId, 'agent', true);
    expect(minted.readonly).toBe(true);
    const row = (await db.prepare('SELECT readonly FROM management_keys WHERE id = ?')
      .bind(minted.id)
      .first()) as { readonly: number };
    expect(Number(row.readonly)).toBe(1);
    expect(await resolveManagementKey(db, minted.key)).toEqual({ id: minted.id, ownerId, readonly: true });
  });

  it('listManagementKeys returns owned rows newest first, never hashes or raw keys', async () => {
    const db = await createTestD1();
    const u1 = await seedUser(db, 'mk2@x.test', 'password123', 'MK');
    const u2 = await seedUser(db, 'mk3@x.test', 'password123', 'MK');
    const a = await createManagementKey(db, u1, 'one');
    const b = await createManagementKey(db, u1, 'two');
    await createManagementKey(db, u2, 'other');
    const keys = await listManagementKeys(db, u1);
    expect(keys.map((k) => k.name)).toEqual(['two', 'one']);
    expect(keys[0]).toMatchObject({ id: b.id, ownerId: u1, prefix: b.prefix, revokedAt: null, lastUsedAt: null });
    expect(keys[1]).toMatchObject({ id: a.id, ownerId: u1, prefix: a.prefix });
    expect(JSON.stringify(keys)).not.toContain('sk_');
    expect(JSON.stringify(keys)).not.toContain('key_hash');
  });

  it('resolveManagementKey round-trips a live key and returns null after revoke', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'mk4@x.test', 'password123', 'MK');
    const minted = await createManagementKey(db, ownerId, 'ci');
    expect(await resolveManagementKey(db, minted.key)).toEqual({ id: minted.id, ownerId, readonly: false });
    expect(await revokeManagementKey(db, ownerId, minted.id)).toBe(true);
    expect(await resolveManagementKey(db, minted.key)).toBeNull();
  });

  it('resolveManagementKey returns null for unknown keys and revoke ignores other owners', async () => {
    const db = await createTestD1();
    const u1 = await seedUser(db, 'mk5@x.test', 'password123', 'MK');
    const u2 = await seedUser(db, 'mk6@x.test', 'password123', 'MK');
    expect(await resolveManagementKey(db, 'sk_' + 'a'.repeat(48))).toBeNull();
    const minted = await createManagementKey(db, u1, 'ci');
    expect(await revokeManagementKey(db, u2, minted.id)).toBe(false);
    expect(await revokeManagementKey(db, u1, 'missing-id')).toBe(false);
    expect(await resolveManagementKey(db, minted.key)).toEqual({ id: minted.id, ownerId: u1, readonly: false });
  });

  it('recordAudit writes a management_audit row', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'mk7@x.test', 'password123', 'MK');
    const minted = await createManagementKey(db, ownerId, 'ci');
    await recordAudit(db, minted.id, 'key.minted', minted.id, { name: 'ci' });
    const row = (await db.prepare('SELECT key_id, action, target, payload_json FROM management_audit WHERE action = ?')
      .bind('key.minted')
      .first()) as { key_id: string; action: string; target: string; payload_json: string };
    expect(row.key_id).toBe(minted.id);
    expect(row.target).toBe(minted.id);
    expect(JSON.parse(row.payload_json)).toEqual({ name: 'ci' });
  });
});

describe('management keys routes', () => {
  it('GET lists keys for the session owner without hashes or full keys', async () => {
    const { db, calls } = mockDb({
      'FROM management_keys': [
        { id: 'mk1', owner_id: 'u1', name: 'ci', prefix: 'a1b2c3d4', created_at: '2026-08-01T00:00:00Z', revoked_at: null, last_used_at: '2026-08-02T00:00:00Z' }
      ]
    });
    const res = await managementKeysRoutes(auth as never).request('/management/keys', {}, { DB: db, MINT_LIMITER: allow } as never);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: Array<{ id: string; name: string; prefix: string; readonly: boolean; createdAt: string; lastUsedAt: string | null; revokedAt: string | null }> };
    expect(body.items).toEqual([
      { id: 'mk1', name: 'ci', prefix: 'a1b2c3d4', readonly: false, client: null, createdAt: '2026-08-01T00:00:00Z', lastUsedAt: '2026-08-02T00:00:00Z', revokedAt: null }
    ]);
    expect(JSON.stringify(body)).not.toContain('sk_');
    expect(JSON.stringify(body)).not.toContain('key_hash');
    expect(calls.some((c) => c.sql.includes('FROM management_keys') && c.sql.includes('WHERE owner_id = ?'))).toBe(true);
  });

  it('GET requires a session', async () => {
    const { db } = mockDb();
    const res = await managementKeysRoutes(noSession).request('/management/keys', {}, { DB: db, MINT_LIMITER: allow } as never);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'unauthorized' });
  });

  it('POST mints a key, returns the plaintext once, and stores only its hash', async () => {
    const { db, calls } = mockDb();
    const res = await managementKeysRoutes(auth as never).request('/management/keys', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'ci' })
    }, { DB: db, MINT_LIMITER: allow } as never);
    expect(res.status).toBe(201);
    const body = (await res.json()) as { id: string; name: string; key: string; prefix: string; createdAt: string };
    expect(body.key).toMatch(/^sk_[0-9a-f]{48}$/);
    expect(body.name).toBe('ci');
    expect(body.prefix).toBe(body.key.slice(3, 11));
    const insert = calls.find((c) => c.sql.includes('INSERT INTO management_keys'));
    expect(insert!.args[3]).toMatch(/^[0-9a-f]{64}$/);
    expect(insert!.args).not.toContain(body.key);
    const audit = calls.find((c) => c.sql.includes('INSERT INTO management_audit'));
    expect(audit!.args).toContain('key.minted');
    expect(JSON.stringify(audit!.args)).not.toContain(body.key);
  });

  it('POST mints a readonly key when readonly is set in the body', async () => {
    const { db, calls } = mockDb();
    const res = await managementKeysRoutes(auth as never).request('/management/keys', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'agent', readonly: true })
    }, { DB: db, MINT_LIMITER: allow } as never);
    expect(res.status).toBe(201);
    const body = (await res.json()) as { key: string; readonly: boolean };
    expect(body.readonly).toBe(true);
    const insert = calls.find((c) => c.sql.includes('INSERT INTO management_keys'));
    expect(insert!.args[5]).toBe(1);
    const audit = calls.find((c) => c.sql.includes('INSERT INTO management_audit'));
    expect(JSON.parse(audit!.args[4] as string)).toEqual({ name: 'agent', readonly: true });
  });

  it('POST requires a name', async () => {
    const { db } = mockDb();
    const res = await managementKeysRoutes(auth as never).request('/management/keys', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: '  ' })
    }, { DB: db, MINT_LIMITER: allow } as never);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'name required' });
  });

  it('POST returns 429 on the 6th mint within the rate-limit window', async () => {
    const { db } = mockDb();
    let used = 0;
    const limiter = { limit: vi.fn().mockImplementation(async () => ({ success: used++ < 5 })) };
    const router = managementKeysRoutes(auth as never);
    for (let i = 0; i < 5; i++) {
      const res = await router.request('/management/keys', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: `k${i}` })
      }, { DB: db, MINT_LIMITER: limiter } as never);
      expect(res.status).toBe(201);
    }
    const sixth = await router.request('/management/keys', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'k5' })
    }, { DB: db, MINT_LIMITER: limiter } as never);
    expect(sixth.status).toBe(429);
    expect(limiter.limit).toHaveBeenCalledTimes(6);
    expect(limiter.limit).toHaveBeenCalledWith({ key: 'u1' });
  });

  it('DELETE revokes a key and writes the audit row', async () => {
    const { db, calls } = mockDb({ 'UPDATE management_keys': { ok: true } });
    const res = await managementKeysRoutes(auth as never).request('/management/keys/mk1', { method: 'DELETE' }, { DB: db, MINT_LIMITER: allow } as never);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(calls.some((c) => c.sql.includes('UPDATE management_keys SET revoked_at'))).toBe(true);
    const audit = calls.find((c) => c.sql.includes('INSERT INTO management_audit'));
    expect(audit!.args).toContain('key.revoked');
  });

  it('DELETE returns 404 for an unknown or already revoked key', async () => {
    const { db } = mockDb({ 'UPDATE management_keys': null });
    const res = await managementKeysRoutes(auth as never).request('/management/keys/mk1', { method: 'DELETE' }, { DB: db, MINT_LIMITER: allow } as never);
    expect(res.status).toBe(404);
  });

  it('DELETE requires a session', async () => {
    const { db } = mockDb();
    const res = await managementKeysRoutes(noSession).request('/management/keys/mk1', { method: 'DELETE' }, { DB: db, MINT_LIMITER: allow } as never);
    expect(res.status).toBe(401);
  });

  it('mint -> bearer resolve -> revoke kills the key end to end', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'mk8@x.test', 'password123', 'MK');
    const ownerAuth = { api: { getSession: vi.fn().mockResolvedValue({ user: { id: ownerId, email: 'mk8@x.test' }, session: { id: 's1', expiresAt: new Date() } }) } } as never;
    const env = { DB: db, MINT_LIMITER: allow } as never;
    const router = managementKeysRoutes(ownerAuth);
    const mint = await router.request('/management/keys', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'ci' })
    }, env);
    expect(mint.status).toBe(201);
    const minted = (await mint.json()) as { id: string; key: string };
    expect(await resolveManagementKey(db, minted.key)).toEqual({ id: minted.id, ownerId, readonly: false });
    const probe = await guardApp().request('/probe', { headers: { authorization: 'Bearer ' + minted.key } }, { DB: db } as never);
    expect(probe.status).toBe(200);
    expect(await probe.json()).toEqual({ id: minted.id, ownerId, readonly: false });
    const del = await router.request('/management/keys/' + minted.id, { method: 'DELETE' }, env);
    expect(del.status).toBe(200);
    expect(await resolveManagementKey(db, minted.key)).toBeNull();
    const revokedProbe = await guardApp().request('/probe', { headers: { authorization: 'Bearer ' + minted.key } }, { DB: db } as never);
    expect(revokedProbe.status).toBe(401);
    expect(await revokedProbe.json()).toEqual({ error: 'unauthorized' });
  });
});

describe('bearerGuard', () => {
  it('rejects missing, malformed, unknown, and revoked credentials with the same 401', async () => {
    const cases: Array<{ name: string; headers: Record<string, string>; rows: Record<string, unknown> }> = [
      { name: 'missing', headers: {}, rows: {} },
      { name: 'malformed', headers: { authorization: 'Basic dXNlcjpwYXNz' }, rows: {} },
      { name: 'wrong prefix', headers: { authorization: 'Bearer st_abc' }, rows: {} },
      { name: 'unknown key', headers: { authorization: 'Bearer sk_' + 'a'.repeat(48) }, rows: { key_hash: null } },
      { name: 'revoked key', headers: { authorization: 'Bearer sk_' + 'b'.repeat(48) }, rows: { key_hash: null } }
    ];
    for (const c of cases) {
      const { db } = mockDb(c.rows);
      const res = await guardApp().request('/probe', { headers: c.headers }, { DB: db } as never);
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: 'unauthorized' });
    }
  });

  it('accepts a live key, sets keyInfo, and touches last_used_at', async () => {
    const { db, calls } = mockDb({ key_hash: { id: 'mk1', owner_id: 'u1' } });
    const res = await guardApp().request('/probe', { headers: { authorization: 'Bearer sk_' + 'c'.repeat(48) } }, { DB: db } as never);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: 'mk1', ownerId: 'u1', readonly: false });
    expect(calls.some((c) => c.sql.includes('UPDATE management_keys SET last_used_at'))).toBe(true);
  });
});
