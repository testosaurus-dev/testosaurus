import { afterEach, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createApp } from './index';
import { SANDBOX_BILLING_ENV, createTestD1, seedUser } from './test-members';
import { drawBalance, getBillingState, isEventProcessed } from './db/billing';
import { loadStripeFixture } from './fixtures/stripe-fixtures';
import type { Env } from './types';

type Fixture = Record<string, any>;

const SECRET = 'whsec_wallet_reversal_secret';
const CREDIT = 10_000_000;
const REFUND_30_PERCENT = 363;
const REFUND_FULL: number = loadStripeFixture('chargeRefundedFull').data.object.amount_refunded;
const TARGET_30_PERCENT = 3_000_000;

async function hmacHex(secret: string, data: string): Promise<string> {
  const encoded = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoded.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const digest = await crypto.subtle.sign('HMAC', key, encoded.encode(data));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function makeEnv(db: D1Database, overrides: Record<string, unknown> = {}): Env {
  return { ...SANDBOX_BILLING_ENV, DB: db, STRIPE_WEBHOOK_SECRET: SECRET, ...overrides } as unknown as Env;
}

function operatorEnv(db: D1Database): { env: Env; send: ReturnType<typeof vi.fn> } {
  const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
  return { env: makeEnv(db, { EMAIL: { send }, OPERATOR_EMAIL: 'ops@x.test' }), send };
}

async function postWebhook(env: Env, payload: unknown): Promise<Response> {
  const body = JSON.stringify(payload);
  const timestamp = Math.floor(Date.now() / 1000);
  return createApp().request('/api/billing/webhook', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'stripe-signature': `t=${timestamp},v1=${await hmacHex(SECRET, `${timestamp}.${body}`)}` },
    body
  }, env);
}

let counter = 0;

interface Scenario {
  uid: string;
  pi: string;
  charge: string;
  session: string;
  dispute: string;
  inquiry: string;
}

const knownCharges = new Map<string, Fixture>();

function chargeOf(scenario: Scenario): Fixture {
  const charge = loadStripeFixture('disputeCharge');
  charge.id = scenario.charge;
  charge.payment_intent = scenario.pi;
  charge.metadata.userId = scenario.uid;
  return charge;
}

async function openScenario(db: D1Database): Promise<Scenario> {
  counter += 1;
  const uid = await seedUser(db, `wallet${counter}@x.test`, 'password123', 'Wallet');
  const scenario = { uid, pi: `pi_syn_w${counter}`, charge: `ch_syn_w${counter}`, session: `cs_test_syn_w${counter}`, dispute: `dp_syn_w${counter}`, inquiry: `dp_syn_inq_w${counter}` };
  knownCharges.set(scenario.charge, chargeOf(scenario));
  return scenario;
}

function creditEvent(scenario: Scenario, key: 'topupCompletedRo' | 'topupCompletedGbp' = 'topupCompletedRo'): Fixture {
  const event = loadStripeFixture(key);
  event.id = `evt_w_credit_${scenario.session}`;
  event.data.object.id = scenario.session;
  event.data.object.payment_intent = scenario.pi;
  event.data.object.metadata.userId = scenario.uid;
  event.data.object.client_reference_id = scenario.uid;
  event.data.object.customer = `cus_${scenario.session}`;
  return event;
}

async function creditScenario(env: Env, scenario: Scenario): Promise<void> {
  expect((await postWebhook(env, creditEvent(scenario))).status).toBe(200);
}

function refundEvent(scenario: Scenario, amountRefunded: number, mutate?: (charge: Fixture) => void): Fixture {
  counter += 1;
  const event = loadStripeFixture('chargeRefundedFull');
  event.id = `evt_w_refund_${counter}`;
  event.data.object.id = scenario.charge;
  event.data.object.payment_intent = scenario.pi;
  event.data.object.metadata.userId = scenario.uid;
  event.data.object.amount_refunded = amountRefunded;
  mutate?.(event.data.object);
  return event;
}

type DisputeFixture = 'disputeCreated' | 'disputeWon' | 'inquiryCreated' | 'inquiryClosed';

function disputeEvent(scenario: Scenario, key: DisputeFixture, mutate?: (dispute: Fixture, event: Fixture) => void): Fixture {
  counter += 1;
  const event = loadStripeFixture(key);
  event.id = `evt_w_dispute_${counter}`;
  event.data.object.id = key.startsWith('inquiry') ? scenario.inquiry : scenario.dispute;
  event.data.object.charge = scenario.charge;
  event.data.object.payment_intent = scenario.pi;
  mutate?.(event.data.object, event);
  return event;
}

function stubStripeCharges(): string[] {
  const requested: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
    requested.push(url.pathname);
    const charge = knownCharges.get(url.pathname.replace('/v1/charges/', ''));
    return charge
      ? new Response(JSON.stringify(charge), { status: 200, headers: { 'content-type': 'application/json' } })
      : new Response(JSON.stringify({ error: { message: 'No such charge' } }), { status: 404, headers: { 'content-type': 'application/json' } });
  }));
  return requested;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

async function reversalRows(db: D1Database, scenario: Scenario): Promise<Array<{ kind: string; reference: string; source_key: string | null; available_delta_micros: number; evidence_json: string }>> {
  return (await db.prepare("SELECT kind, reference, source_key, available_delta_micros, evidence_json FROM accounting_credit_journal WHERE owner_id = ? AND kind IN ('refund','correction') ORDER BY reference").bind(scenario.uid).all<{ kind: string; reference: string; source_key: string | null; available_delta_micros: number; evidence_json: string }>()).results;
}

async function netOf(db: D1Database, scenario: Scenario): Promise<number> {
  const row = await db.prepare("SELECT -COALESCE(SUM(available_delta_micros), 0) AS net FROM accounting_credit_journal WHERE owner_id = ? AND source_key = ? AND kind IN ('refund','correction')").bind(scenario.uid, scenario.pi).first<{ net: number }>();
  return Number(row?.net ?? 0);
}

async function balanceOf(db: D1Database, uid: string): Promise<number> {
  return (await getBillingState(db, uid))?.balanceMicros ?? 0;
}

async function auditOutcomes(db: D1Database): Promise<string[]> {
  const rows = await db.prepare("SELECT payload_json FROM billing_audit WHERE action = 'stripe.event' ORDER BY rowid").all<{ payload_json: string }>();
  return rows.results.map((row) => (JSON.parse(row.payload_json) as { outcome: string }).outcome);
}

async function auditPayloads(db: D1Database, outcome: string): Promise<Fixture[]> {
  const rows = await db.prepare("SELECT payload_json FROM billing_audit WHERE action = 'stripe.event' ORDER BY rowid").all<{ payload_json: string }>();
  return rows.results.map((row) => JSON.parse(row.payload_json) as Fixture).filter((payload) => payload.outcome === outcome);
}

describe('refunds of a credited top-up', () => {
  it('S3 full takes the credit back with one refund row and ignores a replay', async () => {
    const db = await createTestD1();
    const { env, send } = operatorEnv(db);
    const scenario = await openScenario(db);
    await creditScenario(env, scenario);
    const event = refundEvent(scenario, REFUND_FULL);
    expect((await postWebhook(env, event)).status).toBe(200);
    expect((await postWebhook(env, event)).status).toBe(200);
    expect((await postWebhook(env, refundEvent(scenario, REFUND_FULL))).status).toBe(200);
    const rows = await reversalRows(db, scenario);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: 'refund', reference: `refund:${scenario.charge}:${REFUND_FULL}`, source_key: scenario.pi, available_delta_micros: -CREDIT });
    expect(await balanceOf(db, scenario.uid)).toBe(0);
    expect(send).not.toHaveBeenCalled();
    expect(await isEventProcessed(db, event.id)).toBe(true);
  });

  it('S3 full of a credit that was already used leaves a negative balance and tells the operator', async () => {
    const db = await createTestD1();
    const { env, send } = operatorEnv(db);
    const scenario = await openScenario(db);
    await creditScenario(env, scenario);
    expect(await drawBalance(db, scenario.uid, CREDIT, 'ai:used')).toBe(true);
    expect((await postWebhook(env, refundEvent(scenario, REFUND_FULL))).status).toBe(200);
    expect(await balanceOf(db, scenario.uid)).toBe(-CREDIT);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toMatchObject({ to: 'ops@x.test', subject: 'Stripe payment reversed' });
    expect((await auditPayloads(db, 'wallet-refund'))[0]).toMatchObject({ paymentIntent: scenario.pi, delta: -CREDIT });
  });

  it('S3 partial of 30% takes back a proportional share', async () => {
    const db = await createTestD1();
    const { env } = operatorEnv(db);
    const scenario = await openScenario(db);
    await creditScenario(env, scenario);
    expect((await postWebhook(env, refundEvent(scenario, REFUND_30_PERCENT))).status).toBe(200);
    const [row] = await reversalRows(db, scenario);
    expect(row.available_delta_micros).toBe(-TARGET_30_PERCENT);
    expect(await balanceOf(db, scenario.uid)).toBe(CREDIT - TARGET_30_PERCENT);
  });

  it.each([
    ['amount is missing', (charge: Fixture) => { delete charge.amount; }],
    ['amount_refunded is negative', (charge: Fixture) => { charge.amount_refunded = -1; }],
    ['amount_refunded is not a number', (charge: Fixture) => { charge.amount_refunded = '1210'; }],
    ['amount_refunded exceeds amount', (charge: Fixture) => { charge.amount_refunded = REFUND_FULL + 1; }]
  ])('audits a malformed top-up refund as refund-malformed, changes no wallet and tells the operator when %s', async (_condition, mutate) => {
    const db = await createTestD1();
    const { env, send } = operatorEnv(db);
    const scenario = await openScenario(db);
    await creditScenario(env, scenario);
    const event = refundEvent(scenario, REFUND_FULL, mutate);
    expect((await postWebhook(env, event)).status).toBe(200);
    expect(await reversalRows(db, scenario)).toEqual([]);
    expect(await balanceOf(db, scenario.uid)).toBe(CREDIT);
    expect((await auditPayloads(db, 'refund-malformed'))[0]).toMatchObject({ eventId: event.id, paymentIntent: scenario.pi });
    expect(send).toHaveBeenCalledTimes(1);
    const message = JSON.stringify(send.mock.calls[0][0]);
    expect(send.mock.calls[0][0]).toMatchObject({ to: 'ops@x.test', subject: 'Stripe payment reversed' });
    expect(message).toContain(event.id);
    expect(message).toContain(scenario.charge);
    expect(message).toContain(scenario.pi);
    expect(message).toContain('wallet was not changed');
  });

  it('S3 partial of 30% of a pound-paying buyer takes back a proportional share of the EUR credit', async () => {
    const db = await createTestD1();
    const { env } = operatorEnv(db);
    const scenario = await openScenario(db);
    expect((await postWebhook(env, creditEvent(scenario, 'topupCompletedGbp'))).status).toBe(200);
    const refund = loadStripeFixture('chargeRefundedPartialGbp');
    expect(refund.data.object.currency).toBe('eur');
    expect(refund.data.object.presentment_details.presentment_currency).toBe('gbp');
    refund.data.object.id = scenario.charge;
    refund.data.object.payment_intent = scenario.pi;
    refund.data.object.metadata.userId = scenario.uid;
    expect((await postWebhook(env, refund)).status).toBe(200);
    const [row] = await reversalRows(db, scenario);
    expect(row.available_delta_micros).toBe(-TARGET_30_PERCENT);
    expect(JSON.parse(row.evidence_json)).toEqual({ target: TARGET_30_PERCENT, chargeId: scenario.charge, amountRefunded: refund.data.object.amount_refunded, amount: refund.data.object.amount });
    expect(await balanceOf(db, scenario.uid)).toBe(CREDIT - TARGET_30_PERCENT);
  });

  it('stores the refund target as a JSON number', async () => {
    const db = await createTestD1();
    const { env } = operatorEnv(db);
    const scenario = await openScenario(db);
    await creditScenario(env, scenario);
    await postWebhook(env, refundEvent(scenario, REFUND_30_PERCENT));
    const [row] = await reversalRows(db, scenario);
    const evidence = JSON.parse(row.evidence_json) as Fixture;
    expect(typeof evidence.target).toBe('number');
    expect(evidence).toEqual({ target: TARGET_30_PERCENT, chargeId: scenario.charge, amountRefunded: REFUND_30_PERCENT, amount: REFUND_FULL });
  });

  it('computes the target of a EUR 10,000 top-up exactly with big integers', async () => {
    const db = await createTestD1();
    const { env } = operatorEnv(db);
    const scenario = await openScenario(db);
    const large = loadStripeFixture('topupLarge');
    large.id = 'evt_w_large';
    large.data.object.id = scenario.session;
    large.data.object.payment_intent = scenario.pi;
    large.data.object.metadata.userId = scenario.uid;
    large.data.object.client_reference_id = scenario.uid;
    large.data.object.customer = 'cus_w_large';
    expect((await postWebhook(env, large)).status).toBe(200);
    expect(await balanceOf(db, scenario.uid)).toBe(10_000_000_000);
    expect((await postWebhook(env, refundEvent(scenario, 333_333, (charge) => { charge.amount = 1_000_000; }))).status).toBe(200);
    expect(await netOf(db, scenario)).toBe(3_333_330_000);
    expect((await postWebhook(env, refundEvent(scenario, 999_999, (charge) => { charge.amount = 1_000_003; }))).status).toBe(200);
    const expected = Number((10_000_000_000n * 999_999n) / 1_000_003n);
    expect(await netOf(db, scenario)).toBe(expected);
  });

  it('answers 503 and writes no event row for a refund that arrives before its credit, then debits once the credit exists', async () => {
    const db = await createTestD1();
    const { env } = operatorEnv(db);
    const scenario = await openScenario(db);
    const event = refundEvent(scenario, REFUND_FULL);
    expect((await postWebhook(env, event)).status).toBe(503);
    expect(await isEventProcessed(db, event.id)).toBe(false);
    expect(await auditOutcomes(db)).toEqual([]);
    expect(await reversalRows(db, scenario)).toEqual([]);
    await creditScenario(env, scenario);
    expect((await postWebhook(env, event)).status).toBe(200);
    expect(await isEventProcessed(db, event.id)).toBe(true);
    expect(await netOf(db, scenario)).toBe(CREDIT);
  });

  it('reverses a refund after the owner deleted the account, keeps the journal row and tells the operator', async () => {
    const db = await createTestD1();
    const { env, send } = operatorEnv(db);
    const scenario = await openScenario(db);
    await creditScenario(env, scenario);
    await db.prepare('DELETE FROM user WHERE id = ?').bind(scenario.uid).run();
    expect(await getBillingState(db, scenario.uid)).toBeNull();
    const event = refundEvent(scenario, REFUND_FULL);
    expect((await postWebhook(env, event)).status).toBe(200);
    const rows = await reversalRows(db, scenario);
    expect(rows).toHaveLength(1);
    expect(rows[0].available_delta_micros).toBe(-CREDIT);
    expect(await auditOutcomes(db)).toContain('reversal-deleted-owner');
    expect((await auditPayloads(db, 'reversal-deleted-owner'))[0]).toEqual({ eventId: event.id, type: 'charge.refunded', outcome: 'reversal-deleted-owner', paymentIntent: scenario.pi, delta: -CREDIT });
    expect(send).toHaveBeenCalledTimes(1);
    expect(String((send.mock.calls[0][0] as { text: string }).text)).toContain('The account was deleted; nothing to take back.');
  });

  it('answers 200 with refund-of-uncredited for a refund of a top-up that was never credited', async () => {
    const db = await createTestD1();
    const { env } = operatorEnv(db);
    const invalid = await openScenario(db);
    const invalidCredit = creditEvent(invalid);
    invalidCredit.data.object.amount_subtotal = 999;
    await postWebhook(env, invalidCredit);
    const gone = await openScenario(db);
    await db.prepare('DELETE FROM user WHERE id = ?').bind(gone.uid).run();
    await postWebhook(env, creditEvent(gone));
    const unresolved = await openScenario(db);
    const unresolvedCredit = creditEvent(unresolved);
    delete unresolvedCredit.data.object.metadata.userId;
    delete unresolvedCredit.data.object.client_reference_id;
    unresolvedCredit.data.object.customer = 'cus_w_nobody';
    await postWebhook(env, unresolvedCredit);
    expect(await auditOutcomes(db)).toEqual(['invalid-amount', 'deleted-owner-event', 'unresolved-user']);
    const unresolvedRow = await db.prepare("SELECT user_id FROM billing_audit WHERE json_extract(payload_json, '$.outcome') = 'unresolved-user'").first<{ user_id: string | null }>();
    expect(unresolvedRow?.user_id).toBeNull();
    for (const scenario of [invalid, gone]) {
      const event = refundEvent(scenario, REFUND_FULL);
      expect((await postWebhook(env, event)).status).toBe(200);
      expect(await isEventProcessed(db, event.id)).toBe(true);
    }
    const unresolvedRefund = refundEvent(unresolved, REFUND_FULL, (charge) => { delete charge.metadata.userId; });
    expect((await postWebhook(env, unresolvedRefund)).status).toBe(200);
    expect((await auditOutcomes(db)).filter((outcome) => outcome === 'refund-of-uncredited')).toHaveLength(3);
    for (const scenario of [invalid, gone, unresolved]) expect(await reversalRows(db, scenario)).toEqual([]);
  });

  it('answers 200 with refund-of-uncredited for a dispute of a top-up that was never credited', async () => {
    const db = await createTestD1();
    const { env } = operatorEnv(db);
    stubStripeCharges();
    const invalid = await openScenario(db);
    const invalidCredit = creditEvent(invalid);
    invalidCredit.data.object.currency = 'usd';
    await postWebhook(env, invalidCredit);
    const gone = await openScenario(db);
    await db.prepare('DELETE FROM user WHERE id = ?').bind(gone.uid).run();
    await postWebhook(env, creditEvent(gone));
    for (const scenario of [invalid, gone]) expect((await postWebhook(env, disputeEvent(scenario, 'disputeCreated'))).status).toBe(200);
    expect((await auditOutcomes(db)).filter((outcome) => outcome === 'refund-of-uncredited')).toHaveLength(2);
    for (const scenario of [invalid, gone]) expect(await reversalRows(db, scenario)).toEqual([]);
  });

  it('keeps the wallet and reverses the referral hold when a Pro charge is refunded, and tells the operator', async () => {
    const db = await createTestD1();
    const { env, send } = operatorEnv(db);
    const uid = await seedUser(db, 'procharge@x.test', 'password123', 'Pro');
    const referrer = await seedUser(db, 'procharge-referrer@x.test', 'password123', 'Referrer');
    await db.prepare('UPDATE user SET emailVerified = 1 WHERE id IN (?, ?)').bind(uid, referrer).run();
    const acceptedAt = new Date(Date.now() - 86_400_000).toISOString();
    await db.prepare(`INSERT INTO referral_attributions (owner_id, id, signup_email, referrer_id, program, program_environment, terms_version, reward_micros, friend_reward_micros, hold_days, promo_expiry_days, monthly_limit, budget_reserved_micros, accepted_at, claimed_at, state)
      VALUES (?, ?, 'pro@x.test', ?, 'paid', 'sandbox', 'v1', 5000000, 5000000, 14, 180, 5, 0, ?, ?, 'waiting')`).bind(uid, `ref-${uid}`, referrer, acceptedAt, acceptedAt).run();
    const now = new Date().toISOString();
    const charge = loadStripeFixture('proCharge');
    const invoice = loadStripeFixture('proInvoice');
    await db.prepare(`INSERT INTO paid_referral_holds (owner_id, environment, referrer_id, customer_id, invoice_id, subscription_id, charge_id, amount_paid, paid_at, release_at, state)
      VALUES (?, 'sandbox', ?, ?, ?, ?, ?, 2900, ?, ?, 'pending')`).bind(uid, referrer, charge.customer, invoice.id, invoice.parent.subscription_details.subscription, charge.id, now, now).run();
    charge.amount_refunded = 2900;
    charge.refunded = true;
    const event = { id: 'evt_w_pro_refund', object: 'event', type: 'charge.refunded', livemode: false, data: { object: charge } };
    expect((await postWebhook(env, event)).status).toBe(200);
    expect((await db.prepare('SELECT state FROM paid_referral_holds WHERE owner_id = ?').bind(uid).first<{ state: string }>())?.state).toBe('cancelled');
    expect(await auditOutcomes(db)).toEqual(['refund-not-topup']);
    expect(Number(((await db.prepare("SELECT COUNT(*) AS c FROM accounting_credit_journal WHERE kind IN ('refund','correction')").first()) as { c: number }).c)).toBe(0);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toMatchObject({ subject: 'Stripe payment reversed' });
  });
});

describe('disputes of a credited top-up', () => {
  it('debits the credit once when a dispute opens and ignores a replay', async () => {
    const db = await createTestD1();
    const { env, send } = operatorEnv(db);
    const requested = stubStripeCharges();
    const scenario = await openScenario(db);
    await creditScenario(env, scenario);
    const event = disputeEvent(scenario, 'disputeCreated');
    expect((await postWebhook(env, event)).status).toBe(200);
    expect((await postWebhook(env, event)).status).toBe(200);
    expect(requested).toEqual([`/v1/charges/${scenario.charge}`]);
    const rows = await reversalRows(db, scenario);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: 'refund', reference: `dispute:${scenario.dispute}`, source_key: scenario.pi, available_delta_micros: -CREDIT });
    expect(await balanceOf(db, scenario.uid)).toBe(0);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toMatchObject({ subject: 'Stripe payment reversed' });
  });

  it('gives the credit back with one correction row when the dispute is won', async () => {
    const db = await createTestD1();
    const { env } = operatorEnv(db);
    stubStripeCharges();
    const scenario = await openScenario(db);
    await creditScenario(env, scenario);
    await postWebhook(env, disputeEvent(scenario, 'disputeCreated'));
    const won = disputeEvent(scenario, 'disputeWon');
    expect((await postWebhook(env, won)).status).toBe(200);
    expect((await postWebhook(env, won)).status).toBe(200);
    const rows = await reversalRows(db, scenario);
    expect(rows.map((row) => `${row.kind}:${row.reference}:${row.available_delta_micros}`).sort()).toEqual([
      `correction:dispute-closed:${scenario.dispute}:${CREDIT}`,
      `refund:dispute:${scenario.dispute}:${-CREDIT}`
    ]);
    expect(await balanceOf(db, scenario.uid)).toBe(CREDIT);
  });

  it('keeps the credit taken back when the dispute is lost and audits only', async () => {
    const db = await createTestD1();
    const { env } = operatorEnv(db);
    stubStripeCharges();
    const scenario = await openScenario(db);
    await creditScenario(env, scenario);
    await postWebhook(env, disputeEvent(scenario, 'disputeCreated'));
    expect((await postWebhook(env, disputeEvent(scenario, 'disputeWon', (dispute) => { dispute.status = 'lost'; }))).status).toBe(200);
    expect(await netOf(db, scenario)).toBe(CREDIT);
    expect(await reversalRows(db, scenario)).toHaveLength(1);
    expect(await auditOutcomes(db)).toContain('dispute-lost');
  });

  it('records an audit row, the operator email and no row for a closing status it does not handle', async () => {
    const db = await createTestD1();
    const { env, send } = operatorEnv(db);
    const requested = stubStripeCharges();
    const scenario = await openScenario(db);
    await creditScenario(env, scenario);
    const event = disputeEvent(scenario, 'disputeWon', (dispute) => { dispute.status = 'under_review'; });
    expect((await postWebhook(env, event)).status).toBe(200);
    expect(await reversalRows(db, scenario)).toEqual([]);
    expect(await balanceOf(db, scenario.uid)).toBe(CREDIT);
    expect(requested).toEqual([]);
    expect((await auditPayloads(db, 'dispute-closed-other'))[0]).toMatchObject({ eventId: event.id, status: 'under_review' });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('debits an inquiry and gives the debit back when the inquiry closes', async () => {
    const db = await createTestD1();
    const { env } = operatorEnv(db);
    stubStripeCharges();
    const scenario = await openScenario(db);
    await creditScenario(env, scenario);
    expect((await postWebhook(env, disputeEvent(scenario, 'inquiryCreated'))).status).toBe(200);
    expect(await balanceOf(db, scenario.uid)).toBe(0);
    expect((await postWebhook(env, disputeEvent(scenario, 'inquiryClosed'))).status).toBe(200);
    expect(await balanceOf(db, scenario.uid)).toBe(CREDIT);
    expect(await netOf(db, scenario)).toBe(0);
  });

  it('ends at minus the credit when a dispute is won and the payment is refunded in full afterwards', async () => {
    const db = await createTestD1();
    const { env } = operatorEnv(db);
    stubStripeCharges();
    const scenario = await openScenario(db);
    await creditScenario(env, scenario);
    expect(await drawBalance(db, scenario.uid, CREDIT, 'ai:used')).toBe(true);
    await postWebhook(env, disputeEvent(scenario, 'disputeCreated'));
    await postWebhook(env, disputeEvent(scenario, 'disputeWon'));
    await postWebhook(env, refundEvent(scenario, REFUND_FULL));
    expect(await netOf(db, scenario)).toBe(CREDIT);
    expect(await balanceOf(db, scenario.uid)).toBe(-CREDIT);
  });

  it('audits a dispute of a Pro charge without touching the wallet and tells the operator', async () => {
    const db = await createTestD1();
    const { env, send } = operatorEnv(db);
    const proCharge = loadStripeFixture('proCharge');
    knownCharges.set(proCharge.id, proCharge);
    const event = loadStripeFixture('disputeCreated');
    event.id = 'evt_w_pro_dispute';
    event.data.object.charge = proCharge.id;
    event.data.object.payment_intent = proCharge.payment_intent;
    stubStripeCharges();
    expect((await postWebhook(env, event)).status).toBe(200);
    expect(await auditOutcomes(db)).toEqual(['dispute-not-topup']);
    expect(send).toHaveBeenCalledTimes(1);
    expect(Number(((await db.prepare("SELECT COUNT(*) AS c FROM accounting_credit_journal WHERE kind IN ('refund','correction')").first()) as { c: number }).c)).toBe(0);
  });

  it('answers 200 with an audit row when Stripe no longer knows the disputed charge', async () => {
    const db = await createTestD1();
    const { env } = operatorEnv(db);
    stubStripeCharges();
    const scenario = await openScenario(db);
    knownCharges.delete(scenario.charge);
    expect((await postWebhook(env, disputeEvent(scenario, 'disputeCreated'))).status).toBe(200);
    expect(await auditOutcomes(db)).toEqual(['dispute-charge-gone']);
  });

  it('answers 503 for a dispute that arrives before the credit and debits after it', async () => {
    const db = await createTestD1();
    const { env } = operatorEnv(db);
    stubStripeCharges();
    const scenario = await openScenario(db);
    const event = disputeEvent(scenario, 'disputeCreated');
    expect((await postWebhook(env, event)).status).toBe(503);
    expect(await isEventProcessed(db, event.id)).toBe(false);
    await creditScenario(env, scenario);
    expect((await postWebhook(env, event)).status).toBe(200);
    expect(await netOf(db, scenario)).toBe(CREDIT);
  });
});

type FactName = 'r30' | 'rFull' | 'created' | 'won';

const FACTS: FactName[] = ['r30', 'rFull', 'created', 'won'];

function permutations<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items];
  return items.flatMap((item, index) => permutations([...items.slice(0, index), ...items.slice(index + 1)]).map((rest) => [item, ...rest]));
}

function desiredNet(arrived: Set<FactName>): number {
  const refundTarget = arrived.has('rFull') ? CREDIT : arrived.has('r30') ? TARGET_30_PERCENT : 0;
  const disputeHeld = arrived.has('created') && !arrived.has('won') ? CREDIT : 0;
  return Math.min(CREDIT, Math.max(refundTarget, disputeHeld));
}

function factEvent(scenario: Scenario, fact: FactName): Fixture {
  if (fact === 'r30') return refundEvent(scenario, REFUND_30_PERCENT);
  if (fact === 'rFull') return refundEvent(scenario, REFUND_FULL);
  return disputeEvent(scenario, fact === 'created' ? 'disputeCreated' : 'disputeWon');
}

describe('order and concurrency of refunds and disputes', () => {
  const orders = permutations(FACTS);

  it.each(orders.map((order) => [order.join(' then '), order] as const))('ends at the desired net after %s', async (_name, order) => {
    const db = await createTestD1();
    const { env } = operatorEnv(db);
    stubStripeCharges();
    const scenario = await openScenario(db);
    await creditScenario(env, scenario);
    const arrived = new Set<FactName>();
    for (const fact of order) {
      expect((await postWebhook(env, factEvent(scenario, fact))).status).toBe(200);
      arrived.add(fact);
      const net = await netOf(db, scenario);
      expect(net).toBeGreaterThanOrEqual(0);
      expect(net).toBeLessThanOrEqual(CREDIT);
      expect(net).toBe(desiredNet(arrived));
      expect(await balanceOf(db, scenario.uid)).toBe(CREDIT - net);
    }
  });

  const pairings: Array<[FactName[], FactName[]]> = [
    [['r30', 'rFull'], ['created', 'won']],
    [['r30', 'created'], ['rFull', 'won']],
    [['r30', 'won'], ['rFull', 'created']]
  ];

  it.each(pairings.flatMap(([first, second]) => [[first, second], [second, first]] as const).map((pair) => [`${pair[0].join('+')} then ${pair[1].join('+')}`, pair] as const))('ends at the desired net when %s are sent concurrently', async (_name, pair) => {
    const db = await createTestD1();
    const { env } = operatorEnv(db);
    stubStripeCharges();
    const scenario = await openScenario(db);
    await creditScenario(env, scenario);
    const arrived = new Set<FactName>();
    for (const concurrent of pair) {
      const responses = await Promise.all(concurrent.map((fact) => postWebhook(env, factEvent(scenario, fact))));
      expect(responses.map((response) => response.status)).toEqual([200, 200]);
      for (const fact of concurrent) arrived.add(fact);
      const net = await netOf(db, scenario);
      expect(net).toBeGreaterThanOrEqual(0);
      expect(net).toBeLessThanOrEqual(CREDIT);
    }
    expect(await netOf(db, scenario)).toBe(desiredNet(arrived));
  });

  it('takes the credit back once when the same full refund event is delivered twice at the same time', async () => {
    const db = await createTestD1();
    const { env } = operatorEnv(db);
    const scenario = await openScenario(db);
    await creditScenario(env, scenario);
    const event = refundEvent(scenario, REFUND_FULL);
    const responses = await Promise.all([postWebhook(env, event), postWebhook(env, event)]);
    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect(await reversalRows(db, scenario)).toHaveLength(1);
    expect(await netOf(db, scenario)).toBe(CREDIT);
    expect(await balanceOf(db, scenario.uid)).toBe(0);
  });

  it('takes the credit back once when the same dispute event is delivered twice at the same time', async () => {
    const db = await createTestD1();
    const { env } = operatorEnv(db);
    stubStripeCharges();
    const scenario = await openScenario(db);
    await creditScenario(env, scenario);
    const event = disputeEvent(scenario, 'disputeCreated');
    const responses = await Promise.all([postWebhook(env, event), postWebhook(env, event)]);
    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect(await reversalRows(db, scenario)).toHaveLength(1);
    expect(await balanceOf(db, scenario.uid)).toBe(0);
  });

  it('gives the credit back once when the same dispute-won event is delivered twice at the same time', async () => {
    const db = await createTestD1();
    const { env } = operatorEnv(db);
    stubStripeCharges();
    const scenario = await openScenario(db);
    await creditScenario(env, scenario);
    await postWebhook(env, disputeEvent(scenario, 'disputeCreated'));
    const won = disputeEvent(scenario, 'disputeWon');
    const responses = await Promise.all([postWebhook(env, won), postWebhook(env, won)]);
    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect(await reversalRows(db, scenario)).toHaveLength(2);
    expect(await netOf(db, scenario)).toBe(0);
    expect(await balanceOf(db, scenario.uid)).toBe(CREDIT);
  });
});
