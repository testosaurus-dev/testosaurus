import { describe, expect, it } from 'vitest';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import type { D1Database } from '@cloudflare/workers-types';

const migrationSources = import.meta.glob<string>('../migrations/*.sql', { query: '?raw', import: 'default', eager: true });
const migrationPaths = Object.keys(migrationSources).sort();
const MIGRATION = '0069_end_old_sessions.sql';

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
  it('ends every session from before the __Host- cookie rename and keeps the users', async () => {
    const { db, migrate } = await databaseBefore();
    const now = '2026-10-17T00:00:00.000Z';
    const expires = '2026-10-24T00:00:00.000Z';
    const insertSession = 'INSERT INTO session (id, expiresAt, token, createdAt, updatedAt, userId) VALUES (?, ?, ?, ?, ?, ?)';
    for (const id of ['u1', 'u2']) {
      await db.prepare('INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)').bind(id, id, `${id}@x.test`, now, now).run();
      await db.prepare(insertSession).bind(`s-${id}`, expires, `t-${id}`, now, now, id).run();
    }

    await migrate();

    const sessions = await db.prepare('SELECT COUNT(*) AS c FROM session').first<{ c: number }>();
    expect(sessions?.c).toBe(0);
    const users = await db.prepare('SELECT id FROM user ORDER BY id').all<{ id: string }>();
    expect(users.results.map((row) => row.id)).toEqual(['u1', 'u2']);
    await db.prepare(insertSession).bind('s-new', expires, 't-new', now, now, 'u1').run();
    const fresh = await db.prepare('SELECT userId FROM session').all<{ userId: string }>();
    expect(fresh.results).toEqual([{ userId: 'u1' }]);
  });
});
