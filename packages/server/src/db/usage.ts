import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import type { Env } from '../types';
import { planFor } from '../plans';
import { periodOverageCharge, settlementRate } from '../monetization';
import type { PlanId } from '../monetization';
import { recordBillingAudit } from './billing';
import { commercialSettlementAllowed } from '../billing-mode';

export interface PeriodUsage {
  userId: string;
  period: string;
  submissions: number;
  overageSubmissions: number;
  storageOverageBytes: number;
  chargedMicros: number;
  closedAt: string | null;
}

interface UsagePeriodRecord {
  user_id: string;
  period: string;
  submissions: number;
  overage_submissions: number;
  storage_overage_bytes: number;
  charged_micros: number;
  closed_at: string | null;
}

function toPeriodUsage(row: UsagePeriodRecord): PeriodUsage {
  return {
    userId: row.user_id,
    period: row.period,
    submissions: Number(row.submissions ?? 0),
    overageSubmissions: Number(row.overage_submissions ?? 0),
    storageOverageBytes: Number(row.storage_overage_bytes ?? 0),
    chargedMicros: Number(row.charged_micros ?? 0),
    closedAt: row.closed_at ?? null
  };
}

export function currentPeriod(now: Date = new Date()): string {
  return now.toISOString().slice(0, 7);
}

export async function aiMicrosSince(db: D1Database, ownerId: string, sinceIso: string): Promise<number> {
  const row = (await db.prepare(
    `SELECT COALESCE(SUM(CASE WHEN json_extract(meta_json, '$.unbilled') = 1 THEN CAST(json_extract(meta_json, '$.providerCostMicros') AS INTEGER)
      ELSE CAST(units AS INTEGER) END), 0) AS total FROM usage_events WHERE owner_id = ? AND resource = 'ai' AND created_at >= ?`
  )
    .bind(ownerId, sinceIso)
    .first()) as { total?: unknown } | null;
  return Number(row?.total ?? 0);
}

export async function unbilledAiMicrosSince(db: D1Database, ownerId: string, sinceIso: string): Promise<number> {
  const row = (await db.prepare(
    `SELECT COALESCE(SUM(CAST(json_extract(meta_json, '$.providerCostMicros') AS INTEGER)), 0) AS total FROM usage_events
      WHERE owner_id = ? AND resource = 'ai' AND created_at >= ? AND json_extract(meta_json, '$.unbilled') = 1`
  )
    .bind(ownerId, sinceIso)
    .first()) as { total?: unknown } | null;
  return Number(row?.total ?? 0);
}

export async function getPeriodUsage(db: D1Database, ownerId: string, period: string): Promise<PeriodUsage | null> {
  const row = (await db.prepare(
    'SELECT user_id, period, submissions, overage_submissions, storage_overage_bytes, charged_micros, closed_at FROM usage_periods WHERE user_id = ? AND period = ?'
  )
    .bind(ownerId, period)
    .first()) as UsagePeriodRecord | null;
  return row ? toPeriodUsage(row) : null;
}

export async function incrementPeriodSubmissions(db: D1Database, ownerId: string, plan: string): Promise<number> {
  const row = (await db.prepare(
    `INSERT INTO usage_periods (user_id, period, plan, submissions, overage_submissions)
     VALUES (?, ?, ?, 1, 0)
     ON CONFLICT (user_id, period) DO UPDATE SET
       submissions = usage_periods.submissions + 1,
       plan = excluded.plan
     RETURNING submissions`
  )
    .bind(ownerId, currentPeriod(), plan)
    .first()) as { submissions?: unknown } | null;
  return Number(row?.submissions ?? 1);
}

export async function incrementOverageSubmissions(db: D1Database, ownerId: string, plan: string): Promise<number> {
  const row = (await db.prepare(
    `INSERT INTO usage_periods (user_id, period, plan, submissions, overage_submissions)
     VALUES (?, ?, ?, 1, 1)
     ON CONFLICT (user_id, period) DO UPDATE SET
       submissions = usage_periods.submissions + 1,
       overage_submissions = usage_periods.overage_submissions + 1,
       plan = excluded.plan
     RETURNING overage_submissions`
  )
    .bind(ownerId, currentPeriod(), plan)
    .first()) as { overage_submissions?: unknown } | null;
  return Number(row?.overage_submissions ?? 1);
}

export interface ClosePeriodResult {
  closed: boolean;
  overageSubmissions: number;
  chargeMicros: number;
  chargedMicros: number;
}

export async function closePeriod(
  db: D1Database,
  ownerId: string,
  period: string,
  allowance: number,
  microsPerSubmission: number
): Promise<ClosePeriodResult> {
  const row = (await db.prepare(
    'SELECT submissions, closed_at FROM usage_periods WHERE user_id = ? AND period = ?'
  )
    .bind(ownerId, period)
    .first()) as { submissions?: unknown; closed_at?: string | null } | null;
  if (!row || row.closed_at) return { closed: false, overageSubmissions: 0, chargeMicros: 0, chargedMicros: 0 };
  const submissions = Number(row.submissions ?? 0);
  const { overageUnits: overageSubmissions, chargeMicros } = periodOverageCharge(
    { included: allowance, rateMicros: microsPerSubmission, allowsOverage: true },
    submissions
  );
  const now = new Date().toISOString();
  const journalId = crypto.randomUUID();
  const statements: D1PreparedStatement[] = [
    db.prepare(`UPDATE usage_periods SET charged_micros = MIN(MAX(COALESCE((SELECT balance_micros FROM billing_state WHERE user_id = ?),0),0),?), closed_at = ? WHERE user_id = ? AND period = ? AND closed_at IS NULL`).bind(ownerId, chargeMicros, now, ownerId, period),
    db.prepare(`INSERT INTO accounting_credit_journal(id,owner_id,kind,reference,available_delta_micros,evidence_json,created_at)
      SELECT ?,user_id,'consumption',?,-charged_micros,?,? FROM usage_periods WHERE user_id = ? AND period = ? AND charged_micros > 0 AND changes() = 1`).bind(journalId, `submissions:${period}`, JSON.stringify({ period, resource: 'submissions' }), now, ownerId, period),
    db.prepare(`UPDATE billing_state SET balance_micros = balance_micros + (SELECT available_delta_micros FROM accounting_credit_journal WHERE id = ?), updated_at = ? WHERE user_id = ? AND EXISTS(SELECT 1 FROM accounting_credit_journal WHERE id = ?)`).bind(journalId, now, ownerId, journalId)
  ];
  const results = await db.batch(statements);
  const stamp = results[0];
  if (stamp.meta.changes !== 1) {
    return { closed: false, overageSubmissions: 0, chargeMicros: 0, chargedMicros: 0 };
  }
  const chargedMicros = (await getPeriodUsage(db, ownerId, period))?.chargedMicros ?? 0;
  await recordBillingAudit(db, ownerId, 'balance_drawn', { period, charged: chargedMicros });
  return { closed: true, overageSubmissions, chargeMicros, chargedMicros };
}

export async function closeYesterdayPeriods(env: Env): Promise<ClosePeriodResult[]> {
  const db = env.DB;
  const secrets = env as unknown as Record<string, string | undefined>;
  const current = currentPeriod();
  const open = (await db.prepare(
    'SELECT user_id, period, plan FROM usage_periods WHERE closed_at IS NULL AND period < ?'
  )
    .bind(current)
    .all()) as { results: Array<{ user_id: string; period: string; plan: string | null }> };
  const userPlanCache = new Map<string, string>();
  const results: ClosePeriodResult[] = [];
  for (const row of open.results) {
    let plan = row.plan ?? '';
    if (plan.length === 0) {
      let fallback = userPlanCache.get(row.user_id);
      if (fallback === undefined) {
        const userRow = (await db.prepare('SELECT plan FROM user WHERE id = ?')
          .bind(row.user_id)
          .first()) as { plan?: string } | null;
        fallback = userRow?.plan ?? 'free';
        userPlanCache.set(row.user_id, fallback);
      }
      plan = fallback;
    }
    const rate = settlementRate(secrets, 'submissions', planFor(plan).id as PlanId);
    const commercial = await commercialSettlementAllowed(env, row.user_id, row.period);
    results.push(await closePeriod(db, row.user_id, row.period, rate.included, commercial && rate.allowsOverage ? rate.rateMicros ?? 0 : 0));
  }
  return results;
}
