import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createTestD1, seedUser } from './test-env';
import { encryptSecret } from './integrations-shared';
import { completeCodingRun, validateCodingCompletion } from './coding-publish';
import { expireCodingRuns, settleCodingRun } from './coding-common';
import type { CodingRole } from './coding-common';
import { FIX_BRIDGE_COMMAND_MAX, FIX_BRIDGE_SUMMARY, FIX_BRIDGE_TESTS_MAX } from './fix-merge-types';
import type { Env } from './types';

const REPO = 'owner/repo';
const BASE_SHA = 'b'.repeat(40);
const COMMIT_SHA = 'c'.repeat(40);
const SKIP_CI_NOTE = 'CI was skipped for this AI commit ([skip ci]). After reviewing the diff, push a commit to this branch to run your checks.';

function codingRole(coding: Partial<CodingRole['coding']> = {}): CodingRole {
  return {
    slug: 'fixer',
    label: 'Fixer',
    model: 'alibaba/qwen-3-14b',
    kind: 'coding',
    coding: { baseBranch: 'main', allowedPaths: ['src'], testCommands: ['npm test'], maxRunMicros: 1_000_000, maxMonthlyMicros: 10_000_000, ...coding }
  } as CodingRole;
}

interface GithubCall {
  method: string;
  path: string;
  body: Record<string, unknown> | undefined;
}

interface Harness {
  env: Env;
  db: D1Database;
  ownerId: string;
  calls: GithubCall[];
}

let harness: Harness;
let headSha: string;
let pullBody: string;

async function insertRun(db: D1Database, ownerId: string, fields: Record<string, unknown>): Promise<void> {
  const now = new Date().toISOString();
  const row: Record<string, unknown> = {
    id: 'run-1', owner_id: ownerId, project_id: 'project-1', submission_id: 'submission-1', role_slug: 'fixer', role_json: JSON.stringify(codingRole()),
    repo: REPO, base_sha: BASE_SHA, period: now.slice(0, 7), status: 'testing', max_run_micros: 1_000_000, spent_micros: 120_000,
    created_at: now, updated_at: now, expires_at: new Date(Date.now() + 600_000).toISOString(), ...fields
  };
  const columns = Object.keys(row);
  await db.prepare(`INSERT INTO coding_runs (${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`).bind(...columns.map((column) => row[column])).run();
}

function githubResponse(method: string, path: string, body: Record<string, unknown> | undefined): unknown {
  if (method === 'GET' && path === `/repos/${REPO}/git/commits/${BASE_SHA}`) return { tree: { sha: 'tree-base' } };
  if (method === 'GET' && path === `/repos/${REPO}/git/trees/tree-base`) return { tree: [{ path: 'src', mode: '040000', type: 'tree', sha: 'tree-src' }] };
  if (method === 'GET' && path === `/repos/${REPO}/git/trees/tree-src`) return { tree: [{ path: 'fix.ts', mode: '100644', type: 'blob', sha: 'blob-1' }] };
  if (method === 'POST' && path === `/repos/${REPO}/git/trees`) return { sha: 'tree-new' };
  if (method === 'POST' && path === `/repos/${REPO}/git/commits`) return { sha: COMMIT_SHA };
  if (method === 'POST' && path === `/repos/${REPO}/git/refs`) return {};
  if (method === 'POST' && path === `/repos/${REPO}/pulls`) return { html_url: `https://github.com/${REPO}/pull/7`, draft: true };
  if (method === 'PATCH' && path.startsWith(`/repos/${REPO}/git/refs/heads/`)) {
    headSha = String(body?.sha);
    return {};
  }
  if (method === 'GET' && path === `/repos/${REPO}/pulls`) return [{ html_url: `https://github.com/${REPO}/pull/7` }];
  if (method === 'GET' && path === `/repos/${REPO}/pulls/7`) {
    return { number: 7, html_url: `https://github.com/${REPO}/pull/7`, state: 'open', draft: true, merged: false, body: pullBody, head: { ref: 'testosaurus/fix-root-run', sha: headSha, repo: { full_name: REPO } }, base: { ref: 'main', repo: { full_name: REPO } } };
  }
  if (method === 'PATCH' && path === `/repos/${REPO}/pulls/7`) {
    pullBody = String(body?.body);
    return {};
  }
  throw new Error(`unexpected GitHub call ${method} ${path}`);
}

describe('publishing to GitHub', () => {
  beforeEach(async () => {
    const db = await createTestD1();
    const env = { DB: db, AUTH_SECRET: 'test-secret-test-secret-test-secret', APP_BASE_URL: 'https://testosaurus.dev' } as unknown as Env;
    const ownerId = await seedUser(db, 'owner@example.com', 'password-12345', 'Owner');
    const now = new Date().toISOString();
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, github_repo) VALUES (?, ?, ?, ?, ?)').bind('project-1', ownerId, 'Project', now, REPO).run();
    await db.prepare('INSERT INTO integrations (owner_id, kind, config, created_at) VALUES (?, ?, ?, ?)').bind(ownerId, 'github', JSON.stringify({ tokenEnc: await encryptSecret('gh-token', env) }), now).run();
    await db.prepare("INSERT INTO submissions (id, project, client_key, raw, context, created_at) VALUES (?, ?, 'key', 'raw', '{}', ?)").bind('submission-1', 'project-1', now).run();
    const calls: GithubCall[] = [];
    headSha = BASE_SHA;
    pullBody = 'Original proposal';
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(input);
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : undefined;
      calls.push({ method, path: url.pathname + url.search, body });
      return new Response(JSON.stringify(githubResponse(method, url.pathname, body)), { status: 200 });
    }));
    harness = { env, db, ownerId, calls };
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function completion(overrides: Record<string, unknown> = {}) {
    return { status: 'completed', summary: 'Fix the checkout retry message.', files: [{ path: 'src/fix.ts', content: 'export const fixed = true;\n' }], tests: [{ command: 'npm test', exitCode: 0, output: 'ok' }], ...overrides };
  }

  describe('first publish', () => {
    it('commits with a trailing [skip ci] line', async () => {
      await insertRun(harness.db, harness.ownerId, {});
      await completeCodingRun(harness.env, 'run-1', completion());
      const commit = harness.calls.find((call) => call.method === 'POST' && call.path === `/repos/${REPO}/git/commits`);
      expect(String(commit?.body?.message).endsWith('\n\n[skip ci]')).toBe(true);
      expect(String(commit?.body?.message)).toContain('Propose fix for Testosaurus report submission-1');
    });

    it('opens a draft PR with a neutral, fenced body and the CI note', async () => {
      await insertRun(harness.db, harness.ownerId, {});
      await completeCodingRun(harness.env, 'run-1', completion({
        summary: 'Thanks @octocat! Fixes #12 and closes owner/repo#3 <img src=x onerror=alert(1)> <!-- hidden -->',
        tests: [{ command: 'npm test', exitCode: 0, output: '\u001b[32mPASS\u001b[0m src/a.test.ts\n```\n@octocat Fixes #12\n```\n\u001b]0;title\u0007done' }]
      }));
      const pull = harness.calls.find((call) => call.method === 'POST' && call.path === `/repos/${REPO}/pulls`);
      const body = String(pull?.body?.body);
      expect(pull?.body?.draft).toBe(true);
      expect(body).not.toContain('\u001b');
      expect(body).not.toContain('@octocat Thanks');
      expect(body).toMatch(/Thanks @\u200doctocat!/);
      expect(body).not.toMatch(/Fixes #12 and/);
      expect(body).not.toMatch(/closes owner\/repo#3/);
      expect(body).not.toContain('<img');
      expect(body).not.toContain('<!--');
      expect(body).toContain('````text\nPASS src/a.test.ts\n```\n@octocat Fixes #12\n```\ndone\n````');
      expect(body).toContain('```text\nnpm test\n```');
      expect(body).toContain(SKIP_CI_NOTE);
    });

    it('settles the run as completed with the PR url', async () => {
      await insertRun(harness.db, harness.ownerId, {});
      await completeCodingRun(harness.env, 'run-1', completion());
      const row = await harness.db.prepare('SELECT status, refunded, pull_request_url FROM coding_runs WHERE id = ?').bind('run-1').first<{ status: string; refunded: number; pull_request_url: string }>();
      expect(row).toEqual({ status: 'completed', refunded: 1, pull_request_url: `https://github.com/${REPO}/pull/7` });
    });
  });

  describe('the fix row bridge', () => {
    interface BridgeRow {
      id: string;
      issue_id: string;
      owner_id: string;
      project: string;
      key_id: string | null;
      user_id: string | null;
      state: string;
      summary: string;
      pr_url: string | null;
      commit_sha: string | null;
      tests_json: string;
      source: string | null;
      coding_run_id: string | null;
      created_at: string;
    }

    beforeEach(async () => {
      const now = new Date().toISOString();
      await harness.db.prepare("UPDATE submissions SET issue_id = 'issue-1' WHERE id = 'submission-1'").run();
      await harness.db.prepare("INSERT INTO issue_groups (id, project_id, representative_submission_id, distill_state, created_at, last_seen_at) VALUES ('issue-1', 'project-1', 'submission-1', 'done', ?, ?)").bind(now, now).run();
    });

    async function bridgeRows(): Promise<BridgeRow[]> {
      return (await harness.db.prepare('SELECT * FROM issue_fixes ORDER BY created_at, rowid').all<BridgeRow>()).results;
    }

    it('B1 writes exactly one proposed row with source coding_run when a root run completes', async () => {
      await insertRun(harness.db, harness.ownerId, { issue_id: 'issue-1' });
      const before = Date.now();
      await completeCodingRun(harness.env, 'run-1', completion());
      const rows = await bridgeRows();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        issue_id: 'issue-1',
        owner_id: harness.ownerId,
        project: 'project-1',
        key_id: null,
        user_id: null,
        state: 'proposed',
        summary: FIX_BRIDGE_SUMMARY,
        pr_url: `https://github.com/${REPO}/pull/7`,
        commit_sha: null,
        source: 'coding_run',
        coding_run_id: 'run-1'
      });
      expect(JSON.parse(rows[0].tests_json)).toEqual([{ command: 'npm test', passed: true }]);
      expect(Date.parse(rows[0].created_at)).toBeGreaterThanOrEqual(before);
      await expect(completeCodingRun(harness.env, 'run-1', completion())).rejects.toBeTruthy();
      await settleCodingRun(harness.env, 'run-1', 'completed');
      expect(await bridgeRows()).toHaveLength(1);
    });

    it('B1 maps tests like the backfill: at most 5, commands cut to 200 characters, bad JSON gives an empty list', async () => {
      const tests = Array.from({ length: 7 }, (_, index) => ({ command: index === 0 ? 'c'.repeat(300) : `cmd ${index}`, exitCode: index % 2, output: 'x' }));
      await insertRun(harness.db, harness.ownerId, { id: 'many', role_slug: 'role-many', issue_id: 'issue-1', status: 'publishing', pull_request_url: 'https://github.com/owner/repo/pull/20', tests_json: JSON.stringify([...tests, 'string', { exitCode: 0 }]) });
      await insertRun(harness.db, harness.ownerId, { id: 'broken', role_slug: 'role-broken', issue_id: 'issue-1', status: 'publishing', pull_request_url: 'https://github.com/owner/repo/pull/21', tests_json: '{not json' });
      await insertRun(harness.db, harness.ownerId, { id: 'object', role_slug: 'role-object', issue_id: 'issue-1', status: 'publishing', pull_request_url: 'https://github.com/owner/repo/pull/22', tests_json: '{"command":"x"}' });
      await insertRun(harness.db, harness.ownerId, { id: 'none', role_slug: 'role-none', issue_id: 'issue-1', status: 'publishing', pull_request_url: 'https://github.com/owner/repo/pull/23', tests_json: null });
      for (const id of ['many', 'broken', 'object', 'none']) await settleCodingRun(harness.env, id, 'completed');
      const byRun = new Map((await bridgeRows()).map((row) => [row.coding_run_id, JSON.parse(row.tests_json)]));
      expect(byRun.get('many')).toHaveLength(FIX_BRIDGE_TESTS_MAX);
      expect(byRun.get('many')[0]).toEqual({ command: 'c'.repeat(FIX_BRIDGE_COMMAND_MAX), passed: true });
      expect(byRun.get('many').map((test: { passed: boolean }) => test.passed)).toEqual([true, false, true, false, true]);
      expect(byRun.get('broken')).toEqual([]);
      expect(byRun.get('object')).toEqual([]);
      expect(byRun.get('none')).toEqual([]);
    });

    it('B2 writes the same single row when recovery completes a stuck publishing run', async () => {
      const stale = new Date(Date.now() - 240_000).toISOString();
      await insertRun(harness.db, harness.ownerId, { issue_id: 'issue-1', status: 'publishing', updated_at: stale, expires_at: new Date(Date.now() - 60_000).toISOString(), tests_json: JSON.stringify([{ command: 'npm test', exitCode: 0, output: 'ok' }]) });
      await expireCodingRuns(harness.env);
      const rows = await bridgeRows();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ source: 'coding_run', coding_run_id: 'run-1', state: 'proposed', pr_url: `https://github.com/${REPO}/pull/7`, summary: FIX_BRIDGE_SUMMARY });
      expect(JSON.parse(rows[0].tests_json)).toEqual([{ command: 'npm test', passed: true }]);
      await expireCodingRuns(harness.env);
      expect(await bridgeRows()).toHaveLength(1);
    });

    it('B3 writes no row for a revision that completes', async () => {
      const now = new Date().toISOString();
      await insertRun(harness.db, harness.ownerId, { id: 'root-run', issue_id: 'issue-1', status: 'completed', refunded: 1, pull_request_url: `https://github.com/${REPO}/pull/7`, base_sha: 'a'.repeat(40), created_at: now, updated_at: now });
      await insertRun(harness.db, harness.ownerId, {
        id: 'revision-run',
        issue_id: 'issue-1',
        pull_request_url: `https://github.com/${REPO}/pull/7`,
        revision_json: JSON.stringify({ sourceRunId: 'root-run', rootRunId: 'root-run', pullRequestNumber: 7, headRef: 'testosaurus/fix-root-run', feedback: 'Please rename the helper.' })
      });
      await completeCodingRun(harness.env, 'revision-run', completion());
      expect((await harness.db.prepare("SELECT status FROM coding_runs WHERE id = 'revision-run'").first<{ status: string }>())?.status).toBe('completed');
      expect(await bridgeRows()).toHaveLength(0);
    });

    it('B3 writes no row for a failed, canceled or expired run', async () => {
      for (const id of ['failed-run', 'canceled-run', 'expired-run']) await insertRun(harness.db, harness.ownerId, { id, role_slug: `role-${id}`, issue_id: 'issue-1', pull_request_url: `https://github.com/${REPO}/pull/${id.length}` });
      await settleCodingRun(harness.env, 'failed-run', 'failed', 'broke');
      await harness.db.prepare("UPDATE coding_runs SET status = 'canceled' WHERE id = 'canceled-run'").run();
      await settleCodingRun(harness.env, 'canceled-run', 'completed');
      await harness.db.prepare("UPDATE coding_runs SET expires_at = ? WHERE id = 'expired-run'").bind(new Date(Date.now() - 60_000).toISOString()).run();
      await expireCodingRuns(harness.env);
      const statuses = (await harness.db.prepare('SELECT id, status FROM coding_runs ORDER BY id').all<{ id: string; status: string }>()).results;
      expect(statuses).toEqual([{ id: 'canceled-run', status: 'canceled' }, { id: 'expired-run', status: 'failed' }, { id: 'failed-run', status: 'failed' }]);
      expect(await bridgeRows()).toHaveLength(0);
    });

    it('B4 files the row under the surviving issue when the run’s issue was merged into another', async () => {
      const now = new Date().toISOString();
      await harness.db.prepare("INSERT INTO issue_groups (id, project_id, distill_state, merged_into_id, created_at, last_seen_at) VALUES ('issue-old', 'project-1', 'done', 'issue-1', ?, ?)").bind(now, now).run();
      await insertRun(harness.db, harness.ownerId, { issue_id: 'issue-old' });
      await completeCodingRun(harness.env, 'run-1', completion());
      const rows = await bridgeRows();
      expect(rows).toHaveLength(1);
      expect(rows[0].issue_id).toBe('issue-1');
    });

    it('writes no row for a run without an issue', async () => {
      await insertRun(harness.db, harness.ownerId, {});
      await completeCodingRun(harness.env, 'run-1', completion());
      expect(await bridgeRows()).toHaveLength(0);
    });
  });

  describe('revision publish', () => {
    it('commits with [skip ci] and records the CI note in the revision evidence', async () => {
      const now = new Date().toISOString();
      await insertRun(harness.db, harness.ownerId, { id: 'root-run', status: 'completed', refunded: 1, pull_request_url: `https://github.com/${REPO}/pull/7`, base_sha: 'a'.repeat(40), created_at: now, updated_at: now });
      await insertRun(harness.db, harness.ownerId, {
        id: 'revision-run',
        pull_request_url: `https://github.com/${REPO}/pull/7`,
        revision_json: JSON.stringify({ sourceRunId: 'root-run', rootRunId: 'root-run', pullRequestNumber: 7, headRef: 'testosaurus/fix-root-run', feedback: 'Please rename the helper.' })
      });
      await completeCodingRun(harness.env, 'revision-run', completion());
      const commit = harness.calls.find((call) => call.method === 'POST' && call.path === `/repos/${REPO}/git/commits`);
      expect(String(commit?.body?.message).endsWith('\n\n[skip ci]')).toBe(true);
      expect(pullBody).toContain(SKIP_CI_NOTE);
      expect(pullBody).toContain('<!-- testosaurus-revision:revision-run -->');
      const row = await harness.db.prepare('SELECT status FROM coding_runs WHERE id = ?').bind('revision-run').first<{ status: string }>();
      expect(row?.status).toBe('completed');
    });
  });
});

describe('validateCodingCompletion dependency guard', () => {
  const dependencyPaths = ['package.json', 'package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'yarn.lock', '.npmrc', '.yarnrc', '.yarnrc.yml', '.pnpmfile.cjs', 'bun.lock', 'bun.lockb', 'requirements.txt', 'requirements-dev.txt', 'pyproject.toml', 'poetry.lock', 'Pipfile', 'Pipfile.lock', 'setup.py', 'setup.cfg', 'packages/app/package.json', 'src/deep/er/yarn.lock'];

  function withFile(path: string, content: string | null, coding: Partial<CodingRole['coding']>) {
    const role = codingRole({ allowedPaths: ['package.json', 'package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'yarn.lock', '.npmrc', '.yarnrc', '.yarnrc.yml', '.pnpmfile.cjs', 'bun.lock', 'bun.lockb', 'requirements.txt', 'requirements-dev.txt', 'pyproject.toml', 'poetry.lock', 'Pipfile', 'Pipfile.lock', 'setup.py', 'setup.cfg', 'packages', 'src'], ...coding });
    return () => validateCodingCompletion({ status: 'completed', summary: 'done', files: [{ path, content }], tests: [{ command: 'npm test', exitCode: 0, output: 'ok' }] }, role);
  }

  it.each(dependencyPaths)('rejects a change to %s when a setup command is configured', (path) => {
    expect(withFile(path, '{}', { setupCommand: 'npm ci' })).toThrow(/dependency/i);
  });

  it('rejects deleting a dependency file when a setup command is configured', () => {
    expect(withFile('package.json', null, { setupCommand: 'npm ci' })).toThrow(/dependency/i);
  });

  it.each(['package.json', 'packages/app/package-lock.json', 'requirements-dev.txt'])('accepts a change to %s when no setup command is configured', (path) => {
    expect(withFile(path, '{}', {})).not.toThrow();
  });

  it('treats a blank setup command as unset', () => {
    expect(withFile('package.json', '{}', { setupCommand: '  ' })).not.toThrow();
  });

  it('still accepts ordinary source files with a setup command', () => {
    expect(withFile('src/index.ts', 'export {};\n', { setupCommand: 'npm ci' })).not.toThrow();
  });
});
