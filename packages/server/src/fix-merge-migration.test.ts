import { describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { databaseBefore } from './migration-test-kit';
import { FIX_BRIDGE_SUMMARY } from './fix-merge-types';

const SCHEMA = '0076_fix_merges.sql';
const BACKFILL = '0077_fix_bridge_backfill.sql';
const sources = import.meta.glob<string>('../migrations/*.sql', { query: '?raw', import: 'default', eager: true });

const NOW = '2026-10-23T08:00:00.000Z';
const PR = 'https://github.com/acme/shop/pull';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const OLD_FIX_INSERT = 'INSERT INTO issue_fixes (id, issue_id, owner_id, project, key_id, user_id, state, summary, pr_url, commit_sha, tests_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)';

async function applyBackfill(db: D1Database): Promise<void> {
  const path = Object.keys(sources).find((name) => name.endsWith(BACKFILL));
  if (!path) throw new Error('migration missing');
  const statements = sources[path].replace(/\r\n/g, '\n').split(';').map((s) => s.replace(/\s+/g, ' ').trim()).filter((s) => s.length > 0);
  for (const statement of statements) await db.exec(statement);
}

async function migrated(seed: (db: D1Database) => Promise<void> = async () => undefined): Promise<D1Database> {
  const { db, migrate } = await databaseBefore(SCHEMA);
  await db.exec('PRAGMA foreign_keys = ON');
  await seedWorkspace(db);
  await seed(db);
  await migrate();
  await applyBackfill(db);
  return db;
}

async function seedWorkspace(db: D1Database): Promise<void> {
  await db.prepare('INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)').bind('u1', 'Owner', 'owner@x.test', NOW, NOW).run();
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, github_repo) VALUES (?, ?, ?, ?, ?)').bind('p1', 'u1', 'Shop', NOW, 'acme/shop').run();
  await db.prepare("INSERT INTO issue_groups (id, project_id, distill_state, created_at, last_seen_at) VALUES ('i1', 'p1', 'done', ?, ?)").bind(NOW, NOW).run();
  await db.prepare("INSERT INTO issue_groups (id, project_id, distill_state, created_at, last_seen_at, merged_into_id) VALUES ('i2', 'p1', 'done', ?, ?, 'i1')").bind(NOW, NOW).run();
  await db.prepare("INSERT INTO issue_groups (id, project_id, distill_state, created_at, last_seen_at) VALUES ('i3', 'p1', 'done', ?, ?)").bind(NOW, NOW).run();
}

interface RunSeed {
  id: string;
  issueId: string | null;
  status: string;
  prUrl: string | null;
  createdAt: string;
  updatedAt?: string;
  revisionJson?: string | null;
  testsJson?: string | null;
}

async function seedRun(db: D1Database, run: RunSeed): Promise<void> {
  const settled = run.status === 'completed' || run.status === 'failed' || run.status === 'canceled' ? 1 : 0;
  await db.prepare(`INSERT INTO coding_runs (id, owner_id, project_id, submission_id, issue_id, role_slug, role_json, repo, base_sha, period, status, max_run_micros, refunded, pull_request_url, revision_json, tests_json, created_at, updated_at, expires_at)
    VALUES (?, 'u1', 'p1', ?, ?, 'fix', '{}', 'acme/shop', ?, '2026-10', ?, 1000000, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(run.id, `s-${run.id}`, run.issueId, 'a'.repeat(40), run.status, settled, run.prUrl, run.revisionJson ?? null, run.testsJson ?? null, run.createdAt, run.updatedAt ?? run.createdAt, run.createdAt)
    .run();
}

interface BridgeRow {
  id: string;
  issue_id: string;
  owner_id: string;
  project: string;
  key_id: string | null;
  user_id: string | null;
  state: string;
  summary: string;
  pr_url: string;
  commit_sha: string | null;
  tests_json: string;
  created_at: string;
  source: string;
  coding_run_id: string;
  merged_at: string | null;
  merge_commit_sha: string | null;
}

async function bridgeRows(db: D1Database): Promise<BridgeRow[]> {
  return (await db.prepare("SELECT * FROM issue_fixes WHERE source = 'coding_run' ORDER BY coding_run_id").all<BridgeRow>()).results;
}

const LONG_COMMAND = `npm test -- ${'x'.repeat(240)}`;
const SIX_TESTS = JSON.stringify([
  { command: 'npm test', exitCode: 0, output: 'ok' },
  { command: 'npm run lint', exitCode: 1, output: 'one warning' },
  { command: LONG_COMMAND, exitCode: 0, output: 'ok' },
  { command: 'npm run e2e', exitCode: 2, output: 'flaky' },
  { command: 'npm run typecheck', exitCode: 0, output: 'ok' },
  { command: 'npm run sixth', exitCode: 0, output: 'ok' }
]);

describe(`${SCHEMA} and ${BACKFILL}`, () => {
  it('backfills one proposed row per completed root run with a pull request, and none for revisions, failed, running or unpublished runs', async () => {
    const db = await migrated(async (seeded) => {
      await seedRun(seeded, { id: 'r-root', issueId: 'i1', status: 'completed', prUrl: `${PR}/1`, createdAt: '2026-10-01T10:00:00.000Z', updatedAt: '2026-10-01T10:20:00.000Z', testsJson: SIX_TESTS });
      await seedRun(seeded, { id: 'r-revision', issueId: 'i1', status: 'completed', prUrl: `${PR}/1`, createdAt: '2026-10-02T10:00:00.000Z', revisionJson: '{"feedback":"tighten it"}' });
      await seedRun(seeded, { id: 'r-revision-scrubbed', issueId: 'i1', status: 'completed', prUrl: `${PR}/1`, createdAt: '2026-10-03T10:00:00.000Z' });
      await seedRun(seeded, { id: 'r-failed', issueId: 'i3', status: 'failed', prUrl: null, createdAt: '2026-10-04T10:00:00.000Z' });
      await seedRun(seeded, { id: 'r-failed-pr', issueId: 'i3', status: 'failed', prUrl: `${PR}/7`, createdAt: '2026-10-04T11:00:00.000Z' });
      await seedRun(seeded, { id: 'r-running', issueId: 'i3', status: 'running', prUrl: `${PR}/8`, createdAt: '2026-10-05T10:00:00.000Z' });
      await seedRun(seeded, { id: 'r-publishing', issueId: 'i2', status: 'publishing', prUrl: null, createdAt: '2026-10-05T11:00:00.000Z' });
      await seedRun(seeded, { id: 'r-no-pr', issueId: 'i3', status: 'completed', prUrl: null, createdAt: '2026-10-06T10:00:00.000Z' });
      await seedRun(seeded, { id: 'r-no-issue', issueId: null, status: 'completed', prUrl: `${PR}/9`, createdAt: '2026-10-06T11:00:00.000Z' });
      await seedRun(seeded, { id: 'r-lost-issue', issueId: 'gone', status: 'completed', prUrl: `${PR}/10`, createdAt: '2026-10-06T12:00:00.000Z' });
    });

    const rows = await bridgeRows(db);
    expect(rows.map((row) => row.coding_run_id)).toEqual(['r-root']);
    const [row] = rows;
    expect(row.id).toMatch(UUID);
    expect(row).toMatchObject({
      issue_id: 'i1',
      owner_id: 'u1',
      project: 'p1',
      key_id: null,
      user_id: null,
      state: 'proposed',
      summary: FIX_BRIDGE_SUMMARY,
      pr_url: `${PR}/1`,
      commit_sha: null,
      created_at: '2026-10-01T10:20:00.000Z',
      merged_at: null,
      merge_commit_sha: null
    });
    expect(JSON.parse(row.tests_json)).toEqual([
      { command: 'npm test', passed: true },
      { command: 'npm run lint', passed: false },
      { command: LONG_COMMAND.slice(0, 200), passed: true },
      { command: 'npm run e2e', passed: false },
      { command: 'npm run typecheck', passed: true }
    ]);
  });

  it('files a run of a merged issue under the family root and stores no tests when the run kept none or unreadable ones', async () => {
    const db = await migrated(async (seeded) => {
      await seedRun(seeded, { id: 'r-merged', issueId: 'i2', status: 'completed', prUrl: `${PR}/2`, createdAt: '2026-10-07T10:00:00.000Z' });
      await seedRun(seeded, { id: 'r-scrubbed', issueId: 'i3', status: 'completed', prUrl: `${PR}/3`, createdAt: '2026-10-07T11:00:00.000Z', testsJson: null });
      await seedRun(seeded, { id: 'r-unreadable', issueId: 'i3', status: 'completed', prUrl: `${PR}/4`, createdAt: '2026-10-07T12:00:00.000Z', testsJson: 'not json' });
    });

    const rows = await bridgeRows(db);
    expect(rows.map((row) => [row.coding_run_id, row.issue_id, JSON.parse(row.tests_json)])).toEqual([
      ['r-merged', 'i1', []],
      ['r-scrubbed', 'i3', []],
      ['r-unreadable', 'i3', []]
    ]);
    expect(new Set(rows.map((row) => row.id)).size).toBe(3);
  });

  it('keeps every existing fix record, leaves its new columns empty and adds nothing when the backfill runs again', async () => {
    const db = await migrated(async (seeded) => {
      await seeded.prepare(OLD_FIX_INSERT).bind('f-agent', 'i1', 'u1', 'p1', null, null, 'proposed', 'Guarded the cart.', `${PR}/1`, null, '[]', '2026-10-01T09:00:00.000Z').run();
      await seedRun(seeded, { id: 'r-root', issueId: 'i1', status: 'completed', prUrl: `${PR}/1`, createdAt: '2026-10-01T10:00:00.000Z' });
    });

    expect(await db.prepare("SELECT id, state, summary, source, coding_run_id, merged_at, merge_commit_sha FROM issue_fixes WHERE id = 'f-agent'").first()).toEqual({
      id: 'f-agent',
      state: 'proposed',
      summary: 'Guarded the cart.',
      source: null,
      coding_run_id: null,
      merged_at: null,
      merge_commit_sha: null
    });
    await applyBackfill(db);
    expect(await db.prepare('SELECT COUNT(*) AS n FROM issue_fixes').first('n')).toBe(2);
  });

  it('refuses a second row for the same run and state, and a second merge row for the same issue and pull request', async () => {
    const db = await migrated(async (seeded) => {
      await seedRun(seeded, { id: 'r-root', issueId: 'i1', status: 'completed', prUrl: `${PR}/1`, createdAt: '2026-10-01T10:00:00.000Z' });
    });
    const insert = 'INSERT INTO issue_fixes (id, issue_id, owner_id, project, state, summary, pr_url, created_at, source, coding_run_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)';

    await expect(db.prepare(insert).bind('f-dup', 'i1', 'u1', 'p1', 'proposed', 'Again.', `${PR}/1`, NOW, 'coding_run', 'r-root').run()).rejects.toThrow(/UNIQUE/);
    await db.prepare(insert).bind('f-shipped', 'i1', 'u1', 'p1', 'shipped', 'Merged.', `${PR}/1`, NOW, 'merge', 'r-root').run();
    await expect(db.prepare(insert).bind('f-shipped-2', 'i1', 'u1', 'p1', 'shipped', 'Merged again.', `${PR}/1`, NOW, 'merge', null).run()).rejects.toThrow(/UNIQUE/);
    await db.prepare(insert).bind('f-person', 'i1', 'u1', 'p1', 'shipped', 'Deployed.', `${PR}/1`, NOW, null, null).run();
    await db.prepare(insert).bind('f-other-pr', 'i1', 'u1', 'p1', 'shipped', 'Merged.', `${PR}/11`, NOW, 'merge', null).run();
    expect(await db.prepare("SELECT COUNT(*) AS n FROM issue_fixes WHERE source = 'merge'").first('n')).toBe(2);
  });

  it('checks the new fix columns and the app switches', async () => {
    const db = await migrated();
    const insert = 'INSERT INTO issue_fixes (id, issue_id, owner_id, project, state, summary, created_at, source, merge_commit_sha) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)';

    await expect(db.prepare(insert).bind('f-bad-source', 'i1', 'u1', 'p1', 'proposed', 'Fix.', NOW, 'agent', null).run()).rejects.toThrow(/CHECK/);
    await expect(db.prepare(insert).bind('f-short-sha', 'i1', 'u1', 'p1', 'shipped', 'Fix.', NOW, 'merge', 'abc1234').run()).rejects.toThrow(/CHECK/);
    await db.prepare(insert).bind('f-sha', 'i1', 'u1', 'p1', 'shipped', 'Fix.', NOW, 'merge', 'b'.repeat(40)).run();
    await expect(db.prepare('UPDATE projects SET merge_detection = 2 WHERE id = ?').bind('p1').run()).rejects.toThrow(/CHECK/);
    await expect(db.prepare('UPDATE projects SET mark_shipped_on_merge = -1 WHERE id = ?').bind('p1').run()).rejects.toThrow(/CHECK/);
    expect(await db.prepare('SELECT merge_detection, mark_shipped_on_merge FROM projects WHERE id = ?').bind('p1').first()).toEqual({ merge_detection: 1, mark_shipped_on_merge: 0 });
  });

  it('lets the Worker before H1 insert fixes and apps with its own columns, which take the defaults', async () => {
    const db = await migrated();

    await db.prepare(OLD_FIX_INSERT).bind('f-old-worker', 'i3', 'u1', 'p1', null, 'u1', 'shipped', 'Marked as shipped from the dashboard.', null, 'abcdef1', '[{"command":"npm test","passed":true}]', NOW).run();
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('p2', 'u1', 'Second', NOW).run();

    expect(await db.prepare("SELECT source, coding_run_id, merged_at, merge_commit_sha FROM issue_fixes WHERE id = 'f-old-worker'").first()).toEqual({ source: null, coding_run_id: null, merged_at: null, merge_commit_sha: null });
    expect(await db.prepare("SELECT merge_detection, mark_shipped_on_merge FROM projects WHERE id = 'p2'").first()).toEqual({ merge_detection: 1, mark_shipped_on_merge: 0 });
  });

  it('keeps one merge check per issue and pull request, with an open outcome by default, and removes it with its fix', async () => {
    const db = await migrated(async (seeded) => {
      await seedRun(seeded, { id: 'r-root', issueId: 'i1', status: 'completed', prUrl: `${PR}/1`, createdAt: '2026-10-01T10:00:00.000Z' });
    });
    const fixId = (await db.prepare("SELECT id FROM issue_fixes WHERE coding_run_id = 'r-root'").first<string>('id'))!;
    const insert = 'INSERT INTO fix_merge_checks (fix_id, issue_id, owner_id, project_id, repo, pr_number, coding_run_id, next_check_at, created_at, outcome) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)';

    await db.prepare('INSERT INTO fix_merge_checks (fix_id, issue_id, owner_id, project_id, repo, pr_number, coding_run_id, next_check_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(fixId, 'i1', 'u1', 'p1', 'acme/shop', 1, 'r-root', NOW, NOW).run();
    expect(await db.prepare('SELECT outcome, checks, not_found, repo_id, etag FROM fix_merge_checks WHERE fix_id = ?').bind(fixId).first()).toEqual({ outcome: 'open', checks: 0, not_found: 0, repo_id: null, etag: null });

    await db.prepare(OLD_FIX_INSERT).bind('f-second', 'i1', 'u1', 'p1', null, null, 'proposed', 'Again.', `${PR}/1`, null, '[]', NOW).run();
    await expect(db.prepare(insert).bind('f-second', 'i1', 'u1', 'p1', 'acme/shop', 1, null, NOW, NOW, 'open').run()).rejects.toThrow(/UNIQUE/);
    await expect(db.prepare(insert).bind('f-second', 'i1', 'u1', 'p1', 'acme/shop', 2, null, NOW, NOW, 'deployed').run()).rejects.toThrow(/CHECK/);
    for (const outcome of ['merged', 'closed', 'gone', 'unlinked', 'merged_before_record', 'wrong_base', 'stopped']) {
      await db.prepare('UPDATE fix_merge_checks SET outcome = ? WHERE fix_id = ?').bind(outcome, fixId).run();
    }

    await db.prepare('DELETE FROM issue_fixes WHERE id = ?').bind(fixId).run();
    expect(await db.prepare('SELECT COUNT(*) AS n FROM fix_merge_checks').first('n')).toBe(0);
  });

  it('clears the run link of a fix when its run is deleted', async () => {
    const db = await migrated(async (seeded) => {
      await seedRun(seeded, { id: 'r-root', issueId: 'i1', status: 'completed', prUrl: `${PR}/1`, createdAt: '2026-10-01T10:00:00.000Z' });
    });

    await db.prepare("DELETE FROM coding_runs WHERE id = 'r-root'").run();
    expect(await db.prepare("SELECT coding_run_id, source FROM issue_fixes WHERE source = 'coding_run'").first()).toEqual({ coding_run_id: null, source: 'coding_run' });
  });

  it('indexes due checks and merged outcomes', async () => {
    const db = await migrated();
    const fixIndexes = (await db.prepare("SELECT name FROM pragma_index_list('issue_fixes')").all<{ name: string }>()).results.map((row) => row.name);
    const checkIndexes = (await db.prepare("SELECT name FROM pragma_index_list('fix_merge_checks')").all<{ name: string }>()).results.map((row) => row.name);
    expect(fixIndexes).toEqual(expect.arrayContaining(['issue_fixes_run_state', 'issue_fixes_merge_once']));
    expect(checkIndexes).toEqual(expect.arrayContaining(['fix_merge_checks_due', 'fix_merge_checks_merged']));
  });
});
