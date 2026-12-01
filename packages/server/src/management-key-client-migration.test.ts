import { describe, expect, it } from 'vitest';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import type { D1Database } from '@cloudflare/workers-types';

const migrationSources = import.meta.glob<string>('../migrations/*.sql', { query: '?raw', import: 'default', eager: true });
const migrationPaths = Object.keys(migrationSources).sort();
const MIGRATION = '0071_management_key_client.sql';
const NOW = '2026-10-19T08:00:00.000Z';

async function apply(db: D1Database, path: string): Promise<void> {
  const statements = migrationSources[path].replace(/\r\n/g, '\n').split(';').map((s) => s.replace(/\s+/g, ' ').trim()).filter((s) => s.length > 0);
  for (const statement of statements) await db.exec(statement);
}

async function databaseBefore(): Promise<{ db: D1Database; migrate: () => Promise<void> }> {
  const mf = new Miniflare(convertV4MiniflareOptions({ modules: true, d1Databases: { DB: 'test' }, script: 'export default { fetch() { return new Response("ok"); } }' }));
  const db = (await mf.getD1Database('DB')) as unknown as D1Database;
  const target = migrationPaths.find((path) => path.endsWith(MIGRATION));
  if (!target) throw new Error('migration missing');
  for (const path of migrationPaths) if (path < target) await apply(db, path);
  return { db, migrate: () => apply(db, target) };
}

function insertKey(db: D1Database, id: string, client: string | null) {
  return db.prepare('INSERT INTO management_keys (id, owner_id, name, key_hash, prefix, readonly, created_at, scope, client) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)')
    .bind(id, 'owner-1', id, `hash-${id}`, 'abcd1234', NOW, 'triage', client)
    .run();
}

describe(MIGRATION, () => {
  it('keeps every existing key with a null client, accepts the four slugs and null, and rejects anything else', async () => {
    const { db, migrate } = await databaseBefore();
    await db.prepare("INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES ('owner-1', 'O', 'o@x.test', 1, ?, ?)").bind(NOW, NOW).run();
    await db.prepare("INSERT INTO management_keys (id, owner_id, name, key_hash, prefix, readonly, created_at, scope) VALUES ('key-old', 'owner-1', 'old', 'hash-old', 'abcd1234', 1, ?, 'triage')").bind(NOW).run();

    await migrate();

    const before = await db.prepare('SELECT id, client FROM management_keys').all<{ id: string; client: string | null }>();
    expect(before.results).toEqual([{ id: 'key-old', client: null }]);
    for (const client of ['claude-code', 'codex', 'cursor', 'other', null]) await insertKey(db, `key-${client}`, client);
    await expect(insertKey(db, 'key-bad', 'vim')).rejects.toThrow();
    await expect(db.prepare("UPDATE management_keys SET client = 'emacs' WHERE id = 'key-old'").run()).rejects.toThrow();
    const count = await db.prepare('SELECT COUNT(*) AS c FROM management_keys').first<{ c: number }>();
    expect(count?.c).toBe(6);
  });
});
