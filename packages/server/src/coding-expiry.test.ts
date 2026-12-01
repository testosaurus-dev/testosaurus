import { beforeEach, describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createTestD1, seedUser } from './test-env';
import { expireCodingRuns } from './coding-common';
import type { CodingRole } from './coding-common';
import { cancelCodingRun } from './coding-runs';
import type { Env } from './types';

const HOUR = 3_600_000;
const MANUAL_CHECK = 'GitHub could not confirm whether the revision commit was pushed; check the draft PR manually';
const role = {
  slug: 'fixer',
  label: 'Fixer',
  model: 'alibaba/qwen-3-14b',
  kind: 'coding',
  coding: { baseBranch: 'main', allowedPaths: ['src'], testCommands: ['npm test'], maxRunMicros: 1_000_000, maxMonthlyMicros: 10_000_000 }
} as CodingRole;

let db: D1Database;
let env: Env;
let ownerId: string;

interface RunState {
  status: string;
  refunded: number;
  error: string | null;
}

beforeEach(async () => {
  db = await createTestD1();
  env = { DB: db, AUTH_SECRET: 'test-secret-test-secret-test-secret', APP_BASE_URL: 'https://testosaurus.dev' } as unknown as Env;
  ownerId = await seedUser(db, 'owner@example.com', 'password-12345', 'Owner');
  const now = new Date().toISOString();
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, github_repo) VALUES (?, ?, ?, ?, ?)').bind('project-1', ownerId, 'Project', now, 'owner/repo').run();
  await db.prepare("INSERT INTO billing_state (user_id, balance_micros, updated_at) VALUES (?, 0, ?)").bind(ownerId, now).run();
});

function insertRun(id: string, fields: Record<string, unknown> = {}) {
  const now = new Date();
  const row: Record<string, unknown> = {
    id, owner_id: ownerId, project_id: 'project-1', submission_id: `submission-${id}`, role_slug: 'fixer', role_json: JSON.stringify(role), repo: 'owner/repo', base_sha: 'b'.repeat(40),
    period: now.toISOString().slice(0, 7), status: 'queued', max_run_micros: 1_000_000, spent_micros: 200_000, created_at: now.toISOString(), updated_at: now.toISOString(),
    expires_at: new Date(now.getTime() - HOUR).toISOString(), funding_allocations_json: JSON.stringify([{ source: 'commercial', grantId: null, amountMicros: 1_000_000, expiresAt: null }]), ...fields
  };
  const columns = Object.keys(row);
  return db.prepare(`INSERT INTO coding_runs (${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`).bind(...columns.map((column) => row[column]));
}

function stuckRevision(id: string, expiredHoursAgo: number, fields: Record<string, unknown> = {}) {
  return insertRun(id, {
    status: 'publishing',
    publication_attempted: 1,
    publication_sha: 'c'.repeat(40),
    revision_json: JSON.stringify({ sourceRunId: 'root-run', rootRunId: 'root-run', pullRequestNumber: 7, headRef: 'testosaurus/fix-root-run', feedback: 'Please rename the helper.' }),
    updated_at: new Date(Date.now() - (expiredHoursAgo + 1) * HOUR).toISOString(),
    expires_at: new Date(Date.now() - expiredHoursAgo * HOUR).toISOString(),
    ...fields
  });
}

async function state(id: string): Promise<RunState> {
  return (await db.prepare('SELECT status, refunded, error FROM coding_runs WHERE id = ?').bind(id).first<RunState>())!;
}

async function balance(): Promise<number> {
  return (await db.prepare('SELECT balance_micros FROM billing_state WHERE user_id = ?').bind(ownerId).first<{ balance_micros: number }>())!.balance_micros;
}

async function unsettled(): Promise<number> {
  return (await db.prepare('SELECT COUNT(*) AS count FROM coding_runs WHERE project_id = ? AND refunded = 0').bind('project-1').first<{ count: number }>())!.count;
}

describe('expireCodingRuns for a stuck revision', () => {
  it('settles it as failed 25 hours after expiry and returns the unspent reservation', async () => {
    await stuckRevision('stuck', 25).run();
    await expireCodingRuns(env);
    expect(await state('stuck')).toEqual({ status: 'failed', refunded: 1, error: MANUAL_CHECK });
    expect(await balance()).toBe(800_000);
    expect(await unsettled()).toBe(0);
  });

  it('leaves it publishing 2 hours after expiry while recovery can still succeed', async () => {
    await stuckRevision('waiting', 2).run();
    await expireCodingRuns(env);
    expect(await state('waiting')).toEqual({ status: 'publishing', refunded: 0, error: null });
    expect(await balance()).toBe(0);
  });

  it('does not let 150 stuck rows starve an ordinary expired run', async () => {
    await db.batch(Array.from({ length: 150 }, (_, index) => stuckRevision(`stuck-${index}`, 3)));
    await insertRun('zz-ordinary', { status: 'investigating', token_hash: 'hash' }).run();
    await expireCodingRuns(env);
    expect(await state('zz-ordinary')).toMatchObject({ status: 'failed', refunded: 1 });
    expect(await balance()).toBe(800_000);
  });

  it('settles a backlog of long-stuck rows over successive runs', async () => {
    await db.batch(Array.from({ length: 105 }, (_, index) => stuckRevision(`old-${index}`, 30 + index / 105)));
    await expireCodingRuns(env);
    await expireCodingRuns(env);
    expect(await unsettled()).toBe(0);
  });

  it('names the 18 minutes after the start for a claimed run that never started publishing', async () => {
    await insertRun('ordinary', { status: 'investigating' }).run();
    await expireCodingRuns(env);
    expect(await state('ordinary')).toEqual({ status: 'failed', refunded: 1, error: 'The coding run ran out of time 18 minutes after the runner started; unverified requests were not charged' });
  });

  it('X2 names the runner that never started for a queued run', async () => {
    await insertRun('unclaimed', { status: 'queued' }).run();
    await expireCodingRuns(env);
    expect(await state('unclaimed')).toEqual({ status: 'failed', refunded: 1, error: 'GitHub did not start the runner within 15 minutes; unverified requests were not charged' });
  });

  it('X2 keeps the rejection prefix in front of the unclaimed message', async () => {
    await insertRun('rejected', { status: 'queued', error: 'The GitHub runner was rejected: the workflow ran on a different commit than this run authorized' }).run();
    await expireCodingRuns(env);
    expect(await state('rejected')).toEqual({ status: 'failed', refunded: 1, error: 'The GitHub runner was rejected: the workflow ran on a different commit than this run authorized. GitHub did not start the runner within 15 minutes; unverified requests were not charged' });
  });

  it('writes no fix row for an expired, failed or canceled run', async () => {
    await insertRun('ex', { status: 'investigating', pull_request_url: 'https://github.com/owner/repo/pull/7' }).run();
    await expireCodingRuns(env);
    expect((await db.prepare('SELECT COUNT(*) AS total FROM issue_fixes').first<{ total: number }>())?.total).toBe(0);
  });
});

describe('cancelCodingRun on a publishing run', () => {
  it('cancels and settles a run whose lease and expiry have passed', async () => {
    await stuckRevision('stale', 2).run();
    const run = await cancelCodingRun(env, ownerId, 'stale');
    expect(run.status).toBe('canceled');
    expect(await state('stale')).toMatchObject({ status: 'canceled', refunded: 1 });
    expect(await balance()).toBe(800_000);
    expect(await unsettled()).toBe(0);
  });

  it('refuses a run that is still inside its lease', async () => {
    await stuckRevision('fresh', 2, { updated_at: new Date().toISOString() }).run();
    await expect(cancelCodingRun(env, ownerId, 'fresh')).rejects.toMatchObject({ status: 409 });
    expect(await state('fresh')).toMatchObject({ status: 'publishing', refunded: 0 });
  });

  it('refuses a run that has not expired yet', async () => {
    await stuckRevision('live', 0, { updated_at: new Date(Date.now() - 600_000).toISOString(), expires_at: new Date(Date.now() + 600_000).toISOString() }).run();
    await expect(cancelCodingRun(env, ownerId, 'live')).rejects.toMatchObject({ status: 409 });
    expect(await state('live')).toMatchObject({ status: 'publishing', refunded: 0 });
  });

  it('refuses to cancel another owner’s run', async () => {
    await stuckRevision('stale', 2).run();
    await expect(cancelCodingRun(env, 'someone-else', 'stale')).rejects.toMatchObject({ status: 404 });
  });
});
