import { describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createTestD1, seedUser } from '../test-env';
import { aiMicrosSince, currentPeriod, unbilledAiMicrosSince } from './usage';

const TODAY_START = '2026-10-12T00:00:00.000Z';
const TODAY = '2026-10-12T09:00:00.000Z';
const YESTERDAY = '2026-10-11T23:00:00.000Z';

async function seedEvent(db: D1Database, ownerId: string, resource: string, key: string, units: number, meta: Record<string, unknown>, createdAt: string): Promise<void> {
  await db.prepare('INSERT INTO usage_events (id, owner_id, resource, period, units, idempotency_key, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), ownerId, resource, currentPeriod(), String(units), key, JSON.stringify(meta), createdAt)
    .run();
}

describe('AI spend since a point in time', () => {
  it('sums billed units and unbilled provider cost for one owner, and the unbilled cost on its own', async () => {
    const db = await createTestD1();
    const owner = await seedUser(db, 'spend-owner@x.test', 'password123', 'Owner');
    const other = await seedUser(db, 'spend-other@x.test', 'password123', 'Other');
    await seedEvent(db, owner, 'ai', 'billed', 400, {}, TODAY);
    await seedEvent(db, owner, 'ai', 'unbilled-today', 0, { unbilled: true, failed: true, providerCostMicros: 2300 }, TODAY);
    await seedEvent(db, owner, 'ai', 'unbilled-yesterday', 0, { unbilled: true, failed: true, providerCostMicros: 9999 }, YESTERDAY);
    await seedEvent(db, other, 'ai', 'other-owner', 0, { unbilled: true, failed: true, providerCostMicros: 7777 }, TODAY);
    await seedEvent(db, owner, 'submissions', 'other-resource', 5555, { unbilled: true, providerCostMicros: 5555 }, TODAY);
    expect(await aiMicrosSince(db, owner, TODAY_START)).toBe(2700);
    expect(await unbilledAiMicrosSince(db, owner, TODAY_START)).toBe(2300);
    expect(await unbilledAiMicrosSince(db, other, TODAY_START)).toBe(7777);
  });

  it('is zero for an owner without events', async () => {
    const db = await createTestD1();
    const owner = await seedUser(db, 'spend-none@x.test', 'password123', 'None');
    expect(await unbilledAiMicrosSince(db, owner, TODAY_START)).toBe(0);
  });
});
