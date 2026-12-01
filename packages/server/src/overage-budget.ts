import type { D1Database } from '@cloudflare/workers-types';
import { getBillingState } from './db/billing';
import { countActiveMembers, getDailySamples, getRollup } from './db/metering';
import { getStorageUsage } from './db/storage';
import { currentPeriod } from './db/usage';
import { planFor } from './plans';
import {
  RESOURCES_BY_ID,
  daysInMonth,
  gbMonthsFromDailyBytes,
  periodOverageCharge,
  previousPeriod,
  projectedDailyUnits,
  rateMicrosFor,
  seatMonthsFromDailyCounts,
  settlementRate
} from './monetization';
import type { PlanId, PostPaidResource } from './monetization';

type Environment = Record<string, string | undefined>;

export interface OverageBudget {
  balanceMicros: number;
  committedMicros: number;
}

async function openSubmissionCharges(db: D1Database, env: Environment, ownerId: string, plan: PlanId, period: string): Promise<number> {
  const rows = (await db.prepare('SELECT period, plan, submissions FROM usage_periods WHERE user_id = ? AND closed_at IS NULL')
    .bind(ownerId)
    .all()) as { results: Array<{ period: string; plan: string | null; submissions: unknown }> };
  let total = 0;
  for (const row of rows.results) {
    const rowPlan = row.period === period ? plan : (planFor(row.plan || plan).id as PlanId);
    total += periodOverageCharge(settlementRate(env, 'submissions', rowPlan), Number(row.submissions ?? 0)).chargeMicros;
  }
  return total;
}

async function sampledCharge(
  db: D1Database,
  env: Environment,
  ownerId: string,
  plan: PlanId,
  resource: 'storage' | 'seats',
  period: string,
  currentUnits: number | null,
  now: Date
): Promise<number> {
  if ((await getRollup(db, ownerId, period, resource))?.closedAt) return 0;
  const samples = await getDailySamples(db, ownerId, resource, period);
  const daily = currentUnits === null ? samples.map((sample) => sample.units) : projectedDailyUnits(samples, period, now, currentUnits);
  const days = daysInMonth(period);
  const units = resource === 'storage' ? gbMonthsFromDailyBytes(daily, days) : seatMonthsFromDailyCounts(daily, days);
  return periodOverageCharge(settlementRate(env, resource, plan), units).chargeMicros;
}

export async function loadOverageBudget(
  db: D1Database,
  env: Environment,
  ownerId: string,
  plan: PlanId,
  now: Date = new Date()
): Promise<OverageBudget> {
  const current = currentPeriod(now);
  const previous = previousPeriod(current);
  const [billing, submissions, storageBytes, activeMembers] = await Promise.all([
    getBillingState(db, ownerId),
    openSubmissionCharges(db, env, ownerId, plan, current),
    getStorageUsage(db, ownerId),
    countActiveMembers(db, ownerId)
  ]);
  const charges = await Promise.all([
    sampledCharge(db, env, ownerId, plan, 'storage', current, storageBytes.used, now),
    sampledCharge(db, env, ownerId, plan, 'seats', current, activeMembers + 1, now),
    sampledCharge(db, env, ownerId, plan, 'storage', previous, null, now),
    sampledCharge(db, env, ownerId, plan, 'seats', previous, null, now)
  ]);
  return {
    balanceMicros: billing?.balanceMicros ?? 0,
    committedMicros: charges.reduce((total, charge) => total + charge, submissions)
  };
}

export function nextUnitMicros(env: Environment, resource: PostPaidResource): number {
  return rateMicrosFor(env, RESOURCES_BY_ID[resource]) ?? 0;
}

export function overageCovered(budget: OverageBudget, nextMicros: number): boolean {
  return budget.balanceMicros > 0 && budget.committedMicros + nextMicros <= budget.balanceMicros;
}

export async function overageAffordable(
  db: D1Database,
  env: Environment,
  ownerId: string,
  plan: PlanId,
  resource: PostPaidResource,
  now?: Date
): Promise<boolean> {
  return overageCovered(await loadOverageBudget(db, env, ownerId, plan, now), nextUnitMicros(env, resource));
}
