import type { D1Database } from '@cloudflare/workers-types';
import type { PlanId } from './monetization';

export type StoredAccountAccessKind = 'beta' | 'internal';

export type AccountAccessKind = StoredAccountAccessKind | 'standard';

export type AiFundingSource = 'internal' | 'sponsored' | 'commercial';

export interface AccountAccess {
  kind: AccountAccessKind;
  storedKind: StoredAccountAccessKind | null;
  active: boolean;
  internal: boolean;
  commercialPlan: PlanId;
  effectivePlan: PlanId;
  aiFundingSource: AiFundingSource;
  purchasesAllowed: boolean;
  expiresAt: string | null;
  sponsoredBalanceMicros: number;
  sponsoredGrantedMicros: number;
}

interface AccountAccessRow {
  plan: string | null;
  kind: StoredAccountAccessKind | null;
  expires_at: string | null;
  sponsored_balance_micros: number | null;
  sponsored_granted_micros: number | null;
}

export async function resolveAccountAccess(db: D1Database, ownerId: string, now = new Date()): Promise<AccountAccess> {
  const row = await db.prepare('SELECT u.plan, a.kind, a.expires_at, a.sponsored_balance_micros, a.sponsored_granted_micros FROM user u LEFT JOIN account_access a ON a.owner_id = u.id WHERE u.id = ?').bind(ownerId).first<AccountAccessRow>();
  const commercialPlan: PlanId = row?.plan === 'pro' || row?.plan === 'enterprise' ? row.plan : 'free';
  const active = row?.kind === 'internal' || (row?.kind === 'beta' && row.expires_at !== null && row.expires_at > now.toISOString());
  const kind: AccountAccessKind = active && row?.kind ? row.kind : 'standard';
  return {
    kind,
    storedKind: row?.kind ?? null,
    active,
    internal: kind === 'internal',
    commercialPlan,
    effectivePlan: kind === 'internal' ? 'enterprise' : kind === 'beta' && commercialPlan !== 'enterprise' ? 'pro' : commercialPlan,
    aiFundingSource: kind === 'internal' ? 'internal' : kind === 'beta' ? 'sponsored' : 'commercial',
    purchasesAllowed: kind === 'standard',
    expiresAt: row?.expires_at ?? null,
    sponsoredBalanceMicros: Number(row?.sponsored_balance_micros ?? 0),
    sponsoredGrantedMicros: Number(row?.sponsored_granted_micros ?? 0)
  };
}

export async function isPlatformOperator(db: D1Database, configuredIds: string | undefined, userId: string): Promise<boolean> {
  const ids = (configuredIds ?? '').split(',').map((id) => id.trim()).filter(Boolean);
  if (!ids.includes(userId)) return false;
  const user = await db.prepare('SELECT emailVerified FROM user WHERE id = ?').bind(userId).first<{ emailVerified: number }>();
  return user?.emailVerified === 1;
}
