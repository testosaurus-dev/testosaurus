import { apiFetch } from './http';

export type AccessKind = 'standard' | 'beta' | 'internal';

export type BillingMode = 'live' | 'sandbox' | 'beta' | 'off';

export interface AccountAccess {
  kind: AccessKind;
  storedKind: AccessKind | null;
  active: boolean;
  internal: boolean;
  commercialPlan: 'free' | 'pro' | 'enterprise';
  effectivePlan: 'free' | 'pro' | 'enterprise';
  aiFundingSource: 'internal' | 'sponsored' | 'commercial';
  purchasesAllowed: boolean;
  expiresAt: string | null;
  sponsoredBalanceMicros: number;
  sponsoredGrantedMicros: number;
}

export interface BillingState {
  plan: string;
  access?: AccountAccess;
  balanceMicros: number;
  hasCustomer: boolean;
  billingMode?: BillingMode;
  purchasesAllowed?: boolean;
}

export function fetchBillingState(): Promise<BillingState> {
  return apiFetch('/api/billing/state');
}

export interface UsageResourceRow {
  id: string;
  kind: 'metered' | 'entitlement';
  label: string;
  unit: string;
  description: string;
  usage: number;
  usageLabel: string;
  currentBytes?: number;
  currentUnits?: number;
  included: number;
  remaining: number | null;
  chargedMicros: number;
  period: string;
  alertThresholdPct: number;
  alertable: boolean;
  behavior: string;
  requiredPlan: 'pro' | 'enterprise' | null;
  dailyCap?: UsageDailyCap;
}

export interface UsageDailyCap {
  usedMicros: number;
  capMicros: number;
  resetsAt: string;
}

export interface UsageProject {
  name: string;
  submissions: number;
}

export interface UsageCharges {
  submissions: number;
  storage: number;
  seats: number;
  ai: number;
  coding: number;
}

export interface UsageHistoryEntry {
  period: string;
  submissions: number;
  chargedMicros: number;
  charges: UsageCharges;
  closedAt: string;
}

export interface UsageDocument {
  period: string;
  plan: string;
  allowance: number;
  submissions: number;
  storage: { usedBytes: number; quotaBytes: number; objectCount: number };
  balanceMicros?: number;
  promotionalMicros?: number;
  promotionalExpiresAt?: string | null;
  sponsoredMicros?: number;
  access?: AccountAccess;
  billingMode?: BillingMode;
  purchasesAllowed?: boolean;
  projects: UsageProject[];
  history?: UsageHistoryEntry[];
  resources?: UsageResourceRow[];
  modelBreakdown?: ModelUsageBreakdown[];
}

export interface ModelUsageBreakdown {
  model: string;
  events: number;
  promptTokens: number;
  completionTokens: number;
  micros: number;
}

export function fetchUsage(): Promise<UsageDocument> {
  return apiFetch('/api/usage');
}

export function updateResourceSettings(resource: string, patch: { alertThresholdPct: number }): Promise<UsageResourceRow> {
  return apiFetch(`/api/usage/settings/${encodeURIComponent(resource)}`, undefined, { method: 'PATCH', body: JSON.stringify(patch) });
}

async function postCheckoutAttempt(path: string, body: Record<string, unknown>): Promise<{ url: string }> {
  const init: RequestInit = { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, attemptId: crypto.randomUUID() }) };
  try {
    return await apiFetch<{ url: string }>(path, undefined, init);
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    return apiFetch<{ url: string }>(path, undefined, init);
  }
}

export function startCheckout(plan: string): Promise<{ url: string }> {
  return postCheckoutAttempt('/api/billing/checkout', { plan });
}

export function openPortal(): Promise<{ url: string }> {
  return apiFetch('/api/billing/portal', undefined, { method: 'POST' });
}
