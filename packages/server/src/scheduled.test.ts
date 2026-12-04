import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import type { D1Database, ScheduledController } from '@cloudflare/workers-types';
import worker from './index';
import { queueHandler } from './queue';
import { closeYesterdayPeriods } from './db/usage';
import { settleResourcePeriods } from './settle';
import { sampleAllWorkspaces } from './sampling';
import { purgeExpiredData } from './retention';
import { checkUsageAlerts } from './alerts';
import { checkBalanceAlerts } from './balance-alerts';
import { expireCodingRuns } from './coding-common';
import { retryIssueObjectDeletes } from './db/issue-group-lifecycle';
import { reconcileReferralQualifications } from './db/referrals';
import { reconcilePaidReferrals } from './paid-referrals';
import { checkFixMerges } from './fix-merge';
import { reconcileSubscriptions } from './subscription-sync';
import { runDistillation } from './distill-pipeline';
import { createTestD1 } from './test-env';
import type { DistillMessage, Env } from './types';

vi.mock('./db/usage', async (importOriginal) => ({ ...(await importOriginal<typeof import('./db/usage')>()), closeYesterdayPeriods: vi.fn() }));
vi.mock('./settle', async (importOriginal) => ({ ...(await importOriginal<typeof import('./settle')>()), settleResourcePeriods: vi.fn() }));
vi.mock('./sampling', async (importOriginal) => ({ ...(await importOriginal<typeof import('./sampling')>()), sampleAllWorkspaces: vi.fn() }));
vi.mock('./retention', async (importOriginal) => ({ ...(await importOriginal<typeof import('./retention')>()), purgeExpiredData: vi.fn() }));
vi.mock('./alerts', async (importOriginal) => ({ ...(await importOriginal<typeof import('./alerts')>()), checkUsageAlerts: vi.fn() }));
vi.mock('./balance-alerts', async (importOriginal) => ({ ...(await importOriginal<typeof import('./balance-alerts')>()), checkBalanceAlerts: vi.fn() }));
vi.mock('./coding-common', async (importOriginal) => ({ ...(await importOriginal<typeof import('./coding-common')>()), expireCodingRuns: vi.fn() }));
vi.mock('./db/issue-group-lifecycle', async (importOriginal) => ({ ...(await importOriginal<typeof import('./db/issue-group-lifecycle')>()), retryIssueObjectDeletes: vi.fn() }));
vi.mock('./db/referrals', async (importOriginal) => ({ ...(await importOriginal<typeof import('./db/referrals')>()), reconcileReferralQualifications: vi.fn() }));
vi.mock('./paid-referrals', async (importOriginal) => ({ ...(await importOriginal<typeof import('./paid-referrals')>()), reconcilePaidReferrals: vi.fn() }));
vi.mock('./fix-merge', async (importOriginal) => ({ ...(await importOriginal<typeof import('./fix-merge')>()), checkFixMerges: vi.fn() }));
vi.mock('./subscription-sync', async (importOriginal) => ({ ...(await importOriginal<typeof import('./subscription-sync')>()), reconcileSubscriptions: vi.fn() }));
vi.mock('./distill-pipeline', async (importOriginal) => ({ ...(await importOriginal<typeof import('./distill-pipeline')>()), runDistillation: vi.fn() }));

const dailyJobs = [closeYesterdayPeriods, settleResourcePeriods, sampleAllWorkspaces, purgeExpiredData, checkUsageAlerts, checkBalanceAlerts, reconcileSubscriptions];
const frequentJobs = [expireCodingRuns, retryIssueObjectDeletes, reconcileReferralQualifications, reconcilePaidReferrals, checkFixMerges];

interface CronRunRow {
  job: string;
  last_success_at: string | null;
  last_error: string | null;
  last_error_at: string | null;
}

function cronController(cron: string): ScheduledController {
  return { cron, scheduledTime: Date.parse('2026-10-05T03:00:00.000Z'), noRetry: () => undefined } as unknown as ScheduledController;
}

async function runScheduled(cron: string, env: Env): Promise<void> {
  if (!worker.scheduled) throw new Error('no scheduled handler');
  await worker.scheduled(cronController(cron), env);
}

async function cronRuns(db: D1Database): Promise<Map<string, CronRunRow>> {
  const rows = await db.prepare('SELECT job, last_success_at, last_error, last_error_at FROM cron_job_runs').all<CronRunRow>();
  return new Map(rows.results.map((row) => [row.job, row]));
}

function loggedEvents(spy: MockInstance<typeof console.error>): Record<string, unknown>[] {
  return spy.mock.calls.flatMap((call) => {
    try {
      const parsed = JSON.parse(String(call[0])) as unknown;
      return parsed && typeof parsed === 'object' ? [parsed as Record<string, unknown>] : [];
    } catch {
      return [];
    }
  });
}

let errorSpy: MockInstance<typeof console.error>;

beforeEach(() => {
  errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  for (const job of [...dailyJobs, ...frequentJobs]) vi.mocked(job).mockReset().mockResolvedValue(undefined as never);
  vi.mocked(runDistillation).mockReset();
});

afterEach(() => {
  errorSpy.mockRestore();
});

describe('daily cron', () => {
  it('keeps running every later job when closeYesterdayPeriods throws, logs it and rejects at the end', async () => {
    const db = await createTestD1();
    vi.mocked(closeYesterdayPeriods).mockRejectedValueOnce(new Error('period close exploded for owner@example.com'));
    const env = { DB: db } as unknown as Env;
    await expect(runScheduled('0 3 * * *', env)).rejects.toThrow(/daily\.closeYesterdayPeriods/);
    for (const job of dailyJobs) expect(job).toHaveBeenCalledTimes(1);
    const failures = loggedEvents(errorSpy).filter((event) => event.event === 'cron.job_failed');
    expect(failures).toHaveLength(1);
    expect(failures[0].job).toBe('daily.closeYesterdayPeriods');
    expect(String(failures[0].error)).toContain('period close exploded');
    expect(String(failures[0].error)).not.toContain('owner@example.com');
    const runs = await cronRuns(db);
    const failed = runs.get('daily.closeYesterdayPeriods');
    expect(failed?.last_success_at).toBeNull();
    expect(failed?.last_error).toContain('period close exploded');
    expect(failed?.last_error_at).toBeTruthy();
    for (const job of ['daily.settleResourcePeriods', 'daily.sampleAllWorkspaces', 'daily.purgeExpiredData', 'daily.purgeConnectRequests', 'daily.eraseReporterContacts', 'daily.checkUsageAlerts', 'daily.checkBalanceAlerts', 'daily.sendBetaExpiryNotices', 'daily.sendBetaGrantDepletedNotices', 'daily.requeueSkippedIssues', 'daily.reconcileSubscriptions', 'daily.sendWeeklyDigest']) {
      expect(runs.get(job)?.last_success_at).toBeTruthy();
    }
  });

  it('runs the jobs in order and records every success when nothing fails', async () => {
    const db = await createTestD1();
    const order: string[] = [];
    vi.mocked(closeYesterdayPeriods).mockImplementation(async () => {
      order.push('close');
      return [];
    });
    vi.mocked(settleResourcePeriods).mockImplementation(async () => {
      order.push('settle');
      return undefined as never;
    });
    vi.mocked(purgeExpiredData).mockImplementation(async () => {
      order.push('purge');
      return undefined as never;
    });
    await expect(runScheduled('0 3 * * *', { DB: db } as unknown as Env)).resolves.toBeUndefined();
    expect(order).toEqual(['close', 'settle', 'purge']);
    const runs = await cronRuns(db);
    expect(runs.size).toBe(13);
    for (const row of runs.values()) {
      expect(row.last_success_at).toBeTruthy();
      expect(row.last_error).toBeNull();
    }
    expect(loggedEvents(errorSpy).filter((event) => event.event === 'cron.job_failed')).toEqual([]);
  });

  it('purges connect requests that expired long ago and keeps the recent ones', async () => {
    const db = await createTestD1();
    const insert = (id: string, status: string, expiresAt: string) => db.prepare('INSERT INTO connect_requests (id, device_code_hash, user_code_hash, client, status, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(id, `d-${id}`, `u-${id}`, 'codex', status, '2026-10-01T00:00:00.000Z', expiresAt)
      .run();
    await insert('pending-stale', 'pending', '2026-10-05T01:00:00.000Z');
    await insert('pending-recent', 'pending', '2026-10-05T02:30:00.000Z');
    await insert('approved-two-days', 'approved', '2026-10-03T03:00:00.000Z');
    await insert('consumed-ancient', 'consumed', '2026-09-20T03:00:00.000Z');
    await runScheduled('0 3 * * *', { DB: db } as unknown as Env);
    const left = ((await db.prepare('SELECT id FROM connect_requests ORDER BY id').all()).results as Array<{ id: string }>).map((row) => row.id);
    expect(left).toEqual(['approved-two-days', 'pending-recent']);
  });

  it('runs the subscription reconcile once with the scheduled time', async () => {
    const db = await createTestD1();
    const env = { DB: db } as unknown as Env;
    await runScheduled('0 3 * * *', env);
    expect(reconcileSubscriptions).toHaveBeenCalledTimes(1);
    const [calledEnv, scheduledAt] = vi.mocked(reconcileSubscriptions).mock.calls[0];
    expect(calledEnv.DB === db).toBe(true);
    expect(scheduledAt?.toISOString()).toBe('2026-10-05T03:00:00.000Z');
  });

  it('records a failed subscription reconcile in cron health and still rejects the run', async () => {
    const db = await createTestD1();
    vi.mocked(reconcileSubscriptions).mockRejectedValueOnce(new Error('No subscription could be read from Stripe (3 failed)'));
    await expect(runScheduled('0 3 * * *', { DB: db } as unknown as Env)).rejects.toThrow(/daily\.reconcileSubscriptions/);
    const row = (await cronRuns(db)).get('daily.reconcileSubscriptions');
    expect(row?.last_success_at).toBeNull();
    expect(row?.last_error).toContain('No subscription could be read');
  });

  it('logs a failed weekly digest delivery without failing the job', async () => {
    const db = await createTestD1();
    const send = vi.fn().mockRejectedValue(new Error('smtp down'));
    const env = { DB: db, OPERATOR_EMAIL: 'founder@x.test', EMAIL: { send } } as unknown as Env;
    await expect(runScheduled('0 3 * * *', env)).resolves.toBeUndefined();
    expect(send).toHaveBeenCalledTimes(1);
    const logged = loggedEvents(errorSpy).find((event) => event.event === 'email.failed' && event.kind === 'weekly_digest');
    expect(logged).toBeDefined();
    expect(JSON.stringify(logged)).not.toContain('founder@x.test');
    expect(loggedEvents(errorSpy).filter((event) => event.event === 'cron.job_failed')).toEqual([]);
  });
});

describe('five-minute cron', () => {
  it('runs every job, logs both of two failures and throws one summary naming both', async () => {
    const db = await createTestD1();
    vi.mocked(expireCodingRuns).mockRejectedValueOnce(new Error('runner table unavailable'));
    vi.mocked(reconcilePaidReferrals).mockRejectedValueOnce(new Error('referral ledger locked'));
    const env = { DB: db } as unknown as Env;
    const outcome = runScheduled('*/5 * * * *', env);
    await expect(outcome).rejects.toThrow(/every5min\.expireCodingRuns/);
    await expect(outcome).rejects.toThrow(/every5min\.reconcilePaidReferrals/);
    for (const job of frequentJobs) expect(job).toHaveBeenCalledTimes(1);
    for (const job of [closeYesterdayPeriods, settleResourcePeriods, purgeExpiredData]) expect(job).not.toHaveBeenCalled();
    const failures = loggedEvents(errorSpy).filter((event) => event.event === 'cron.job_failed');
    expect(failures.map((event) => event.job).sort()).toEqual(['every5min.expireCodingRuns', 'every5min.reconcilePaidReferrals']);
    const runs = await cronRuns(db);
    expect(runs.get('every5min.expireCodingRuns')?.last_error).toContain('runner table unavailable');
    expect(runs.get('every5min.retryIssueObjectDeletes')?.last_success_at).toBeTruthy();
    expect(runs.get('every5min.checkFixMerges')?.last_success_at).toBeTruthy();
  });

  it('keeps an earlier success when a job later fails', async () => {
    const db = await createTestD1();
    const env = { DB: db } as unknown as Env;
    await runScheduled('*/5 * * * *', env);
    const before = (await cronRuns(db)).get('every5min.expireCodingRuns')?.last_success_at;
    vi.mocked(expireCodingRuns).mockRejectedValueOnce(new Error('coding table busy'));
    await expect(runScheduled('*/5 * * * *', env)).rejects.toThrow(/every5min\.expireCodingRuns/);
    const row = (await cronRuns(db)).get('every5min.expireCodingRuns');
    expect(row?.last_success_at).toBe(before);
    expect(row?.last_error).toContain('coding table busy');
  });
});

describe('distill dead-letter queue', () => {
  it('acks dead-lettered messages without running a paid analysis again and logs each one', async () => {
    const messages = ['s1', 's2'].map((id) => ({
      id: `m-${id}`,
      body: { id, raw: 'secret report text', context: {}, attempt: 3 } as unknown as DistillMessage,
      attempts: 4,
      ack: vi.fn(),
      retry: vi.fn()
    }));
    const send = vi.fn();
    const env = { DB: {}, DISTILL_QUEUE: { send } } as unknown as Env;
    await queueHandler({ queue: 'testosaurus-distill-dlq', messages, ackAll: vi.fn(), retryAll: vi.fn() } as never, env);
    expect(runDistillation).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    for (const message of messages) {
      expect(message.ack).toHaveBeenCalledTimes(1);
      expect(message.retry).not.toHaveBeenCalled();
    }
    const logged = loggedEvents(errorSpy).filter((event) => event.event === 'distill.dead_lettered');
    expect(logged.map((event) => event.id)).toEqual(['s1', 's2']);
    expect(JSON.stringify(logged)).not.toContain('secret report text');
  });

  it('treats the smoke dead-letter queue the same way', async () => {
    const message = { id: 'm-1', body: { id: 's9', raw: 'r', context: {} } as unknown as DistillMessage, attempts: 4, ack: vi.fn(), retry: vi.fn() };
    await queueHandler({ queue: 'testosaurus-distill-smoke-dlq', messages: [message], ackAll: vi.fn(), retryAll: vi.fn() } as never, {} as Env);
    expect(runDistillation).not.toHaveBeenCalled();
    expect(message.ack).toHaveBeenCalledTimes(1);
  });

  it('still runs distillation for the main queue', async () => {
    vi.mocked(runDistillation).mockResolvedValueOnce({ action: 'ack' } as never);
    const message = { id: 'm-1', body: { id: 's1', raw: 'r', context: {} } as unknown as DistillMessage, attempts: 1, ack: vi.fn(), retry: vi.fn() };
    await queueHandler({ queue: 'testosaurus-distill', messages: [message], ackAll: vi.fn(), retryAll: vi.fn() } as never, {} as Env);
    expect(runDistillation).toHaveBeenCalledTimes(1);
    expect(message.ack).toHaveBeenCalledTimes(1);
  });
});
