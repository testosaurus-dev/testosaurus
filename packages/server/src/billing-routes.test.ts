import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Hono } from 'hono';
import type { D1Database } from '@cloudflare/workers-types';
import { createApp } from './index';
import type { AppContext } from './index';
import { SANDBOX_BILLING_ENV, createTestD1, seedUser } from './test-members';
import { applyPlanSync, getBillingState, isEventProcessed, upsertStripeCustomer } from './db/billing';
import { startSubscription, updateSubscription } from './db/subscriptions';
import type { Env } from './types';
import { loadStripeFixture } from './fixtures/stripe-fixtures';
import type { StripeFixtureKey } from './fixtures/stripe-fixtures';

const PRO_PRICE_FIXTURE = loadStripeFixture('pricePro');
const PRO_PRICE: string = PRO_PRICE_FIXTURE.id;
const PRO_PRODUCT: string = PRO_PRICE_FIXTURE.product.id;
const LIVE_PRO_PRICE_FIXTURE = loadStripeFixture('livePricePro');

const SECRET = 'whsec_route_test_secret';

async function hmacHex(secret: string, data: string): Promise<string> {
  const encoded = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoded.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const digest = await crypto.subtle.sign('HMAC', key, encoded.encode(data));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function signatureFor(body: string, secret = SECRET, timestamp = Math.floor(Date.now() / 1000)): Promise<string> {
  return `t=${timestamp},v1=${await hmacHex(secret, `${timestamp}.${body}`)}`;
}

async function checkoutKey(uid: string, kind: string, attemptId: string): Promise<string> {
  return sha256PrefixHex(JSON.stringify([uid, kind, attemptId]));
}

async function sha256PrefixHex(data: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

let eventCounter = 0;
function nextEventId(): string {
  eventCounter += 1;
  return `evt_${eventCounter}`;
}

function checkoutSessionEvent(body: Record<string, unknown>, eventId = nextEventId()): Record<string, unknown> {
  return {
    id: eventId,
    object: 'event',
    type: 'checkout.session.completed',
    livemode: false,
    data: { object: { object: 'checkout.session', livemode: false, ...body } }
  };
}

const TOPUP_MICROS = 10_000_000;
const TOPUP_RO_SESSION = loadStripeFixture('topupCompletedRo').data.object;
const TOPUP_PAYMENT_INTENT: string = TOPUP_RO_SESSION.payment_intent;
const TOPUP_RO_SESSION_ID: string = TOPUP_RO_SESSION.id;
const TOPUP_RO_CUSTOMER: string = TOPUP_RO_SESSION.customer;
const TOPUP_GBP_PAYMENT_INTENT: string = loadStripeFixture('topupCompletedGbp').data.object.payment_intent;
const PRO_SESSION = loadStripeFixture('proCompleted').data.object;
const PRO_SESSION_ID: string = PRO_SESSION.id;
const PRO_CUSTOMER: string = PRO_SESSION.customer;
const PRO_SUBSCRIPTION: string = PRO_SESSION.subscription;
const PRO_PAYMENT_INTENT: string = loadStripeFixture('proPaymentIntent').id;
const PRO_CHARGE: string = loadStripeFixture('proCharge').id;

type FixtureObject = Record<string, any>;

function topupEvent(uid: string, mutate?: (object: FixtureObject, event: FixtureObject) => void, eventId = nextEventId(), key: StripeFixtureKey = 'topupCompletedRo'): FixtureObject {
  const event = loadStripeFixture(key);
  event.id = eventId;
  event.data.object.metadata.userId = uid;
  event.data.object.client_reference_id = uid;
  mutate?.(event.data.object, event);
  return event;
}

function operatorEnv(db: D1Database, overrides: Record<string, unknown> = {}): { env: Env; send: ReturnType<typeof vi.fn> } {
  const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
  return { env: makeEnv(db, { EMAIL: { send }, OPERATOR_EMAIL: 'ops@x.test', ...overrides }), send };
}

async function auditPayloads(db: D1Database): Promise<FixtureObject[]> {
  const rows = await db.prepare("SELECT payload_json FROM billing_audit WHERE action = 'stripe.event' ORDER BY rowid").all<{ payload_json: string }>();
  return rows.results.map((row) => JSON.parse(row.payload_json) as FixtureObject);
}

async function journalRows(db: D1Database, uid: string, kind: string): Promise<Array<{ reference: string; source_key: string | null; available_delta_micros: number }>> {
  return (await db.prepare('SELECT reference, source_key, available_delta_micros FROM accounting_credit_journal WHERE owner_id = ? AND kind = ? ORDER BY reference').bind(uid, kind).all<{ reference: string; source_key: string | null; available_delta_micros: number }>()).results;
}

async function balanceOf(db: D1Database, uid: string): Promise<number> {
  return (await getBillingState(db, uid))?.balanceMicros ?? 0;
}

async function topupCount(db: D1Database): Promise<number> {
  return Number(((await db.prepare('SELECT COUNT(*) AS c FROM billing_topups').first()) as { c: number }).c);
}

function subscriptionUpdatedEvent(status: string, customer: string, eventId = nextEventId()): Record<string, unknown> {
  return {
    id: eventId,
    object: 'event',
    type: 'customer.subscription.updated',
    livemode: false,
    data: { object: { object: 'subscription', id: 'sub_1', status, customer, livemode: false } }
  };
}

function subscriptionDeletedEvent(customer: string, eventId = nextEventId()): Record<string, unknown> {
  return {
    id: eventId,
    object: 'event',
    type: 'customer.subscription.deleted',
    livemode: false,
    data: { object: { object: 'subscription', id: 'sub_1', status: 'canceled', customer, livemode: false } }
  };
}

function makeEnv(db: D1Database, overrides: Record<string, unknown> = {}): Env {
  return { ...SANDBOX_BILLING_ENV, DB: db, STRIPE_WEBHOOK_SECRET: SECRET, STRIPE_PRICE_PRO: PRO_PRICE, ...overrides } as unknown as Env;
}

async function postWebhook(env: Env, payload: unknown, options: { body?: string; header?: string } = {}): Promise<Response> {
  const body = options.body ?? JSON.stringify(payload);
  const header = options.header ?? (await signatureFor(body));
  return createApp().request('/api/billing/webhook', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'stripe-signature': header },
    body
  }, env);
}

async function seedProUser(db: D1Database, email = 'pro@x.test'): Promise<string> {
  const uid = await seedUser(db, email, 'password123', 'Pro');
  await upsertStripeCustomer(db, uid, 'cus_1');
  await applyPlanSync(db, uid, 'pro', 'sub_1');
  return uid;
}

async function planOf(db: D1Database, userId: string): Promise<string> {
  const row = (await db.prepare('SELECT plan FROM user WHERE id = ?').bind(userId).first()) as { plan: string };
  return row.plan;
}

async function auditOutcomes(db: D1Database, eventId: string): Promise<string[]> {
  const rows = await db.prepare("SELECT payload_json FROM billing_audit WHERE action = 'stripe.event' AND json_extract(payload_json, '$.eventId') = ?").bind(eventId).all<{ payload_json: string }>();
  return rows.results.map((row) => (JSON.parse(row.payload_json) as { outcome: string }).outcome);
}

async function auditCount(db: D1Database): Promise<number> {
  const res = await db.prepare("SELECT COUNT(*) AS c FROM billing_audit WHERE action = 'stripe.event'").bind().first();
  return Number((res as { c: number }).c);
}

interface ServeSubscriptionOptions {
  status?: string;
  priceId?: string;
  httpStatus?: number;
  livemode?: boolean;
  body?: Record<string, unknown>;
}

function serveSubscription(options: ServeSubscriptionOptions = {}): string[] {
  const requested: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
    const method = init?.method ?? 'GET';
    requested.push(`${method} ${url.pathname}`);
    const match = /^\/v1\/subscriptions\/([^/]+)$/.exec(url.pathname);
    if (method !== 'GET' || !match) return jsonResponse({ error: { message: 'not found' } }, 404);
    if (options.httpStatus) return jsonResponse({ error: { message: 'stripe unavailable' } }, options.httpStatus);
    if (options.body) return jsonResponse(options.body);
    const body = loadStripeFixture('subscriptionActive');
    body.id = decodeURIComponent(match[1]);
    body.status = options.status ?? 'active';
    body.livemode = options.livemode ?? false;
    body.items.data[0].price.id = options.priceId ?? PRO_PRICE;
    return jsonResponse(body);
  }));
  return requested;
}

const FIXTURE_PERIOD_END = new Date(loadStripeFixture('subscriptionActive').items.data[0].current_period_end * 1000).toISOString();

interface SubscriptionColumns {
  plan: string;
  subscriptionId: string | null;
  status: string | null;
  periodEnd: string | null;
  checkedAt: string | null;
  missingSince: string | null;
}

async function subscriptionColumns(db: D1Database, userId: string): Promise<SubscriptionColumns | null> {
  return db.prepare(
    `SELECT plan, stripe_subscription_id AS subscriptionId, subscription_status AS status, subscription_period_end AS periodEnd,
            subscription_checked_at AS checkedAt, subscription_missing_since AS missingSince
     FROM billing_state WHERE user_id = ?`
  ).bind(userId).first<SubscriptionColumns>();
}

function subscriptionChangeEvent(type: 'customer.subscription.updated' | 'customer.subscription.deleted', object: Record<string, unknown>, eventId = nextEventId()): Record<string, unknown> {
  return { id: eventId, object: 'event', type, livemode: false, data: { object: { object: 'subscription', customer: 'cus_1', livemode: false, ...object } } };
}

describe('POST /api/billing/webhook', () => {
  it('syncs a signed subscription checkout without any session', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'sub@x.test', 'password123', 'Sub');
    const env = makeEnv(db);
    const requested = serveSubscription();
    const event = checkoutSessionEvent({
      id: 'cs_sub_1',
      mode: 'subscription',
      customer: 'cus_1',
      subscription: 'sub_new',
      client_reference_id: uid,
      metadata: { kind: 'subscription', plan: 'pro', userId: uid }
    });
    const res = await postWebhook(env, event);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true });
    expect(await planOf(db, uid)).toBe('pro');
    expect(await getBillingState(db, uid)).toMatchObject({ plan: 'pro', stripeSubscriptionId: 'sub_new', stripeCustomerId: 'cus_1' });
    expect(requested).toEqual(['GET /v1/subscriptions/sub_new']);
    expect(await isEventProcessed(db, event.id as string)).toBe(true);
  });

  it('rejects a tampered payload with 400 and writes nothing', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'tamper@x.test', 'password123', 'Tamper');
    const env = makeEnv(db);
    const event = checkoutSessionEvent({
      id: 'cs_tamper',
      mode: 'subscription',
      customer: 'cus_1',
      subscription: 'sub_new',
      client_reference_id: uid,
      metadata: { kind: 'subscription', plan: 'pro' }
    });
    const originalBody = JSON.stringify(event);
    const header = await signatureFor(originalBody);
    const res = await postWebhook(env, undefined, { body: originalBody + ' ', header });
    expect(res.status).toBe(400);
    expect(await planOf(db, uid)).toBe('free');
    expect(await auditCount(db)).toBe(0);
  });

  it('rejects a stale signature with 400', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'stale@x.test', 'password123', 'Stale');
    const env = makeEnv(db);
    const body = JSON.stringify(
      checkoutSessionEvent({
        id: 'cs_stale',
        mode: 'subscription',
        client_reference_id: uid,
        metadata: { kind: 'subscription', plan: 'pro' }
      })
    );
    const header = await signatureFor(body, SECRET, Math.floor(Date.now() / 1000) - 600);
    const res = await postWebhook(env, undefined, { body, header });
    expect(res.status).toBe(400);
    expect(await planOf(db, uid)).toBe('free');
  });

  it('rejects a missing signature header with 400', async () => {
    const db = await createTestD1();
    const env = makeEnv(db);
    const res = await createApp().request('/api/billing/webhook', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: 'evt_1' })
    }, env);
    expect(res.status).toBe(400);
  });

  it('answers 503 when the webhook secret is unset', async () => {
    const db = await createTestD1();
    const env = makeEnv(db, { STRIPE_WEBHOOK_SECRET: undefined });
    const res = await postWebhook(env, { id: 'evt_1', type: 'unknown' });
    expect(res.status).toBe(503);
  });

  it('returns 400 for an unparseable payload', async () => {
    const db = await createTestD1();
    const env = makeEnv(db);
    const res = await postWebhook(env, undefined, { body: 'not json at all' });
    expect(res.status).toBe(400);
  });

  it('is a no-op for duplicate deliveries of the same event id', async () => {
    const db = await createTestD1();
    const uid = await seedProUser(db);
    const env = makeEnv(db);
    const requested = serveSubscription();
    const event = checkoutSessionEvent({
      id: 'cs_dup',
      mode: 'subscription',
      customer: 'cus_1',
      subscription: 'sub_dup',
      client_reference_id: uid,
      metadata: { kind: 'subscription', plan: 'pro', userId: uid }
    });
    const first = await postWebhook(env, event);
    const second = await postWebhook(env, event);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(await auditCount(db)).toBe(1);
    expect(requested).toEqual(['GET /v1/subscriptions/sub_dup']);
    expect(await planOf(db, uid)).toBe('pro');
  });

  it('answers 503 for events from the other Stripe environment so Stripe retries, and processes the resend', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'livemode@x.test', 'password123', 'Live');
    const env = makeEnv(db);
    const live = topupEvent(uid, (object) => { object.livemode = true; });
    const liveEvent = { ...live, livemode: true };
    const res = await postWebhook(env, liveEvent);
    expect(res.status).toBe(503);
    const mixed = topupEvent(uid, (object) => { object.livemode = true; });
    expect((await postWebhook(env, mixed)).status).toBe(503);
    expect((await getBillingState(db, uid))?.balanceMicros ?? 0).toBe(0);
    const rows = (await db.prepare("SELECT payload_json FROM billing_audit WHERE action = 'stripe.event'").bind().all()) as {
      results: Array<{ payload_json: string }>;
    };
    const payloads = rows.results.map((r) => JSON.parse(r.payload_json) as { outcome: string; eventId?: string; ignoredEventId?: string });
    expect(payloads.map((payload) => payload.outcome)).toEqual(['billing-environment-ignored', 'billing-environment-ignored']);
    expect(payloads.map((payload) => payload.ignoredEventId)).toEqual([live.id, mixed.id]);
    expect(payloads.every((payload) => payload.eventId === undefined)).toBe(true);
    expect(await isEventProcessed(db, mixed.id as string)).toBe(false);
    const beta = await postWebhook(makeEnv(db, { BILLING_MODE: undefined }), topupEvent(uid));
    expect(beta.status).toBe(503);
    expect((await getBillingState(db, uid))?.balanceMicros ?? 0).toBe(0);
    const resent = await postWebhook(env, { ...mixed, livemode: false, data: { object: { ...(mixed.data as { object: Record<string, unknown> }).object, livemode: false } } });
    expect(resent.status).toBe(200);
    expect((await getBillingState(db, uid))?.balanceMicros).toBe(TOPUP_MICROS);
    expect(await isEventProcessed(db, mixed.id as string)).toBe(true);
  });

  it('records an upgrade activation event when a subscription checkout syncs the plan', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'upgrade1@x.test', 'password123', 'Upgrade1');
    const env = makeEnv(db);
    serveSubscription();
    const event = checkoutSessionEvent({
      id: 'cs_sub_up1',
      mode: 'subscription',
      customer: 'cus_up1',
      subscription: 'sub_up1',
      client_reference_id: uid,
      metadata: { kind: 'subscription', plan: 'pro', userId: uid }
    });
    await postWebhook(env, event);
    expect(await planOf(db, uid)).toBe('pro');
    const rows = (await db.prepare("SELECT user_id, meta_json FROM activation_events WHERE event = 'upgrade'").bind().all()) as {
      results: Array<{ user_id: string; meta_json: string }>;
    };
    expect(rows.results.length).toBe(1);
    expect(rows.results[0].user_id).toBe(uid);
    expect(JSON.parse(rows.results[0].meta_json)).toEqual({ plan: 'pro' });
  });

  it('downgrades to free on a canceled subscription update', async () => {
    const db = await createTestD1();
    const uid = await seedProUser(db);
    const env = makeEnv(db);
    const res = await postWebhook(env, subscriptionUpdatedEvent('canceled', 'cus_1'));
    expect(res.status).toBe(200);
    expect(await planOf(db, uid)).toBe('free');
    expect(await getBillingState(db, uid)).toMatchObject({ plan: 'free', stripeSubscriptionId: null });
    expect(await subscriptionColumns(db, uid)).toMatchObject({ status: 'canceled', subscriptionId: null });
  });

  it('ignores cancellation of a subscription that is not the current one', async () => {
    const db = await createTestD1();
    const uid = await seedProUser(db);
    const env = makeEnv(db);
    const stale = subscriptionUpdatedEvent('canceled', 'cus_1');
    const res = await postWebhook(env, { ...stale, data: { object: { object: 'subscription', id: 'sub_old', status: 'canceled', customer: 'cus_1', livemode: false } } });
    expect(res.status).toBe(200);
    expect(await planOf(db, uid)).toBe('pro');
    expect(await getBillingState(db, uid)).toMatchObject({ plan: 'pro', stripeSubscriptionId: 'sub_1' });
    const rows = (await db.prepare("SELECT user_id, payload_json FROM billing_audit WHERE action = 'stripe.event'").all<{ user_id: string | null; payload_json: string }>()).results;
    expect(rows).toHaveLength(1);
    expect(rows[0].user_id).toBe(uid);
    expect(JSON.parse(rows[0].payload_json)).toMatchObject({ outcome: 'subscription-mismatch', subscription: 'sub_old', storedSubscription: 'sub_1', status: 'canceled' });
  });

  it('keeps the pro plan while a subscription stays active', async () => {
    const db = await createTestD1();
    const uid = await seedProUser(db);
    const env = makeEnv(db);
    const res = await postWebhook(env, subscriptionUpdatedEvent('active', 'cus_1'));
    expect(res.status).toBe(200);
    expect(await planOf(db, uid)).toBe('pro');
    expect((await getBillingState(db, uid))?.plan).toBe('pro');
    expect(await auditCount(db)).toBe(1);
  });

  it('downgrades to free on subscription deletion', async () => {
    const db = await createTestD1();
    const uid = await seedProUser(db);
    const env = makeEnv(db);
    const res = await postWebhook(env, subscriptionDeletedEvent('cus_1'));
    expect(res.status).toBe(200);
    expect(await planOf(db, uid)).toBe('free');
    expect(await getBillingState(db, uid)).toMatchObject({ plan: 'free', stripeSubscriptionId: null });
    expect(await subscriptionColumns(db, uid)).toMatchObject({ status: 'canceled', subscriptionId: null });
  });

  it('acks unknown event types with 200 and records an audit row once', async () => {
    const db = await createTestD1();
    const env = makeEnv(db);
    const event = { id: nextEventId(), object: 'event', type: 'charge.succeeded', livemode: false, data: { object: { id: 'ch_1', livemode: false } } };
    const first = await postWebhook(env, event);
    const second = await postWebhook(env, event);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(await auditCount(db)).toBe(1);
  });

  it('acks and audits subscription events for unknown customers without failing', async () => {
    const db = await createTestD1();
    const env = makeEnv(db);
    const res = await postWebhook(env, subscriptionUpdatedEvent('active', 'cus_unknown'));
    expect(res.status).toBe(200);
    const rows = (await db.prepare("SELECT user_id FROM billing_audit WHERE action = 'stripe.event'").bind().all()) as {
      results: Array<{ user_id: string | null }>;
    };
    expect(rows.results).toHaveLength(1);
    expect(rows.results[0].user_id).toBeNull();
  });
});

describe('top-up webhook', () => {
  it('S1 credits exactly 10,000,000 micros once across a repeated event, a new event id and async_payment_succeeded', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 's1@x.test', 'password123', 'S1');
    const env = makeEnv(db);
    const first = topupEvent(uid);
    expect((await postWebhook(env, first)).status).toBe(200);
    expect((await postWebhook(env, first)).status).toBe(200);
    expect((await postWebhook(env, topupEvent(uid))).status).toBe(200);
    expect((await postWebhook(env, topupEvent(uid, (_object, event) => { event.type = 'checkout.session.async_payment_succeeded'; }))).status).toBe(200);
    expect(await balanceOf(db, uid)).toBe(TOPUP_MICROS);
    expect(await topupCount(db)).toBe(1);
    expect(await getBillingState(db, uid)).toMatchObject({ stripeCustomerId: TOPUP_RO_CUSTOMER });
    const outcomes = (await auditPayloads(db)).map((payload) => payload.outcome);
    expect(outcomes).toEqual(['credited', 'duplicate-session', 'duplicate-session']);
  });

  it('writes the PaymentIntent as the purchase row source_key', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'sourcekey@x.test', 'password123', 'Source');
    await postWebhook(makeEnv(db), topupEvent(uid));
    expect(await journalRows(db, uid, 'purchase')).toEqual([{ reference: TOPUP_RO_SESSION_ID, source_key: TOPUP_PAYMENT_INTENT, available_delta_micros: TOPUP_MICROS }]);
  });

  it('records the PaymentIntent in every terminal top-up audit row', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'terminal@x.test', 'password123', 'Terminal');
    const env = makeEnv(db);
    await postWebhook(env, topupEvent(uid));
    await postWebhook(env, topupEvent(uid));
    await postWebhook(env, topupEvent('deleted-owner-id', (object) => { object.id = 'cs_gone_pi'; }));
    await postWebhook(env, topupEvent(uid, (object) => { object.id = 'cs_nobody'; object.customer = 'cus_nobody'; delete object.metadata.userId; delete object.client_reference_id; }));
    const payloads = await auditPayloads(db);
    expect(payloads.map((payload) => payload.outcome)).toEqual(['credited', 'duplicate-session', 'deleted-owner-event', 'unresolved-user']);
    for (const payload of payloads) expect(payload.paymentIntent).toBe(TOPUP_PAYMENT_INTENT);
  });

  it('S2 credits 10,000,000 micros for a pound-paying buyer and records the presentment currency', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 's2@x.test', 'password123', 'S2');
    const res = await postWebhook(makeEnv(db), topupEvent(uid, undefined, nextEventId(), 'topupCompletedGbp'));
    expect(res.status).toBe(200);
    expect(await balanceOf(db, uid)).toBe(TOPUP_MICROS);
    const [audit] = await auditPayloads(db);
    expect(audit).toMatchObject({ outcome: 'credited', creditedMicros: TOPUP_MICROS, presentmentCurrency: 'gbp', paymentIntent: TOPUP_GBP_PAYMENT_INTENT });
  });

  it('credits an EUR 10,000 top-up exactly', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'large@x.test', 'password123', 'Large');
    expect((await postWebhook(makeEnv(db), topupEvent(uid, undefined, nextEventId(), 'topupLarge'))).status).toBe(200);
    expect(await balanceOf(db, uid)).toBe(10_000_000_000);
  });

  const invalidTopups: Array<[string, (object: FixtureObject) => void]> = [
    ['the subtotal is wrong', (object) => { object.amount_subtotal = 999; }],
    ['the total is wrong', (object) => { object.amount_total += 1; }],
    ['a discount was applied', (object) => { object.total_details.amount_discount = 100; }],
    ['the currency is usd', (object) => { object.currency = 'usd'; }],
    ['metadata.micros is missing', (object) => { delete object.metadata.micros; }],
    ['metadata.micros is not a multiple of 10,000', (object) => { object.metadata.micros = '10000001'; }],
    ['metadata.micros is zero', (object) => { object.metadata.micros = '0'; }],
    ['metadata.micros is negative', (object) => { object.metadata.micros = '-10000000'; }],
    ['metadata.micros is written in exponent form', (object) => { object.metadata.micros = '1e7'; }],
    ['metadata.kind is missing', (object) => { delete object.metadata.kind; }],
    ['metadata.kind is subscription', (object) => { object.metadata.kind = 'subscription'; }]
  ];

  it.each(invalidTopups)('credits nothing, audits invalid-amount with the PaymentIntent and tells the operator when %s', async (_condition, mutate) => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'invalid@x.test', 'password123', 'Invalid');
    const { env, send } = operatorEnv(db);
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const event = topupEvent(uid, (object) => mutate(object));
    const res = await postWebhook(env, event);
    expect(res.status).toBe(200);
    expect(await balanceOf(db, uid)).toBe(0);
    expect(await topupCount(db)).toBe(0);
    const [audit] = await auditPayloads(db);
    expect(audit).toMatchObject({ eventId: event.id, type: 'checkout.session.completed', outcome: 'invalid-amount', sessionId: TOPUP_RO_SESSION_ID, paymentIntent: TOPUP_PAYMENT_INTENT, currency: expect.any(String) });
    expect(Object.keys(audit).sort()).toEqual(['amountSubtotal', 'amountTax', 'amountTotal', 'currency', 'eventId', 'kind', 'outcome', 'paymentIntent', 'sessionId', 'type']);
    expect(send).toHaveBeenCalledTimes(1);
    const mail = send.mock.calls[0][0] as { to: string; subject: string; text: string; html: string };
    expect(mail).toMatchObject({ to: 'ops@x.test', subject: 'Top-up payment did not match its credit' });
    expect(mail.text).toContain(event.id as string);
    expect(mail.text).toContain(TOPUP_RO_SESSION_ID);
    expect(mail.text).toContain(TOPUP_PAYMENT_INTENT);
    expect(mail.text).toContain('Nothing was credited. Refund it in Stripe.');
    expect(mail.html).not.toContain('<a ');
    expect(logged.mock.calls.map((call) => String(call[0])).some((line) => line.includes('billing.topup_invalid_amount'))).toBe(true);
    logged.mockRestore();
  });

  it('audits an unpaid session as awaiting payment, sends no email and credits it once when async_payment_succeeded arrives', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'unpaid@x.test', 'password123', 'Unpaid');
    const { env, send } = operatorEnv(db);
    expect((await postWebhook(env, topupEvent(uid, (object) => { object.payment_status = 'unpaid'; }))).status).toBe(200);
    expect((await auditPayloads(db)).map((payload) => payload.outcome)).toEqual(['awaiting-payment']);
    expect((await auditPayloads(db))[0]).toMatchObject({ kind: 'topup', sessionId: TOPUP_RO_SESSION_ID, paymentIntent: TOPUP_PAYMENT_INTENT });
    expect(send).not.toHaveBeenCalled();
    expect(await balanceOf(db, uid)).toBe(0);
    expect((await postWebhook(env, topupEvent(uid, (_object, event) => { event.type = 'checkout.session.async_payment_succeeded'; }))).status).toBe(200);
    expect(await balanceOf(db, uid)).toBe(TOPUP_MICROS);
    expect((await auditPayloads(db)).map((payload) => payload.outcome)).toEqual(['awaiting-payment', 'credited']);
    expect(send).not.toHaveBeenCalled();
  });

  it('records a topup activation event only when credit is actually applied', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'activation@x.test', 'password123', 'Activation');
    const env = makeEnv(db);
    await postWebhook(env, topupEvent(uid));
    await postWebhook(env, topupEvent(uid));
    const rows = (await db.prepare("SELECT user_id, meta_json FROM activation_events WHERE event = 'topup'").bind().all()) as {
      results: Array<{ user_id: string; meta_json: string }>;
    };
    expect(rows.results.length).toBe(1);
    expect(rows.results[0].user_id).toBe(uid);
    expect(JSON.parse(rows.results[0].meta_json)).toEqual({ micros: TOPUP_MICROS });
  });
});

describe('customer.deleted', () => {
  function customerDeletedEvent(customer: string): FixtureObject {
    const event = loadStripeFixture('customerDeleted');
    event.id = nextEventId();
    event.data.object.id = customer;
    return event;
  }

  it('clears the Stripe ids and drops a Pro owner to Free', async () => {
    const db = await createTestD1();
    const uid = await seedProUser(db);
    await upsertStripeCustomer(db, uid, PRO_CUSTOMER);
    await updateSubscription(db, uid, 'sub_1', { plan: 'pro', subscriptionId: 'sub_1', status: 'past_due', currentPeriodEnd: '2026-12-01T00:00:00.000Z', missingSince: '2026-11-30T00:00:00.000Z' }, '2026-11-30T12:00:00.000Z');
    expect(await subscriptionColumns(db, uid)).toMatchObject({ status: 'past_due', periodEnd: '2026-12-01T00:00:00.000Z', checkedAt: '2026-11-30T12:00:00.000Z', missingSince: '2026-11-30T00:00:00.000Z' });
    const event = customerDeletedEvent(PRO_CUSTOMER);
    expect((await postWebhook(makeEnv(db), event)).status).toBe(200);
    expect(await getBillingState(db, uid)).toMatchObject({ plan: 'free', stripeCustomerId: null, stripeSubscriptionId: null });
    expect(await subscriptionColumns(db, uid)).toMatchObject({ status: null, periodEnd: null, checkedAt: null, missingSince: null });
    expect(await planOf(db, uid)).toBe('free');
    expect(await auditOutcomes(db, event.id as string)).toEqual(['customer-cleared']);
  });

  it('clears the ids of a Free owner and keeps the balance', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'freebuyer@x.test', 'password123', 'Buyer');
    await postWebhook(makeEnv(db), topupEvent(uid));
    expect(await getBillingState(db, uid)).toMatchObject({ stripeCustomerId: TOPUP_RO_CUSTOMER, balanceMicros: TOPUP_MICROS });
    expect((await postWebhook(makeEnv(db), customerDeletedEvent(TOPUP_RO_CUSTOMER))).status).toBe(200);
    expect(await getBillingState(db, uid)).toMatchObject({ plan: 'free', stripeCustomerId: null, stripeSubscriptionId: null, balanceMicros: TOPUP_MICROS });
  });

  it('audits a deleted customer that belongs to nobody', async () => {
    const db = await createTestD1();
    const event = customerDeletedEvent('cus_nobody');
    expect((await postWebhook(makeEnv(db), event)).status).toBe(200);
    expect(await auditOutcomes(db, event.id as string)).toEqual(['unresolved-customer']);
  });
});

describe('subscription checkout sessions', () => {
  async function seedLinkedOwner(db: D1Database): Promise<string> {
    const uid = await seedUser(db, 'linked@x.test', 'password123', 'Linked');
    await upsertStripeCustomer(db, uid, PRO_CUSTOMER);
    return uid;
  }

  function proSessionEvent(uid: string, mutate?: (object: FixtureObject) => void): FixtureObject {
    const event = loadStripeFixture('proCompleted');
    event.id = nextEventId();
    event.data.object.metadata.userId = uid;
    event.data.object.client_reference_id = uid;
    mutate?.(event.data.object);
    return event;
  }

  it('sets Pro for a session that carries both the subscription kind and the owner', async () => {
    const db = await createTestD1();
    const uid = await seedLinkedOwner(db);
    serveSubscription();
    const res = await postWebhook(makeEnv(db), proSessionEvent(uid));
    expect(res.status).toBe(200);
    expect(await planOf(db, uid)).toBe('pro');
    expect(await getBillingState(db, uid)).toMatchObject({ plan: 'pro', stripeSubscriptionId: PRO_SUBSCRIPTION, stripeCustomerId: PRO_CUSTOMER });
  });

  const foreignSessions: Array<[string, (object: FixtureObject) => void]> = [
    ['carries the top-up kind', (object) => { object.metadata.kind = 'topup'; }],
    ['carries no kind', (object) => { delete object.metadata.kind; }],
    ['carries no owner but names a known customer', (object) => { delete object.metadata.userId; delete object.client_reference_id; }]
  ];

  it.each(foreignSessions)('changes no plan, audits foreign-session and tells the operator when the session %s', async (_condition, mutate) => {
    const db = await createTestD1();
    const uid = await seedLinkedOwner(db);
    const { env, send } = operatorEnv(db);
    const event = proSessionEvent(uid, mutate);
    const res = await postWebhook(env, event);
    expect(res.status).toBe(200);
    expect(await planOf(db, uid)).toBe('free');
    expect(await getBillingState(db, uid)).toMatchObject({ plan: 'free', stripeSubscriptionId: null, stripeCustomerId: PRO_CUSTOMER });
    const [audit] = await auditPayloads(db);
    expect(audit).toMatchObject({ eventId: event.id, type: 'checkout.session.completed', outcome: 'foreign-session', sessionId: PRO_SESSION_ID, mode: 'subscription', subscription: PRO_SUBSCRIPTION, customer: PRO_CUSTOMER });
    expect(Object.keys(audit).sort()).toEqual(['customer', 'eventId', 'kind', 'mode', 'outcome', 'sessionId', 'subscription', 'type']);
    expect(send).toHaveBeenCalledTimes(1);
    const mail = send.mock.calls[0][0] as { subject: string; text: string };
    expect(mail.subject).toBe('Checkout session not created by Testosaurus');
    expect(mail.text).toContain(PRO_SESSION_ID);
    expect(mail.text).toContain(PRO_CUSTOMER);
    expect(mail.text).toContain('No plan was changed. Check the price and cancel it in Stripe if it was sold.');
  });

  it.each(['active', 'trialing'])('reads the subscription and grants Pro when it is %s', async (status) => {
    const db = await createTestD1();
    const uid = await seedLinkedOwner(db);
    const requested = serveSubscription({ status });
    const event = proSessionEvent(uid);
    expect((await postWebhook(makeEnv(db), event)).status).toBe(200);
    expect(requested).toEqual([`GET /v1/subscriptions/${PRO_SUBSCRIPTION}`]);
    expect(await planOf(db, uid)).toBe('pro');
    expect(await subscriptionColumns(db, uid)).toEqual({ plan: 'pro', subscriptionId: PRO_SUBSCRIPTION, status, periodEnd: FIXTURE_PERIOD_END, checkedAt: null, missingSince: null });
    expect(await auditPayloads(db)).toMatchObject([{ eventId: event.id, outcome: 'plan-synced', plan: 'pro', subscription: PRO_SUBSCRIPTION, status, currentPeriodEnd: FIXTURE_PERIOD_END }]);
    const upgrades = await db.prepare("SELECT user_id FROM activation_events WHERE event = 'upgrade'").all<{ user_id: string }>();
    expect(upgrades.results.map((row) => row.user_id)).toEqual([uid]);
  });

  it.each(['past_due', 'incomplete', 'incomplete_expired', 'unpaid', 'canceled', 'paused'])('grants nothing and sends no email when the subscription is %s', async (status) => {
    const db = await createTestD1();
    const uid = await seedLinkedOwner(db);
    serveSubscription({ status });
    const { env, send } = operatorEnv(db);
    expect((await postWebhook(env, proSessionEvent(uid))).status).toBe(200);
    expect(await planOf(db, uid)).toBe('free');
    expect(await getBillingState(db, uid)).toMatchObject({ plan: 'free', stripeSubscriptionId: null, stripeCustomerId: PRO_CUSTOMER });
    expect(await auditPayloads(db)).toMatchObject([{ outcome: 'subscription-not-active', status, subscription: PRO_SUBSCRIPTION }]);
    expect(send).not.toHaveBeenCalled();
    const upgrades = await db.prepare("SELECT COUNT(*) AS c FROM activation_events WHERE event = 'upgrade'").first<{ c: number }>();
    expect(Number(upgrades?.c)).toBe(0);
  });

  it('leaves a Pro owner on the current subscription when a completion for another one is incomplete', async () => {
    const db = await createTestD1();
    const uid = await seedLinkedOwner(db);
    await startSubscription(db, uid, { subscriptionId: 'sub_A', status: 'active', currentPeriodEnd: null });
    serveSubscription({ status: 'incomplete' });
    expect((await postWebhook(makeEnv(db), proSessionEvent(uid, (object) => { object.subscription = 'sub_B'; }))).status).toBe(200);
    expect(await planOf(db, uid)).toBe('pro');
    expect(await getBillingState(db, uid)).toMatchObject({ plan: 'pro', stripeSubscriptionId: 'sub_A' });
    expect(await auditPayloads(db)).toMatchObject([{ outcome: 'subscription-not-active', status: 'incomplete', subscription: 'sub_B' }]);
  });

  it('grants Pro when the session names no plan', async () => {
    const db = await createTestD1();
    const uid = await seedLinkedOwner(db);
    serveSubscription();
    expect((await postWebhook(makeEnv(db), proSessionEvent(uid, (object) => { delete object.metadata.plan; }))).status).toBe(200);
    expect(await planOf(db, uid)).toBe('pro');
  });

  it('grants nothing and tells the operator when no item uses the Pro price', async () => {
    const db = await createTestD1();
    const uid = await seedLinkedOwner(db);
    serveSubscription({ priceId: 'price_other' });
    const { env, send } = operatorEnv(db);
    const event = proSessionEvent(uid);
    expect((await postWebhook(env, event)).status).toBe(200);
    expect(await planOf(db, uid)).toBe('free');
    expect(await getBillingState(db, uid)).toMatchObject({ plan: 'free', stripeSubscriptionId: null });
    expect(await auditPayloads(db)).toMatchObject([{ eventId: event.id, outcome: 'price-mismatch', priceIds: ['price_other'], subscription: PRO_SUBSCRIPTION }]);
    expect(send).toHaveBeenCalledTimes(1);
    const mail = send.mock.calls[0][0] as { subject: string; text: string };
    expect(mail.subject).toBe('Subscription checkout did not grant Pro');
    expect(mail.text).toContain(event.id as string);
    expect(mail.text).toContain(PRO_SESSION_ID);
    expect(mail.text).toContain(PRO_CUSTOMER);
    expect(mail.text).toContain(PRO_SUBSCRIPTION);
    expect(mail.text).toContain('price_other');
    expect(mail.text).toContain('No plan was changed. Check the subscription in Stripe and refund or cancel it if it was sold.');
  });

  it('grants nothing and tells the operator when Stripe does not know the subscription', async () => {
    const db = await createTestD1();
    const uid = await seedLinkedOwner(db);
    serveSubscription({ httpStatus: 404 });
    const { env, send } = operatorEnv(db);
    expect((await postWebhook(env, proSessionEvent(uid))).status).toBe(200);
    expect(await planOf(db, uid)).toBe('free');
    expect(await auditPayloads(db)).toMatchObject([{ outcome: 'subscription-not-found', subscription: PRO_SUBSCRIPTION }]);
    expect(send).toHaveBeenCalledTimes(1);
    expect((send.mock.calls[0][0] as { subject: string }).subject).toBe('Subscription checkout did not grant Pro');
  });

  it('answers 503 without writing anything when Stripe cannot be read, and grants Pro on the retry', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'retry@x.test', 'password123', 'Retry');
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    serveSubscription({ httpStatus: 500 });
    const event = proSessionEvent(uid);
    const first = await postWebhook(makeEnv(db), event);
    expect(first.status).toBe(503);
    expect(await isEventProcessed(db, event.id as string)).toBe(false);
    expect(await getBillingState(db, uid)).toBeNull();
    expect(await planOf(db, uid)).toBe('free');
    const [row] = await auditPayloads(db);
    expect(row).toMatchObject({ retryEventId: event.id, outcome: 'subscription-read-failed', subscription: PRO_SUBSCRIPTION });
    expect(row.eventId).toBeUndefined();
    expect(logged.mock.calls.some((call) => String(call[0]).includes('billing.subscription_read_failed'))).toBe(true);
    const upgrades = await db.prepare("SELECT COUNT(*) AS c FROM activation_events WHERE event = 'upgrade'").first<{ c: number }>();
    expect(Number(upgrades?.c)).toBe(0);
    serveSubscription();
    const retry = await postWebhook(makeEnv(db), event);
    expect(retry.status).toBe(200);
    expect(await planOf(db, uid)).toBe('pro');
    expect(await isEventProcessed(db, event.id as string)).toBe(true);
    expect(await getBillingState(db, uid)).toMatchObject({ plan: 'pro', stripeCustomerId: PRO_CUSTOMER, stripeSubscriptionId: PRO_SUBSCRIPTION });
  });

  it('answers 503 when the subscription response belongs to the live environment', async () => {
    const db = await createTestD1();
    const uid = await seedLinkedOwner(db);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    serveSubscription({ livemode: true });
    const event = proSessionEvent(uid);
    expect((await postWebhook(makeEnv(db), event)).status).toBe(503);
    expect(await isEventProcessed(db, event.id as string)).toBe(false);
    expect(await planOf(db, uid)).toBe('free');
  });

  it.each([
    ['names a different subscription', () => ({ ...loadStripeFixture('subscriptionActive'), id: 'sub_somebody_else' })],
    ['has no status', () => { const body = loadStripeFixture('subscriptionActive'); body.id = PRO_SUBSCRIPTION; delete body.status; return body; }]
  ])('answers 503 when the subscription response %s', async (_condition, makeBody) => {
    const db = await createTestD1();
    const uid = await seedLinkedOwner(db);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    serveSubscription({ body: makeBody() });
    const event = proSessionEvent(uid);
    expect((await postWebhook(makeEnv(db), event)).status).toBe(503);
    expect(await isEventProcessed(db, event.id as string)).toBe(false);
    expect(await auditPayloads(db)).toMatchObject([{ retryEventId: event.id, outcome: 'subscription-read-failed' }]);
    expect(await planOf(db, uid)).toBe('free');
  });

  it('keeps Free when the deletion arrives before the completion and the subscription is already canceled', async () => {
    const db = await createTestD1();
    const uid = await seedLinkedOwner(db);
    const deleted = loadStripeFixture('subscriptionDeleted');
    deleted.id = nextEventId();
    expect((await postWebhook(makeEnv(db), deleted)).status).toBe(200);
    expect(await planOf(db, uid)).toBe('free');
    serveSubscription({ status: 'canceled' });
    expect((await postWebhook(makeEnv(db), proSessionEvent(uid))).status).toBe(200);
    expect(await planOf(db, uid)).toBe('free');
    expect(await getBillingState(db, uid)).toMatchObject({ plan: 'free', stripeSubscriptionId: null });
    expect((await auditPayloads(db)).map((payload) => payload.outcome)).toEqual(['subscription-mismatch', 'subscription-not-active']);
  });

  it('audits an update that arrives before the completion and still grants Pro on the completion', async () => {
    const db = await createTestD1();
    const uid = await seedLinkedOwner(db);
    const early = subscriptionChangeEvent('customer.subscription.updated', { id: PRO_SUBSCRIPTION, status: 'active', customer: PRO_CUSTOMER });
    expect((await postWebhook(makeEnv(db), early)).status).toBe(200);
    expect(await planOf(db, uid)).toBe('free');
    serveSubscription({ status: 'active' });
    expect((await postWebhook(makeEnv(db), proSessionEvent(uid))).status).toBe(200);
    expect(await planOf(db, uid)).toBe('pro');
    expect((await auditPayloads(db)).map((payload) => payload.outcome)).toEqual(['subscription-mismatch', 'plan-synced']);
  });

  it('grants nothing for an incomplete subscription at completion and Pro when async payment succeeds', async () => {
    const db = await createTestD1();
    const uid = await seedLinkedOwner(db);
    serveSubscription({ status: 'incomplete' });
    expect((await postWebhook(makeEnv(db), proSessionEvent(uid))).status).toBe(200);
    expect(await planOf(db, uid)).toBe('free');
    serveSubscription({ status: 'active' });
    const later = proSessionEvent(uid);
    later.type = 'checkout.session.async_payment_succeeded';
    expect((await postWebhook(makeEnv(db), later)).status).toBe(200);
    expect(await planOf(db, uid)).toBe('pro');
    expect(await getBillingState(db, uid)).toMatchObject({ plan: 'pro', stripeSubscriptionId: PRO_SUBSCRIPTION });
    expect((await auditPayloads(db)).map((payload) => payload.outcome)).toEqual(['subscription-not-active', 'plan-synced']);
  });

  it('audits a session without a subscription id and reads nothing', async () => {
    const db = await createTestD1();
    const uid = await seedLinkedOwner(db);
    const requested = serveSubscription();
    expect((await postWebhook(makeEnv(db), proSessionEvent(uid, (object) => { delete object.subscription; }))).status).toBe(200);
    expect(requested).toEqual([]);
    expect(await planOf(db, uid)).toBe('free');
    expect(await auditPayloads(db)).toMatchObject([{ outcome: 'missing-subscription', sessionId: PRO_SESSION_ID }]);
  });

  it('audits a session for a plan other than Pro and reads nothing', async () => {
    const db = await createTestD1();
    const uid = await seedLinkedOwner(db);
    const requested = serveSubscription();
    expect((await postWebhook(makeEnv(db), proSessionEvent(uid, (object) => { object.metadata.plan = 'enterprise'; }))).status).toBe(200);
    expect(requested).toEqual([]);
    expect(await planOf(db, uid)).toBe('free');
    expect(await auditPayloads(db)).toMatchObject([{ outcome: 'unknown-plan', plan: 'enterprise' }]);
  });
});

describe('subscription status webhooks', () => {
  it.each([
    ['active', 'pro', 'sub_1', 'no-plan-change'],
    ['trialing', 'pro', 'sub_1', 'no-plan-change'],
    ['past_due', 'pro', 'sub_1', 'no-plan-change'],
    ['unpaid', 'free', 'sub_1', 'downgraded'],
    ['paused', 'free', 'sub_1', 'downgraded'],
    ['incomplete', 'free', 'sub_1', 'downgraded'],
    ['incomplete_expired', 'free', null, 'downgraded'],
    ['canceled', 'free', null, 'downgraded']
  ])('maps an updated subscription that is %s to plan %s with id %s (%s)', async (status, plan, keptId, outcome) => {
    const db = await createTestD1();
    const uid = await seedProUser(db);
    const res = await postWebhook(makeEnv(db), subscriptionUpdatedEvent(status, 'cus_1'));
    expect(res.status).toBe(200);
    expect(await planOf(db, uid)).toBe(plan);
    expect(await subscriptionColumns(db, uid)).toMatchObject({ plan, subscriptionId: keptId, status, checkedAt: null, missingSince: null });
    expect(await auditPayloads(db)).toMatchObject([{ outcome, status, subscription: 'sub_1' }]);
  });

  it('restores Pro when an unpaid subscription recovers', async () => {
    const db = await createTestD1();
    const uid = await seedProUser(db);
    expect((await postWebhook(makeEnv(db), subscriptionUpdatedEvent('unpaid', 'cus_1'))).status).toBe(200);
    expect(await planOf(db, uid)).toBe('free');
    expect((await postWebhook(makeEnv(db), subscriptionUpdatedEvent('active', 'cus_1'))).status).toBe(200);
    expect(await planOf(db, uid)).toBe('pro');
    expect(await subscriptionColumns(db, uid)).toMatchObject({ plan: 'pro', subscriptionId: 'sub_1', status: 'active' });
    expect((await auditPayloads(db)).map((payload) => payload.outcome)).toEqual(['downgraded', 'upgraded']);
  });

  it('keeps the check time and clears the missing time on an update', async () => {
    const db = await createTestD1();
    const uid = await seedProUser(db);
    await updateSubscription(db, uid, 'sub_1', { plan: 'free', subscriptionId: 'sub_1', status: 'missing', currentPeriodEnd: null, missingSince: '2026-11-29T00:00:00.000Z' }, '2026-11-30T00:00:00.000Z');
    expect((await postWebhook(makeEnv(db), subscriptionUpdatedEvent('active', 'cus_1'))).status).toBe(200);
    expect(await subscriptionColumns(db, uid)).toMatchObject({ plan: 'pro', status: 'active', checkedAt: '2026-11-30T00:00:00.000Z', missingSince: null });
  });

  it('applies the period end and past_due status of the synthetic update event', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'fixture@x.test', 'password123', 'Fixture');
    await upsertStripeCustomer(db, uid, 'cus_syn_pro');
    await startSubscription(db, uid, { subscriptionId: 'sub_syn_pro', status: 'active', currentPeriodEnd: null });
    const event = loadStripeFixture('subscriptionUpdated');
    event.id = nextEventId();
    expect((await postWebhook(makeEnv(db), event)).status).toBe(200);
    expect(await planOf(db, uid)).toBe('pro');
    expect(await subscriptionColumns(db, uid)).toMatchObject({ plan: 'pro', subscriptionId: 'sub_syn_pro', status: 'past_due', periodEnd: new Date(1797884000 * 1000).toISOString() });
    expect(await auditPayloads(db)).toMatchObject([{ outcome: 'no-plan-change', status: 'past_due' }]);
  });

  it('keeps Pro and audits a mismatch when a deletion names another subscription', async () => {
    const db = await createTestD1();
    const uid = await seedProUser(db);
    expect((await postWebhook(makeEnv(db), subscriptionChangeEvent('customer.subscription.deleted', { id: 'sub_other', status: 'canceled' }))).status).toBe(200);
    expect(await planOf(db, uid)).toBe('pro');
    expect(await getBillingState(db, uid)).toMatchObject({ plan: 'pro', stripeSubscriptionId: 'sub_1' });
    expect(await auditPayloads(db)).toMatchObject([{ outcome: 'subscription-mismatch', subscription: 'sub_other', storedSubscription: 'sub_1', status: 'canceled' }]);
  });

  it('changes nothing and audits invalid-subscription when an update has no status', async () => {
    const db = await createTestD1();
    const uid = await seedProUser(db);
    expect((await postWebhook(makeEnv(db), subscriptionChangeEvent('customer.subscription.updated', { id: 'sub_1' }))).status).toBe(200);
    expect(await planOf(db, uid)).toBe('pro');
    expect(await subscriptionColumns(db, uid)).toMatchObject({ plan: 'pro', subscriptionId: 'sub_1', status: null });
    expect(await auditPayloads(db)).toMatchObject([{ outcome: 'invalid-subscription' }]);
  });

  it.each(['customer.subscription.updated', 'customer.subscription.deleted'] as const)('audits invalid-subscription for a %s without an id on an account with no stored subscription', async (type) => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'noid@x.test', 'password123', 'NoId');
    await upsertStripeCustomer(db, uid, 'cus_1');
    expect((await postWebhook(makeEnv(db), subscriptionChangeEvent(type, { status: 'canceled' }))).status).toBe(200);
    expect(await planOf(db, uid)).toBe('free');
    expect(await getBillingState(db, uid)).toMatchObject({ plan: 'free', stripeSubscriptionId: null });
    const rows = await db.prepare("SELECT user_id, payload_json FROM billing_audit WHERE action = 'stripe.event'").all<{ user_id: string | null; payload_json: string }>();
    expect(rows.results).toHaveLength(1);
    expect(rows.results[0].user_id).toBe(uid);
    expect(JSON.parse(rows.results[0].payload_json).outcome).toBe('invalid-subscription');
  });

  it('never changes an Enterprise account and audits plan-not-managed', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'ent@x.test', 'password123', 'Ent');
    await upsertStripeCustomer(db, uid, 'cus_1');
    await applyPlanSync(db, uid, 'enterprise', 'sub_ent');
    expect((await postWebhook(makeEnv(db), subscriptionChangeEvent('customer.subscription.updated', { id: 'sub_ent', status: 'active' }))).status).toBe(200);
    expect((await postWebhook(makeEnv(db), subscriptionChangeEvent('customer.subscription.deleted', { id: 'sub_ent', status: 'canceled' }))).status).toBe(200);
    expect(await planOf(db, uid)).toBe('enterprise');
    expect(await getBillingState(db, uid)).toMatchObject({ plan: 'enterprise', stripeSubscriptionId: 'sub_ent' });
    expect(await auditPayloads(db)).toMatchObject([
      { outcome: 'plan-not-managed', plan: 'enterprise', status: 'active', subscription: 'sub_ent' },
      { outcome: 'plan-not-managed', plan: 'enterprise', status: 'canceled', subscription: 'sub_ent' }
    ]);
  });
});

describe('customer.subscription.deleted of the sandbox fixture', () => {
  it('drops the owner of the cancelled subscription to Free and keeps the customer link', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'cancelled@x.test', 'password123', 'Cancelled');
    await upsertStripeCustomer(db, uid, PRO_CUSTOMER);
    await applyPlanSync(db, uid, 'pro', PRO_SUBSCRIPTION);
    const event = loadStripeFixture('subscriptionDeleted');
    expect(event.data.object.id).toBe(PRO_SUBSCRIPTION);
    expect((await postWebhook(makeEnv(db), event)).status).toBe(200);
    expect(await getBillingState(db, uid)).toMatchObject({ plan: 'free', stripeSubscriptionId: null, stripeCustomerId: PRO_CUSTOMER });
    expect(await auditOutcomes(db, event.id)).toEqual(['downgraded']);
  });
});

const SESSION_SECRET = 'test-secret-0123456789abcdefghijklmnop';
const BILLING_BASE = 'http://localhost:8787';

function sessionEnv(db: D1Database, overrides: Record<string, unknown> = {}): Env {
  return {
    DB: db,
    AUTH_SECRET: SESSION_SECRET,
    APP_BASE_URL: BILLING_BASE,
    ...SANDBOX_BILLING_ENV,
    STRIPE_PRICE_PRO: PRO_PRICE,
    STRIPE_PRODUCT_PRO: PRO_PRODUCT,
    STRIPE_WEBHOOK_SECRET: SECRET,
    BILLING_LIMITER: { limit: async () => ({ success: true }) },
    ...overrides
  } as unknown as Env;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

interface StripeCall {
  path: string;
  query: string;
  body: URLSearchParams;
  headers: Record<string, string>;
}

const MANAGED_SESSION = { id: 'cs_1', url: 'https://checkout.stripe.com/c/pay/cs_1', managed_payments: { enabled: true } };

interface StripeStubOptions {
  session?: Record<string, unknown>;
  price?: Record<string, unknown>;
  priceStatus?: number;
  coupon?: Record<string, unknown>;
}

function stripeStub(options: StripeStubOptions = {}): StripeCall[] {
  const calls: StripeCall[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (!url.startsWith('https://api.stripe.com')) return jsonResponse({ error: 'not found' }, 404);
    const path = new URL(url).pathname;
    const body = typeof init?.body === 'string' ? new URLSearchParams(init.body) : new URLSearchParams();
    calls.push({ path, query: new URL(url).search, body, headers: (init?.headers as Record<string, string> | undefined) ?? {} });
    if (path.startsWith('/v1/prices/')) return options.priceStatus ? jsonResponse({ error: { message: 'price lookup refused' } }, options.priceStatus) : jsonResponse(options.price ?? PRO_PRICE_FIXTURE);
    if (path.startsWith('/v1/coupons/')) return jsonResponse(options.coupon ?? { id: path.split('/').pop(), livemode: false, valid: true, percent_off: 30, duration: 'repeating', duration_in_months: 12, applies_to: { products: [PRO_PRODUCT] } });
    if (path === '/v1/invoices') return jsonResponse({ object: 'list', data: [], has_more: false });
    if (path === '/v1/customers') return jsonResponse({ id: 'cus_new' });
    if (path === '/v1/checkout/sessions') return jsonResponse(options.session ?? MANAGED_SESSION);
    if (path === '/v1/checkout/sessions/cs_1/expire') return jsonResponse({ id: 'cs_1', status: 'expired' });
    if (path === '/v1/billing_portal/sessions') return jsonResponse({ id: 'bps_1', url: 'https://billing.stripe.com/session/bps_1' });
    if (path.startsWith('/v1/subscriptions/')) {
      const subscription = loadStripeFixture('subscriptionActive');
      subscription.id = decodeURIComponent(path.split('/').pop() ?? '');
      subscription.items.data[0].price.id = PRO_PRICE;
      return jsonResponse(subscription);
    }
    return jsonResponse({});
  }));
  return calls;
}

async function signInUser(db: D1Database, email = 'bill@x.test'): Promise<{ app: Hono<AppContext>; cookie: string; uid: string }> {
  const uid = await seedUser(db, email, 'password123', 'Bill');
  const app = createApp();
  const signIn = await app.request('/api/auth/sign-in/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'password123' })
  }, sessionEnv(db));
  expect(signIn.status).toBe(200);
  const cookie = signIn.headers.get('set-cookie')!.split(';')[0];
  return { app, cookie, uid };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('billing session routes', () => {
  it('rejects every money route and state with 401 when unauthenticated', async () => {
    const db = await createTestD1();
    const cases: Array<{ method: 'GET' | 'POST'; path: string }> = [
      { method: 'POST', path: '/api/billing/checkout' },
      { method: 'POST', path: '/api/billing/topup' },
      { method: 'POST', path: '/api/billing/portal' },
      { method: 'GET', path: '/api/billing/state' }
    ];
    for (const c of cases) {
      const res = await createApp().request(c.path, {
        method: c.method,
        headers: { 'content-type': 'application/json' },
        body: c.method === 'POST' ? JSON.stringify({}) : undefined
      }, sessionEnv(db));
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: 'unauthorized' });
    }
  });

  it('rejects enterprise with 422 sales-assisted and free with 422 not purchasable', async () => {
    const db = await createTestD1();
    const { app, cookie } = await signInUser(db);
    const calls = stripeStub();
    const enterprise = await app.request('/api/billing/checkout', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ plan: 'enterprise' })
    }, sessionEnv(db));
    expect(enterprise.status).toBe(422);
    expect(await enterprise.json()).toEqual({ error: 'enterprise is sales-assisted' });
    const free = await app.request('/api/billing/checkout', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ plan: 'free' })
    }, sessionEnv(db));
    expect(free.status).toBe(422);
    expect(await free.json()).toEqual({ error: 'plan is not purchasable' });
    const bogus = await app.request('/api/billing/checkout', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ plan: 'ultra' })
    }, sessionEnv(db));
    expect(bogus.status).toBe(422);
    expect(calls).toHaveLength(0);
  });

  it('creates a customer once and starts a subscription checkout with the right params, returning the url', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db);
    const calls = stripeStub();
    const res = await app.request('/api/billing/checkout', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ plan: 'pro', attemptId: crypto.randomUUID() })
    }, sessionEnv(db));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ url: 'https://checkout.stripe.com/c/pay/cs_1' });
    expect(calls.map((c) => c.path)).toEqual([`/v1/prices/${PRO_PRICE}`, '/v1/customers', '/v1/checkout/sessions']);
    expect(calls[1].body.get('metadata[userId]')).toBe(uid);
    expect(calls[1].body.get('email')).toBe('bill@x.test');
    const session = calls[2].body;
    expect(session.get('mode')).toBe('subscription');
    expect(session.get('customer')).toBe('cus_new');
    expect(session.get('client_reference_id')).toBe(uid);
    expect(session.get('line_items[0][price]')).toBe(PRO_PRICE);
    expect(session.get('line_items[0][quantity]')).toBe('1');
    expect(session.get('success_url')).toBe(`${BILLING_BASE}/dashboard/?billing=checkout`);
    expect(session.get('cancel_url')).toBe(`${BILLING_BASE}/dashboard/?billing=cancel`);
    expect(session.get('metadata[kind]')).toBe('subscription');
    expect(session.get('metadata[plan]')).toBe('pro');
    expect(session.get('metadata[userId]')).toBe(uid);
    expect(session.get('subscription_data[metadata][userId]')).toBe(uid);
    expect(session.get('subscription_data[metadata][plan]')).toBe('pro');
    expect(await getBillingState(db, uid)).toMatchObject({ stripeCustomerId: 'cus_new' });
  });

  it('reuses the stored customer on a second checkout without creating a new one', async () => {
    const db = await createTestD1();
    const { app, cookie } = await signInUser(db);
    const calls = stripeStub();
    const first = await app.request('/api/billing/checkout', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ plan: 'pro', attemptId: crypto.randomUUID() })
    }, sessionEnv(db));
    const second = await app.request('/api/billing/checkout', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ plan: 'pro', attemptId: crypto.randomUUID() })
    }, sessionEnv(db));
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(calls.filter((c) => c.path === '/v1/customers')).toHaveLength(1);
    expect(calls.filter((c) => c.path === '/v1/checkout/sessions')).toHaveLength(2);
    for (const c of calls.filter((x) => x.path === '/v1/checkout/sessions')) {
      expect(c.body.get('customer')).toBe('cus_new');
    }
  });

  it('sends the same idempotency key when a pro checkout attempt is retried and a new one for a new attempt', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db);
    const calls = stripeStub();
    const attempt = crypto.randomUUID();
    const checkout = (attemptId: string) => app.request('/api/billing/checkout', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ plan: 'pro', attemptId })
    }, sessionEnv(db));
    expect((await checkout(attempt)).status).toBe(200);
    expect((await checkout(attempt)).status).toBe(200);
    expect((await checkout(crypto.randomUUID())).status).toBe(200);
    const keys = calls.filter((c) => c.path === '/v1/checkout/sessions').map((c) => c.headers['idempotency-key']);
    expect(keys).toHaveLength(3);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[0]).toMatch(/^[0-9a-f]{32}$/);
    expect(keys[0]).toBe(await checkoutKey(uid, 'subscription', attempt));
    expect(keys[2]).not.toBe(keys[0]);
    expect(calls.find((c) => c.path === '/v1/customers')?.headers['idempotency-key']).toBe(`customer:${uid}`);
  });

  it('derives idempotency keys from the purchase kind and attempt, never sharing one between top-ups and subscriptions', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db);
    const calls = stripeStub();
    const post = (path: string, body: Record<string, unknown>) =>
      app.request(path, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) }, sessionEnv(db));
    const first = crypto.randomUUID();
    const second = crypto.randomUUID();
    expect((await post('/api/billing/topup', { micros: 10000000, attemptId: first })).status).toBe(200);
    expect((await post('/api/billing/topup', { micros: 10000000, attemptId: first })).status).toBe(200);
    expect((await post('/api/billing/topup', { micros: 25000000, attemptId: second })).status).toBe(200);
    expect((await post('/api/billing/checkout', { plan: 'pro', attemptId: first })).status).toBe(200);
    const sessions = calls.filter((c) => c.path === '/v1/checkout/sessions');
    expect(sessions).toHaveLength(4);
    const [fiveA, fiveB, twentyFive, subscription] = sessions.map((c) => c.headers['idempotency-key']);
    expect(fiveA).toBe(fiveB);
    expect(fiveA).toBe(await checkoutKey(uid, 'topup', first));
    expect(twentyFive).toBe(await checkoutKey(uid, 'topup', second));
    expect(subscription).toBe(await checkoutKey(uid, 'subscription', first));
    expect(fiveA).not.toBe(twentyFive);
    expect(fiveA).not.toBe(subscription);
  });

  it('rejects checkout and top-up requests without a valid checkout attempt id', async () => {
    const db = await createTestD1();
    const { app, cookie } = await signInUser(db);
    const calls = stripeStub();
    const post = (path: string, body: Record<string, unknown>) =>
      app.request(path, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) }, sessionEnv(db));
    for (const attemptId of [undefined, '', 'attempt-1', '0b6f1a4e-2c3d-1e5f-8a7b-9c0d1e2f3a4b', 42]) {
      const checkout = await post('/api/billing/checkout', { plan: 'pro', attemptId });
      expect(checkout.status).toBe(422);
      expect(await checkout.json()).toEqual({ error: 'invalid checkout attempt' });
      const topup = await post('/api/billing/topup', { micros: 10000000, attemptId });
      expect(topup.status).toBe(422);
      expect(await topup.json()).toEqual({ error: 'invalid checkout attempt' });
    }
    expect(calls).toHaveLength(0);
  });

  it('validates topup bounds and starts a payment checkout in EUR cents with the right metadata', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db);
    const calls = stripeStub();
    const ok = await app.request('/api/billing/topup', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ micros: 10000000, attemptId: crypto.randomUUID() })
    }, sessionEnv(db));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ url: 'https://checkout.stripe.com/c/pay/cs_1' });
    expect(calls.map((c) => c.path)).toEqual([`/v1/prices/${PRO_PRICE}`, '/v1/customers', '/v1/checkout/sessions']);
    const session = calls[2].body;
    expect(session.get('mode')).toBe('payment');
    expect(session.get('customer')).toBe('cus_new');
    expect(session.get('line_items[0][price_data][currency]')).toBe('eur');
    expect(session.get('line_items[0][price_data][unit_amount]')).toBe('1000');
    expect(session.get('line_items[0][price_data][product_data][name]')).toBe('Testosaurus prepaid usage credits');
    expect(session.get('line_items[0][price_data][product_data][tax_code]')).toBe('txcd_10103001');
    expect(session.get('payment_intent_data[metadata][micros]')).toBe('10000000');
    expect(session.get('metadata[kind]')).toBe('topup');
    expect(session.get('metadata[micros]')).toBe('10000000');
    expect(session.get('metadata[userId]')).toBe(uid);

    const invalid: unknown[] = [undefined, 0, 999999, 1000000, 4999999, 5000000, 9990000, 10000001, 10000000001, -1, 'abc', 1.5];
    for (const micros of invalid) {
      const body = micros === undefined ? { attemptId: crypto.randomUUID() } : { micros, attemptId: crypto.randomUUID() };
      const res = await app.request('/api/billing/topup', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify(body)
      }, sessionEnv(db));
      expect(res.status).toBe(422);
      expect(await res.json()).toEqual({ error: 'invalid topup amount' });
    }
    expect(calls.filter((c) => c.path === '/v1/checkout/sessions')).toHaveLength(1);
  });

  it('needs no billing profile and sends exactly the Pro parameters of the design', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db);
    const calls = stripeStub();
    const res = await app.request('/api/billing/checkout', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ plan: 'pro', attemptId: crypto.randomUUID() })
    }, sessionEnv(db));
    expect(res.status).toBe(200);
    const session = calls.find((call) => call.path === '/v1/checkout/sessions')!.body;
    expect([...session.keys()].sort()).toEqual([
      'cancel_url', 'client_reference_id', 'customer', 'integration_identifier', 'line_items[0][price]', 'line_items[0][quantity]', 'managed_payments[enabled]',
      'metadata[kind]', 'metadata[plan]', 'metadata[userId]', 'mode', 'subscription_data[metadata][kind]', 'subscription_data[metadata][plan]', 'subscription_data[metadata][userId]', 'success_url'
    ]);
    expect(session.get('metadata[userId]')).toBe(uid);
  });

  it('needs no billing profile and sends exactly the top-up parameters of the design', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db);
    const calls = stripeStub();
    const res = await app.request('/api/billing/topup', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ micros: 10_000_000, attemptId: crypto.randomUUID() })
    }, sessionEnv(db));
    expect(res.status).toBe(200);
    const session = calls.find((call) => call.path === '/v1/checkout/sessions')!.body;
    expect([...session.keys()].sort()).toEqual([
      'cancel_url', 'customer', 'integration_identifier', 'line_items[0][price_data][currency]', 'line_items[0][price_data][product_data][name]',
      'line_items[0][price_data][product_data][tax_code]', 'line_items[0][price_data][tax_behavior]', 'line_items[0][price_data][unit_amount]', 'line_items[0][quantity]',
      'managed_payments[enabled]', 'metadata[kind]', 'metadata[micros]', 'metadata[userId]', 'mode', 'payment_intent_data[metadata][kind]',
      'payment_intent_data[metadata][micros]', 'payment_intent_data[metadata][userId]', 'success_url'
    ]);
    expect(session.get('metadata[userId]')).toBe(uid);
  });

  it('refuses a top-up of EUR 9.99 and accepts EUR 10', async () => {
    const db = await createTestD1();
    const { app, cookie } = await signInUser(db);
    const calls = stripeStub();
    const post = (micros: number) => app.request('/api/billing/topup', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ micros, attemptId: crypto.randomUUID() })
    }, sessionEnv(db));
    const tooSmall = await post(9_990_000);
    expect(tooSmall.status).toBe(422);
    expect(await tooSmall.json()).toEqual({ error: 'invalid topup amount' });
    expect(calls).toHaveLength(0);
    expect((await post(10_000_000)).status).toBe(200);
  });

  it.each([
    ['GET', '/api/billing/funding'],
    ['POST', '/api/billing/funding/settings'],
    ['GET', '/api/billing/accounting'],
    ['GET', '/api/operator/accounting']
  ])('no longer serves %s %s', async (method, path) => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db);
    const res = await app.request(path, { method, headers: { 'content-type': 'application/json', cookie }, ...(method === 'POST' ? { body: '{}' } : {}) }, sessionEnv(db, { OPERATOR_USER_IDS: uid }));
    expect(res.status).toBe(404);
  });

  it.each([
    ['pro', '/api/billing/checkout', { plan: 'pro' }],
    ['top-up', '/api/billing/topup', { micros: 10_000_000 }]
  ])('expires a %s session Stripe created without Managed Payments and never returns its url', async (_name, path, payload) => {
    for (const managedPayments of [undefined, { enabled: false }]) {
      const db = await createTestD1();
      const { app, cookie } = await signInUser(db);
      const calls = stripeStub({ session: { id: 'cs_1', url: 'https://checkout.stripe.com/c/pay/cs_1', ...(managedPayments ? { managed_payments: managedPayments } : {}) } });
      const res = await app.request(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ ...payload, attemptId: crypto.randomUUID() })
      }, sessionEnv(db));
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: 'billing not configured' });
      expect(calls.filter((c) => c.path === '/v1/checkout/sessions/cs_1/expire')).toHaveLength(1);
      vi.unstubAllGlobals();
    }
  });

  it.each([
    ['pro', '/api/billing/checkout', { plan: 'pro' }],
    ['top-up', '/api/billing/topup', { micros: 10_000_000 }]
  ])('returns the url of a %s session created with Managed Payments and expires nothing', async (_name, path, payload) => {
    const db = await createTestD1();
    const { app, cookie } = await signInUser(db);
    const calls = stripeStub();
    const res = await app.request(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ ...payload, attemptId: crypto.randomUUID() })
    }, sessionEnv(db));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ url: 'https://checkout.stripe.com/c/pay/cs_1' });
    expect(calls.filter((c) => c.path.endsWith('/expire'))).toHaveLength(0);
  });

  it('answers 404 for the portal until the user has a stored customer and then returns a portal url', async () => {
    const db = await createTestD1();
    const { app, cookie } = await signInUser(db);
    const calls = stripeStub();
    const missing = await app.request('/api/billing/portal', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: '{}'
    }, sessionEnv(db));
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: 'no billing customer' });
    expect(calls).toHaveLength(0);
    await app.request('/api/billing/checkout', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ plan: 'pro', attemptId: crypto.randomUUID() })
    }, sessionEnv(db));
    const portal = await app.request('/api/billing/portal', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: '{}'
    }, sessionEnv(db));
    expect(portal.status).toBe(200);
    expect(await portal.json()).toEqual({ url: 'https://billing.stripe.com/session/bps_1' });
    const portalCall = calls.find((c) => c.path === '/v1/billing_portal/sessions');
    expect(portalCall).toBeDefined();
    expect(portalCall?.body.get('customer')).toBe('cus_new');
    expect(portalCall?.body.get('return_url')).toBe(`${BILLING_BASE}/dashboard/`);
  });

  it('reports plan, balance, and customer presence from billing state', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db);
    const fresh = await app.request('/api/billing/state', { headers: { cookie } }, sessionEnv(db));
    expect(fresh.status).toBe(200);
    expect(await fresh.json()).toMatchObject({ plan: 'free', balanceMicros: 0, hasCustomer: false, billingMode: 'sandbox', purchasesAllowed: true, communityDiscount: null });
    await upsertStripeCustomer(db, uid, 'cus_1');
    await applyPlanSync(db, uid, 'pro', 'sub_1');
    const upgraded = await app.request('/api/billing/state', { headers: { cookie } }, sessionEnv(db));
    expect(await upgraded.json()).toMatchObject({ plan: 'pro', balanceMicros: 0, hasCustomer: true, access: { kind: 'standard', commercialPlan: 'pro', effectivePlan: 'pro' } });
  });

  it('blocks purchases with 503 in beta billing mode and reports purchases as unavailable', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db);
    await upsertStripeCustomer(db, uid, 'cus_1');
    const calls = stripeStub();
    const betaEnv = sessionEnv(db, { BILLING_MODE: undefined });
    const post = (path: string, body: Record<string, unknown>) =>
      app.request(path, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) }, betaEnv);
    for (const res of [
      await post('/api/billing/checkout', { plan: 'pro', attemptId: crypto.randomUUID() }),
      await post('/api/billing/topup', { micros: 10000000, attemptId: crypto.randomUUID() })
    ]) {
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: 'Purchases are unavailable during beta. No payment is required.' });
    }
    const portal = await post('/api/billing/portal', {});
    expect(portal.status).toBe(503);
    expect(await portal.json()).toEqual({ error: 'billing not configured' });
    const state = await app.request('/api/billing/state', { headers: { cookie } }, betaEnv);
    expect(await state.json()).toMatchObject({ billingMode: 'beta', purchasesAllowed: false });
    expect(calls).toHaveLength(0);
  });

  it('blocks purchases with 403 for an owner with sponsored access', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db);
    const now = new Date().toISOString();
    await db.prepare("INSERT INTO account_access (owner_id, kind, starts_at, expires_at, created_by, updated_at) VALUES (?, 'beta', ?, ?, 'test', ?)")
      .bind(uid, now, new Date(Date.now() + 86_400_000).toISOString(), now)
      .run();
    const calls = stripeStub();
    const res = await app.request('/api/billing/checkout', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ plan: 'pro', attemptId: crypto.randomUUID() })
    }, sessionEnv(db));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'This account has sponsored access and cannot make purchases.' });
    const state = await app.request('/api/billing/state', { headers: { cookie } }, sessionEnv(db));
    expect(await state.json()).toMatchObject({ plan: 'pro', purchasesAllowed: false, access: { kind: 'beta', commercialPlan: 'free' } });
    expect(calls).toHaveLength(0);
  });

  it('opens the billing portal for a sponsored account that still has a Stripe customer', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db);
    const now = new Date().toISOString();
    await upsertStripeCustomer(db, uid, 'cus_beta');
    await db.prepare("INSERT INTO account_access (owner_id, kind, starts_at, expires_at, created_by, updated_at) VALUES (?, 'beta', ?, ?, 'test', ?)")
      .bind(uid, now, new Date(Date.now() + 86_400_000).toISOString(), now)
      .run();
    const calls = stripeStub();
    const res = await app.request('/api/billing/portal', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: '{}' }, sessionEnv(db));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ url: 'https://billing.stripe.com/session/bps_1' });
    expect(calls.find((c) => c.path === '/v1/billing_portal/sessions')?.body.get('customer')).toBe('cus_beta');
  });

  it('rate limits the money routes at 5/min and answers 429 on the 6th call', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db);
    const calls = stripeStub();
    let used = 0;
    const limiter = { limit: vi.fn().mockImplementation(async () => ({ success: used++ < 5 })) };
    const env = sessionEnv(db, { BILLING_LIMITER: limiter });
    for (let i = 0; i < 5; i++) {
      const res = await app.request('/api/billing/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ plan: 'pro', attemptId: crypto.randomUUID() })
      }, env);
      expect(res.status).toBe(200);
    }
    const sixth = await app.request('/api/billing/checkout', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ plan: 'pro', attemptId: crypto.randomUUID() })
    }, env);
    expect(sixth.status).toBe(429);
    expect(await sixth.json()).toEqual({ error: 'rate limited' });
    expect(limiter.limit).toHaveBeenCalledTimes(6);
    expect(limiter.limit).toHaveBeenCalledWith({ key: uid });
    expect(calls.filter((c) => c.path === '/v1/checkout/sessions')).toHaveLength(5);
  });
});

const PRICE_GUARD_ROUTES: Array<[string, string, Record<string, unknown>]> = [
  ['pro checkout', '/api/billing/checkout', { plan: 'pro' }],
  ['top-up', '/api/billing/topup', { micros: 10_000_000 }]
];

type PriceFixture = Record<string, any>;

const PRICE_GUARD_REFUSALS: Array<[string, (price: PriceFixture) => void]> = [
  ['tax_behavior is exclusive', (price) => { price.tax_behavior = 'exclusive'; }],
  ['unit_amount is 2899', (price) => { price.unit_amount = 2899; }],
  ['the currency is usd', (price) => { price.currency = 'usd'; }],
  ['currency_options lists gbp', (price) => { price.currency_options.gbp = { unit_amount: 2500, tax_behavior: 'inclusive' }; }],
  ['the product tax code is txcd_10000000', (price) => { price.product.tax_code = 'txcd_10000000'; }],
  ['the price is live in sandbox mode', (price) => { price.livemode = true; }],
  ['the product is another product', (price) => { price.product.id = 'prod_other'; }],
  ['the interval is a year', (price) => { price.recurring.interval = 'year'; }],
  ['the interval count is 3', (price) => { price.recurring.interval_count = 3; }],
  ['the price is one-time', (price) => { price.recurring = null; }]
];

function stripeWrites(calls: StripeCall[]): string[] {
  return calls.map((call) => call.path).filter((path) => path === '/v1/customers' || path.startsWith('/v1/checkout/sessions'));
}

async function postRoute(db: D1Database, path: string, payload: Record<string, unknown>, env: Env = sessionEnv(db)): Promise<Response> {
  const { app, cookie } = await signInUser(db);
  return app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ ...payload, attemptId: crypto.randomUUID() })
  }, env);
}

describe('price guard', () => {
  describe.each(PRICE_GUARD_ROUTES)('%s', (_name, path, payload) => {
    it.each(PRICE_GUARD_REFUSALS)('answers 503 and creates nothing when %s', async (_condition, mutate) => {
      const db = await createTestD1();
      const price = loadStripeFixture('pricePro');
      mutate(price);
      const calls = stripeStub({ price });
      const res = await postRoute(db, path, payload);
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: 'billing not configured' });
      expect(stripeWrites(calls)).toEqual([]);
    });

    it('answers 503 and creates nothing when the price is live in live mode but the env names the new price and Stripe returns the old exclusive one', async () => {
      const db = await createTestD1();
      const calls = stripeStub({ price: loadStripeFixture('liveOldPricePro') });
      const res = await postRoute(db, path, payload, sessionEnv(db, { BILLING_MODE: 'live', STRIPE_SECRET_KEY: 'rk_live_x', STRIPE_PRICE_PRO: LIVE_PRO_PRICE_FIXTURE.id, STRIPE_PRODUCT_PRO: LIVE_PRO_PRICE_FIXTURE.product.id }));
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: 'billing not configured' });
      expect(stripeWrites(calls)).toEqual([]);
    });

    it('answers 503 and creates nothing when the price is test-mode in live mode', async () => {
      const db = await createTestD1();
      const calls = stripeStub({ price: { ...loadStripeFixture('livePricePro'), livemode: false } });
      const res = await postRoute(db, path, payload, sessionEnv(db, { BILLING_MODE: 'live', STRIPE_SECRET_KEY: 'rk_live_x', STRIPE_PRICE_PRO: LIVE_PRO_PRICE_FIXTURE.id, STRIPE_PRODUCT_PRO: LIVE_PRO_PRICE_FIXTURE.product.id }));
      expect(res.status).toBe(503);
      expect(stripeWrites(calls)).toEqual([]);
    });

    it('answers 503 and creates nothing when Stripe does not know the price', async () => {
      const db = await createTestD1();
      const calls = stripeStub({ priceStatus: 404 });
      const res = await postRoute(db, path, payload);
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: 'billing not configured' });
      expect(stripeWrites(calls)).toEqual([]);
    });

    it('answers 503, names the status in the log and creates nothing when the key may not read prices', async () => {
      const db = await createTestD1();
      const calls = stripeStub({ priceStatus: 403 });
      const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const res = await postRoute(db, path, payload);
      expect(res.status).toBe(503);
      expect(stripeWrites(calls)).toEqual([]);
      expect(logged.mock.calls.map((call) => String(call[0])).some((line) => line.includes('"status":403'))).toBe(true);
      logged.mockRestore();
    });

    it('lets the sandbox price fixture through', async () => {
      const db = await createTestD1();
      const calls = stripeStub();
      const res = await postRoute(db, path, payload);
      expect(res.status).toBe(200);
      expect(calls[0].path).toBe(`/v1/prices/${PRO_PRICE}`);
      expect(calls[0].body.size).toBe(0);
    });

    it('lets the live price fixture through in live mode with a restricted live key', async () => {
      const db = await createTestD1();
      const calls = stripeStub({ price: loadStripeFixture('livePricePro') });
      const res = await postRoute(db, path, payload, sessionEnv(db, { BILLING_MODE: 'live', STRIPE_SECRET_KEY: 'rk_live_x', STRIPE_PRICE_PRO: LIVE_PRO_PRICE_FIXTURE.id, STRIPE_PRODUCT_PRO: LIVE_PRO_PRICE_FIXTURE.product.id }));
      expect(res.status).toBe(200);
      expect(stripeWrites(calls)).toContain('/v1/checkout/sessions');
    });
  });

  it('reads the price with the product and its currency options expanded', async () => {
    const db = await createTestD1();
    const calls = stripeStub();
    await postRoute(db, '/api/billing/topup', { micros: 10_000_000 });
    const priceRead = calls.find((call) => call.path.startsWith('/v1/prices/'));
    expect(priceRead?.query).toBe('?expand[]=product&expand[]=currency_options');
  });
});

describe('community checkout', () => {
  const COMMUNITY_COUPON = 'coupon_community';

  async function eligibleCommunityEnv(db: D1Database): Promise<{ app: Hono<AppContext>; cookie: string; env: Env }> {
    const { app, cookie, uid } = await signInUser(db, 'community-checkout@x.test');
    const dayMs = 86_400_000;
    await db.prepare("INSERT INTO community_discount_eligibility (owner_id, invitation_id, terms_version, percent_off, duration_months, claimed_at, beta_ends_at) VALUES (?, 'inv-1', 'v1', 30, 12, ?, ?)")
      .bind(uid, new Date(Date.now() - 30 * dayMs).toISOString(), new Date(Date.now() - 10 * dayMs).toISOString())
      .run();
    const env = sessionEnv(db, { STRIPE_COMMUNITY_COUPON_ID: COMMUNITY_COUPON, BILLING_LIVE_AVAILABLE_AT: new Date(Date.now() - dayMs).toISOString() });
    return { app, cookie, env };
  }

  async function checkout(app: Hono<AppContext>, cookie: string, env: Env): Promise<Response> {
    return app.request('/api/billing/checkout', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ plan: 'pro', attemptId: crypto.randomUUID() })
    }, env);
  }

  it('reads the Pro price exactly once and applies the community coupon', async () => {
    const db = await createTestD1();
    const { app, cookie, env } = await eligibleCommunityEnv(db);
    const calls = stripeStub();
    const res = await checkout(app, cookie, env);
    expect(res.status).toBe(200);
    expect(calls.filter((call) => call.path.startsWith('/v1/prices/'))).toHaveLength(1);
    expect(calls.some((call) => call.path.startsWith(`/v1/coupons/${COMMUNITY_COUPON}`))).toBe(true);
    const session = calls.find((call) => call.path === '/v1/checkout/sessions');
    expect(session?.body.get('discounts[0][coupon]')).toBe(COMMUNITY_COUPON);
  });

  it('answers 503 after one price read and creates nothing when the price fails the guard', async () => {
    const db = await createTestD1();
    const { app, cookie, env } = await eligibleCommunityEnv(db);
    const price = loadStripeFixture('pricePro');
    price.tax_behavior = 'exclusive';
    const calls = stripeStub({ price });
    const res = await checkout(app, cookie, env);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'billing not configured' });
    expect(calls.filter((call) => call.path.startsWith('/v1/prices/'))).toHaveLength(1);
    expect(stripeWrites(calls)).toEqual([]);
  });
});

describe('community discount deadline', () => {
  async function seedCommunityOwner(db: D1Database, storedRedeemBy: string | null): Promise<{ app: Hono<AppContext>; cookie: string }> {
    const { app, cookie, uid } = await signInUser(db, 'community@x.test');
    await db.prepare("INSERT INTO community_discount_eligibility (owner_id, invitation_id, terms_version, percent_off, duration_months, claimed_at, beta_ends_at) VALUES (?, 'inv-1', 'v1', 30, 12, '2026-06-01T00:00:00.000Z', '2026-06-15T00:00:00.000Z')").bind(uid).run();
    if (storedRedeemBy) await db.prepare("INSERT INTO community_discount_redemptions (owner_id, environment, redeem_by) VALUES (?, 'sandbox', ?)").bind(uid, storedRedeemBy).run();
    return { app, cookie };
  }

  async function redeemBy(app: Hono<AppContext>, cookie: string, db: D1Database, availableAt: string): Promise<string | null> {
    const res = await app.request('/api/billing/state', { headers: { cookie } }, sessionEnv(db, { BILLING_LIVE_AVAILABLE_AT: availableAt }));
    return ((await res.json()) as { communityDiscount: { redeemBy: string | null } }).communityDiscount.redeemBy;
  }

  it('raises a stored 2026-12-14 deadline to the later availability plus 90 days', async () => {
    const db = await createTestD1();
    const { app, cookie } = await seedCommunityOwner(db, '2026-12-14T00:00:00.000Z');
    expect(await redeemBy(app, cookie, db, '2026-12-20T00:00:00.000Z')).toBe('2027-03-20T00:00:00.000Z');
  });

  it('stores availability plus 90 days on the first read when billing opens after the beta ended', async () => {
    const db = await createTestD1();
    const { app, cookie } = await seedCommunityOwner(db, null);
    expect(await redeemBy(app, cookie, db, '2026-12-20T00:00:00.000Z')).toBe('2027-03-20T00:00:00.000Z');
  });

  it('never shortens a stored deadline', async () => {
    const db = await createTestD1();
    const { app, cookie } = await seedCommunityOwner(db, '2027-06-01T00:00:00.000Z');
    expect(await redeemBy(app, cookie, db, '2026-12-20T00:00:00.000Z')).toBe('2027-06-01T00:00:00.000Z');
  });
});

describe('billing money-route to webhook flow', () => {
  it('flips the plan to pro after a route checkout completes via webhook', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'flow@x.test');
    const calls = stripeStub();
    const checkout = await app.request('/api/billing/checkout', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ plan: 'pro', attemptId: crypto.randomUUID() })
    }, sessionEnv(db));
    expect(checkout.status).toBe(200);
    expect(calls.some((c) => c.path === '/v1/customers')).toBe(true);
    const event = checkoutSessionEvent({
      id: 'cs_flow_sub',
      mode: 'subscription',
      customer: 'cus_new',
      subscription: 'sub_flow',
      metadata: { kind: 'subscription', plan: 'pro', userId: uid }
    });
    const webhook = await postWebhook(sessionEnv(db), event);
    expect(webhook.status).toBe(200);
    expect(calls.some((c) => c.path === '/v1/subscriptions/sub_flow')).toBe(true);
    expect(await planOf(db, uid)).toBe('pro');
    expect(await getBillingState(db, uid)).toMatchObject({
      plan: 'pro',
      stripeCustomerId: 'cus_new',
      stripeSubscriptionId: 'sub_flow'
    });
  });

  it('credits a route top-up exactly once even across duplicate webhook deliveries', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'flow2@x.test');
    const calls = stripeStub();
    const topup = await app.request('/api/billing/topup', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ micros: 10000000, attemptId: crypto.randomUUID() })
    }, sessionEnv(db));
    expect(topup.status).toBe(200);
    expect(calls.some((c) => c.path === '/v1/checkout/sessions')).toBe(true);
    const first = topupEvent(uid);
    const duplicate = topupEvent(uid);
    const webhookEnv = sessionEnv(db);
    await postWebhook(webhookEnv, first);
    await postWebhook(webhookEnv, duplicate);
    expect((await getBillingState(db, uid))?.balanceMicros).toBe(TOPUP_MICROS);
    const topups = (await db.prepare('SELECT COUNT(*) AS c FROM billing_topups').bind().first()) as { c: number };
    expect(Number(topups.c)).toBe(1);
  });
});

function offerEnv(db: D1Database, overrides: Record<string, unknown> = {}): Env {
  return makeEnv(db, { STRIPE_PRICE_PRO: PRO_PRICE, STRIPE_PRODUCT_PRO: PRO_PRODUCT, ...overrides });
}

function stripeObjects(routes: Record<string, unknown>): string[] {
  const requested: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
    const key = `${init?.method ?? 'GET'} ${url.pathname}`;
    requested.push(`${key}${url.search}`);
    return key in routes ? jsonResponse(routes[key]) : jsonResponse({ error: { message: `unexpected ${key}` } }, 404);
  }));
  return requested;
}

async function seedWaitingReferral(db: D1Database, uid: string): Promise<void> {
  const referrer = await seedUser(db, `referrer-${uid}@x.test`, 'password123', 'Referrer');
  await db.prepare('UPDATE user SET emailVerified = 1 WHERE id IN (?, ?)').bind(uid, referrer).run();
  const acceptedAt = new Date(Date.now() - 86_400_000).toISOString();
  await db.prepare(`INSERT INTO referral_attributions (owner_id, id, signup_email, referrer_id, program, program_environment, terms_version, reward_micros, friend_reward_micros, hold_days, promo_expiry_days, monthly_limit, budget_reserved_micros, accepted_at, claimed_at, state)
    VALUES (?, ?, 'pro@x.test', ?, 'paid', 'sandbox', 'v1', 5000000, 5000000, 14, 180, 5, 0, ?, ?, 'waiting')`).bind(uid, `ref-${uid}`, referrer, acceptedAt, acceptedAt).run();
}

describe('paid offers on the webhook', () => {
  function serveInvoicePurchase(event: FixtureObject, ids: { paymentIntent: string; charge: string }): { paidAt: number } {
    const invoice = event.data.object;
    const paidAt = Math.floor(Date.now() / 1000) - 60;
    invoice.status_transitions.paid_at = paidAt;
    const payments = loadStripeFixture('proInvoicePayments');
    payments.data[0].invoice = invoice.id;
    payments.data[0].amount_paid = invoice.amount_paid;
    payments.data[0].payment.payment_intent = ids.paymentIntent;
    const intent = loadStripeFixture('proPaymentIntent');
    intent.id = ids.paymentIntent;
    intent.customer = invoice.customer;
    intent.amount_received = invoice.amount_paid;
    intent.latest_charge = { ...loadStripeFixture('proCharge'), id: ids.charge, customer: invoice.customer, amount: invoice.amount_paid, amount_captured: invoice.amount_paid };
    stripeObjects({
      [`GET /v1/invoices/${invoice.id}`]: invoice,
      [`GET /v1/prices/${PRO_PRICE}`]: loadStripeFixture('pricePro'),
      'GET /v1/invoice_payments': payments,
      [`GET /v1/payment_intents/${ids.paymentIntent}`]: intent,
      'GET /v1/invoices': { has_more: false, data: [{ id: invoice.id, livemode: false, amount_paid: invoice.amount_paid, parent: { type: 'subscription_details' } }] }
    });
    return { paidAt };
  }

  async function seedOwnerOfInvoice(db: D1Database, event: FixtureObject): Promise<string> {
    const invoice = event.data.object;
    const uid = await seedUser(db, `${invoice.customer}@x.test`, 'password123', 'Pro');
    await upsertStripeCustomer(db, uid, invoice.customer);
    await applyPlanSync(db, uid, 'pro', invoice.parent.subscription_details.subscription);
    invoice.parent.subscription_details.metadata.userId = uid;
    return uid;
  }

  it('holds the referral on the first Pro invoice of the S5 fixtures, once across replays', async () => {
    const db = await createTestD1();
    const event = loadStripeFixture('proInvoicePaid');
    const uid = await seedOwnerOfInvoice(db, event);
    await seedWaitingReferral(db, uid);
    serveInvoicePurchase(event, { paymentIntent: PRO_PAYMENT_INTENT, charge: PRO_CHARGE });
    expect((await postWebhook(offerEnv(db), event)).status).toBe(200);
    expect((await postWebhook(offerEnv(db), event)).status).toBe(200);
    const holds = await db.prepare('SELECT invoice_id, charge_id, amount_paid, state FROM paid_referral_holds WHERE owner_id = ?').bind(uid).all();
    expect(holds.results).toEqual([{ invoice_id: event.data.object.id, charge_id: PRO_CHARGE, amount_paid: 2900, state: 'pending' }]);
    expect(await auditOutcomes(db, event.id)).toEqual(['ignored']);
  });

  it('holds the referral for a pound-paying buyer whose invoice stays in EUR', async () => {
    const db = await createTestD1();
    const event = loadStripeFixture('proInvoicePaidGbp');
    const uid = await seedOwnerOfInvoice(db, event);
    await seedWaitingReferral(db, uid);
    serveInvoicePurchase(event, { paymentIntent: 'pi_syn_pro_gb', charge: 'ch_syn_pro_gb' });
    expect((await postWebhook(offerEnv(db), event)).status).toBe(200);
    const holds = await db.prepare('SELECT invoice_id, charge_id, amount_paid FROM paid_referral_holds WHERE owner_id = ?').bind(uid).all();
    expect(holds.results).toEqual([{ invoice_id: event.data.object.id, charge_id: 'ch_syn_pro_gb', amount_paid: 2900 }]);
  });

  it('records the community redemption of the first discounted invoice, once across replays', async () => {
    const db = await createTestD1();
    const event = loadStripeFixture('communityInvoicePaid');
    const uid = await seedOwnerOfInvoice(db, event);
    await db.prepare("INSERT INTO community_discount_redemptions (owner_id, environment, checkout_attempt_id, checkout_created_at) VALUES (?, 'sandbox', 'syn-community-attempt', ?)").bind(uid, new Date().toISOString()).run();
    const { paidAt } = serveInvoicePurchase(event, { paymentIntent: 'pi_syn_community', charge: 'ch_syn_community' });
    expect((await postWebhook(offerEnv(db), event)).status).toBe(200);
    expect((await postWebhook(offerEnv(db), event)).status).toBe(200);
    const redemption = await db.prepare('SELECT activated_at, invoice_id, subscription_id FROM community_discount_redemptions WHERE owner_id = ?').bind(uid).first<{ activated_at: string | null; invoice_id: string | null; subscription_id: string | null }>();
    expect(redemption).toEqual({ activated_at: new Date(paidAt * 1000).toISOString(), invoice_id: event.data.object.id, subscription_id: event.data.object.parent.subscription_details.subscription });
    expect(await auditOutcomes(db, event.id)).toEqual(['ignored']);
  });

  it.each([
    ['a Romanian buyer', 'topupCompletedRo', 'topupInvoicePaidRo'],
    ['a pound-paying buyer', 'topupCompletedGbp', 'topupInvoicePaidGbp']
  ] as const)('treats the invoice Managed Payments issues for the top-up of %s as no Pro invoice', async (_buyer, completedKey, invoiceKey) => {
    const db = await createTestD1();
    const uid = await seedUser(db, `${invoiceKey}@x.test`, 'password123', 'Topup');
    await seedWaitingReferral(db, uid);
    const env = offerEnv(db);
    expect((await postWebhook(env, topupEvent(uid, undefined, nextEventId(), completedKey))).status).toBe(200);
    const invoiceEvent = loadStripeFixture(invoiceKey);
    const invoice = invoiceEvent.data.object;
    expect(invoice.billing_reason).toBe('manual');
    expect(invoice.parent).toBeNull();
    const requested = stripeObjects({ [`GET /v1/invoices/${invoice.id}`]: invoice });
    expect((await postWebhook(env, invoiceEvent)).status).toBe(200);
    expect(requested).toEqual([`GET /v1/invoices/${invoice.id}`]);
    expect(await auditOutcomes(db, invoiceEvent.id)).toEqual(['ignored']);
    expect(await isEventProcessed(db, invoiceEvent.id)).toBe(true);
    expect(await planOf(db, uid)).toBe('free');
    expect(await balanceOf(db, uid)).toBe(TOPUP_MICROS);
    expect(Number(((await db.prepare('SELECT COUNT(*) AS c FROM paid_referral_holds WHERE owner_id = ?').bind(uid).first()) as { c: number }).c)).toBe(0);
    expect((await db.prepare('SELECT state FROM referral_attributions WHERE owner_id = ?').bind(uid).first<{ state: string }>())?.state).toBe('waiting');
  });

  it('reverses a paid referral hold on a refund and still writes the one audit row of the switch', async () => {
    const db = await createTestD1();
    const uid = await seedProUser(db);
    await seedWaitingReferral(db, uid);
    const now = new Date().toISOString();
    await db.prepare(`INSERT INTO paid_referral_holds (owner_id, environment, referrer_id, customer_id, invoice_id, subscription_id, charge_id, amount_paid, paid_at, release_at, state)
      SELECT owner_id, 'sandbox', referrer_id, 'cus_1', 'in_first', 'sub_1', 'ch_first', 2900, ?, ?, 'pending' FROM referral_attributions WHERE owner_id = ?`).bind(now, now, uid).run();
    const requested = stripeObjects({});
    const event = { id: nextEventId(), object: 'event', type: 'charge.refunded', livemode: false, data: { object: { object: 'charge', id: 'ch_first', customer: 'cus_1', amount_refunded: 2900, livemode: false } } };
    expect((await postWebhook(offerEnv(db), event)).status).toBe(200);
    expect((await db.prepare('SELECT state FROM paid_referral_holds WHERE owner_id = ?').bind(uid).first<{ state: string }>())?.state).toBe('cancelled');
    expect(await auditOutcomes(db, event.id)).toEqual(['refund-not-topup']);
    expect(requested).toEqual([]);
  });
});

describe('webhooks for deleted owners', () => {
  it('acknowledges a checkout for a deleted owner with an audit row and one operator email', async () => {
    const db = await createTestD1();
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const env = makeEnv(db, { EMAIL: { send }, OPERATOR_EMAIL: 'ops@x.test' });
    const event = topupEvent('deleted-user', (object) => { object.id = 'cs_gone'; object.customer = 'cus_gone'; });
    const first = await postWebhook(env, event);
    expect(first.status).toBe(200);
    const second = await postWebhook(env, event);
    expect(second.status).toBe(200);
    expect(await auditOutcomes(db, event.id as string)).toEqual(['deleted-owner-event']);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toMatchObject({ to: 'ops@x.test' });
    expect(String((send.mock.calls[0][0] as { text: string }).text)).toContain('cs_gone');
    expect(Number(((await db.prepare('SELECT COUNT(*) AS c FROM billing_state').first()) as { c: number }).c)).toBe(0);
  });

  it('sends the deleted-account mail without a review line or button', async () => {
    const db = await createTestD1();
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const env = makeEnv(db, { EMAIL: { send }, OPERATOR_EMAIL: 'ops@x.test' });
    const res = await postWebhook(env, topupEvent('deleted-user', (object) => { object.id = 'cs_gone_link'; object.customer = 'cus_gone'; }));
    expect(res.status).toBe(200);
    const mail = send.mock.calls[0][0] as { subject: string; text: string; html: string };
    expect(mail.subject).toBe('Stripe payment for a deleted account');
    expect(mail.html).not.toContain('<a ');
    expect(mail.html).not.toContain('Review accounting');
    expect(mail.text).toContain('Nothing was credited. Review the payment in Stripe and refund it if it was collected.');
    expect(mail.text).not.toContain('settings → billing & usage');
  });

  it('cancels the subscription a deleted owner started and tells the operator, without a foreign-key failure', async () => {
    const db = await createTestD1();
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const env = makeEnv(db, { EMAIL: { send }, OPERATOR_EMAIL: 'ops@x.test' });
    const stripe: Array<{ method: string; path: string; headers: Record<string, string>; body: string }> = [];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
      stripe.push({ method: init?.method ?? 'GET', path: url.pathname, headers: (init?.headers as Record<string, string> | undefined) ?? {}, body: typeof init?.body === 'string' ? init.body : '' });
      return new Response(JSON.stringify({ id: 'sub_gone', status: 'canceled', livemode: false }), { status: 200, headers: { 'content-type': 'application/json' } });
    }));
    const event = checkoutSessionEvent({ id: 'cs_gone_sub', mode: 'subscription', customer: 'cus_gone', subscription: 'sub_gone', amount_total: 2900, currency: 'eur', client_reference_id: 'deleted-user', metadata: { kind: 'subscription', plan: 'pro', userId: 'deleted-user' } });
    const res = await postWebhook(env, event);
    expect(res.status).toBe(200);
    expect(stripe.map((call) => `${call.method} ${call.path}`)).toEqual(['DELETE /v1/subscriptions/sub_gone']);
    expect(stripe[0].headers['idempotency-key']).toBe('deleted-owner:sub_gone');
    expect(new URLSearchParams(stripe[0].body).get('prorate')).toBe('false');
    expect(await auditOutcomes(db, event.id as string)).toEqual(['deleted-owner-event']);
    const audit = await db.prepare("SELECT payload_json FROM billing_audit WHERE json_extract(payload_json, '$.eventId') = ?").bind(event.id).first<{ payload_json: string }>();
    expect(JSON.parse(audit!.payload_json)).toMatchObject({ subscription: 'sub_gone', subscriptionCanceled: true });
    expect(send).toHaveBeenCalledTimes(1);
    expect(String((send.mock.calls[0][0] as { text: string }).text)).toContain('Subscription sub_gone was cancelled so it does not renew.');
    vi.unstubAllGlobals();
  });

  it('tells the operator to cancel the subscription when Stripe refuses the cancellation', async () => {
    const db = await createTestD1();
    const send = vi.fn().mockResolvedValue({ messageId: 'm1' });
    const env = makeEnv(db, { EMAIL: { send }, OPERATOR_EMAIL: 'ops@x.test' });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { message: 'down' } }), { status: 500, headers: { 'content-type': 'application/json' } })));
    const event = checkoutSessionEvent({ id: 'cs_gone_sub2', mode: 'subscription', customer: 'cus_gone', subscription: 'sub_gone2', client_reference_id: 'deleted-user', metadata: { kind: 'subscription', plan: 'pro', userId: 'deleted-user' } });
    const res = await postWebhook(env, event);
    expect(res.status).toBe(200);
    expect(await auditOutcomes(db, event.id as string)).toEqual(['deleted-owner-event']);
    expect(String((send.mock.calls[0][0] as { text: string }).text)).toContain('Subscription sub_gone2 could not be cancelled and keeps renewing: cancel it in Stripe.');
    vi.unstubAllGlobals();
  });
});
