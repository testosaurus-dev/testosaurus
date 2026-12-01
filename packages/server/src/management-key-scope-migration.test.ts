import { describe, expect, it } from 'vitest';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import type { D1Database } from '@cloudflare/workers-types';
import { createTestD1, seedUser } from './test-env';

const migrationSources = import.meta.glob<string>('../migrations/*.sql', { query: '?raw', import: 'default', eager: true });
const migrationPaths = Object.keys(migrationSources).sort();
const MIGRATION = '0067_mcp_agent_fixes_and_key_scope.sql';
const NOW = '2026-10-11T08:00:00.000Z';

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

async function seedIssue(db: D1Database, ownerId: string): Promise<{ projectId: string; issueId: string }> {
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('project-1', ownerId, 'App', NOW).run();
  await db.prepare("INSERT INTO issue_groups (id, project_id, distill_state, created_at, last_seen_at) VALUES ('issue-1', 'project-1', 'done', ?, ?)").bind(NOW, NOW).run();
  return { projectId: 'project-1', issueId: 'issue-1' };
}

function insertFix(db: D1Database, overrides: Partial<Record<'id' | 'state' | 'summary' | 'pr_url' | 'commit_sha', string | null>> = {}, ownerId = 'owner-1') {
  const row = { id: 'fix-1', state: 'proposed', summary: 'Guarded the empty cart.', pr_url: null, commit_sha: null, ...overrides };
  return db.prepare('INSERT INTO issue_fixes (id, issue_id, owner_id, project, key_id, state, summary, pr_url, commit_sha, tests_json, created_at) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)')
    .bind(row.id, 'issue-1', ownerId, 'project-1', row.state, row.summary, row.pr_url, row.commit_sha, '[]', NOW).run();
}

describe(MIGRATION, () => {
  it('keeps every existing key, backfills the scope from the readonly flag and stays append-only', async () => {
    const { db, migrate } = await databaseBefore();
    await db.prepare("INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES ('owner-1', 'O', 'o@x.test', 1, ?, ?)").bind(NOW, NOW).run();
    for (const [id, readonly] of [['key-full', 0], ['key-readonly', 1]] as const) {
      await db.prepare('INSERT INTO management_keys (id, owner_id, name, key_hash, prefix, readonly, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, 'owner-1', id, `hash-${id}`, 'abcd1234', readonly, NOW).run();
    }

    await migrate();

    const keys = await db.prepare('SELECT id, readonly, scope FROM management_keys ORDER BY id').all<{ id: string; readonly: number; scope: string }>();
    expect(keys.results).toEqual([
      { id: 'key-full', readonly: 0, scope: 'full' },
      { id: 'key-readonly', readonly: 1, scope: 'readonly' }
    ]);
    await db.prepare('INSERT INTO management_keys (id, owner_id, name, key_hash, prefix, readonly, created_at, scope) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind('key-triage', 'owner-1', 'triage', 'hash-triage', 'abcd1234', 1, NOW, 'triage').run();
    await expect(db.prepare("UPDATE management_keys SET scope = 'admin' WHERE id = 'key-full'").run()).rejects.toThrow();
  });
});

describe('issue_fixes table', () => {
  it('accepts a record and rejects an unknown state, an empty or oversized summary and a bad commit', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'fixes@x.test', 'password-12345', 'Fixes');
    await seedIssue(db, ownerId);
    await insertFix(db, { id: 'fix-ok', state: 'shipped', pr_url: 'https://github.com/o/r/pull/1', commit_sha: 'abcdef1' }, ownerId);
    await expect(insertFix(db, { id: 'fix-state', state: 'merged' }, ownerId)).rejects.toThrow();
    await expect(insertFix(db, { id: 'fix-empty', summary: '' }, ownerId)).rejects.toThrow();
    await expect(insertFix(db, { id: 'fix-long', summary: 'x'.repeat(2001) }, ownerId)).rejects.toThrow();
    await expect(insertFix(db, { id: 'fix-commit', commit_sha: 'abc' }, ownerId)).rejects.toThrow();
    const rows = await db.prepare('SELECT id FROM issue_fixes').all<{ id: string }>();
    expect(rows.results.map((row) => row.id)).toEqual(['fix-ok']);
  });

  it('is removed with its issue and keeps its row when the minting key is deleted', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'cascade@x.test', 'password-12345', 'Cascade');
    await seedIssue(db, ownerId);
    await db.prepare('INSERT INTO management_keys (id, owner_id, name, key_hash, prefix, readonly, created_at, scope) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind('key-1', ownerId, 'agent', 'hash-1', 'abcd1234', 1, NOW, 'triage').run();
    await db.prepare('INSERT INTO issue_fixes (id, issue_id, owner_id, project, key_id, state, summary, tests_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind('fix-1', 'issue-1', ownerId, 'project-1', 'key-1', 'proposed', 'Guarded.', '[]', NOW).run();
    await db.prepare("DELETE FROM management_keys WHERE id = 'key-1'").run();
    expect((await db.prepare('SELECT key_id FROM issue_fixes').first<{ key_id: string | null }>())?.key_id).toBeNull();
    await db.prepare("DELETE FROM issue_groups WHERE id = 'issue-1'").run();
    expect((await db.prepare('SELECT COUNT(*) AS total FROM issue_fixes').first<{ total: number }>())?.total).toBe(0);
  });
});
