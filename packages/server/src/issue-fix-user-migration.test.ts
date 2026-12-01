import { describe, expect, it } from 'vitest';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import type { D1Database } from '@cloudflare/workers-types';

const migrationSources = import.meta.glob<string>('../migrations/*.sql', { query: '?raw', import: 'default', eager: true });
const migrationPaths = Object.keys(migrationSources).sort();
const MIGRATION = '0070_issue_fix_user.sql';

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

const NOW = '2026-10-17T08:00:00.000Z';
const INSERT_FIX = 'INSERT INTO issue_fixes (id, issue_id, owner_id, project, key_id, state, summary, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)';

describe(MIGRATION, () => {
  it('keeps every existing fix record and leaves its user empty', async () => {
    const { db, migrate } = await databaseBefore();
    await db.prepare('INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)').bind('u1', 'Owner', 'owner@x.test', NOW, NOW).run();
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('p1', 'u1', 'App', NOW).run();
    await db.prepare("INSERT INTO issue_groups (id, project_id, distill_state, created_at, last_seen_at) VALUES ('i1', 'p1', 'done', ?, ?)").bind(NOW, NOW).run();
    await db.prepare("INSERT INTO management_keys (id, owner_id, name, key_hash, prefix, readonly, created_at, scope) VALUES ('k1', 'u1', 'Agent', 'hash', 'abcd1234', 0, ?, 'triage')").bind(NOW).run();
    await db.prepare(INSERT_FIX).bind('f1', 'i1', 'u1', 'p1', 'k1', 'proposed', 'Guarded the cart.', NOW).run();
    await db.prepare(INSERT_FIX).bind('f2', 'i1', 'u1', 'p1', null, 'shipped', 'Shipped the guard.', NOW).run();

    await migrate();

    const rows = await db.prepare('SELECT id, key_id, state, summary, user_id FROM issue_fixes ORDER BY id').all();
    expect(rows.results).toEqual([
      { id: 'f1', key_id: 'k1', state: 'proposed', summary: 'Guarded the cart.', user_id: null },
      { id: 'f2', key_id: null, state: 'shipped', summary: 'Shipped the guard.', user_id: null }
    ]);
  });

  it('indexes the user column', async () => {
    const { db, migrate } = await databaseBefore();
    await migrate();
    const indexes = await db.prepare("SELECT name FROM pragma_index_list('issue_fixes')").all<{ name: string }>();
    expect(indexes.results.map((row) => row.name)).toContain('issue_fixes_user');
  });

  it('stores the signed-in user on a new record and clears it when the user is deleted', async () => {
    const { db, migrate } = await databaseBefore();
    await db.prepare('INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)').bind('u1', 'Owner', 'owner@x.test', NOW, NOW).run();
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('p1', 'u1', 'App', NOW).run();
    await db.prepare("INSERT INTO issue_groups (id, project_id, distill_state, created_at, last_seen_at) VALUES ('i1', 'p1', 'done', ?, ?)").bind(NOW, NOW).run();
    await migrate();

    await db.prepare('INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)').bind('u2', 'Member', 'member@x.test', NOW, NOW).run();
    await db.prepare('INSERT INTO issue_fixes (id, issue_id, owner_id, project, user_id, state, summary, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind('f3', 'i1', 'u1', 'p1', 'u2', 'shipped', 'Marked shipped.', NOW).run();
    expect(await db.prepare('SELECT user_id, key_id FROM issue_fixes WHERE id = ?').bind('f3').first()).toEqual({ user_id: 'u2', key_id: null });

    await db.exec('PRAGMA foreign_keys = ON');
    await db.prepare('DELETE FROM user WHERE id = ?').bind('u2').run();
    expect(await db.prepare('SELECT user_id FROM issue_fixes WHERE id = ?').bind('f3').first()).toEqual({ user_id: null });
  });
});
