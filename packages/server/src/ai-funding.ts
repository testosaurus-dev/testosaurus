import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import type { Env } from './types';
import { resolveAccountAccess } from './account-access';
import type { AccountAccess, AiFundingSource } from './account-access';
import { billingMode } from './billing-mode';
import { countUsageEvents, getResourceSettings } from './db/metering';
import { currentPeriod } from './db/usage';
import { includedFor, planAllowsOverage, resourceDef } from './monetization';

export type FundingSource = 'included' | 'sponsored' | 'promotional' | 'commercial' | 'internal' | 'unfunded';

export interface FundingAllocation {
  source: FundingSource;
  grantId: string | null;
  amountMicros: number;
  expiresAt: string | null;
}

export interface SqlFence {
  sql: string;
  values: unknown[];
}

export interface FundingPolicy {
  ownerId: string;
  period: string;
  acceptedAt: string;
  includedMicros: number;
  internal: boolean;
  sponsored: boolean;
  sponsoredExpiresAt: string | null;
  commercial: boolean;
}

export interface FundingPlan {
  allocations: FundingAllocation[];
  fundedMicros: number;
  fence: SqlFence;
}

interface FundingBalance {
  source: FundingSource;
  grantId: string | null;
  balanceMicros: number;
  expiresAt: string | null;
}

export function allocatedMicros(allocations: FundingAllocation[], source: FundingSource): number {
  return allocations.filter((allocation) => allocation.source === source).reduce((sum, allocation) => sum + allocation.amountMicros, 0);
}

export function fundingSlice(allocations: FundingAllocation[], offset: number, amount: number): FundingAllocation[] {
  const result: FundingAllocation[] = [];
  let start = 0;
  for (const allocation of allocations) {
    const size = Math.max(0, Math.min(start + allocation.amountMicros, offset + amount) - Math.max(start, offset));
    if (size > 0) result.push({ ...allocation, amountMicros: size });
    start += allocation.amountMicros;
  }
  return result;
}

export async function fundingPlan(db: D1Database, policy: FundingPolicy, amountMicros: number, reservation = false): Promise<FundingPlan> {
  if (policy.internal) return { allocations: [{ source: 'internal', grantId: null, amountMicros, expiresAt: null }], fundedMicros: amountMicros, fence: reservation ? { sql: "EXISTS(SELECT 1 FROM account_access WHERE owner_id = ? AND kind = 'internal')", values: [policy.ownerId] } : { sql: '1', values: [] } };
  const used = policy.includedMicros > 0 ? await countUsageEvents(db, policy.ownerId, policy.period, 'ai') : 0;
  const included = policy.includedMicros < 0 ? amountMicros : Math.max(0, policy.includedMicros - used);
  const activeGrant = reservation ? "created_at <= ? AND expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now') AND revoked_at IS NULL" : 'created_at <= ? AND expires_at > ? AND (revoked_at IS NULL OR revoked_at > ?)';
  const rows = await db.prepare(`SELECT 'sponsored' AS source,NULL AS grantId,sponsored_balance_micros AS balanceMicros,? AS expiresAt,0 AS priority FROM account_access
    WHERE owner_id = ? AND ? = 1 ${reservation ? "AND kind = 'beta' AND expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')" : ''}
    UNION ALL SELECT 'promotional',id,balance_micros,expires_at,1 FROM promotional_grants WHERE owner_id = ? AND ${activeGrant}
    UNION ALL SELECT 'commercial',NULL,balance_micros,NULL,2 FROM billing_state WHERE user_id = ? AND ? = 1
    ORDER BY priority,expiresAt,grantId`)
    .bind(policy.sponsoredExpiresAt, policy.ownerId, policy.sponsored ? 1 : 0, policy.ownerId, policy.acceptedAt, ...(!reservation ? [policy.acceptedAt, policy.acceptedAt] : []), policy.ownerId, policy.commercial ? 1 : 0)
    .all<FundingBalance>();
  const balances: FundingBalance[] = [{ source: 'included', grantId: null, balanceMicros: included, expiresAt: null }, ...rows.results];
  const allocations: FundingAllocation[] = [];
  let remaining = amountMicros;
  for (const balance of balances) {
    const taken = Math.min(remaining, Math.max(0, Number(balance.balanceMicros)));
    if (taken > 0) allocations.push({ source: balance.source, grantId: balance.grantId, amountMicros: taken, expiresAt: balance.expiresAt });
    remaining -= taken;
    if (remaining === 0) break;
  }
  const fundedMicros = amountMicros - remaining;
  if (remaining > 0 && !reservation) allocations.push({ source: 'unfunded', grantId: null, amountMicros: remaining, expiresAt: null });
  const clauses: string[] = [];
  const values: unknown[] = [];
  const add = (sql: string, args: unknown[]): void => {
    clauses.push(sql);
    values.push(...args);
  };
  if (reservation) add("NOT EXISTS(SELECT 1 FROM account_access WHERE owner_id = ? AND kind = 'internal')", [policy.ownerId]);
  const includedTaken = allocatedMicros(allocations, 'included');
  if (includedTaken > 0 && policy.includedMicros >= 0) add("COALESCE((SELECT SUM(CAST(units AS INTEGER)) FROM usage_events WHERE owner_id = ? AND period = ? AND resource = 'ai'),0) + ? <= ?", [policy.ownerId, policy.period, includedTaken, policy.includedMicros]);
  const sponsoredTaken = allocatedMicros(allocations, 'sponsored');
  if (sponsoredTaken > 0) add(`EXISTS(SELECT 1 FROM account_access WHERE owner_id = ? AND sponsored_balance_micros >= ? ${reservation ? "AND kind = 'beta' AND expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')" : ''})`, [policy.ownerId, sponsoredTaken]);
  const commercialTaken = allocatedMicros(allocations, 'commercial');
  if (commercialTaken > 0) {
    add('EXISTS(SELECT 1 FROM billing_state WHERE user_id = ? AND balance_micros >= ?)', [policy.ownerId, commercialTaken]);
    if (reservation) add("NOT EXISTS(SELECT 1 FROM account_access WHERE owner_id = ? AND (kind = 'internal' OR expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')))", [policy.ownerId]);
  }
  const promotional = allocations.filter((allocation) => allocation.source === 'promotional');
  if (promotional.length) add(`NOT EXISTS(SELECT 1 FROM json_each(?) allocation LEFT JOIN promotional_grants grant ON grant.id = json_extract(allocation.value,'$.grantId')
    WHERE grant.id IS NULL OR grant.owner_id != ? OR grant.balance_micros < json_extract(allocation.value,'$.amountMicros') OR grant.created_at > ? OR ${reservation ? "grant.expires_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now') OR grant.revoked_at IS NOT NULL" : 'grant.expires_at <= ? OR (grant.revoked_at IS NOT NULL AND grant.revoked_at <= ?)'} )`, [JSON.stringify(promotional), policy.ownerId, policy.acceptedAt, ...(!reservation ? [policy.acceptedAt, policy.acceptedAt] : [])]);
  return { allocations, fundedMicros, fence: { sql: clauses.length ? clauses.map((clause) => `(${clause})`).join(' AND ') : '1', values } };
}

export function fundingDebitStatements(db: D1Database, ownerId: string, receipt: SqlFence, reservation = false, now = new Date(), reference?: string): D1PreparedStatement[] {
  if (!reference) throw new Error('A funding receipt reference is required');
  const amounts = (source: FundingSource): string => `SELECT SUM(json_extract(value,'$.amountMicros')) AS amount FROM json_each(${receipt.sql}) WHERE json_extract(value,'$.source') = '${source}'`;
  const journalId = crypto.randomUUID();
  return [
    db.prepare(`INSERT OR IGNORE INTO accounting_credit_journal(id,owner_id,kind,reference,available_delta_micros,reserved_delta_micros,evidence_json,created_at)
      SELECT ?,?,?,?,-funding.amount,${reservation ? 'funding.amount' : '0'},?,? FROM (${amounts('commercial')}) funding WHERE funding.amount > 0 AND EXISTS(SELECT 1 FROM billing_state WHERE user_id = ?)`).bind(journalId, ownerId, reservation ? 'reservation' : 'consumption', reference, JSON.stringify({ fundingReceipt: reference }), now.toISOString(), ...receipt.values, ownerId),
    db.prepare(`UPDATE billing_state SET balance_micros = balance_micros - funding.amount,updated_at = ? FROM (${amounts('commercial')}) funding WHERE user_id = ? AND funding.amount > 0 AND EXISTS(SELECT 1 FROM accounting_credit_journal WHERE id = ?)`).bind(now.toISOString(), ...receipt.values, ownerId, journalId),
    db.prepare(`UPDATE account_access SET sponsored_balance_micros = sponsored_balance_micros - funding.amount,updated_at = ? FROM (${amounts('sponsored')}) funding WHERE owner_id = ? AND funding.amount > 0`).bind(now.toISOString(), ...receipt.values, ownerId),
    db.prepare(`UPDATE promotional_grants SET balance_micros = balance_micros - funding.amount,reserved_micros = reserved_micros + ${reservation ? 'funding.amount' : '0'}
      FROM (SELECT json_extract(value,'$.grantId') AS grantId,SUM(json_extract(value,'$.amountMicros')) AS amount FROM json_each(${receipt.sql}) WHERE json_extract(value,'$.source') = 'promotional' GROUP BY grantId) funding
      WHERE promotional_grants.id = funding.grantId AND owner_id = ? AND funding.amount > 0`).bind(...receipt.values, ownerId)
  ];
}

export function codingFundingRefundStatements(db: D1Database, runId: string, settlement: string, now: string): D1PreparedStatement[] {
  const allocations = `SELECT owner_id,json_extract(value,'$.source') AS source,json_extract(value,'$.grantId') AS grantId,json_extract(value,'$.amountMicros') AS amount,
    MAX(0,json_extract(value,'$.amountMicros') - MAX(0,spent_micros - COALESCE(SUM(json_extract(value,'$.amountMicros')) OVER(ORDER BY CAST(key AS INTEGER) ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0))) AS refund
    FROM coding_runs,json_each(coding_runs.funding_allocations_json) WHERE coding_runs.id = ? AND settlement_token = ?`;
  const commercial = `SELECT owner_id,SUM(amount) AS amount,SUM(refund) AS refund FROM (${allocations}) WHERE source = 'commercial' GROUP BY owner_id`;
  const releaseId = crypto.randomUUID();
  return [
    db.prepare(`INSERT OR IGNORE INTO accounting_credit_journal(id,owner_id,kind,reference,available_delta_micros,reserved_delta_micros,evidence_json,created_at)
      SELECT ?,owner_id,'consumption',?,0,-(amount-refund),?,? FROM (${commercial}) WHERE amount > refund`).bind(crypto.randomUUID(), `coding:${runId}`, JSON.stringify({ codingRunId: runId, settlement }), now, runId, settlement),
    db.prepare(`INSERT OR IGNORE INTO accounting_credit_journal(id,owner_id,kind,reference,available_delta_micros,reserved_delta_micros,evidence_json,created_at)
      SELECT ?,owner_id,'release',?,refund,-refund,?,? FROM (${commercial}) WHERE refund > 0`).bind(releaseId, `coding:${runId}`, JSON.stringify({ codingRunId: runId, settlement }), now, runId, settlement),
    db.prepare(`UPDATE billing_state SET balance_micros = balance_micros + funding.refund,updated_at = ? FROM (${commercial}) funding WHERE user_id = funding.owner_id AND funding.refund > 0 AND EXISTS(SELECT 1 FROM accounting_credit_journal WHERE id = ?)`).bind(now, runId, settlement, releaseId),
    db.prepare(`UPDATE account_access SET sponsored_balance_micros = sponsored_balance_micros + funding.refund,updated_at = ? FROM (${allocations}) funding WHERE account_access.owner_id = funding.owner_id AND funding.source = 'sponsored' AND funding.refund > 0`).bind(now, runId, settlement),
    db.prepare(`UPDATE promotional_grants SET balance_micros = balance_micros + funding.refund,reserved_micros = reserved_micros - funding.amount FROM (${allocations}) funding
      WHERE promotional_grants.id = funding.grantId AND promotional_grants.owner_id = funding.owner_id AND funding.source = 'promotional'`).bind(runId, settlement)
  ];
}

export interface AiMetering {
  ownerId: string | null;
  period: string;
  acceptedAt: string;
  internal: boolean;
  sponsored: boolean;
  sponsoredExpiresAt: string | null;
  commercial: boolean;
  fundingSource: AiFundingSource;
  includedMicros: number;
}

export type OwnedAiMetering = AiMetering & { ownerId: string };

export async function aiFundingPolicy(env: Env, ownerId: string, access: AccountAccess): Promise<OwnedAiMetering> {
  const secrets = env as unknown as Record<string, string | undefined>;
  const base = { ownerId, period: currentPeriod(), acceptedAt: new Date().toISOString(), internal: access.internal, sponsored: access.aiFundingSource === 'sponsored', sponsoredExpiresAt: access.expiresAt, commercial: false, fundingSource: access.aiFundingSource };
  if (access.internal) return { ...base, includedMicros: 0 };
  const plan = access.effectivePlan;
  const def = resourceDef(secrets, 'ai');
  const included = includedFor(secrets, def, plan);
  const commercial = access.purchasesAllowed && billingMode(env) !== 'beta' && planAllowsOverage(secrets, def, plan) && (await getResourceSettings(env.DB, ownerId, 'ai')).overageAllowed;
  return { ...base, commercial, includedMicros: included };
}

export async function ownerHasAiFunds(env: Env, ownerId: string, requiredMicros: number): Promise<boolean> {
  const policy = await aiFundingPolicy(env, ownerId, await resolveAccountAccess(env.DB, ownerId));
  return (await fundingPlan(env.DB, policy, requiredMicros)).fundedMicros >= requiredMicros;
}
