import { describe, expect, it } from 'vitest';
import { createTestD1, seedUser } from '../test-env';
import {
  addCharge,
  closeResourcePeriods,
  countActiveMembers,
  countOccupiedSeats,
  countUsageEvents,
  getDailySamples,
  getRollup,
  getResourceSettings,
  getSamples,
  putSample,
  recordUsage,
  setResourceSettings
} from './metering';

type TestDb = Awaited<ReturnType<typeof createTestD1>>;

const rates: Record<string, { included: number; rateMicros: number | null; allowsOverage: boolean }> = {
  distills: { included: 100, rateMicros: 20_000, allowsOverage: true },
  storage: { included: 1, rateMicros: 3333, allowsOverage: true },
  seats: { included: -1, rateMicros: null, allowsOverage: false },
  blocked: { included: 10, rateMicros: 5_000, allowsOverage: false }
};

const resolver = (resource: string) => rates[resource] ?? null;

async function seedRollup(db: TestDb, ownerId: string, period: string, resource: string, units: string): Promise<void> {
  await db.prepare('INSERT INTO resource_usage (owner_id, period, resource, units, charged_micros, closed_at) VALUES (?, ?, ?, ?, 0, NULL)')
    .bind(ownerId, period, resource, units)
    .run();
}

describe('db/metering', () => {
  it('records a usage event once per idempotency key and rolls it up a single time', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'meter1@x.test', 'password123', 'Meter');
    expect(await recordUsage(db, { ownerId: uid, resource: 'distills', period: '2026-08', units: 1, idempotencyKey: 'distill:s1' })).toBe(true);
    expect(await recordUsage(db, { ownerId: uid, resource: 'distills', period: '2026-08', units: 1, idempotencyKey: 'distill:s1' })).toBe(false);
    expect(await getRollup(db, uid, '2026-08', 'distills')).toEqual({ units: 1, chargedMicros: 0, closedAt: null });
    const events = (await db.prepare('SELECT idempotency_key, meta_json FROM usage_events WHERE idempotency_key = ?').bind('distill:s1').all()) as {
      results: Array<{ idempotency_key: string; meta_json: string }>;
    };
    expect(events.results).toHaveLength(1);
    expect(JSON.parse(events.results[0].meta_json)).toEqual({});
  });

  it('stores supplied meta on the usage event', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'meter2@x.test', 'password123', 'Meter');
    await recordUsage(db, { ownerId: uid, resource: 'storage', period: '2026-08', units: 0.25, idempotencyKey: 'sample:2026-08-01', meta: { source: 'nightly' } });
    const row = (await db.prepare('SELECT units, meta_json FROM usage_events WHERE idempotency_key = ?').bind('sample:2026-08-01').first()) as {
      units: string;
      meta_json: string;
    };
    expect(row.units).toBe('0.25');
    expect(JSON.parse(row.meta_json)).toEqual({ source: 'nightly' });
  });

  it('accumulates units across events and charges on the rollup', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'meter3@x.test', 'password123', 'Meter');
    await recordUsage(db, { ownerId: uid, resource: 'distills', period: '2026-08', units: 2, idempotencyKey: 'distill:a' });
    await recordUsage(db, { ownerId: uid, resource: 'distills', period: '2026-08', units: 3, idempotencyKey: 'distill:b' });
    await addCharge(db, uid, '2026-08', 'distills', 5_000);
    await addCharge(db, uid, '2026-08', 'distills', 2_500);
    expect(await getRollup(db, uid, '2026-08', 'distills')).toEqual({ units: 5, chargedMicros: 7_500, closedAt: null });
    expect(await getRollup(db, uid, '2026-08', 'storage')).toBeNull();
  });

  it('keeps decimal unit precision when accumulating rollups', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'meter4@x.test', 'password123', 'Meter');
    await recordUsage(db, { ownerId: uid, resource: 'storage', period: '2026-08', units: 0.1, idempotencyKey: 'gb:1' });
    await recordUsage(db, { ownerId: uid, resource: 'storage', period: '2026-08', units: 0.2, idempotencyKey: 'gb:2' });
    expect((await getRollup(db, uid, '2026-08', 'storage'))?.units).toBeCloseTo(0.3, 10);
  });

  it('defaults resource settings and merges patches per resource', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'meter5@x.test', 'password123', 'Meter');
    expect(await getResourceSettings(db, uid, 'storage')).toEqual({ overageAllowed: false, alertThresholdPct: 80 });
    await setResourceSettings(db, uid, 'storage', { alertThresholdPct: 50 });
    expect(await getResourceSettings(db, uid, 'storage')).toEqual({ overageAllowed: false, alertThresholdPct: 50 });
    await setResourceSettings(db, uid, 'storage', { overageAllowed: true });
    expect(await getResourceSettings(db, uid, 'storage')).toEqual({ overageAllowed: true, alertThresholdPct: 50 });
    await setResourceSettings(db, uid, 'storage', { overageAllowed: false });
    expect(await getResourceSettings(db, uid, 'storage')).toEqual({ overageAllowed: false, alertThresholdPct: 50 });
    expect(await getResourceSettings(db, uid, 'seats')).toEqual({ overageAllowed: false, alertThresholdPct: 80 });
  });

  it('puts, replaces, and lists daily samples inside the period', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'meter6@x.test', 'password123', 'Meter');
    await putSample(db, uid, 'storage', '2026-08-01', 0.5);
    await putSample(db, uid, 'storage', '2026-08-02', 0.75);
    await putSample(db, uid, 'storage', '2026-08-02', 0.8);
    await putSample(db, uid, 'storage', '2026-07-31', 0.4);
    expect(await getSamples(db, uid, 'storage', '2026-08')).toEqual([0.5, 0.8]);
    expect(await getSamples(db, uid, 'storage', '2026-07')).toEqual([0.4]);
  });

  it('lists daily samples with their day, ordered and inside the period', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'meter6b@x.test', 'password123', 'Meter');
    await putSample(db, uid, 'storage', '2026-08-02', 0.8);
    await putSample(db, uid, 'storage', '2026-08-01', 0.5);
    await putSample(db, uid, 'storage', '2026-07-31', 0.4);
    await putSample(db, uid, 'seats', '2026-08-01', 3);
    expect(await getDailySamples(db, uid, 'storage', '2026-08')).toEqual([
      { day: '2026-08-01', units: 0.5 },
      { day: '2026-08-02', units: 0.8 }
    ]);
  });

  it('counts usage events as summed integer units for the period and resource', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'meter7@x.test', 'password123', 'Meter');
    for (const [i, key] of ['d1', 'd2', 'd3'].entries()) {
      await recordUsage(db, { ownerId: uid, resource: 'distills', period: '2026-08', units: 1, idempotencyKey: `distill:${key}:${i}` });
    }
    await recordUsage(db, { ownerId: uid, resource: 'distills', period: '2026-09', units: 1, idempotencyKey: 'distill:next-month' });
    await recordUsage(db, { ownerId: uid, resource: 'storage', period: '2026-08', units: 5, idempotencyKey: 'storage:other-resource' });
    expect(await countUsageEvents(db, uid, '2026-08', 'distills')).toBe(3);
    expect(await countUsageEvents(db, uid, '2026-09', 'distills')).toBe(1);
    expect(await countUsageEvents(db, uid, '2026-08', 'storage')).toBe(5);
    expect(await countUsageEvents(db, uid, '2026-10', 'distills')).toBe(0);
  });

  it('counts invited and active members as occupied seats and skips removed ones', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'meter8@x.test', 'password123', 'Meter');
    const insert = db.prepare(
      'INSERT INTO workspace_members (id, owner_id, email, role, status, invited_at, accepted_at, removed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    await insert.bind(crypto.randomUUID(), uid, 'a@x.test', 'member', 'invited', new Date().toISOString(), null, null).run();
    await insert.bind(crypto.randomUUID(), uid, 'b@x.test', 'member', 'active', '2026-08-01T00:00:00.000Z', '2026-08-02T00:00:00.000Z', null).run();
    await insert.bind(crypto.randomUUID(), uid, 'c@x.test', 'member', 'removed', '2026-08-01T00:00:00.000Z', '2026-08-02T00:00:00.000Z', '2026-08-03T00:00:00.000Z').run();
    expect(await countOccupiedSeats(db, uid)).toBe(2);
    expect(await countActiveMembers(db, uid)).toBe(1);
  });
});

describe('closeResourcePeriods', () => {
  it('bills accrued overage per resource, closes every open row, and stores charged micros', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'close1@x.test', 'password123', 'Close');
    await seedRollup(db, uid, '2026-08', 'distills', '105.5');
    await seedRollup(db, uid, '2026-08', 'seats', '7');
    await seedRollup(db, uid, '2026-08', 'storage', '0.5');
    const results = await closeResourcePeriods(db, uid, '2026-08', resolver);
    expect(results).toEqual([
      { ownerId: uid, resource: 'distills', overageUnits: 5.5, chargeMicros: 110_000 },
      { ownerId: uid, resource: 'seats', overageUnits: 0, chargeMicros: 0 },
      { ownerId: uid, resource: 'storage', overageUnits: 0, chargeMicros: 0 }
    ]);
    expect((await getRollup(db, uid, '2026-08', 'distills'))?.closedAt).not.toBeNull();
    expect((await getRollup(db, uid, '2026-08', 'distills'))?.chargedMicros).toBe(110_000);
    expect((await getRollup(db, uid, '2026-08', 'seats'))?.closedAt).not.toBeNull();
    expect((await getRollup(db, uid, '2026-08', 'storage'))?.closedAt).not.toBeNull();
  });

  it('rounds the overage charge to whole micros', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'close2@x.test', 'password123', 'Close');
    await seedRollup(db, uid, '2026-08', 'storage', '105.555');
    const results = await closeResourcePeriods(db, uid, '2026-08', resolver);
    expect(results).toEqual([{ ownerId: uid, resource: 'storage', overageUnits: 104.555, chargeMicros: 348_482 }]);
  });

  it('charges zero but still closes when the plan does not allow overage', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'close3@x.test', 'password123', 'Close');
    await seedRollup(db, uid, '2026-08', 'blocked', '30');
    const results = await closeResourcePeriods(db, uid, '2026-08', resolver);
    expect(results).toEqual([{ ownerId: uid, resource: 'blocked', overageUnits: 20, chargeMicros: 0 }]);
    const rollup = await getRollup(db, uid, '2026-08', 'blocked');
    expect(rollup).toMatchObject({ chargedMicros: 0 });
    expect(rollup?.closedAt).not.toBeNull();
  });

  it('accumulates prior immediate charges into the closed rollup without double counting', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'close4@x.test', 'password123', 'Close');
    await seedRollup(db, uid, '2026-08', 'distills', '105.5');
    await addCharge(db, uid, '2026-08', 'distills', 40_000);
    const results = await closeResourcePeriods(db, uid, '2026-08', resolver);
    expect(results).toEqual([{ ownerId: uid, resource: 'distills', overageUnits: 5.5, chargeMicros: 110_000 }]);
    expect((await getRollup(db, uid, '2026-08', 'distills'))?.chargedMicros).toBe(150_000);
  });

  it('is idempotent: a second close returns nothing and leaves the ledger untouched', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'close5@x.test', 'password123', 'Close');
    await seedRollup(db, uid, '2026-08', 'distills', '105.5');
    const first = await closeResourcePeriods(db, uid, '2026-08', resolver);
    expect(first).toHaveLength(1);
    const rollupAfterFirst = await getRollup(db, uid, '2026-08', 'distills');
    const second = await closeResourcePeriods(db, uid, '2026-08', resolver);
    expect(second).toEqual([]);
    expect(await getRollup(db, uid, '2026-08', 'distills')).toEqual(rollupAfterFirst);
  });

  it('skips resources the resolver does not know and leaves them open', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'close6@x.test', 'password123', 'Close');
    await seedRollup(db, uid, '2026-08', 'mystery', '99');
    expect(await closeResourcePeriods(db, uid, '2026-08', resolver)).toEqual([]);
    expect((await getRollup(db, uid, '2026-08', 'mystery'))?.closedAt).toBeNull();
  });

  it('scopes a close to the given owner', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'close7@x.test', 'password123', 'Close');
    const other = await seedUser(db, 'close8@x.test', 'password123', 'Close');
    await seedRollup(db, uid, '2026-08', 'distills', '105.5');
    await seedRollup(db, other, '2026-08', 'distills', '205.5');
    const results = await closeResourcePeriods(db, uid, '2026-08', resolver);
    expect(results).toEqual([{ ownerId: uid, resource: 'distills', overageUnits: 5.5, chargeMicros: 110_000 }]);
    expect((await getRollup(db, other, '2026-08', 'distills'))?.closedAt).toBeNull();
  });

  it('closes every owner when no owner is given and performs no balance draw itself', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'close9@x.test', 'password123', 'Close');
    const other = await seedUser(db, 'close10@x.test', 'password123', 'Close');
    await seedRollup(db, uid, '2026-08', 'distills', '105.5');
    await seedRollup(db, other, '2026-08', 'distills', '205.5');
    const results = await closeResourcePeriods(db, null, '2026-08', resolver);
    expect(results).toHaveLength(2);
    const byOwner = new Map(results.map((r) => [r.ownerId, r]));
    expect(byOwner.get(uid)).toEqual({ ownerId: uid, resource: 'distills', overageUnits: 5.5, chargeMicros: 110_000 });
    expect(byOwner.get(other)).toEqual({ ownerId: other, resource: 'distills', overageUnits: 105.5, chargeMicros: 2_110_000 });
    expect((await getRollup(db, uid, '2026-08', 'distills'))?.closedAt).not.toBeNull();
    expect((await getRollup(db, other, '2026-08', 'distills'))?.closedAt).not.toBeNull();
  });
});
