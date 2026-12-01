import type { D1Database } from '@cloudflare/workers-types';
import type { Env } from './types';
import { currentPeriod } from './db/usage';
import { closeResourcePeriods, getSamples, type ResourceCloseResult, type ResourceRateResolver } from './db/metering';
import { daysInMonth, gbMonthsFromDailyBytes, isPostPaidResource, seatMonthsFromDailyCounts, settlementRate, type PlanId, type ResourceRate } from './monetization';
import { planFor } from './plans';
import { drawBalance, getBillingState, recordBillingAudit } from './db/billing';
import { billingMode, commercialSettlementAllowed } from './billing-mode';

export interface SettlementResult {
  ownerId: string;
  period: string;
  charges: ResourceCloseResult[];
  drawnMicros: number;
  unpaidMicros: number;
}

function overwriteRollupUnits(db: D1Database, ownerId: string, period: string, resource: string, units: number): Promise<void> {
  return db.prepare(
    `INSERT INTO resource_usage (owner_id, period, resource, units) VALUES (?, ?, ?, ?)
     ON CONFLICT (owner_id, period, resource) DO UPDATE SET units = excluded.units
     WHERE resource_usage.closed_at IS NULL`
  )
    .bind(ownerId, period, resource, String(units))
    .run()
    .then(() => undefined);
}

async function materializeSampledUnits(db: D1Database, ownerId: string, period: string): Promise<void> {
  const days = daysInMonth(period);
  const storageBytes = await getSamples(db, ownerId, 'storage', period);
  if (storageBytes.length > 0) {
    await overwriteRollupUnits(db, ownerId, period, 'storage', gbMonthsFromDailyBytes(storageBytes, days));
  }
  const seatCounts = await getSamples(db, ownerId, 'seats', period);
  if (seatCounts.length > 0) {
    await overwriteRollupUnits(db, ownerId, period, 'seats', seatMonthsFromDailyCounts(seatCounts, days));
  }
}

function settlementResolver(secrets: Record<string, string | undefined>, plan: PlanId): ResourceRateResolver {
  return (resource: string): ResourceRate | null => (isPostPaidResource(resource) ? settlementRate(secrets, resource, plan) : null);
}

function aiZeroRateResolver(resource: string): ResourceRate | null {
  return resource === 'ai' ? { included: 0, rateMicros: null, allowsOverage: false } : null;
}

export async function settleResourcePeriods(env: Env): Promise<SettlementResult[]> {
  const db = env.DB;
  const secrets = env as unknown as Record<string, string | undefined>;
  const current = currentPeriod();
  const periodRows = (await db.prepare('SELECT DISTINCT period FROM resource_usage WHERE closed_at IS NULL AND period < ? ORDER BY period')
    .bind(current)
    .all()) as { results: Array<{ period: string }> };
  const results: SettlementResult[] = [];
  for (const { period } of periodRows.results) {
    const sampledOwners = (await db.prepare('SELECT DISTINCT owner_id FROM resource_samples WHERE day LIKE ? ORDER BY owner_id')
      .bind(`${period}-%`)
      .all()) as { results: Array<{ owner_id: string }> };
    for (const row of sampledOwners.results) {
      await materializeSampledUnits(db, row.owner_id, period);
    }
    const openOwners = (await db.prepare('SELECT DISTINCT owner_id FROM resource_usage WHERE period = ? AND closed_at IS NULL ORDER BY owner_id')
      .bind(period)
      .all()) as { results: Array<{ owner_id: string }> };
    for (const { owner_id: ownerId } of openOwners.results) {
      const userRow = (await db.prepare('SELECT plan FROM user WHERE id = ?').bind(ownerId).first()) as {
        plan?: string | null;
      } | null;
      const plan = planFor(userRow?.plan ?? '').id as PlanId;
      const waived = !(await commercialSettlementAllowed(env, ownerId, period));
      const rates: ResourceRateResolver = waived
        ? (resource) => (resource === 'ai' ? null : { included: -1, rateMicros: null, allowsOverage: false })
        : settlementResolver(secrets, plan);
      const charges = await closeResourcePeriods(db, ownerId, period, rates);
      if (charges.length === 0) continue;
      const total = charges.reduce((sum, charge) => sum + charge.chargeMicros, 0);
      const state = await getBillingState(db, ownerId);
      const balance = state?.balanceMicros ?? 0;
      const draw = Math.min(Math.max(0, balance), total);
      let drawnMicros = 0;
      if (draw > 0 && (await drawBalance(db, ownerId, draw, `resource:${period}`))) drawnMicros = draw;
      const unpaidMicros = total - drawnMicros;
      if (unpaidMicros > 0) {
        await recordBillingAudit(db, ownerId, 'resource.settlement.unpaid', { period, micros: unpaidMicros });
      }
      await recordBillingAudit(db, ownerId, 'resource.settlement', { period, charges, drawn: drawnMicros, waived, billingMode: billingMode(env) });
      results.push({ ownerId, period, charges, drawnMicros, unpaidMicros });
    }
    await closeResourcePeriods(db, null, period, aiZeroRateResolver);
  }
  return results;
}
