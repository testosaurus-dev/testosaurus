import type { Env } from './types';
import { resolveAccountAccess } from './account-access';

export type BillingMode = 'live' | 'sandbox' | 'beta';

export interface BillingPurchaseBlock {
  status: 403 | 503;
  error: string;
}

export function billingMode(env: Env): BillingMode {
  return env.BILLING_MODE === 'live' || env.BILLING_MODE === 'sandbox' ? env.BILLING_MODE : 'beta';
}

export function stripeConfigured(env: Env): boolean {
  const mode = billingMode(env);
  const key = env.STRIPE_SECRET_KEY ?? '';
  return mode === 'live' ? /^(sk|rk)_live_.+/.test(key) : mode === 'sandbox' && /^(sk|rk)_test_.+/.test(key);
}

export function stripeEnvironmentAllowed(env: Env, livemode: unknown): boolean {
  return stripeConfigured(env) && typeof livemode === 'boolean' && livemode === (billingMode(env) === 'live');
}

export async function billingPurchaseBlock(env: Env, ownerId: string): Promise<BillingPurchaseBlock | null> {
  if (billingMode(env) === 'beta') return { status: 503, error: 'Purchases are unavailable during beta. No payment is required.' };
  if (!stripeConfigured(env)) return { status: 503, error: 'Billing credentials do not match this environment.' };
  if (!(await resolveAccountAccess(env.DB, ownerId)).purchasesAllowed) return { status: 403, error: 'This account has sponsored access and cannot make purchases.' };
  return null;
}

export async function commercialSettlementAllowed(env: Env, ownerId: string, period: string): Promise<boolean> {
  if (billingMode(env) === 'beta') return false;
  const access = await resolveAccountAccess(env.DB, ownerId);
  if (!access.purchasesAllowed) return false;
  if (access.storedKind === null) return true;
  const start = `${period}-01T00:00:00.000Z`;
  const date = new Date(start);
  const end = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1)).toISOString();
  const overlap = await env.DB.prepare('SELECT owner_id FROM account_access WHERE owner_id = ? AND starts_at < ? AND (expires_at IS NULL OR expires_at > ?)')
    .bind(ownerId, end, start)
    .first();
  return overlap === null;
}
