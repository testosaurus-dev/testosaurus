import { describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createTestD1, seedUser } from './test-env';
import { createManagementKey, hashKey, listManagementKeys, resolveManagementKey } from './db/management-keys';
import { managementKeysRoutes } from './management-keys';

const allow = { limit: async () => ({ success: true }) };

async function fixture(): Promise<{ db: D1Database; ownerId: string; post: (body: unknown) => Promise<Response>; list: () => Promise<Response> }> {
  const db = await createTestD1();
  const ownerId = await seedUser(db, 'scope@x.test', 'password-12345', 'Scope');
  const auth = { api: { getSession: vi.fn().mockResolvedValue({ user: { id: ownerId, email: 'scope@x.test' }, session: { id: 's1', expiresAt: new Date() } }) } } as never;
  const router = managementKeysRoutes(auth);
  const env = { DB: db, MINT_LIMITER: allow } as never;
  return {
    db,
    ownerId,
    post: async (body) => router.request('/management/keys', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, env),
    list: async () => router.request('/management/keys', {}, env)
  };
}

describe('management key scopes in the database', () => {
  it('stores full, readonly and triage keys and resolves them for the bearer guard', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'scope-db@x.test', 'password-12345', 'Scope');
    const full = await createManagementKey(db, ownerId, 'full');
    const readonly = await createManagementKey(db, ownerId, 'readonly', true);
    const triage = await createManagementKey(db, ownerId, 'triage', true, true);
    expect([full.scope, readonly.scope, triage.scope]).toEqual(['full', 'readonly', 'triage']);
    expect(triage.readonly).toBe(true);
    expect(await resolveManagementKey(db, full.key)).toEqual({ id: full.id, ownerId, readonly: false });
    expect(await resolveManagementKey(db, readonly.key)).toEqual({ id: readonly.id, ownerId, readonly: true });
    expect(await resolveManagementKey(db, triage.key)).toEqual({ id: triage.id, ownerId, readonly: true, triage: true });
    const rows = await db.prepare('SELECT name, readonly, scope FROM management_keys ORDER BY name').all<{ name: string; readonly: number; scope: string }>();
    expect(rows.results).toEqual([
      { name: 'full', readonly: 0, scope: 'full' },
      { name: 'readonly', readonly: 1, scope: 'readonly' },
      { name: 'triage', readonly: 1, scope: 'triage' }
    ]);
  });

  it('never stores a triage key as writable even when the readonly flag is left off', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'scope-safe@x.test', 'password-12345', 'Scope');
    const minted = await createManagementKey(db, ownerId, 'triage', false, true);
    expect(minted.readonly).toBe(true);
    expect(await resolveManagementKey(db, minted.key)).toMatchObject({ readonly: true, triage: true });
  });

  it('lists the scope of every key', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'scope-list@x.test', 'password-12345', 'Scope');
    await createManagementKey(db, ownerId, 'a-full');
    await new Promise((resolve) => setTimeout(resolve, 5));
    await createManagementKey(db, ownerId, 'b-triage', true, true);
    const keys = await listManagementKeys(db, ownerId);
    expect(keys.map((key) => [key.name, key.scope, key.readonly])).toEqual([['b-triage', 'triage', true], ['a-full', 'full', false]]);
  });
});

describe('a key whose scope column disagrees with its readonly flag', () => {
  async function seedRaw(db: D1Database, ownerId: string, name: string, readonly: number, scope: string | null): Promise<void> {
    const columns = scope === null ? '(id, owner_id, name, key_hash, prefix, readonly, created_at)' : '(id, owner_id, name, key_hash, prefix, readonly, created_at, scope)';
    const marks = scope === null ? '?, ?, ?, ?, ?, ?, ?' : '?, ?, ?, ?, ?, ?, ?, ?';
    await db.prepare(`INSERT INTO management_keys ${columns} VALUES (${marks})`)
      .bind(`id-${name}`, ownerId, name, await hashKey(`sk_${name}`), 'abcd1234', readonly, '2026-10-11T08:00:00.000Z', ...(scope === null ? [] : [scope]))
      .run();
  }

  it('lists the readonly flag as the scope, so a read-only key minted without a scope is never shown as full', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'scope-drift@x.test', 'password-12345', 'Scope');
    await seedRaw(db, ownerId, 'a-legacy-readonly', 1, null);
    await seedRaw(db, ownerId, 'b-triage', 1, 'triage');
    await seedRaw(db, ownerId, 'c-readonly', 1, 'readonly');
    await seedRaw(db, ownerId, 'd-full', 0, null);
    await seedRaw(db, ownerId, 'e-writable-stale-scope', 0, 'readonly');
    const keys = await listManagementKeys(db, ownerId);
    expect(keys.map((key) => [key.name, key.readonly, key.scope]).sort()).toEqual([
      ['a-legacy-readonly', true, 'readonly'],
      ['b-triage', true, 'triage'],
      ['c-readonly', true, 'readonly'],
      ['d-full', false, 'full'],
      ['e-writable-stale-scope', false, 'full']
    ]);
  });

  it('resolves such a key as read-only without the triage allowance', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'scope-resolve@x.test', 'password-12345', 'Scope');
    await seedRaw(db, ownerId, 'legacy-readonly', 1, null);
    expect(await resolveManagementKey(db, 'sk_legacy-readonly')).toEqual({ id: 'id-legacy-readonly', ownerId, readonly: true });
  });

  it('returns the effective scope from GET /management/keys', async () => {
    const f = await fixture();
    await seedRaw(f.db, f.ownerId, 'legacy-readonly', 1, null);
    const body = (await (await f.list()).json()) as { items: Array<{ name: string; scope: string; readonly: boolean }> };
    expect(body.items.map((item) => [item.name, item.scope, item.readonly])).toEqual([['legacy-readonly', 'readonly', true]]);
  });
});

describe('POST /management/keys scope', () => {
  it('mints a triage key that is read-only for every other write path', async () => {
    const f = await fixture();
    const res = await f.post({ name: 'coding agent', scope: 'triage' });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { id: string; key: string; scope: string; readonly: boolean };
    expect(body).toMatchObject({ scope: 'triage', readonly: true });
    expect(await resolveManagementKey(f.db, body.key)).toEqual({ id: body.id, ownerId: f.ownerId, readonly: true, triage: true });
    const audit = await f.db.prepare("SELECT payload_json FROM management_audit WHERE action = 'key.minted'").first<{ payload_json: string }>();
    expect(JSON.parse(audit!.payload_json)).toEqual({ name: 'coding agent', readonly: true, scope: 'triage' });
  });

  it('mints full and readonly keys from the scope and keeps accepting the readonly boolean', async () => {
    const f = await fixture();
    const results = [];
    for (const body of [{ name: 'a', scope: 'full' }, { name: 'b', scope: 'readonly' }, { name: 'c', readonly: true }, { name: 'd' }]) {
      const res = await f.post(body);
      expect(res.status).toBe(201);
      const minted = (await res.json()) as { scope: string; readonly: boolean };
      results.push([minted.scope, minted.readonly]);
    }
    expect(results).toEqual([['full', false], ['readonly', true], ['readonly', true], ['full', false]]);
  });

  it('rejects an unknown scope and a full scope combined with readonly', async () => {
    const f = await fixture();
    for (const body of [{ name: 'x', scope: 'admin' }, { name: 'x', scope: 7 }, { name: 'x', scope: 'full', readonly: true }]) {
      const res = await f.post(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    expect((await f.db.prepare('SELECT COUNT(*) AS total FROM management_keys').first<{ total: number }>())?.total).toBe(0);
  });

  it('lists each key with its scope and never a hash', async () => {
    const f = await fixture();
    await f.post({ name: 'a', scope: 'triage' });
    await f.post({ name: 'b' });
    const res = await f.list();
    const body = (await res.json()) as { items: Array<{ name: string; scope: string; readonly: boolean }> };
    expect(body.items.map((item) => [item.name, item.scope, item.readonly]).sort()).toEqual([['a', 'triage', true], ['b', 'full', false]]);
    expect(JSON.stringify(body)).not.toContain('key_hash');
  });
});
