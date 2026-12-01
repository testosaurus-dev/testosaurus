import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';

export interface StatementFence {
  sql: string;
  values: unknown[];
}

export interface PromotionalGrantInput {
  ownerId: string;
  amountMicros: number;
  source: string;
  reference: string;
  reason: string;
  idempotencyKey: string;
  operatorId?: string | null;
  expiresAt?: string;
}

export interface PromotionalGrantRevocation {
  ownerId: string;
  idempotencyKey: string;
}

export interface PromotionalGrantHistoryEntry {
  id: string;
  amountMicros: number;
  balanceMicros: number;
  reservedMicros: number;
  spentMicros: number;
  source: string;
  reference: string;
  reason: string;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
}

export interface PromotionalCreditSummary {
  availableMicros: number;
  reservedMicros: number;
  grantedMicros: number;
  spentMicros: number;
  nextExpiresAt: string | null;
  grants: PromotionalGrantHistoryEntry[];
}

interface PromotionalCreditTotals {
  availableMicros: number;
  reservedMicros: number;
  grantedMicros: number;
  spentMicros: number;
  nextExpiresAt: string | null;
}

export function promotionalGrantStatement(db: D1Database, input: PromotionalGrantInput, fence: StatementFence = { sql: '1', values: [] }, now = new Date()): D1PreparedStatement {
  if (!Number.isSafeInteger(input.amountMicros) || input.amountMicros <= 0 || input.amountMicros > 1_000_000_000) throw new Error('Invalid promotional grant amount');
  if (![input.ownerId, input.reason, input.source, input.reference, input.idempotencyKey].every((value) => typeof value === 'string' && value.trim() && value.length <= 500)) throw new Error('Invalid promotional grant details');
  const expiry = input.expiresAt ? new Date(input.expiresAt) : new Date(now.getTime() + 180 * 86_400_000);
  if (!Number.isFinite(expiry.getTime()) || expiry <= now || expiry.getTime() > now.getTime() + 180 * 86_400_000) throw new Error('Invalid promotional grant expiry');
  return db.prepare(`INSERT OR IGNORE INTO promotional_grants(id,owner_id,amount_micros,balance_micros,source,reference,reason,operator_id,idempotency_key,created_at,expires_at)
    SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE (${fence.sql}) AND EXISTS(SELECT 1 FROM user WHERE id = ?) AND NOT EXISTS(SELECT 1 FROM account_access WHERE owner_id = ? AND kind = 'internal')`).bind(crypto.randomUUID(), input.ownerId, input.amountMicros, input.amountMicros, input.source, input.reference, input.reason, input.operatorId ?? null, input.idempotencyKey, now.toISOString(), expiry.toISOString(), ...fence.values, input.ownerId, input.ownerId);
}

export function revokePromotionalGrantStatement(db: D1Database, input: PromotionalGrantRevocation, fence: StatementFence = { sql: '1', values: [] }, now = new Date()): D1PreparedStatement {
  return db.prepare(`UPDATE promotional_grants SET revoked_at = ? WHERE owner_id = ? AND idempotency_key = ? AND revoked_at IS NULL AND (${fence.sql})`).bind(now.toISOString(), input.ownerId, input.idempotencyKey, ...fence.values);
}

export async function getPromotionalCreditSummary(db: D1Database, ownerId: string, now = new Date()): Promise<PromotionalCreditSummary> {
  const [total, history] = await db.batch<PromotionalCreditTotals | PromotionalGrantHistoryEntry>([
    db.prepare(`SELECT COALESCE(SUM(CASE WHEN revoked_at IS NULL AND expires_at > ? THEN balance_micros ELSE 0 END),0) AS availableMicros,
      COALESCE(SUM(reserved_micros),0) AS reservedMicros,COALESCE(SUM(amount_micros),0) AS grantedMicros,
      COALESCE(SUM(amount_micros - balance_micros - reserved_micros),0) AS spentMicros,
      MIN(CASE WHEN revoked_at IS NULL AND expires_at > ? AND balance_micros > 0 THEN expires_at END) AS nextExpiresAt
      FROM promotional_grants WHERE owner_id = ?`).bind(now.toISOString(), now.toISOString(), ownerId),
    db.prepare(`SELECT id,amount_micros AS amountMicros,balance_micros AS balanceMicros,reserved_micros AS reservedMicros,
      amount_micros - balance_micros - reserved_micros AS spentMicros,source,reference,reason,created_at AS createdAt,expires_at AS expiresAt,revoked_at AS revokedAt
      FROM promotional_grants WHERE owner_id = ? ORDER BY created_at DESC,id DESC LIMIT 100`).bind(ownerId)
  ]);
  const sums = total.results[0] as PromotionalCreditTotals;
  return { availableMicros: Number(sums.availableMicros), reservedMicros: Number(sums.reservedMicros), grantedMicros: Number(sums.grantedMicros), spentMicros: Number(sums.spentMicros), nextExpiresAt: sums.nextExpiresAt, grants: history.results as PromotionalGrantHistoryEntry[] };
}
