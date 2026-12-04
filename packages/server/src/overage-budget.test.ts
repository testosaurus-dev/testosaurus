import { describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { SANDBOX_BILLING_ENV, createTestD1, seedUser } from './test-members';
import { addTopupCredit, applyPlanSync, getBillingState } from './db/billing';
import { putSample } from './db/metering';
import { insertUpload } from './db/storage';
import { closeYesterdayPeriods, currentPeriod } from './db/usage';
import { daysInMonth, previousPeriod } from './monetization';
import { loadOverageBudget, nextUnitMicros, overageCovered } from './overage-budget';
import { settleResourcePeriods } from './settle';
import type { Env } from './types';

const GB = 1024 * 1024 * 1024;
const NOW = new Date('2026-11-16T10:00:00.000Z');

async function proOwner(db: D1Database, email: string): Promise<string> {
  const ownerId = await seedUser(db, email, 'password123', 'Budget');
  await applyPlanSync(db, ownerId, 'pro', `sub_${email}`);
  return ownerId;
}

async function seedPeriod(db: D1Database, ownerId: string, period: string, submissions: number, plan: string, closedAt: string | null = null): Promise<void> {
  await db.prepare('INSERT INTO usage_periods (user_id, period, plan, submissions, overage_submissions, storage_overage_bytes, charged_micros, closed_at) VALUES (?, ?, ?, ?, 0, 0, 0, ?)')
    .bind(ownerId, period, plan, submissions, closedAt)
    .run();
}

async function seedDailySamples(db: D1Database, ownerId: string, resource: string, period: string, perDay: number, fromDay = 1, toDay = daysInMonth(period)): Promise<void> {
  for (let day = fromDay; day <= toDay; day += 1) {
    await putSample(db, ownerId, resource, `${period}-${String(day).padStart(2, '0')}`, perDay);
  }
}

async function seedRollup(db: D1Database, ownerId: string, period: string, resource: string, closedAt: string | null): Promise<void> {
  await db.prepare('INSERT INTO resource_usage (owner_id, period, resource, units, charged_micros, closed_at) VALUES (?, ?, ?, 0, 0, ?)')
    .bind(ownerId, period, resource, closedAt)
    .run();
}

async function seedUploadBytes(db: D1Database, ownerId: string, bytes: number): Promise<void> {
  const project = `p-${ownerId}`;
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind(project, ownerId, 'Budget', new Date().toISOString()).run();
  await insertUpload(db, `shots/${project}/one.png`, project, 'shots', bytes);
}

async function seedMembers(db: D1Database, ownerId: string, status: 'active' | 'invited', count: number): Promise<void> {
  for (let i = 0; i < count; i += 1) {
    await db.prepare("INSERT INTO workspace_members (id, owner_id, email, role, status, invited_at) VALUES (?, ?, ?, 'member', ?, ?)")
      .bind(crypto.randomUUID(), ownerId, `${status}${i}@budget.test`, status, new Date().toISOString())
      .run();
  }
}

describe('loadOverageBudget', () => {
  it('has nothing committed for a fresh owner', async () => {
    const db = await createTestD1();
    const ownerId = await proOwner(db, 'fresh@budget.test');
    expect(await loadOverageBudget(db, {}, ownerId, 'pro', NOW)).toEqual({ balanceMicros: 0, committedMicros: 0 });
  });

  it('reads the balance, including a negative one', async () => {
    const db = await createTestD1();
    const ownerId = await proOwner(db, 'balance@budget.test');
    await addTopupCredit(db, ownerId, 7_000_000, 'cs_balance');
    expect((await loadOverageBudget(db, {}, ownerId, 'pro', NOW)).balanceMicros).toBe(7_000_000);
    await db.prepare('UPDATE billing_state SET balance_micros = -1000 WHERE user_id = ?').bind(ownerId).run();
    expect((await loadOverageBudget(db, {}, ownerId, 'pro', NOW)).balanceMicros).toBe(-1000);
  });

  it('commits nothing for reports, storage or seats over the allowance, because no plan allows overage', async () => {
    const db = await createTestD1();
    const ownerId = await proOwner(db, 'reports@budget.test');
    await seedPeriod(db, ownerId, '2026-11', 10_050, 'pro');
    await seedPeriod(db, ownerId, '2026-10', 10_010, 'pro');
    await seedDailySamples(db, ownerId, 'storage', '2026-11', 60 * GB, 1, 15);
    await seedUploadBytes(db, ownerId, 60 * GB);
    await seedDailySamples(db, ownerId, 'seats', '2026-10', 8);
    await seedRollup(db, ownerId, '2026-10', 'seats', null);
    await seedMembers(db, ownerId, 'active', 9);
    const rates = { RESOURCE_RATE_MICROS_SUBMISSIONS: '1000', RESOURCE_RATE_MICROS_STORAGE: '200000', RESOURCE_RATE_MICROS_SEATS: '5000000' };
    expect((await loadOverageBudget(db, rates, ownerId, 'pro', NOW)).committedMicros).toBe(0);
    expect((await loadOverageBudget(db, {}, ownerId, 'pro', NOW)).committedMicros).toBe(0);
  });

  it('charges nothing for storage and seats on a plan without overage', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'free@budget.test', 'password123', 'Budget');
    await seedMembers(db, ownerId, 'active', 3);
    const firstDay = new Date('2026-11-01T00:00:00.000Z');
    expect((await loadOverageBudget(db, {}, ownerId, 'free', firstDay)).committedMicros).toBe(0);
  });
});

describe('overageCovered', () => {
  it('covers the next unit only while committed plus the unit fits the balance', () => {
    expect(overageCovered({ balanceMicros: 2_000, committedMicros: 1_000 }, 1_000)).toBe(true);
    expect(overageCovered({ balanceMicros: 2_000, committedMicros: 1_000 }, 1_001)).toBe(false);
  });

  it('never covers a balance at or below zero', () => {
    expect(overageCovered({ balanceMicros: 0, committedMicros: 0 }, 0)).toBe(false);
    expect(overageCovered({ balanceMicros: -5, committedMicros: 0 }, 1)).toBe(false);
  });
});

describe('nextUnitMicros', () => {
  it('has no unit price by default and honours explicit rate overrides', () => {
    expect(nextUnitMicros({}, 'submissions')).toBe(0);
    expect(nextUnitMicros({}, 'storage')).toBe(0);
    expect(nextUnitMicros({}, 'seats')).toBe(0);
    expect(nextUnitMicros({ RESOURCE_RATE_MICROS_SEATS: '7000000' }, 'seats')).toBe(7_000_000);
  });
});

describe('gate and settlement agreement', () => {
  it('settles a month over every allowance without touching the balance', async () => {
    const db = await createTestD1();
    const ownerId = await proOwner(db, 'agree@budget.test');
    const previous = previousPeriod(currentPeriod());
    await addTopupCredit(db, ownerId, 50_000_000, 'cs_agree');
    await seedPeriod(db, ownerId, previous, 10_200, 'pro');
    await seedDailySamples(db, ownerId, 'storage', previous, 30 * GB);
    await seedDailySamples(db, ownerId, 'seats', previous, 8);
    await seedRollup(db, ownerId, previous, 'seats', null);
    const env = { DB: db, ...SANDBOX_BILLING_ENV } as unknown as Env;

    expect((await loadOverageBudget(db, {}, ownerId, 'pro')).committedMicros).toBe(0);

    await closeYesterdayPeriods(env);
    await settleResourcePeriods(env);

    expect((await getBillingState(db, ownerId))?.balanceMicros).toBe(50_000_000);
    expect((await loadOverageBudget(db, {}, ownerId, 'pro')).committedMicros).toBe(0);
  });
});
