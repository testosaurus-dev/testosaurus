import { describe, expect, it } from 'vitest';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import type { D1Database } from '@cloudflare/workers-types';

const migrationSources = import.meta.glob<string>('../migrations/*.sql', { query: '?raw', import: 'default', eager: true });
const migrationPaths = Object.keys(migrationSources).sort();
const MIGRATION = '0066_referrals_paused.sql';

async function apply(db: D1Database, path: string): Promise<void> {
  const statements = migrationSources[path].replace(/\r\n/g, '\n').split(';').map((s) => s.replace(/\s+/g, ' ').trim()).filter((s) => s.length > 0);
  for (const statement of statements) await db.exec(statement);
}

async function databaseBefore(): Promise<{ db: D1Database; migrate: () => Promise<void> }> {
  const mf = new Miniflare(convertV4MiniflareOptions({ modules: true, d1Databases: { DB: 'test' }, script: 'export default { fetch() { return new Response("ok"); } }' }));
  const db = (await mf.getD1Database('DB')) as unknown as D1Database;
  const target = migrationPaths.find((path) => path.endsWith(MIGRATION));
  if (!target) throw new Error('migration missing');
  for (const path of migrationPaths) if (path !== target && path < target) await apply(db, path);
  return { db, migrate: () => apply(db, target) };
}

describe(MIGRATION, () => {
  it('keeps every existing audit row and offer setting while widening the allowed actions', async () => {
    const { db, migrate } = await databaseBefore();
    const now = '2026-10-01T00:00:00.000Z';
    await db.prepare("INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES ('u1', 'U', 'u1@x.test', 1, ?, ?)").bind(now, now).run();
    for (const [index, action] of ['internal', 'extend', 'claim'].entries()) {
      await db
        .prepare('INSERT INTO account_access_audit (id, owner_id, operator_id, action, reason, payload_json, idempotency_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(`audit-${index}`, 'u1', 'op', action, `reason ${index}`, '{}', `key-${index}`, now)
        .run();
    }
    await db.prepare('UPDATE offer_settings SET admission_cap = 7 WHERE id = 1').run();
    await expect(db.prepare("INSERT INTO account_access_audit (id, owner_id, operator_id, action, reason, payload_json, idempotency_key, created_at) VALUES ('x', 'u1', 'op', 'end', 'r', '{}', 'key-end', ?)").bind(now).run()).rejects.toThrow();

    await migrate();

    const kept = await db.prepare('SELECT id, action, reason, idempotency_key FROM account_access_audit ORDER BY id').all<{ id: string; action: string; reason: string; idempotency_key: string }>();
    expect(kept.results).toEqual([
      { id: 'audit-0', action: 'internal', reason: 'reason 0', idempotency_key: 'key-0' },
      { id: 'audit-1', action: 'extend', reason: 'reason 1', idempotency_key: 'key-1' },
      { id: 'audit-2', action: 'claim', reason: 'reason 2', idempotency_key: 'key-2' }
    ]);
    const settings = await db.prepare('SELECT admission_cap, referrals_enabled FROM offer_settings WHERE id = 1').first<{ admission_cap: number; referrals_enabled: number }>();
    expect(settings).toEqual({ admission_cap: 7, referrals_enabled: 0 });
    for (const action of ['end', 'operator_confirm_email']) {
      await db.prepare('INSERT INTO account_access_audit (id, owner_id, operator_id, action, reason, payload_json, idempotency_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(`new-${action}`, 'u1', 'op', action, 'r', '{}', `key-${action}`, now).run();
    }
    await expect(db.prepare("INSERT INTO account_access_audit (id, owner_id, operator_id, action, reason, payload_json, idempotency_key, created_at) VALUES ('bad', 'u1', 'op', 'wipe', 'r', '{}', 'key-bad', ?)").bind(now).run()).rejects.toThrow();
    await expect(db.prepare("INSERT INTO account_access_audit (id, owner_id, operator_id, action, reason, payload_json, idempotency_key, created_at) VALUES ('dup', 'u1', 'op', 'claim', 'r', '{}', 'key-0', ?)").bind(now).run()).rejects.toThrow();
    await expect(db.prepare('UPDATE offer_settings SET referrals_enabled = 2 WHERE id = 1').run()).rejects.toThrow();
  });
});
