import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createApp } from './index';
import { createTestD1 } from './test-env';
import type { Env } from './types';

const HOUR = 3_600_000;
const MINUTE = 60_000;
const DAILY_JOBS = ['closeYesterdayPeriods', 'settleResourcePeriods', 'sampleAllWorkspaces', 'purgeExpiredData', 'checkUsageAlerts', 'checkBalanceAlerts', 'sendWeeklyDigest'].map((job) => `daily.${job}`);
const FREQUENT_JOBS = ['expireCodingRuns', 'retryIssueObjectDeletes', 'reconcileReferralQualifications', 'reconcilePaidReferrals', 'checkFixMerges'].map((job) => `every5min.${job}`);

function ago(ms: number): string {
  return new Date(Date.now() - ms).toISOString();
}

async function recordSuccess(db: D1Database, job: string, at: string): Promise<void> {
  await db.prepare('INSERT INTO cron_job_runs (job, last_success_at) VALUES (?, ?) ON CONFLICT(job) DO UPDATE SET last_success_at = excluded.last_success_at').bind(job, at).run();
}

async function recordAll(db: D1Database, dailyAt: string, frequentAt: string): Promise<void> {
  for (const job of DAILY_JOBS) await recordSuccess(db, job, dailyAt);
  for (const job of FREQUENT_JOBS) await recordSuccess(db, job, frequentAt);
}

interface CronHealthBody {
  ok: boolean;
  staleCount: number;
}

async function cronHealth(db: D1Database): Promise<{ status: number; body: CronHealthBody; text: string }> {
  const res = await createApp().request('https://testosaurus.dev/health/cron', {}, { DB: db } as unknown as Env);
  const text = await res.text();
  return { status: res.status, body: JSON.parse(text) as CronHealthBody, text };
}

function staleLog(spy: MockInstance<typeof console.error>): { event: string; jobs: string[] } | undefined {
  const line = spy.mock.calls.map((call) => String(call[0])).find((entry) => entry.includes('cron.stale'));
  return line === undefined ? undefined : (JSON.parse(line) as { event: string; jobs: string[] });
}

describe('GET /health/cron', () => {
  let errorSpy: MockInstance<typeof console.error>;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  it('answers 200 when every job succeeded recently', async () => {
    const db = await createTestD1();
    await recordAll(db, ago(2 * HOUR), ago(4 * MINUTE));
    const { status, body } = await cronHealth(db);
    expect(status).toBe(200);
    expect(body).toEqual({ ok: true, staleCount: 0 });
    expect(staleLog(errorSpy)).toBeUndefined();
  });

  it('answers 503 when the daily run last succeeded 27 hours ago and logs the stale jobs', async () => {
    const db = await createTestD1();
    await recordAll(db, ago(27 * HOUR), ago(4 * MINUTE));
    const { status, body } = await cronHealth(db);
    expect(status).toBe(503);
    expect(body).toEqual({ ok: false, staleCount: DAILY_JOBS.length });
    expect(staleLog(errorSpy)?.jobs.sort()).toEqual([...DAILY_JOBS].sort());
  });

  it('stays healthy for a daily job 25 hours after its last success', async () => {
    const db = await createTestD1();
    await recordAll(db, ago(25 * HOUR), ago(4 * MINUTE));
    expect((await cronHealth(db)).status).toBe(200);
  });

  it('answers 503 when a five-minute job last succeeded 21 minutes ago', async () => {
    const db = await createTestD1();
    await recordAll(db, ago(2 * HOUR), ago(4 * MINUTE));
    await recordSuccess(db, 'every5min.expireCodingRuns', ago(21 * MINUTE));
    const { status, body } = await cronHealth(db);
    expect(status).toBe(503);
    expect(body).toEqual({ ok: false, staleCount: 1 });
    expect(staleLog(errorSpy)?.jobs).toEqual(['every5min.expireCodingRuns']);
  });

  it('answers 503 for a job that has failed and never succeeded, without exposing job names, timestamps or error text', async () => {
    const db = await createTestD1();
    await recordAll(db, ago(2 * HOUR), ago(4 * MINUTE));
    await db.prepare('INSERT INTO cron_job_runs (job, last_error, last_error_at) VALUES (?, ?, ?) ON CONFLICT(job) DO UPDATE SET last_success_at = NULL, last_error = excluded.last_error, last_error_at = excluded.last_error_at')
      .bind('daily.purgeExpiredData', 'Error: internal bucket detail', ago(MINUTE))
      .run();
    const { status, body, text } = await cronHealth(db);
    expect(status).toBe(503);
    expect(Object.keys(body).sort()).toEqual(['ok', 'staleCount']);
    expect(body).toEqual({ ok: false, staleCount: 1 });
    expect(text).not.toContain('internal bucket detail');
    for (const job of [...DAILY_JOBS, ...FREQUENT_JOBS]) expect(text).not.toContain(job.split('.')[1]);
    expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
    expect(staleLog(errorSpy)?.jobs).toEqual(['daily.purgeExpiredData']);
  });

  it('ignores jobs that have no record yet and rows for jobs that no longer exist', async () => {
    const db = await createTestD1();
    await recordSuccess(db, 'every5min.expireCodingRuns', ago(MINUTE));
    await recordSuccess(db, 'daily.retiredJob', ago(400 * HOUR));
    const { status, body } = await cronHealth(db);
    expect(status).toBe(200);
    expect(body).toEqual({ ok: true, staleCount: 0 });
  });

  it('answers 503 when the run history cannot be read', async () => {
    const db = { prepare: () => ({ all: async () => { throw new Error('d1 down'); } }) } as unknown as D1Database;
    const { status, body } = await cronHealth(db);
    expect(status).toBe(503);
    expect(body.ok).toBe(false);
    expect(Object.keys(body)).toEqual(['ok']);
  });
});
