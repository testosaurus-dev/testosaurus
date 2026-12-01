import { describe, expect, it } from 'vitest';
import type { D1PreparedStatement } from '@cloudflare/workers-types';
import { SANDBOX_BILLING_ENV, createTestD1, seedUser } from '../test-env';
import type { Env } from '../types';
import {
  closePeriod,
  closeYesterdayPeriods,
  currentPeriod,
  getPeriodUsage,
  incrementOverageSubmissions,
  incrementPeriodSubmissions
} from './usage';
import { applyPlanSync } from './billing';
import { insertSubmission } from './submissions';

const GB = 1024 * 1024 * 1024;

function previousPeriod(now: Date = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
}

async function seedBalance(db: Awaited<ReturnType<typeof createTestD1>>, userId: string, micros: number): Promise<void> {
  await db.prepare('INSERT INTO billing_state (user_id, balance_micros, status, updated_at) VALUES (?, ?, ?, ?)')
    .bind(userId, micros, 'active', new Date().toISOString())
    .run();
}

async function seedProject(db: Awaited<ReturnType<typeof createTestD1>>, projectId: string, ownerId: string): Promise<void> {
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)')
    .bind(projectId, ownerId, 'Demo', new Date().toISOString())
    .run();
}

async function seedUsageRow(
  db: Awaited<ReturnType<typeof createTestD1>>,
  userId: string,
  period: string,
  submissions: number,
  extra: { overage?: number; storageBytes?: number; closedAt?: string | null; plan?: string } = {}
): Promise<void> {
  await db.prepare(
    'INSERT INTO usage_periods (user_id, period, plan, submissions, overage_submissions, storage_overage_bytes, charged_micros, closed_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)'
  )
    .bind(userId, period, extra.plan ?? 'free', submissions, extra.overage ?? 0, extra.storageBytes ?? 0, extra.closedAt ?? null)
    .run();
}

function usageEnv(db: Awaited<ReturnType<typeof createTestD1>>): Env {
  return { DB: db, ...SANDBOX_BILLING_ENV } as unknown as Env;
}

describe('db/usage', () => {
  it('increments a per-owner per-period submissions counter atomically', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'meter1@x.test', 'password123', 'Meter');
    const period = currentPeriod();
    expect(await incrementPeriodSubmissions(db, uid, 'free')).toBe(1);
    expect(await incrementPeriodSubmissions(db, uid, 'free')).toBe(2);
    expect(await incrementPeriodSubmissions(db, uid, 'free')).toBe(3);
    const usage = await getPeriodUsage(db, uid, period);
    expect(usage).toMatchObject({ userId: uid, period, submissions: 3, overageSubmissions: 0, storageOverageBytes: 0, chargedMicros: 0 });
    expect(usage?.closedAt).toBeNull();
    const other = await seedUser(db, 'meter2@x.test', 'password123', 'Meter');
    expect(await incrementPeriodSubmissions(db, other, 'free')).toBe(1);
    expect((await getPeriodUsage(db, uid, period))?.submissions).toBe(3);
  });

  it('stamps the plan in force at increment time onto the period row', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'stamp1@x.test', 'password123', 'Stamp');
    await incrementPeriodSubmissions(db, uid, 'free');
    await incrementOverageSubmissions(db, uid, 'free');
    await incrementPeriodSubmissions(db, uid, 'pro');
    const row = (await db.prepare(
      'SELECT plan, submissions, overage_submissions FROM usage_periods WHERE user_id = ? AND period = ?'
    ).bind(uid, currentPeriod()).first()) as { plan: string; submissions: number; overage_submissions: number };
    expect(row).toEqual({ plan: 'pro', submissions: 3, overage_submissions: 1 });
  });

  it('counts an accepted overage submission against both counters', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'meter3@x.test', 'password123', 'Meter');
    const period = currentPeriod();
    await seedUsageRow(db, uid, period, 100);
    expect(await incrementOverageSubmissions(db, uid, 'free')).toBe(1);
    const usage = await getPeriodUsage(db, uid, period);
    expect(usage).toMatchObject({ submissions: 101, overageSubmissions: 1 });
  });

  it('draws the full overage charge when the balance covers it', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'close1@x.test', 'password123', 'Close');
    await seedBalance(db, uid, 50_000);
    const period = previousPeriod();
    await seedUsageRow(db, uid, period, 120);
    const result = await closePeriod(db, uid, period, 100, 1000);
    expect(result).toEqual({ closed: true, overageSubmissions: 20, chargeMicros: 20_000, chargedMicros: 20_000 });
    const state = (await db.prepare('SELECT balance_micros FROM billing_state WHERE user_id = ?').bind(uid).first()) as { balance_micros: number };
    expect(Number(state.balance_micros)).toBe(30_000);
    const usage = await getPeriodUsage(db, uid, period);
    expect(usage).toMatchObject({ chargedMicros: 20_000, closedAt: expect.any(String) });
  });

  it('partially draws when the balance cannot cover the charge and never goes negative', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'close2@x.test', 'password123', 'Close');
    await seedBalance(db, uid, 5_000);
    const period = previousPeriod();
    await seedUsageRow(db, uid, period, 120);
    const result = await closePeriod(db, uid, period, 100, 1000);
    expect(result).toMatchObject({ closed: true, overageSubmissions: 20, chargeMicros: 20_000, chargedMicros: 5_000 });
    const state = (await db.prepare('SELECT balance_micros FROM billing_state WHERE user_id = ?').bind(uid).first()) as { balance_micros: number };
    expect(Number(state.balance_micros)).toBe(0);
  });

  it('ignores accrued storage bytes and charges only the submissions overage', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'close3@x.test', 'password123', 'Close');
    await seedBalance(db, uid, 50_000);
    const period = previousPeriod();
    await seedUsageRow(db, uid, period, 120, { storageBytes: GB });
    const result = await closePeriod(db, uid, period, 100, 1000);
    expect(result).toEqual({ closed: true, overageSubmissions: 20, chargeMicros: 20_000, chargedMicros: 20_000 });
    const state = (await db.prepare('SELECT balance_micros FROM billing_state WHERE user_id = ?').bind(uid).first()) as { balance_micros: number };
    expect(Number(state.balance_micros)).toBe(30_000);
  });

  it('closes a within-allowance period with a zero-charge audit row', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'close4@x.test', 'password123', 'Close');
    await seedBalance(db, uid, 50_000);
    const period = previousPeriod();
    await seedUsageRow(db, uid, period, 50);
    const result = await closePeriod(db, uid, period, 100, 1000);
    expect(result).toEqual({ closed: true, overageSubmissions: 0, chargeMicros: 0, chargedMicros: 0 });
    const state = (await db.prepare('SELECT balance_micros FROM billing_state WHERE user_id = ?').bind(uid).first()) as { balance_micros: number };
    expect(Number(state.balance_micros)).toBe(50_000);
    expect((await getPeriodUsage(db, uid, period))?.closedAt).not.toBeNull();
  });

  it('is idempotent per (user, period) and audits each close exactly once', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'close5@x.test', 'password123', 'Close');
    await seedBalance(db, uid, 50_000);
    const period = previousPeriod();
    await seedUsageRow(db, uid, period, 120);
    const first = await closePeriod(db, uid, period, 100, 1000);
    const second = await closePeriod(db, uid, period, 100, 1000);
    expect(first.closed).toBe(true);
    expect(second).toEqual({ closed: false, overageSubmissions: 0, chargeMicros: 0, chargedMicros: 0 });
    const state = (await db.prepare('SELECT balance_micros FROM billing_state WHERE user_id = ?').bind(uid).first()) as { balance_micros: number };
    expect(Number(state.balance_micros)).toBe(30_000);
    const audits = (await db.prepare("SELECT user_id, action, payload_json FROM billing_audit WHERE action = 'balance_drawn'").bind().all()) as {
      results: Array<{ user_id: string; action: string; payload_json: string }>;
    };
    expect(audits.results).toHaveLength(1);
    expect(audits.results[0].user_id).toBe(uid);
    expect(JSON.parse(audits.results[0].payload_json)).toEqual({ period, charged: 20_000 });
  });

  it('draws and audits exactly once when two closes race on the same open period', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'close6@x.test', 'password123', 'Close');
    await seedBalance(db, uid, 50_000);
    const period = previousPeriod();
    await seedUsageRow(db, uid, period, 120);
    const results = await Promise.all([
      closePeriod(db, uid, period, 100, 1000),
      closePeriod(db, uid, period, 100, 1000)
    ]);
    expect(results.filter((r) => r.closed)).toHaveLength(1);
    expect(results.filter((r) => !r.closed)).toHaveLength(1);
    const state = (await db.prepare('SELECT balance_micros FROM billing_state WHERE user_id = ?').bind(uid).first()) as { balance_micros: number };
    expect(Number(state.balance_micros)).toBe(30_000);
    const usage = await getPeriodUsage(db, uid, period);
    expect(usage).toMatchObject({ chargedMicros: 20_000, closedAt: expect.any(String) });
    const audits = (await db.prepare("SELECT user_id, payload_json FROM billing_audit WHERE action = 'balance_drawn'").bind().all()) as {
      results: Array<{ user_id: string; payload_json: string }>;
    };
    expect(audits.results).toHaveLength(1);
    expect(JSON.parse(audits.results[0].payload_json)).toEqual({ period, charged: 20_000 });
  });

  it('rolls back the drawdown when the closing stamp fails, so a retried close charges once', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'close7@x.test', 'password123', 'Close');
    await seedBalance(db, uid, 50_000);
    const period = previousPeriod();
    await seedUsageRow(db, uid, period, 120);
    const failingBatch = {
      prepare: (sql: string) => db.prepare(sql),
      batch: (statements: D1PreparedStatement[]) =>
        db.batch([statements[0], db.prepare('UPDATE usage_periods SET missing_column = 1 WHERE user_id = ?').bind(uid)])
    } as unknown as Awaited<ReturnType<typeof createTestD1>>;
    await expect(closePeriod(failingBatch, uid, period, 100, 1000)).rejects.toThrow();
    const state = (await db.prepare('SELECT balance_micros FROM billing_state WHERE user_id = ?').bind(uid).first()) as { balance_micros: number };
    expect(Number(state.balance_micros)).toBe(50_000);
    expect((await getPeriodUsage(db, uid, period))?.closedAt).toBeNull();
    const retry = await closePeriod(db, uid, period, 100, 1000);
    expect(retry).toEqual({ closed: true, overageSubmissions: 20, chargeMicros: 20_000, chargedMicros: 20_000 });
    const after = (await db.prepare('SELECT balance_micros FROM billing_state WHERE user_id = ?').bind(uid).first()) as { balance_micros: number };
    expect(Number(after.balance_micros)).toBe(30_000);
    const audits = (await db.prepare("SELECT payload_json FROM billing_audit WHERE action = 'balance_drawn'").bind().all()) as {
      results: Array<{ payload_json: string }>;
    };
    expect(audits.results).toHaveLength(1);
    expect(JSON.parse(audits.results[0].payload_json)).toEqual({ period, charged: 20_000 });
  });
});

describe('period close cron', () => {
  it('closes open prior-month periods and leaves the current month open', async () => {
    const db = await createTestD1();
    const env = usageEnv(db);
    const prior = previousPeriod();
    const user = await seedUser(db, 'cron1@x.test', 'password123', 'Cron');
    await seedBalance(db, user, 5_000_000);
    await seedUsageRow(db, user, prior, 120);
    const current = currentPeriod();
    const currentUser = await seedUser(db, 'cron2@x.test', 'password123', 'Cron');
    await seedBalance(db, currentUser, 5_000_000);
    await seedUsageRow(db, currentUser, current, 10);
    const results = await closeYesterdayPeriods(env);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ closed: true, overageSubmissions: 20, chargeMicros: 20_000, chargedMicros: 20_000 });
    const state = (await db.prepare('SELECT balance_micros FROM billing_state WHERE user_id = ?').bind(user).first()) as { balance_micros: number };
    expect(Number(state.balance_micros)).toBe(4_980_000);
    expect((await getPeriodUsage(db, user, prior))?.closedAt).not.toBeNull();
    expect((await getPeriodUsage(db, currentUser, current))?.closedAt).toBeNull();
    expect(await closeYesterdayPeriods(env)).toEqual([]);
    const audits = (await db.prepare("SELECT COUNT(*) AS c FROM billing_audit WHERE action = 'balance_drawn'").bind().first()) as { c: number };
    expect(Number(audits.c)).toBe(1);
  });

  it('uses the plan allowance and env overage rates from the worker env', async () => {
    const db = await createTestD1();
    const prior = previousPeriod();
    const pro = await seedUser(db, 'cron3@x.test', 'password123', 'Cron');
    await db.prepare("UPDATE user SET plan = 'pro' WHERE id = ?").bind(pro).run();
    await seedBalance(db, pro, 5_000_000);
    await seedUsageRow(db, pro, prior, 10_005, { plan: 'pro' });
    const free = await seedUser(db, 'cron4@x.test', 'password123', 'Cron');
    await seedBalance(db, free, 5_000_000);
    await seedUsageRow(db, free, prior, 105);
    const env = { DB: db, ...SANDBOX_BILLING_ENV, OVERAGE_MICROS_PER_SUBMISSION: '2000', OVERAGE_MICROS_PER_GB: '1073741824' } as unknown as Env;
    await closeYesterdayPeriods(env);
    const proState = (await db.prepare('SELECT balance_micros FROM billing_state WHERE user_id = ?').bind(pro).first()) as { balance_micros: number };
    const freeState = (await db.prepare('SELECT balance_micros FROM billing_state WHERE user_id = ?').bind(free).first()) as { balance_micros: number };
    expect(Number(proState.balance_micros)).toBe(5_000_000 - 5 * 2000);
    expect(Number(freeState.balance_micros)).toBe(5_000_000 - 5 * 2000);
  });

  it('takes the submissions rate from the catalog and prefers it over the legacy alias', async () => {
    const db = await createTestD1();
    const prior = previousPeriod();
    const user = await seedUser(db, 'cron7@x.test', 'password123', 'Cron');
    await seedBalance(db, user, 5_000_000);
    await seedUsageRow(db, user, prior, 10_005, { plan: 'pro' });
    const env = { DB: db, ...SANDBOX_BILLING_ENV, RESOURCE_RATE_MICROS_SUBMISSIONS: '3000', OVERAGE_MICROS_PER_SUBMISSION: '9000' } as unknown as Env;
    const results = await closeYesterdayPeriods(env);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ closed: true, overageSubmissions: 5, chargeMicros: 15_000, chargedMicros: 15_000 });
    const state = (await db.prepare('SELECT balance_micros FROM billing_state WHERE user_id = ?').bind(user).first()) as { balance_micros: number };
    expect(Number(state.balance_micros)).toBe(5_000_000 - 15_000);
  });

  it('closes a pro-metered prior month at the pro allowance after the user downgrades before the cron runs', async () => {
    const db = await createTestD1();
    const env = usageEnv(db);
    const prior = previousPeriod();
    const pro = await seedUser(db, 'cron5@x.test', 'password123', 'Cron');
    await seedBalance(db, pro, 5_000_000);
    await applyPlanSync(db, pro, 'pro', 'sub_cron');
    await seedUsageRow(db, pro, prior, 9950, { plan: 'pro' });
    await applyPlanSync(db, pro, 'free', null);
    const results = await closeYesterdayPeriods(env);
    expect(results).toHaveLength(1);
    expect(results[0]).toEqual({ closed: true, overageSubmissions: 0, chargeMicros: 0, chargedMicros: 0 });
    const state = (await db.prepare('SELECT balance_micros FROM billing_state WHERE user_id = ?').bind(pro).first()) as { balance_micros: number };
    expect(Number(state.balance_micros)).toBe(5_000_000);
    expect((await getPeriodUsage(db, pro, prior))?.closedAt).not.toBeNull();
  });

  it('closes a free-metered prior month at the free allowance even after the user upgrades before the cron runs', async () => {
    const db = await createTestD1();
    const env = usageEnv(db);
    const prior = previousPeriod();
    const free = await seedUser(db, 'cron6@x.test', 'password123', 'Cron');
    await seedBalance(db, free, 5_000_000);
    await seedUsageRow(db, free, prior, 150);
    await applyPlanSync(db, free, 'pro', 'sub_cron_up');
    const results = await closeYesterdayPeriods(env);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ closed: true, overageSubmissions: 50, chargeMicros: 50_000, chargedMicros: 50_000 });
    const state = (await db.prepare('SELECT balance_micros FROM billing_state WHERE user_id = ?').bind(free).first()) as { balance_micros: number };
    expect(Number(state.balance_micros)).toBe(4_950_000);
  });
});
