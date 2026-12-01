import type { D1Database } from '@cloudflare/workers-types';

export interface BillingStateRow {
  userId: string;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  plan: string;
  balanceMicros: number;
  status: string;
  updatedAt: string;
}

interface BillingStateRecord {
  user_id: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  plan: string;
  balance_micros: number;
  status: string;
  updated_at: string;
}

function toBillingStateRow(row: BillingStateRecord): BillingStateRow {
  return {
    userId: row.user_id,
    stripeCustomerId: row.stripe_customer_id,
    stripeSubscriptionId: row.stripe_subscription_id,
    plan: row.plan,
    balanceMicros: Number(row.balance_micros ?? 0),
    status: row.status,
    updatedAt: row.updated_at
  };
}

export async function getBillingState(db: D1Database, userId: string): Promise<BillingStateRow | null> {
  const row = (await db.prepare(
    'SELECT user_id, stripe_customer_id, stripe_subscription_id, plan, balance_micros, status, updated_at FROM billing_state WHERE user_id = ?'
  )
    .bind(userId)
    .first()) as BillingStateRecord | null;
  return row ? toBillingStateRow(row) : null;
}

export async function drawBalance(db: D1Database, userId: string, micros: number, reference: string): Promise<boolean> {
  if (!Number.isSafeInteger(micros) || micros <= 0 || !reference) throw new Error('Invalid purchased-credit consumption');
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const results = await db.batch([
    db.prepare(`INSERT OR IGNORE INTO accounting_credit_journal(id,owner_id,kind,reference,available_delta_micros,evidence_json,created_at)
      SELECT ?,user_id,'consumption',?, -?, ?, ? FROM billing_state WHERE user_id = ? AND balance_micros >= ?`).bind(id, reference, micros, JSON.stringify({ reference }), now, userId, micros),
    db.prepare('UPDATE billing_state SET balance_micros = balance_micros - ?, updated_at = ? WHERE user_id = ? AND EXISTS(SELECT 1 FROM accounting_credit_journal WHERE id = ?)').bind(micros, now, userId, id)
  ]);
  return (results[1].meta?.changes ?? 0) === 1;
}

export async function findUserIdByStripeCustomer(db: D1Database, customerId: string): Promise<string | null> {
  const row = (await db.prepare('SELECT user_id FROM billing_state WHERE stripe_customer_id = ? LIMIT 1')
    .bind(customerId)
    .first()) as { user_id: string } | null;
  return row?.user_id ?? null;
}

export async function billingOwnerExists(db: D1Database, userId: string): Promise<boolean> {
  return (await db.prepare('SELECT id FROM user WHERE id = ?').bind(userId).first()) !== null;
}

export async function upsertStripeCustomer(db: D1Database, userId: string, customerId: string): Promise<void> {
  await db.prepare(
    `INSERT INTO billing_state (user_id, stripe_customer_id, updated_at) VALUES (?, ?, ?)
     ON CONFLICT (user_id) DO UPDATE SET stripe_customer_id = excluded.stripe_customer_id, updated_at = excluded.updated_at`
  )
    .bind(userId, customerId, new Date().toISOString())
    .run();
}

export async function clearStripeIds(db: D1Database, userId: string): Promise<void> {
  await db.prepare(
    `UPDATE billing_state SET
       stripe_customer_id = NULL,
       stripe_subscription_id = NULL,
       subscription_status = NULL,
       subscription_period_end = NULL,
       subscription_checked_at = NULL,
       subscription_missing_since = NULL,
       updated_at = ?
     WHERE user_id = ?`
  )
    .bind(new Date().toISOString(), userId)
    .run();
}

export async function applyPlanSync(db: D1Database, userId: string, plan: string, subscriptionId: string | null): Promise<void> {
  const now = new Date().toISOString();
  await db.batch([
    db.prepare(
      `INSERT INTO billing_state (user_id, plan, stripe_subscription_id, status, updated_at) VALUES (?, ?, ?, 'active', ?)
       ON CONFLICT (user_id) DO UPDATE SET
         plan = excluded.plan,
         stripe_subscription_id = excluded.stripe_subscription_id,
         status = 'active',
         updated_at = excluded.updated_at`
    ).bind(userId, plan, subscriptionId, now),
    db.prepare('UPDATE user SET plan = ? WHERE id = ?').bind(plan, userId)
  ]);
}

export async function addTopupCredit(db: D1Database, userId: string, micros: number, sessionId: string, paymentIntent?: string): Promise<boolean> {
  if (!Number.isSafeInteger(micros) || micros <= 0 || !sessionId) throw new Error('Invalid purchased-credit topup');
  const now = new Date().toISOString();
  const topupId = crypto.randomUUID();
  const results = await db.batch([
    db.prepare(
      'INSERT OR IGNORE INTO billing_topups (id, user_id, micros, stripe_session_id, created_at) VALUES (?, ?, ?, ?, ?)'
    )
      .bind(topupId, userId, micros, sessionId, now),
    db.prepare(
      `INSERT INTO billing_state (user_id, balance_micros, updated_at)
       SELECT ?, ?, ?
       WHERE changes() = 1
       ON CONFLICT (user_id) DO UPDATE SET
         balance_micros = billing_state.balance_micros + excluded.balance_micros,
         updated_at = excluded.updated_at`
    )
      .bind(userId, micros, now),
    db.prepare(`INSERT INTO accounting_credit_journal(id,owner_id,kind,reference,source_key,available_delta_micros,evidence_json,created_at)
      SELECT ?,?,'purchase',?,?,?,?,? WHERE changes() = 1`).bind(crypto.randomUUID(), userId, sessionId, paymentIntent ?? null, micros, JSON.stringify({ topupReference: sessionId, billingTopupId: topupId }), now)
  ]);
  return (results[0].meta?.changes ?? 0) === 1;
}

export async function recordBillingAudit(db: D1Database, userId: string | null, action: string, payload: Record<string, unknown>): Promise<void> {
  await db.prepare('INSERT INTO billing_audit (id, user_id, action, payload_json, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), userId, action, JSON.stringify(payload), new Date().toISOString())
    .run();
}

export async function isEventProcessed(db: D1Database, eventId: string): Promise<boolean> {
  const row = await db.prepare("SELECT id FROM billing_audit WHERE action = 'stripe.event' AND json_extract(payload_json, '$.eventId') = ? LIMIT 1")
    .bind(eventId)
    .first();
  return row !== null;
}
