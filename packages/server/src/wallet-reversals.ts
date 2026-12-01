import type { D1Database } from '@cloudflare/workers-types';
import type { Env } from './types';
import { StripeRequestError, asString, metadataOf, notifyOperator, stripeRequest } from './billing';
import { recordBillingAudit } from './db/billing';

export type ReversalResult = 'handled' | 'retry';

type StripeEventObject = Record<string, unknown>;

type ReversalKind = 'refund' | 'correction';

interface ReversalRequest {
  eventId: string;
  type: string;
  chargeId: string;
  paymentIntent: string | null;
  ownerId: string | null;
  kind: ReversalKind;
  reference: string;
  evidence: (credit: number, target: number) => Record<string, unknown>;
  refundTarget: (credit: number) => number;
  opensDispute: boolean;
  closesDispute: boolean;
  alwaysNotify: boolean;
  headline: string;
}

const REVERSED_HEADING = 'Stripe payment reversed';
const UNCREDITED_OUTCOMES = ['invalid-amount', 'duplicate-session', 'deleted-owner-event', 'unresolved-user'];
const JOURNAL = 'accounting_credit_journal';

const REVERSAL_INSERT = `INSERT OR IGNORE INTO ${JOURNAL}(id, owner_id, kind, reference, source_key, available_delta_micros, evidence_json, created_at)
  SELECT ?1, ?2, ?3, ?4, ?5,
    -COALESCE(SUM(available_delta_micros), 0) - MIN(?6, MAX(
      MAX(?7, COALESCE((SELECT MAX(json_extract(evidence_json, '$.target')) FROM ${JOURNAL} WHERE owner_id = ?2 AND source_key = ?5 AND reference LIKE 'refund:%'), 0)),
      CASE WHEN (SELECT COUNT(*) FROM ${JOURNAL} WHERE owner_id = ?2 AND source_key = ?5 AND reference LIKE 'dispute:%') + ?8
             > (SELECT COUNT(*) FROM ${JOURNAL} WHERE owner_id = ?2 AND source_key = ?5 AND reference LIKE 'dispute-closed:%') + ?9
        THEN ?6 ELSE 0 END)),
    ?10, ?11
  FROM ${JOURNAL} WHERE owner_id = ?2 AND source_key = ?5 AND kind IN ('refund', 'correction')`;

const BALANCE_UPDATE = `UPDATE billing_state
  SET balance_micros = balance_micros + (SELECT available_delta_micros FROM ${JOURNAL} WHERE id = ?1), updated_at = ?2
  WHERE user_id = ?3 AND EXISTS (SELECT 1 FROM ${JOURNAL} WHERE id = ?1)`;

function euros(micros: number): string {
  return `${micros < 0 ? '-' : ''}EUR ${(Math.abs(micros) / 1_000_000).toFixed(2)}`;
}

function positiveInteger(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null;
}

function refundShare(credit: number, amount: number, amountRefunded: number): number {
  if (amountRefunded === amount) return credit;
  return Number((BigInt(credit) * BigInt(amountRefunded)) / BigInt(amount));
}

async function purchaseCredit(db: D1Database, ownerId: string, paymentIntent: string): Promise<number | null> {
  const row = await db.prepare(`SELECT available_delta_micros FROM ${JOURNAL} WHERE owner_id = ? AND kind = 'purchase' AND source_key = ?`)
    .bind(ownerId, paymentIntent)
    .first<{ available_delta_micros: number }>();
  return row ? Number(row.available_delta_micros) : null;
}

async function hasUncreditedOutcome(db: D1Database, paymentIntent: string): Promise<boolean> {
  const placeholders = UNCREDITED_OUTCOMES.map(() => '?').join(',');
  const row = await db.prepare(`SELECT id FROM billing_audit WHERE action = 'stripe.event' AND json_extract(payload_json, '$.paymentIntent') = ? AND json_extract(payload_json, '$.outcome') IN (${placeholders}) LIMIT 1`)
    .bind(paymentIntent, ...UNCREDITED_OUTCOMES)
    .first();
  return row !== null;
}

async function writeReversal(db: D1Database, request: ReversalRequest, credit: number): Promise<{ inserted: boolean; ownerGone: boolean; delta: number }> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const target = request.refundTarget(credit);
  const [insert, update] = await db.batch([
    db.prepare(REVERSAL_INSERT).bind(id, request.ownerId, request.kind, request.reference, request.paymentIntent, credit, target, request.opensDispute ? 1 : 0, request.closesDispute ? 1 : 0, JSON.stringify(request.evidence(credit, target)), now),
    db.prepare(BALANCE_UPDATE).bind(id, now, request.ownerId)
  ]);
  const inserted = (insert.meta?.changes ?? 0) === 1;
  const row = inserted ? await db.prepare(`SELECT available_delta_micros FROM ${JOURNAL} WHERE id = ?`).bind(id).first<{ available_delta_micros: number }>() : null;
  return { inserted, ownerGone: inserted && (update.meta?.changes ?? 0) === 0, delta: Number(row?.available_delta_micros ?? 0) };
}

async function reverseTopup(env: Env, request: ReversalRequest): Promise<ReversalResult> {
  const db = env.DB;
  const audit = { eventId: request.eventId, type: request.type, chargeId: request.chargeId, paymentIntent: request.paymentIntent };
  const credit = request.ownerId && request.paymentIntent ? await purchaseCredit(db, request.ownerId, request.paymentIntent) : null;
  if (credit === null) {
    if (request.paymentIntent && (await hasUncreditedOutcome(db, request.paymentIntent))) {
      await recordBillingAudit(db, request.ownerId, 'stripe.event', { ...audit, outcome: 'refund-of-uncredited' });
      return 'handled';
    }
    return 'retry';
  }
  const written = await writeReversal(db, request, credit);
  if (written.ownerGone) {
    await recordBillingAudit(db, request.ownerId, 'stripe.event', { eventId: request.eventId, type: request.type, outcome: 'reversal-deleted-owner', paymentIntent: request.paymentIntent, delta: written.delta });
    await notifyOperator(env, REVERSED_HEADING, [
      request.headline,
      `Event: ${request.eventId}`,
      `Charge: ${request.chargeId}`,
      `PaymentIntent: ${request.paymentIntent}`,
      `Wallet change: ${euros(written.delta)}`,
      'The account was deleted; nothing to take back.'
    ]);
    return 'handled';
  }
  const balance = Number((await db.prepare('SELECT balance_micros FROM billing_state WHERE user_id = ?').bind(request.ownerId).first<{ balance_micros: number }>())?.balance_micros ?? 0);
  await recordBillingAudit(db, request.ownerId, 'stripe.event', { ...audit, outcome: request.kind === 'refund' ? 'wallet-refund' : 'wallet-correction', delta: written.delta, balanceMicros: balance });
  if (request.alwaysNotify || (written.inserted && balance < 0)) {
    await notifyOperator(env, REVERSED_HEADING, [
      request.headline,
      `Event: ${request.eventId}`,
      `Charge: ${request.chargeId}`,
      `PaymentIntent: ${request.paymentIntent}`,
      `Wallet change: ${euros(written.delta)}`,
      `Balance now: ${euros(balance)}`,
      ...(balance < 0 ? ['The balance is below zero; the next top-up covers it first.'] : [])
    ]);
  }
  return 'handled';
}

export async function handleChargeRefunded(env: Env, eventId: string, object: StripeEventObject): Promise<ReversalResult> {
  const chargeId = asString(object.id);
  const paymentIntent = asString(object.payment_intent);
  const metadata = metadataOf(object);
  const audit = { eventId, type: 'charge.refunded', chargeId, paymentIntent };
  if (metadata.kind !== 'topup') {
    await recordBillingAudit(env.DB, null, 'stripe.event', { ...audit, outcome: 'refund-not-topup' });
    await notifyOperator(env, REVERSED_HEADING, [
      'A payment that was not a top-up was refunded.',
      `Event: ${eventId}`,
      `Charge: ${chargeId ?? 'unknown'}`,
      'The wallet was not changed. Any paid referral hold on this payment was reversed; the plan follows the subscription events.'
    ]);
    return 'handled';
  }
  const amount = positiveInteger(object.amount);
  const amountRefunded = typeof object.amount_refunded === 'number' && Number.isSafeInteger(object.amount_refunded) && object.amount_refunded >= 0 ? object.amount_refunded : null;
  if (!chargeId || amount === null || amountRefunded === null || amountRefunded > amount) {
    await recordBillingAudit(env.DB, null, 'stripe.event', { ...audit, outcome: 'refund-malformed' });
    await notifyOperator(env, REVERSED_HEADING, [
      'A refund of a top-up payment arrived with amounts that do not add up.',
      `Event: ${eventId}`,
      `Charge: ${chargeId ?? 'unknown'}`,
      `PaymentIntent: ${paymentIntent ?? 'unknown'}`,
      'The wallet was not changed. Correct it by hand.'
    ]);
    return 'handled';
  }
  return reverseTopup(env, {
    eventId,
    type: 'charge.refunded',
    chargeId,
    paymentIntent,
    ownerId: asString(metadata.userId),
    kind: 'refund',
    reference: `refund:${chargeId}:${amountRefunded}`,
    evidence: (_credit, target) => ({ target, chargeId, amountRefunded, amount }),
    refundTarget: (credit) => refundShare(credit, amount, amountRefunded),
    opensDispute: false,
    closesDispute: false,
    alwaysNotify: false,
    headline: 'Stripe refunded a top-up payment.'
  });
}

async function readDisputedCharge(env: Env, dispute: StripeEventObject): Promise<StripeEventObject | null> {
  const chargeId = asString(dispute.charge);
  if (!chargeId) return null;
  try {
    return await stripeRequest(env, `/v1/charges/${encodeURIComponent(chargeId)}`, {}, 'GET');
  } catch (error) {
    if (error instanceof StripeRequestError && error.status === 404) return null;
    throw error;
  }
}

async function reverseDispute(env: Env, eventId: string, type: string, dispute: StripeEventObject, closing: boolean, status: string): Promise<ReversalResult> {
  const disputeId = asString(dispute.id);
  const chargeId = asString(dispute.charge);
  const audit = { eventId, type, disputeId, chargeId };
  const charge = await readDisputedCharge(env, dispute);
  if (!disputeId || !chargeId || charge === null) {
    await recordBillingAudit(env.DB, null, 'stripe.event', { ...audit, outcome: 'dispute-charge-gone' });
    return 'handled';
  }
  const metadata = metadataOf(charge);
  const paymentIntent = asString(charge.payment_intent) ?? asString(dispute.payment_intent);
  if (metadata.kind !== 'topup') {
    await recordBillingAudit(env.DB, null, 'stripe.event', { ...audit, paymentIntent, status, outcome: closing ? 'dispute-closed-not-topup' : 'dispute-not-topup' });
    await notifyOperator(env, REVERSED_HEADING, [
      `A dispute on a payment that was not a top-up ${closing ? 'closed' : 'opened'}.`,
      `Event: ${eventId}`,
      `Dispute: ${disputeId}`,
      `Charge: ${chargeId}`,
      'The wallet was not changed and the plan follows the subscription events.'
    ]);
    return 'handled';
  }
  return reverseTopup(env, {
    eventId,
    type,
    chargeId,
    paymentIntent,
    ownerId: asString(metadata.userId),
    kind: closing ? 'correction' : 'refund',
    reference: closing ? `dispute-closed:${disputeId}` : `dispute:${disputeId}`,
    evidence: () => (closing ? { disputeId, chargeId, status } : { disputeId, chargeId }),
    refundTarget: () => 0,
    opensDispute: !closing,
    closesDispute: closing,
    alwaysNotify: true,
    headline: closing ? 'A dispute on a top-up payment closed in your favour; its credit is given back.' : 'A dispute was opened on a top-up payment; its credit is taken back.'
  });
}

export async function handleDisputeCreated(env: Env, eventId: string, object: StripeEventObject): Promise<ReversalResult> {
  return reverseDispute(env, eventId, 'charge.dispute.created', object, false, asString(object.status) ?? 'unknown');
}

export async function handleDisputeClosed(env: Env, eventId: string, object: StripeEventObject): Promise<ReversalResult> {
  const status = asString(object.status) ?? 'unknown';
  const audit = { eventId, type: 'charge.dispute.closed', disputeId: asString(object.id), chargeId: asString(object.charge), status };
  if (status === 'lost') {
    await recordBillingAudit(env.DB, null, 'stripe.event', { ...audit, outcome: 'dispute-lost' });
    return 'handled';
  }
  if (status !== 'won' && status !== 'warning_closed') {
    await recordBillingAudit(env.DB, null, 'stripe.event', { ...audit, outcome: 'dispute-closed-other' });
    await notifyOperator(env, REVERSED_HEADING, [
      'A dispute closed with a status the wallet does not act on.',
      `Event: ${eventId}`,
      `Dispute: ${audit.disputeId ?? 'unknown'}`,
      `Status: ${status}`,
      'The wallet was not changed.'
    ]);
    return 'handled';
  }
  return reverseDispute(env, eventId, 'charge.dispute.closed', object, true, status);
}
