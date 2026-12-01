import type { D1PreparedStatement } from '@cloudflare/workers-types';
import type { Env } from './types';
import { billingMode, stripeConfigured, stripeEnvironmentAllowed } from './billing-mode';
import type { BillingMode } from './billing-mode';
import { findUserIdByStripeCustomer } from './db/billing';
import { originalChargeReversed, readPaidProInvoice, stripeId } from './paid-invoices';
import { recordCommunityRedemption } from './community-billing';
import { promotionalGrantStatement, revokePromotionalGrantStatement } from './db/promotional-grants';

type PaidReferralRole = 'friend' | 'referrer';

export interface PaidOfferWebhookObject {
  id?: unknown;
  charge?: unknown;
  customer?: unknown;
  amount_refunded?: unknown;
  livemode?: unknown;
}

export interface PaidReferralReconciliation {
  checked: number;
  awarded: number;
  revoked: number;
}

interface AcceptedPaidReferral {
  owner_id: string;
  referrer_id: string;
  accepted_at: string;
  reward_micros: number;
  friend_reward_micros: number;
  hold_days: number;
  promo_expiry_days: number;
  monthly_limit: number;
}

interface PaidReferralHoldParties {
  owner_id: string;
  referrer_id: string;
}

interface PaidReferralHold extends PaidReferralHoldParties {
  invoice_id: string;
  charge_id: string;
  paid_at: string;
  state: string;
  stripe_customer_id: string;
}

const paidEligibility = `r.program='paid' AND r.program_environment=? AND r.state='waiting' AND r.claimed_at IS NOT NULL
  AND r.reward_micros=5000000 AND r.friend_reward_micros=5000000 AND r.hold_days=14
  AND r.promo_expiry_days=180 AND r.monthly_limit=5
  AND ((r.program_environment='live' AND r.budget_reserved_micros=10000000) OR (r.program_environment='sandbox' AND r.budget_reserved_micros=0))
  AND r.owner_id<>r.referrer_id
  AND EXISTS(SELECT 1 FROM user WHERE id=r.owner_id AND emailVerified=1)
  AND EXISTS(SELECT 1 FROM user WHERE id=r.referrer_id AND emailVerified=1)
  AND NOT EXISTS(SELECT 1 FROM account_access WHERE owner_id IN (r.owner_id,r.referrer_id) AND kind='internal')`;

function grantKey(environment: BillingMode, ownerId: string, role: PaidReferralRole): string {
  return `paid-referral:${environment}:${ownerId}:${role}`;
}

async function paidEnabled(env: Env): Promise<boolean> {
  const settings = await env.DB.prepare('SELECT paid_enabled FROM offer_settings WHERE id=1').first<{ paid_enabled: number }>();
  return settings?.paid_enabled === 1;
}

async function acceptedReferral(env: Env, ownerId: string): Promise<AcceptedPaidReferral | null> {
  return env.DB.prepare(`SELECT r.owner_id,r.referrer_id,r.accepted_at,r.reward_micros,r.friend_reward_micros,r.hold_days,r.promo_expiry_days,r.monthly_limit FROM referral_attributions r WHERE r.owner_id=? AND ${paidEligibility}`).bind(ownerId, billingMode(env)).first<AcceptedPaidReferral>();
}

async function reversePaidHold(env: Env, hold: PaidReferralHoldParties, reason: string, now: Date): Promise<boolean> {
  const environment = billingMode(env);
  const before = await env.DB.prepare('SELECT state FROM paid_referral_holds WHERE owner_id=? AND environment=?').bind(hold.owner_id, environment).first<{ state: string }>();
  if (!before || before.state === 'cancelled' || before.state === 'reversed') return false;
  const statements: D1PreparedStatement[] = [env.DB.prepare(`UPDATE paid_referral_holds SET state=CASE WHEN state='awarded' THEN 'reversed' ELSE 'cancelled' END,revoked_at=?,reason=?
    WHERE owner_id=? AND environment=? AND state IN ('pending','awarded')`).bind(now.toISOString(), reason, hold.owner_id, environment)];
  if (environment === 'live') {
    const fence = { sql: "EXISTS(SELECT 1 FROM paid_referral_holds WHERE owner_id=? AND environment='live' AND state='reversed')", values: [hold.owner_id] };
    statements.push(
      revokePromotionalGrantStatement(env.DB, { ownerId: hold.owner_id, idempotencyKey: grantKey(environment, hold.owner_id, 'friend') }, fence, now),
      revokePromotionalGrantStatement(env.DB, { ownerId: hold.referrer_id, idempotencyKey: grantKey(environment, hold.owner_id, 'referrer') }, fence, now),
      env.DB.prepare(`UPDATE referral_attributions SET decision_reason=? WHERE owner_id=? AND program='paid' AND program_environment='live'
        AND EXISTS(SELECT 1 FROM paid_referral_holds WHERE owner_id=? AND environment='live' AND state IN ('cancelled','reversed'))`).bind(reason, hold.owner_id, hold.owner_id)
    );
  }
  const results = await env.DB.batch(statements);
  return Number(results[0].meta.changes) > 0;
}

export async function handlePaidOfferWebhook(env: Env, type: string, object: PaidOfferWebhookObject, now = new Date()): Promise<boolean> {
  if (!stripeConfigured(env) || !stripeEnvironmentAllowed(env, object.livemode)) return false;
  if (type === 'charge.refunded' || type === 'charge.dispute.created') {
    const charge = stripeId(type === 'charge.refunded' ? object.id : object.charge);
    if (!charge || (type === 'charge.refunded' && (typeof object.amount_refunded !== 'number' || object.amount_refunded <= 0))) return false;
    const holds = await env.DB.prepare('SELECT owner_id,referrer_id FROM paid_referral_holds WHERE environment=? AND charge_id=?').bind(billingMode(env), charge).all<PaidReferralHoldParties>();
    for (const hold of holds.results) await reversePaidHold(env, hold, type === 'charge.refunded' ? 'First payment refunded' : 'First payment disputed', now);
    return holds.results.length > 0;
  }
  if (type !== 'invoice.paid') return false;
  const invoiceId = stripeId(object.id);
  const customerId = stripeId(object.customer);
  if (!invoiceId || !customerId) return false;
  const ownerId = await findUserIdByStripeCustomer(env.DB, customerId);
  if (!ownerId) return false;
  const [discount, referral] = await Promise.all([
    env.DB.prepare('SELECT owner_id FROM community_discount_redemptions WHERE owner_id=? AND environment=? AND activated_at IS NULL AND checkout_attempt_id IS NOT NULL').bind(ownerId, billingMode(env)).first<{ owner_id: string }>(),
    acceptedReferral(env, ownerId)
  ]);
  if (!discount && !referral) return false;
  const invoice = await readPaidProInvoice(env, invoiceId, customerId);
  if (!invoice || invoice.metadata.userId !== ownerId || invoice.paidAt > now.toISOString()) return false;
  if (discount) await recordCommunityRedemption(env, ownerId, invoice);
  if (referral && invoice.paidAt >= referral.accepted_at) {
    const releaseAt = new Date(Date.parse(invoice.paidAt) + referral.hold_days * 86_400_000).toISOString();
    await env.DB.prepare(`INSERT OR IGNORE INTO paid_referral_holds(owner_id,environment,referrer_id,customer_id,invoice_id,subscription_id,charge_id,amount_paid,paid_at,release_at,state)
      SELECT r.owner_id,?,r.referrer_id,?,?,?,?,?,?,?,'pending' FROM referral_attributions r WHERE r.owner_id=? AND ${paidEligibility}`).bind(billingMode(env), invoice.customerId, invoice.invoiceId, invoice.subscriptionId, invoice.chargeId, invoice.amountPaid, invoice.paidAt, releaseAt, ownerId, billingMode(env)).run();
  }
  return false;
}

async function awardPaidHold(env: Env, hold: PaidReferralHold, referral: AcceptedPaidReferral, now: Date): Promise<boolean> {
  const awardedAt = now.toISOString();
  const month = awardedAt.slice(0, 7);
  const expiry = new Date(now.getTime() + referral.promo_expiry_days * 86_400_000).toISOString();
  const fence = { sql: "EXISTS(SELECT 1 FROM paid_referral_awards WHERE owner_id=? AND environment='live' AND awarded_at=?)", values: [hold.owner_id, awardedAt] };
  const statements = [
    env.DB.prepare(`INSERT OR IGNORE INTO paid_referral_awards(owner_id,environment,referrer_id,awarded_at,award_month)
      SELECT r.owner_id,'live',r.referrer_id,?,? FROM referral_attributions r JOIN paid_referral_holds h ON h.owner_id=r.owner_id AND h.environment='live'
      WHERE r.owner_id=? AND ${paidEligibility} AND h.state='pending' AND h.release_at<=?
      AND EXISTS(SELECT 1 FROM offer_settings WHERE id=1 AND paid_enabled=1)
      AND (SELECT COUNT(*) FROM referral_attributions a WHERE a.referrer_id=r.referrer_id AND a.state='awarded' AND substr(a.decided_at,1,7)=?)<r.monthly_limit`).bind(awardedAt, month, hold.owner_id, 'live', awardedAt, month),
    promotionalGrantStatement(env.DB, { ownerId: hold.owner_id, amountMicros: referral.friend_reward_micros, reason: 'First paid Pro referral', source: 'paid_referral', reference: hold.invoice_id, idempotencyKey: grantKey('live', hold.owner_id, 'friend'), expiresAt: expiry }, fence, now),
    promotionalGrantStatement(env.DB, { ownerId: hold.referrer_id, amountMicros: referral.reward_micros, reason: 'First paid Pro referral', source: 'paid_referral', reference: hold.invoice_id, idempotencyKey: grantKey('live', hold.owner_id, 'referrer'), expiresAt: expiry }, fence, now),
    env.DB.prepare(`UPDATE paid_referral_holds SET state='awarded',awarded_at=?,next_check_at=? WHERE owner_id=? AND environment='live' AND state='pending'
      AND EXISTS(SELECT 1 FROM paid_referral_awards WHERE owner_id=? AND environment='live')`).bind(awardedAt, new Date(now.getTime() + 86_400_000).toISOString(), hold.owner_id, hold.owner_id),
    env.DB.prepare(`UPDATE referral_attributions SET state='awarded',qualified_at=?,decided_at=?,decision_reason='First paid Pro invoice held14days',award_key=?
      WHERE owner_id=? AND program='paid' AND program_environment='live' AND state='waiting'
      AND EXISTS(SELECT 1 FROM paid_referral_holds WHERE owner_id=? AND environment='live' AND state='awarded')`).bind(hold.paid_at, awardedAt, grantKey('live', hold.owner_id, 'referrer'), hold.owner_id, hold.owner_id)
  ];
  const results = await env.DB.batch(statements);
  return Number(results[0].meta.changes) === 1;
}

export async function reconcilePaidReferrals(env: Env, now = new Date()): Promise<PaidReferralReconciliation> {
  const result: PaidReferralReconciliation = { checked: 0, awarded: 0, revoked: 0 };
  if (billingMode(env) !== 'live' || !stripeConfigured(env)) return result;
  const holds: { results: PaidReferralHold[] } = await paidEnabled(env) ? await env.DB.prepare(`SELECT h.owner_id,h.referrer_id,h.invoice_id,h.charge_id,h.paid_at,h.state,h.customer_id AS stripe_customer_id
    FROM paid_referral_holds h JOIN referral_attributions r ON r.owner_id=h.owner_id
    WHERE h.environment='live' AND h.state='pending' AND h.release_at<=? AND ${paidEligibility}
    AND (SELECT COUNT(*) FROM referral_attributions a WHERE a.referrer_id=r.referrer_id AND a.state='awarded' AND substr(a.decided_at,1,7)=?)<r.monthly_limit
    ORDER BY h.release_at,h.owner_id LIMIT 25`).bind(now.toISOString(), 'live', now.toISOString().slice(0, 7)).all<PaidReferralHold>() : { results: [] };
  for (const hold of holds.results) {
    const referral = await acceptedReferral(env, hold.owner_id);
    if (!referral) continue;
    result.checked += 1;
    const invoice = await readPaidProInvoice(env, hold.invoice_id, hold.stripe_customer_id);
    if (!invoice || invoice.chargeId !== hold.charge_id || invoice.paidAt !== hold.paid_at) {
      if (await reversePaidHold(env, hold, 'First payment no longer qualifies', now)) result.revoked += 1;
      continue;
    }
    if (await awardPaidHold(env, hold, referral, now)) result.awarded += 1;
  }
  const awarded = await env.DB.prepare(`SELECT h.owner_id,h.referrer_id,h.invoice_id,h.charge_id,h.paid_at,h.state,h.customer_id AS stripe_customer_id
    FROM paid_referral_holds h WHERE h.environment='live' AND h.state='awarded' AND (h.next_check_at IS NULL OR h.next_check_at<=?)
    AND EXISTS(SELECT 1 FROM promotional_grants g WHERE g.revoked_at IS NULL AND g.expires_at>? AND (g.balance_micros>0 OR g.reserved_micros>0)
      AND g.idempotency_key IN ('paid-referral:live:'||h.owner_id||':friend','paid-referral:live:'||h.owner_id||':referrer'))
    ORDER BY h.next_check_at,h.owner_id LIMIT 25`).bind(now.toISOString(), now.toISOString()).all<PaidReferralHold>();
  for (const hold of awarded.results) {
    result.checked += 1;
    if (await originalChargeReversed(env, hold.charge_id, hold.stripe_customer_id)) {
      if (await reversePaidHold(env, hold, 'First payment refunded or disputed', now)) result.revoked += 1;
    } else {
      await env.DB.prepare("UPDATE paid_referral_holds SET next_check_at=? WHERE owner_id=? AND environment='live' AND state='awarded'").bind(new Date(now.getTime() + 86_400_000).toISOString(), hold.owner_id).run();
    }
  }
  return result;
}
