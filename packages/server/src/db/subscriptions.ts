import type { D1Database } from '@cloudflare/workers-types';

export interface SubscriptionWrite {
  plan: 'pro' | 'free';
  subscriptionId: string | null;
  status: string;
  currentPeriodEnd: string | null;
  missingSince: string | null;
}

export interface HeldSubscription {
  userId: string;
  subscriptionId: string;
  plan: string;
  status: string | null;
  missingSince: string | null;
}

interface HeldSubscriptionRecord {
  user_id: string;
  stripe_subscription_id: string;
  plan: string;
  subscription_status: string | null;
  subscription_missing_since: string | null;
}

const SYNC_USER_PLAN = 'UPDATE user SET plan = (SELECT plan FROM billing_state WHERE user_id = ?) WHERE id = ?';

export async function startSubscription(
  db: D1Database,
  userId: string,
  subscription: { subscriptionId: string; status: string; currentPeriodEnd: string | null }
): Promise<void> {
  await db.batch([
    db.prepare(
      `INSERT INTO billing_state (user_id, plan, stripe_subscription_id, subscription_status, subscription_period_end, subscription_checked_at, subscription_missing_since, updated_at)
       VALUES (?, 'pro', ?, ?, ?, NULL, NULL, ?)
       ON CONFLICT (user_id) DO UPDATE SET
         plan = 'pro',
         stripe_subscription_id = excluded.stripe_subscription_id,
         subscription_status = excluded.subscription_status,
         subscription_period_end = excluded.subscription_period_end,
         subscription_checked_at = NULL,
         subscription_missing_since = NULL,
         updated_at = excluded.updated_at`
    ).bind(userId, subscription.subscriptionId, subscription.status, subscription.currentPeriodEnd, new Date().toISOString()),
    db.prepare(SYNC_USER_PLAN).bind(userId, userId)
  ]);
}

export async function updateSubscription(
  db: D1Database,
  userId: string,
  expectedSubscriptionId: string,
  write: SubscriptionWrite,
  checkedAt: string | null
): Promise<boolean> {
  const results = await db.batch([
    db.prepare(
      `UPDATE billing_state SET
         plan = ?,
         stripe_subscription_id = ?,
         subscription_status = ?,
         subscription_period_end = ?,
         subscription_missing_since = ?,
         subscription_checked_at = COALESCE(?, subscription_checked_at),
         updated_at = ?
       WHERE user_id = ? AND stripe_subscription_id = ? AND plan IN ('free', 'pro')`
    ).bind(write.plan, write.subscriptionId, write.status, write.currentPeriodEnd, write.missingSince, checkedAt, new Date().toISOString(), userId, expectedSubscriptionId),
    db.prepare(`${SYNC_USER_PLAN} AND changes() = 1`).bind(userId, userId)
  ]);
  return (results[0].meta?.changes ?? 0) === 1;
}

export async function heldSubscriptionsDue(db: D1Database, checkedBefore: string, limit: number): Promise<HeldSubscription[]> {
  const rows = await db.prepare(
    `SELECT user_id, stripe_subscription_id, plan, subscription_status, subscription_missing_since
     FROM billing_state
     WHERE stripe_subscription_id IS NOT NULL AND plan IN ('free', 'pro') AND (subscription_checked_at IS NULL OR subscription_checked_at < ?)
     ORDER BY subscription_checked_at, user_id
     LIMIT ?`
  )
    .bind(checkedBefore, limit)
    .all<HeldSubscriptionRecord>();
  return rows.results.map((row) => ({
    userId: row.user_id,
    subscriptionId: row.stripe_subscription_id,
    plan: row.plan,
    status: row.subscription_status,
    missingSince: row.subscription_missing_since
  }));
}

export async function markSubscriptionChecked(db: D1Database, userId: string, subscriptionId: string, checkedAt: string): Promise<void> {
  await db.prepare('UPDATE billing_state SET subscription_checked_at = ? WHERE user_id = ? AND stripe_subscription_id = ?')
    .bind(checkedAt, userId, subscriptionId)
    .run();
}
