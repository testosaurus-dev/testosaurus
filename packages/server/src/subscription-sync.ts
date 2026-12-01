import { StripeRequestError, asString, notifyOperator, stripeRequest } from './billing';
import { stripeConfigured } from './billing-mode';
import { recordBillingAudit } from './db/billing';
import { heldSubscriptionsDue, markSubscriptionChecked, updateSubscription } from './db/subscriptions';
import type { HeldSubscription, SubscriptionWrite } from './db/subscriptions';
import { errorText, logError } from './log';
import type { Env } from './types';

export const SUBSCRIPTION_RECONCILE_BATCH = 50;
export const SUBSCRIPTION_MISSING = 'missing';
export const SUBSCRIPTION_FORGET_AFTER_MS = 7 * 86_400_000;

const RECONCILE_RECHECK_AFTER_MS = 20 * 3_600_000;
const RECONCILE_MAX_FAILURES = 3;
const PRO_STATUSES: readonly string[] = ['active', 'trialing', 'past_due'];
const ENDED_STATUSES: readonly string[] = ['canceled', 'incomplete_expired'];
const GRANTING_STATUSES: readonly string[] = ['active', 'trialing'];
const MANAGED_PLANS: readonly string[] = ['free', 'pro'];

export interface SubscriptionSnapshot {
  id: string;
  status: string;
  currentPeriodEnd: string | null;
  priceIds: string[];
}

export interface SubscriptionReconcileChange {
  userId: string;
  subscriptionId: string;
  fromPlan: string;
  toPlan: 'pro' | 'free';
  status: string;
  forgotten: boolean;
}

export interface SubscriptionReadFailure {
  userId: string;
  subscriptionId: string;
  error: string;
}

export interface SubscriptionReconcileResult {
  checked: number;
  failures: SubscriptionReadFailure[];
  changes: SubscriptionReconcileChange[];
}

export function planForSubscriptionStatus(status: string): 'pro' | 'free' {
  return PRO_STATUSES.includes(status) ? 'pro' : 'free';
}

export function subscriptionEnded(status: string): boolean {
  return ENDED_STATUSES.includes(status);
}

export function checkoutGrantsPro(status: string): boolean {
  return GRANTING_STATUSES.includes(status);
}

export function managedPlan(plan: string): boolean {
  return MANAGED_PLANS.includes(plan);
}

function itemsOf(items: unknown): Record<string, unknown>[] {
  const data = items !== null && typeof items === 'object' ? (items as { data?: unknown }).data : null;
  return (Array.isArray(data) ? data : []).filter((item): item is Record<string, unknown> => item !== null && typeof item === 'object');
}

export function subscriptionPeriodEnd(items: unknown): string | null {
  const ends = itemsOf(items)
    .map((item) => item.current_period_end)
    .filter((end): end is number => typeof end === 'number' && Number.isSafeInteger(end) && end > 0);
  return ends.length > 0 ? new Date(Math.min(...ends) * 1000).toISOString() : null;
}

export function subscriptionSnapshot(object: Record<string, unknown>): SubscriptionSnapshot | null {
  const id = asString(object.id);
  const status = asString(object.status);
  if (!id || !status) return null;
  const priceIds = itemsOf(object.items)
    .map((item) => (item.price !== null && typeof item.price === 'object' ? asString((item.price as { id?: unknown }).id) : null))
    .filter((priceId): priceId is string => priceId !== null);
  return { id, status, currentPeriodEnd: subscriptionPeriodEnd(object.items), priceIds };
}

export async function readStripeSubscription(env: Env, id: string): Promise<SubscriptionSnapshot | null> {
  let body: Record<string, unknown>;
  try {
    body = await stripeRequest(env, `/v1/subscriptions/${encodeURIComponent(id)}`, {}, 'GET');
  } catch (error) {
    if (error instanceof StripeRequestError && error.status === 404) return null;
    throw error;
  }
  const snapshot = subscriptionSnapshot(body);
  if (!snapshot || snapshot.id !== id) throw new Error('Stripe returned an unreadable subscription');
  return snapshot;
}

function writeFor(row: HeldSubscription, snapshot: SubscriptionSnapshot | null, now: Date): { write: SubscriptionWrite; forgotten: boolean } {
  if (snapshot) {
    return {
      write: {
        plan: planForSubscriptionStatus(snapshot.status),
        subscriptionId: subscriptionEnded(snapshot.status) ? null : row.subscriptionId,
        status: snapshot.status,
        currentPeriodEnd: snapshot.currentPeriodEnd,
        missingSince: null
      },
      forgotten: false
    };
  }
  const missingSince = row.missingSince ?? now.toISOString();
  const forgotten = row.missingSince !== null && now.getTime() - Date.parse(row.missingSince) > SUBSCRIPTION_FORGET_AFTER_MS;
  return {
    write: {
      plan: 'free',
      subscriptionId: forgotten ? null : row.subscriptionId,
      status: SUBSCRIPTION_MISSING,
      currentPeriodEnd: null,
      missingSince
    },
    forgotten
  };
}

function changeLine(change: SubscriptionReconcileChange): string {
  return `Account ${change.userId}, subscription ${change.subscriptionId}: ${change.fromPlan} to ${change.toPlan}, status ${change.status}${change.forgotten ? ', subscription forgotten' : ''}`;
}

function failureLine(failure: SubscriptionReadFailure): string {
  return `Could not read subscription ${failure.subscriptionId} of account ${failure.userId}: ${failure.error}`;
}

async function applyReadSubscription(env: Env, row: HeldSubscription, snapshot: SubscriptionSnapshot | null, now: Date): Promise<SubscriptionReconcileChange | null> {
  const { write, forgotten } = writeFor(row, snapshot, now);
  const applied = await updateSubscription(env.DB, row.userId, row.subscriptionId, write, now.toISOString());
  if (!applied) return null;
  const planChanged = write.plan !== row.plan;
  if (planChanged || forgotten || write.status !== row.status) {
    await recordBillingAudit(env.DB, row.userId, 'stripe.reconcile', {
      subscription: row.subscriptionId,
      fromPlan: row.plan,
      toPlan: write.plan,
      previousStatus: row.status,
      status: write.status,
      forgotten,
      outcome: forgotten ? 'subscription-forgotten' : planChanged ? 'plan-changed' : 'status-changed'
    });
  }
  return planChanged || forgotten ? { userId: row.userId, subscriptionId: row.subscriptionId, fromPlan: row.plan, toPlan: write.plan, status: write.status, forgotten } : null;
}

export async function reconcileSubscriptions(env: Env, now: Date = new Date(), batch: number = SUBSCRIPTION_RECONCILE_BATCH): Promise<SubscriptionReconcileResult | null> {
  if (!stripeConfigured(env)) return null;
  const due = await heldSubscriptionsDue(env.DB, new Date(now.getTime() - RECONCILE_RECHECK_AFTER_MS).toISOString(), batch);
  const result: SubscriptionReconcileResult = { checked: 0, failures: [], changes: [] };
  for (const row of due) {
    if (result.failures.length >= RECONCILE_MAX_FAILURES) break;
    let snapshot: SubscriptionSnapshot | null;
    try {
      snapshot = await readStripeSubscription(env, row.subscriptionId);
    } catch (error) {
      result.failures.push({ userId: row.userId, subscriptionId: row.subscriptionId, error: errorText(error) });
      logError('billing.subscription_reconcile_read_failed', error, { userId: row.userId, subscription: row.subscriptionId });
      await markSubscriptionChecked(env.DB, row.userId, row.subscriptionId, now.toISOString());
      continue;
    }
    result.checked += 1;
    const change = await applyReadSubscription(env, row, snapshot, now);
    if (change) result.changes.push(change);
  }
  if (result.changes.length > 0 || result.failures.length > 0) {
    await notifyOperator(env, 'Stripe subscriptions reconciled', [...result.changes.map(changeLine), ...result.failures.map(failureLine)]);
  }
  if (due.length > 0 && result.checked === 0) throw new Error(`No subscription could be read from Stripe (${result.failures.length} failed)`);
  return result;
}
