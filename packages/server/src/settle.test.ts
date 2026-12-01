import { describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { SANDBOX_BILLING_ENV, createTestD1, seedUser } from './test-members';
import { settleResourcePeriods, type SettlementResult } from './settle';
import { currentPeriod } from './db/usage';
import { applyPlanSync, addTopupCredit, getBillingState } from './db/billing';
import type { Env } from './types';

const GB = 1024 * 1024 * 1024;

function previousPeriod(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
}

function daysInPeriod(period: string): number {
  const [year, month] = period.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

async function balanceOf(db: D1Database, ownerId: string): Promise<number> {
  return (await getBillingState(db, ownerId))?.balanceMicros ?? 0;
}

async function seedSample(db: D1Database, ownerId: string, resource: string, day: string, units: number): Promise<void> {
  await db.prepare('INSERT INTO resource_samples (owner_id, resource, day, units) VALUES (?, ?, ?, ?)')
    .bind(ownerId, resource, day, String(units))
    .run();
}

async function seedRollup(db: D1Database, ownerId: string, period: string, resource: string, units: number): Promise<void> {
  await db.prepare("INSERT INTO resource_usage (owner_id, period, resource, units, charged_micros, closed_at) VALUES (?, ?, ?, ?, 0, NULL)")
    .bind(ownerId, period, resource, String(units))
    .run();
}

async function rollupOf(db: D1Database, ownerId: string, period: string, resource: string): Promise<{ units: string; chargedMicros: number; closedAt: string | null } | null> {
  const row = (await db.prepare('SELECT units, charged_micros, closed_at FROM resource_usage WHERE owner_id = ? AND period = ? AND resource = ?')
    .bind(ownerId, period, resource)
    .first()) as { units?: unknown; charged_micros?: unknown; closed_at?: string | null } | null;
  if (!row) return null;
  return { units: String(row.units), chargedMicros: Number(row.charged_micros ?? 0), closedAt: row.closed_at ?? null };
}

async function settlementAudits(db: D1Database): Promise<Array<{ action: string; payload: Record<string, unknown> }>> {
  const res = (await db.prepare("SELECT action, payload_json FROM billing_audit WHERE action LIKE 'resource.settlement%' ORDER BY created_at").all()) as {
    results: Array<{ action: string; payload_json: string }>;
  };
  return res.results.map((row) => ({ action: row.action, payload: JSON.parse(row.payload_json) as Record<string, unknown> }));
}

function chargesOf(result: SettlementResult | undefined): Array<{ resource: string; overageUnits: number; chargeMicros: number }> {
  return (result?.charges ?? []).map(({ resource, overageUnits, chargeMicros }) => ({ resource, overageUnits, chargeMicros }));
}

describe('settleResourcePeriods', () => {
  it('charges sample-derived overage once per owner, closes rows idempotently, and audits', async () => {
    const db = await createTestD1();
    const period = previousPeriod();
    const days = daysInPeriod(period);
    const ownerA = await seedUser(db, 'settle-a@x.test', 'password123', 'A');
    const ownerB = await seedUser(db, 'settle-b@x.test', 'password123', 'B');
    await applyPlanSync(db, ownerA, 'pro', 'sub_a');
    await addTopupCredit(db, ownerA, 20_000_000, 'cs_a');
    await applyPlanSync(db, ownerB, 'pro', 'sub_b');
    await addTopupCredit(db, ownerB, 5_000_000, 'cs_b');
    for (let day = 1; day <= days; day += 1) {
      const dayIso = `${period}-${String(day).padStart(2, '0')}`;
      await seedSample(db, ownerA, 'storage', dayIso, 2 * GB);
      await seedSample(db, ownerA, 'seats', dayIso, 8);
      await seedSample(db, ownerB, 'seats', dayIso, 8);
    }
    await seedRollup(db, ownerA, period, 'storage', 999);
    await seedRollup(db, ownerA, period, 'seats', 999);
    await seedRollup(db, ownerA, period, 'ai', 3);
    await seedRollup(db, ownerB, period, 'seats', 0);

    const results = await settleResourcePeriods({ ...SANDBOX_BILLING_ENV, DB: db, RESOURCE_INCLUDED_STORAGE_PRO: '1' } as unknown as Env);
    const byOwner = new Map(results.map((result) => [result.ownerId, result]));

    expect(chargesOf(byOwner.get(ownerA)).sort((a, b) => a.resource.localeCompare(b.resource))).toEqual([
      { resource: 'seats', overageUnits: 3, chargeMicros: 15_000_000 },
      { resource: 'storage', overageUnits: 1, chargeMicros: 200_000 }
    ]);
    expect(byOwner.get(ownerA)?.drawnMicros).toBe(15_200_000);
    expect(byOwner.get(ownerA)?.unpaidMicros).toBe(0);
    expect(await balanceOf(db, ownerA)).toBe(20_000_000 - 15_200_000);

    const aStorage = await rollupOf(db, ownerA, period, 'storage');
    const aSeats = await rollupOf(db, ownerA, period, 'seats');
    const aAi = await rollupOf(db, ownerA, period, 'ai');
    expect(aStorage).toMatchObject({ units: String(2), chargedMicros: 200_000 });
    expect(aSeats).toMatchObject({ units: String(8), chargedMicros: 15_000_000 });
    expect(aAi).toMatchObject({ chargedMicros: 0 });
    expect(aStorage?.closedAt).not.toBeNull();
    expect(aSeats?.closedAt).not.toBeNull();
    expect(aAi?.closedAt).not.toBeNull();

    expect(byOwner.get(ownerB)?.drawnMicros).toBe(5_000_000);
    expect(byOwner.get(ownerB)?.unpaidMicros).toBe(10_000_000);
    expect(await balanceOf(db, ownerB)).toBe(0);
    expect((await rollupOf(db, ownerB, period, 'seats'))?.closedAt).not.toBeNull();

    const audits = await settlementAudits(db);
    const aAudit = audits.find((audit) => (audit.payload.charges as unknown[] | undefined)?.length === 2);
    expect(aAudit?.action).toBe('resource.settlement');
    expect(aAudit?.payload.drawn).toBe(15_200_000);
    expect(aAudit?.payload.period).toBe(period);
    const bUnpaid = audits.find((audit) => audit.action === 'resource.settlement.unpaid');
    expect(bUnpaid?.payload.micros).toBe(10_000_000);

    const auditsBefore = await settlementAudits(db);
    expect(await settleResourcePeriods({ ...SANDBOX_BILLING_ENV, DB: db } as unknown as Env)).toEqual([]);
    expect(await balanceOf(db, ownerA)).toBe(20_000_000 - 15_200_000);
    expect(await balanceOf(db, ownerB)).toBe(0);
    expect(await settlementAudits(db)).toEqual(auditsBefore);
  });

  it('waives overage outside a Stripe-backed billing mode and still closes the period', async () => {
    const db = await createTestD1();
    const period = previousPeriod();
    const days = daysInPeriod(period);
    const owner = await seedUser(db, 'settle-beta@x.test', 'password123', 'Beta');
    await applyPlanSync(db, owner, 'pro', 'sub_beta');
    await addTopupCredit(db, owner, 20_000_000, 'cs_beta');
    for (let day = 1; day <= days; day += 1) {
      await seedSample(db, owner, 'seats', `${period}-${String(day).padStart(2, '0')}`, 8);
    }
    await seedRollup(db, owner, period, 'seats', 0);

    const results = await settleResourcePeriods({ DB: db } as unknown as Env);

    expect(results.map((result) => ({ drawn: result.drawnMicros, unpaid: result.unpaidMicros, charged: result.charges.reduce((sum, charge) => sum + charge.chargeMicros, 0) }))).toEqual([
      { drawn: 0, unpaid: 0, charged: 0 }
    ]);
    expect(await balanceOf(db, owner)).toBe(20_000_000);
    expect((await rollupOf(db, owner, period, 'seats'))?.closedAt).not.toBeNull();
    const audit = (await settlementAudits(db)).find((entry) => entry.action === 'resource.settlement');
    expect(audit?.payload).toMatchObject({ waived: true, billingMode: 'beta', drawn: 0 });
  });
});
