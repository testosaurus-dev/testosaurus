import { Hono } from 'hono';
import type { Context, MiddlewareHandler } from 'hono';
import type { D1Database } from '@cloudflare/workers-types';
import type { Env, SessionVars } from './types';
import {
  StripeRequestError,
  asString,
  createCheckoutSession,
  createPortalSession,
  managedPaymentsMissing,
  metadataOf,
  notifyOperator,
  stripeRequest,
  verifyStripeSignature,
  type CheckoutSessionOptions,
  type StripeCheckoutSession
} from './billing';
import type { Auth } from './auth';
import { requireOwner, sessionGuard } from './dashboard';
import {
  addTopupCredit,
  applyPlanSync,
  billingOwnerExists,
  clearStripeIds,
  findUserIdByStripeCustomer,
  getBillingState,
  isEventProcessed,
  recordBillingAudit,
  upsertStripeCustomer
} from './db/billing';
import { startSubscription, updateSubscription } from './db/subscriptions';
import { logError } from './log';
import {
  checkoutGrantsPro,
  managedPlan,
  planForSubscriptionStatus,
  readStripeSubscription,
  subscriptionEnded,
  subscriptionPeriodEnd,
  type SubscriptionSnapshot
} from './subscription-sync';
import { recordActivationEvent } from './db/activation';
import { handlePaidOfferWebhook } from './paid-referrals';
import { billingMode, billingPurchaseBlock, stripeConfigured, stripeEnvironmentAllowed } from './billing-mode';
import { resolveAccountAccess } from './account-access';
import { CommunityBillingError, ProPriceError, createCommunityCheckout, getCommunityDiscountState, readProPrice } from './community-billing';
import { HTTPException } from 'hono/http-exception';
import { requeueAfterCredit } from './skipped-requeue';
import { handleChargeRefunded, handleDisputeClosed, handleDisputeCreated } from './wallet-reversals';

type BillingApp = { Bindings: Env; Variables: SessionVars };

const PLAN_PRO = 'pro';
const TOPUP_MIN_MICROS = 10_000_000;
const TOPUP_MAX_MICROS = 10_000_000_000;

type StripeWebhookObject = {
  id?: unknown;
  customer?: unknown;
  client_reference_id?: unknown;
  mode?: unknown;
  subscription?: unknown;
  status?: unknown;
  payment_status?: unknown;
  currency?: unknown;
  amount_subtotal?: unknown;
  amount_total?: unknown;
  total_details?: unknown;
  payment_intent?: unknown;
  presentment_details?: unknown;
  livemode?: unknown;
  metadata?: unknown;
  items?: unknown;
};

type StripeWebhookEvent = {
  id?: unknown;
  type?: unknown;
  livemode?: unknown;
  data?: { object?: StripeWebhookObject };
};

function validCheckoutAttempt(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
}

async function checkoutIdempotencyKey(userId: string, kind: string, attemptId: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([userId, kind, attemptId])));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

async function resolveUserId(db: D1Database, object: StripeWebhookObject, metadata: Record<string, string>): Promise<string | null> {
  const fromMetadata = asString(metadata.userId);
  if (fromMetadata) return fromMetadata;
  const fromReference = asString(object.client_reference_id);
  if (fromReference) return fromReference;
  const customer = asString(object.customer);
  if (customer) return findUserIdByStripeCustomer(db, customer);
  return null;
}

function objectOf(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function integerOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : null;
}

function topupAmounts(object: StripeWebhookObject): { currency: string | null; amountSubtotal: number | null; amountTax: number | null; amountTotal: number | null } {
  return {
    currency: asString(object.currency),
    amountSubtotal: integerOrNull(object.amount_subtotal),
    amountTax: integerOrNull(objectOf(object.total_details).amount_tax),
    amountTotal: integerOrNull(object.amount_total)
  };
}

function strictTopupMicros(metadata: Record<string, string>, object: StripeWebhookObject): number | null {
  const { currency, amountSubtotal, amountTax, amountTotal } = topupAmounts(object);
  if (
    object.mode !== 'payment' ||
    object.payment_status !== 'paid' ||
    currency !== 'eur' ||
    metadata.kind !== 'topup' ||
    asString(object.payment_intent) === null ||
    metadata.micros === undefined ||
    !/^[1-9][0-9]*$/.test(metadata.micros)
  ) return null;
  const micros = Number(metadata.micros);
  if (!Number.isSafeInteger(micros) || micros % 10_000 !== 0) return null;
  if (amountSubtotal !== micros / 10_000 || objectOf(object.total_details).amount_discount !== 0 || amountTax === null || amountTotal !== amountSubtotal + amountTax) return null;
  return micros;
}

async function proPriceReady(env: Env): Promise<boolean> {
  try {
    await readProPrice(env);
    return true;
  } catch (error) {
    if (error instanceof ProPriceError) return false;
    throw error;
  }
}

async function cancelDeletedOwnerSubscription(env: Env, subscription: string): Promise<boolean> {
  try {
    await stripeRequest(env, `/v1/subscriptions/${encodeURIComponent(subscription)}`, { invoice_now: 'false', prorate: 'false' }, 'DELETE', `deleted-owner:${subscription}`);
    return true;
  } catch (error) {
    if (error instanceof StripeRequestError && error.status === 404) return true;
    console.error(JSON.stringify({ event: 'billing.deleted_owner_cancel_failed', subscription, status: error instanceof StripeRequestError ? error.status : null }));
    return false;
  }
}

async function recordDeletedOwnerEvent(
  c: Context<BillingApp>,
  eventId: string,
  type: string,
  userId: string,
  details: { kind: string; sessionId: string | null; paymentIntent: string | null; customer: string | null; subscription: string | null; amountTotal: unknown; currency: unknown }
): Promise<void> {
  const subscriptionCanceled = details.subscription ? await cancelDeletedOwnerSubscription(c.env, details.subscription) : null;
  await recordBillingAudit(c.env.DB, userId, 'stripe.event', { eventId, type, outcome: 'deleted-owner-event', ...details, subscriptionCanceled });
  console.error(JSON.stringify({ event: 'billing.deleted_owner_event', eventId, kind: details.kind }));
  await notifyOperator(c.env, 'Stripe payment for a deleted account', [
    `Stripe completed a ${details.kind} checkout for an account that has been deleted.`,
    `Event: ${eventId}`,
    `Checkout session: ${details.sessionId ?? 'unknown'}`,
    `Customer: ${details.customer ?? 'unknown'}`,
    `Amount: ${typeof details.amountTotal === 'number' ? (details.amountTotal / 100).toFixed(2) : 'unknown'} ${typeof details.currency === 'string' ? details.currency.toUpperCase() : ''}`.trim(),
    `Former account: ${userId}`,
    ...(details.subscription ? [subscriptionCanceled ? `Subscription ${details.subscription} was cancelled so it does not renew.` : `Subscription ${details.subscription} could not be cancelled and keeps renewing: cancel it in Stripe.`] : []),
    'Nothing was credited. Review the payment in Stripe and refund it if it was collected.'
  ]);
}

async function handleTopupCheckout(
  c: Context<BillingApp>,
  eventId: string,
  type: string,
  object: StripeWebhookObject
): Promise<void> {
  const db = c.env.DB;
  const metadata = metadataOf(object);
  const sessionId = asString(object.id);
  const paymentIntent = asString(object.payment_intent);
  if (object.payment_status !== 'paid') {
    await recordBillingAudit(db, null, 'stripe.event', { eventId, type, kind: 'topup', outcome: 'awaiting-payment', sessionId, paymentIntent });
    return;
  }
  const customer = asString(object.customer);
  const userId = await resolveUserId(db, object, metadata);
  if (userId && !(await billingOwnerExists(db, userId))) {
    await recordDeletedOwnerEvent(c, eventId, type, userId, { kind: 'topup', sessionId, paymentIntent, customer, subscription: null, amountTotal: object.amount_total, currency: object.currency });
    return;
  }
  const outcome = { eventId, type, kind: 'topup', sessionId, paymentIntent };
  if (!userId || sessionId === null) {
    await recordBillingAudit(db, null, 'stripe.event', { ...outcome, outcome: 'unresolved-user' });
    return;
  }
  const micros = strictTopupMicros(metadata, object);
  if (micros === null) {
    const amounts = topupAmounts(object);
    await recordBillingAudit(db, userId, 'stripe.event', { eventId, type, kind: metadata.kind ?? null, outcome: 'invalid-amount', sessionId, paymentIntent, ...amounts });
    console.error(JSON.stringify({ event: 'billing.topup_invalid_amount', eventId, sessionId }));
    await notifyOperator(c.env, 'Top-up payment did not match its credit', [
      `Event: ${eventId} (${type})`,
      `Checkout session: ${sessionId}`,
      `PaymentIntent: ${paymentIntent ?? 'unknown'}`,
      `Amounts: subtotal ${amounts.amountSubtotal ?? 'unknown'}, tax ${amounts.amountTax ?? 'unknown'}, total ${amounts.amountTotal ?? 'unknown'} ${amounts.currency?.toUpperCase() ?? ''}`.trim(),
      'Nothing was credited. Refund it in Stripe.'
    ]);
    return;
  }
  if (customer) await upsertStripeCustomer(db, userId, customer);
  const credited = await addTopupCredit(db, userId, micros, sessionId, paymentIntent ?? undefined);
  if (!credited) {
    await recordBillingAudit(db, userId, 'stripe.event', { ...outcome, outcome: 'duplicate-session', creditedMicros: 0 });
    return;
  }
  try {
    await recordActivationEvent(db, { userId, event: 'topup', meta: { micros } });
  } catch (err) {
    void err;
  }
  const presentmentCurrency = asString(objectOf(object.presentment_details).presentment_currency);
  await recordBillingAudit(db, userId, 'stripe.event', { ...outcome, outcome: 'credited', creditedMicros: micros, ...(presentmentCurrency ? { presentmentCurrency } : {}) });
  await requeueAfterCredit(c.env, userId);
}

async function handleSubscriptionCheckout(
  c: Context<BillingApp>,
  eventId: string,
  type: string,
  object: StripeWebhookObject
): Promise<'done' | 'retry'> {
  const db = c.env.DB;
  const metadata = metadataOf(object);
  const sessionId = asString(object.id);
  const customer = asString(object.customer);
  const subscription = asString(object.subscription);
  const userId = asString(metadata.userId);
  if (object.mode !== 'subscription' || metadata.kind !== 'subscription' || !userId) {
    await recordBillingAudit(db, null, 'stripe.event', { eventId, type, outcome: 'foreign-session', sessionId, mode: asString(object.mode), kind: metadata.kind ?? null, subscription, customer });
    await notifyOperator(c.env, 'Checkout session not created by Testosaurus', [
      `Event: ${eventId} (${type})`,
      `Checkout session: ${sessionId ?? 'unknown'}`,
      `Customer: ${customer ?? 'unknown'}`,
      `Subscription: ${subscription ?? 'none'}`,
      'No plan was changed. Check the price and cancel it in Stripe if it was sold.'
    ]);
    return 'done';
  }
  if (!(await billingOwnerExists(db, userId))) {
    await recordDeletedOwnerEvent(c, eventId, type, userId, { kind: 'subscription', sessionId, paymentIntent: null, customer, subscription, amountTotal: object.amount_total, currency: object.currency });
    return 'done';
  }
  const plan = asString(metadata.plan) ?? PLAN_PRO;
  if (plan !== PLAN_PRO) {
    await recordBillingAudit(db, userId, 'stripe.event', { eventId, type, kind: 'subscription', outcome: 'unknown-plan', plan });
    return 'done';
  }
  if (!subscription) {
    await recordBillingAudit(db, userId, 'stripe.event', { eventId, type, kind: 'subscription', outcome: 'missing-subscription', sessionId });
    return 'done';
  }
  let snapshot: SubscriptionSnapshot | null;
  try {
    snapshot = await readStripeSubscription(c.env, subscription);
  } catch (error) {
    await recordBillingAudit(db, userId, 'stripe.event', { retryEventId: eventId, type, kind: 'subscription', outcome: 'subscription-read-failed', sessionId, subscription });
    logError('billing.subscription_read_failed', error, { eventId, sessionId, subscription });
    return 'retry';
  }
  const rejection = async (outcome: string, reason: string, extra: Record<string, unknown> = {}): Promise<'done'> => {
    await recordBillingAudit(db, userId, 'stripe.event', { eventId, type, kind: 'subscription', outcome, sessionId, subscription, ...extra });
    await notifyOperator(c.env, 'Subscription checkout did not grant Pro', [
      `Event: ${eventId} (${type})`,
      `Checkout session: ${sessionId ?? 'unknown'}`,
      `Customer: ${customer ?? 'unknown'}`,
      `Subscription: ${subscription}`,
      `Reason: ${reason}`,
      'No plan was changed. Check the subscription in Stripe and refund or cancel it if it was sold.'
    ]);
    return 'done';
  };
  if (!snapshot) return rejection('subscription-not-found', 'Stripe does not know this subscription');
  const proPrice = c.env.STRIPE_PRICE_PRO;
  if (!proPrice || !snapshot.priceIds.includes(proPrice)) {
    return rejection('price-mismatch', `no item uses the Pro price (items: ${snapshot.priceIds.join(', ') || 'none'})`, { priceIds: snapshot.priceIds });
  }
  if (!checkoutGrantsPro(snapshot.status)) {
    await recordBillingAudit(db, userId, 'stripe.event', { eventId, type, kind: 'subscription', outcome: 'subscription-not-active', sessionId, subscription, status: snapshot.status });
    return 'done';
  }
  if (customer) await upsertStripeCustomer(db, userId, customer);
  await startSubscription(db, userId, { subscriptionId: snapshot.id, status: snapshot.status, currentPeriodEnd: snapshot.currentPeriodEnd });
  try {
    await recordActivationEvent(db, { userId, event: 'upgrade', meta: { plan } });
  } catch (err) {
    void err;
  }
  await recordBillingAudit(db, userId, 'stripe.event', { eventId, type, kind: 'subscription', outcome: 'plan-synced', plan, subscription, status: snapshot.status, currentPeriodEnd: snapshot.currentPeriodEnd });
  return 'done';
}

async function handleCheckoutCompleted(
  c: Context<BillingApp>,
  eventId: string,
  type: string,
  object: StripeWebhookObject
): Promise<'done' | 'retry'> {
  if (asString(object.mode) === 'payment') {
    await handleTopupCheckout(c, eventId, type, object);
    return 'done';
  }
  return handleSubscriptionCheckout(c, eventId, type, object);
}

async function handleSubscriptionChange(
  c: Context<BillingApp>,
  eventId: string,
  type: string,
  object: StripeWebhookObject
): Promise<void> {
  const db = c.env.DB;
  const customer = asString(object.customer);
  const subscription = asString(object.id);
  const deleted = type === 'customer.subscription.deleted';
  const status = deleted ? 'canceled' : asString(object.status);
  const base = { eventId, type, status };
  if (!customer) {
    await recordBillingAudit(db, null, 'stripe.event', { ...base, outcome: 'unresolved-customer' });
    return;
  }
  const userId = await findUserIdByStripeCustomer(db, customer);
  if (!userId) {
    await recordBillingAudit(db, null, 'stripe.event', { ...base, outcome: 'unresolved-customer', customer });
    return;
  }
  if (!subscription) {
    await recordBillingAudit(db, userId, 'stripe.event', { ...base, outcome: 'invalid-subscription' });
    return;
  }
  const existing = await getBillingState(db, userId);
  if (existing?.stripeSubscriptionId !== subscription) {
    await recordBillingAudit(db, userId, 'stripe.event', { ...base, outcome: 'subscription-mismatch', subscription, storedSubscription: existing?.stripeSubscriptionId ?? null });
    return;
  }
  if (!status) {
    await recordBillingAudit(db, userId, 'stripe.event', { ...base, outcome: 'invalid-subscription', subscription });
    return;
  }
  if (!managedPlan(existing.plan)) {
    await recordBillingAudit(db, userId, 'stripe.event', { ...base, outcome: 'plan-not-managed', plan: existing.plan, subscription });
    return;
  }
  const plan = planForSubscriptionStatus(status);
  const written = await updateSubscription(db, userId, subscription, {
    plan,
    subscriptionId: subscriptionEnded(status) ? null : subscription,
    status,
    currentPeriodEnd: subscriptionPeriodEnd(object.items),
    missingSince: null
  }, null);
  if (!written) {
    await recordBillingAudit(db, userId, 'stripe.event', { ...base, outcome: 'subscription-changed', subscription });
    return;
  }
  const outcome = plan === existing.plan ? 'no-plan-change' : plan === PLAN_PRO ? 'upgraded' : 'downgraded';
  await recordBillingAudit(db, userId, 'stripe.event', { ...base, outcome, plan, subscription });
}

async function handleCustomerDeleted(
  c: Context<BillingApp>,
  eventId: string,
  object: StripeWebhookObject
): Promise<void> {
  const db = c.env.DB;
  const customer = asString(object.id);
  const base = { eventId, type: 'customer.deleted' };
  const userId = customer ? await findUserIdByStripeCustomer(db, customer) : null;
  if (!userId) {
    await recordBillingAudit(db, null, 'stripe.event', { ...base, outcome: 'unresolved-customer', customer });
    return;
  }
  const existing = await getBillingState(db, userId);
  if (existing?.plan === 'pro') await applyPlanSync(db, userId, 'free', null);
  await clearStripeIds(db, userId);
  await recordBillingAudit(db, userId, 'stripe.event', { ...base, outcome: 'customer-cleared', plan: existing?.plan === 'pro' ? 'free' : (existing?.plan ?? 'free') });
}

const billingRateLimit: MiddlewareHandler<BillingApp> = async (c, next) => {
  const { success } = await c.env.BILLING_LIMITER.limit({ key: c.get('session').user.id });
  if (!success) return c.json({ error: 'rate limited' }, 429);
  await next();
};

function dashboardUrl(c: Context<BillingApp>, query: string): string {
  const base = c.env.APP_BASE_URL ?? new URL(c.req.url).origin;
  return `${base}/dashboard/${query}`;
}

function billingConfigured(c: Context<BillingApp>): boolean {
  return stripeConfigured(c.env);
}

const purchaseGuard: MiddlewareHandler<BillingApp> = async (c, next) => {
  const blocked = await billingPurchaseBlock(c.env, c.get('session').user.id);
  if (blocked) return c.json({ error: blocked.error }, blocked.status);
  await next();
};

export function billingRoutes(auth?: Auth): Hono<BillingApp> {
  const r = new Hono<BillingApp>();
  r.onError((error, c) => {
    if (error instanceof HTTPException) return error.getResponse();
    return c.json({ error: 'Billing request could not be completed; retry the same action' }, 500);
  });
  const guard = sessionGuard(auth);

  r.use('/billing/checkout', guard, requireOwner, purchaseGuard, billingRateLimit);
  r.use('/billing/topup', guard, requireOwner, purchaseGuard, billingRateLimit);
  r.use('/billing/portal', guard, requireOwner, billingRateLimit);
  r.use('/billing/state', guard, requireOwner);

  r.post('/billing/checkout', async (c) => {
    if (!billingConfigured(c) || !c.env.STRIPE_PRICE_PRO) return c.json({ error: 'billing not configured' }, 503);
    const userId = c.get('session').user.id;
    let body: { plan?: unknown; attemptId?: unknown } | null = null;
    try { body = (await c.req.json()) as { plan?: unknown; attemptId?: unknown } | null; } catch { body = null; }
    const plan = body?.plan;
    if (plan === 'enterprise') return c.json({ error: 'enterprise is sales-assisted' }, 422);
    if (plan !== PLAN_PRO) return c.json({ error: 'plan is not purchasable' }, 422);
    const attemptId = body?.attemptId;
    if (!validCheckoutAttempt(attemptId)) return c.json({ error: 'invalid checkout attempt' }, 422);
    const unclaimedReferral = await c.env.DB.prepare("SELECT owner_id FROM referral_attributions WHERE owner_id = ? AND program = 'paid' AND program_environment = ? AND (claimed_at IS NULL OR NOT EXISTS(SELECT 1 FROM user WHERE id = referral_attributions.owner_id AND emailVerified = 1))")
      .bind(userId, billingMode(c.env))
      .first();
    if (unclaimedReferral) return c.json({ error: 'Verify your email and claim your referral offer before starting Pro.' }, 409);
    if (!(await proPriceReady(c.env))) return c.json({ error: 'billing not configured' }, 503);
    const existing = await getBillingState(c.env.DB, userId);
    let customer = existing?.stripeCustomerId ?? null;
    if (!customer) {
      const params: Record<string, string> = { 'metadata[userId]': userId };
      const email = c.get('session').user.email;
      if (email) params.email = email;
      const created = await stripeRequest(c.env, '/v1/customers', params, 'POST', `customer:${userId}`);
      customer = typeof created.id === 'string' && created.id.length > 0 ? created.id : null;
      if (!customer) return c.json({ error: 'customer creation failed' }, 502);
      await upsertStripeCustomer(c.env.DB, userId, customer);
    }
    const options: CheckoutSessionOptions = {
      mode: 'subscription',
      successUrl: dashboardUrl(c, '?billing=checkout'),
      cancelUrl: dashboardUrl(c, '?billing=cancel'),
      customer,
      clientReferenceId: userId,
      priceId: c.env.STRIPE_PRICE_PRO,
      metadata: { userId, kind: 'subscription', plan: PLAN_PRO },
      subscriptionMetadata: { userId, kind: 'subscription', plan: PLAN_PRO },
      idempotencyKey: await checkoutIdempotencyKey(userId, 'subscription', attemptId)
    };
    let session: StripeCheckoutSession;
    try {
      session = (await createCommunityCheckout(c.env, userId, options)) ?? (await createCheckoutSession(c.env, options));
    } catch (error) {
      if (error instanceof CommunityBillingError) return c.json({ error: error.message }, error.status);
      throw error;
    }
    if (await managedPaymentsMissing(c.env, session)) return c.json({ error: 'billing not configured' }, 503);
    if (!session.url) return c.json({ error: 'checkout session failed' }, 502);
    return c.json({ url: session.url });
  });

  r.post('/billing/topup', async (c) => {
    if (!billingConfigured(c)) return c.json({ error: 'billing not configured' }, 503);
    const userId = c.get('session').user.id;
    let body: { micros?: unknown; attemptId?: unknown } | null = null;
    try { body = (await c.req.json()) as { micros?: unknown; attemptId?: unknown } | null; } catch { body = null; }
    const raw = body?.micros;
    const micros = typeof raw === 'number' ? raw : typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : NaN;
    if (!Number.isSafeInteger(micros) || micros < TOPUP_MIN_MICROS || micros > TOPUP_MAX_MICROS || micros % 10_000 !== 0) {
      return c.json({ error: 'invalid topup amount' }, 422);
    }
    const attemptId = body?.attemptId;
    if (!validCheckoutAttempt(attemptId)) return c.json({ error: 'invalid checkout attempt' }, 422);
    if (!(await proPriceReady(c.env))) return c.json({ error: 'billing not configured' }, 503);
    const existing = await getBillingState(c.env.DB, userId);
    let customer = existing?.stripeCustomerId ?? null;
    if (!customer) {
      const created = await stripeRequest(c.env, '/v1/customers', { 'metadata[userId]': userId, email: c.get('session').user.email }, 'POST', `customer:${userId}`);
      customer = asString(created.id);
      if (!customer) return c.json({ error: 'customer creation failed' }, 502);
      await upsertStripeCustomer(c.env.DB, userId, customer);
    }
    const session = await createCheckoutSession(c.env, {
      mode: 'payment',
      customer,
      amountMicros: micros,
      successUrl: dashboardUrl(c, '?billing=checkout'),
      cancelUrl: dashboardUrl(c, '?billing=cancel'),
      metadata: { userId, kind: 'topup', micros: String(micros) },
      idempotencyKey: await checkoutIdempotencyKey(userId, 'topup', attemptId)
    });
    if (await managedPaymentsMissing(c.env, session)) return c.json({ error: 'billing not configured' }, 503);
    if (!session.url) return c.json({ error: 'checkout session failed' }, 502);
    return c.json({ url: session.url });
  });

  r.post('/billing/portal', async (c) => {
    if (!billingConfigured(c)) return c.json({ error: 'billing not configured' }, 503);
    const userId = c.get('session').user.id;
    const existing = await getBillingState(c.env.DB, userId);
    if (!existing?.stripeCustomerId) return c.json({ error: 'no billing customer' }, 404);
    const url = await createPortalSession(c.env, existing.stripeCustomerId, dashboardUrl(c, ''));
    if (!url) return c.json({ error: 'portal session failed' }, 502);
    return c.json({ url });
  });

  r.get('/billing/state', async (c) => {
    const userId = c.get('session').user.id;
    const [row, access, communityDiscount] = await Promise.all([getBillingState(c.env.DB, userId), resolveAccountAccess(c.env.DB, userId), getCommunityDiscountState(c.env, userId)]);
    return c.json({
      plan: access.effectivePlan,
      access,
      communityDiscount,
      balanceMicros: row?.balanceMicros ?? 0,
      hasCustomer: Boolean(row?.stripeCustomerId),
      billingMode: billingMode(c.env),
      purchasesAllowed: stripeConfigured(c.env) && access.purchasesAllowed
    });
  });

  r.post('/billing/webhook', async (c) => {
    const secret = c.env.STRIPE_WEBHOOK_SECRET ?? '';
    if (secret.length === 0) return c.json({ error: 'webhook not configured' }, 503);
    const raw = await c.req.text();
    const header = c.req.header('stripe-signature') ?? '';
    const valid = await verifyStripeSignature(raw, header, secret);
    if (!valid) return c.json({ error: 'invalid signature' }, 400);
    let event: StripeWebhookEvent;
    try {
      event = JSON.parse(raw) as StripeWebhookEvent;
    } catch {
      return c.json({ error: 'invalid payload' }, 400);
    }
    const eventId = asString(event.id);
    const type = asString(event.type);
    if (!eventId || !type) return c.json({ error: 'invalid payload' }, 400);
    const object = event.data?.object ?? {};
    if (!stripeEnvironmentAllowed(c.env, event.livemode) || !stripeEnvironmentAllowed(c.env, object.livemode)) {
      await recordBillingAudit(c.env.DB, null, 'stripe.event', { ignoredEventId: eventId, type, outcome: 'billing-environment-ignored', billingMode: billingMode(c.env), eventLive: event.livemode ?? null, objectLive: object.livemode ?? null });
      console.error(JSON.stringify({ event: 'billing.webhook_environment_mismatch', eventId, type, billingMode: billingMode(c.env) }));
      return c.json({ error: 'This webhook belongs to a different billing environment' }, 503);
    }
    if (await isEventProcessed(c.env.DB, eventId)) return c.json({ received: true });
    await handlePaidOfferWebhook(c.env, type, object);
    switch (type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded':
        if ((await handleCheckoutCompleted(c, eventId, type, object)) === 'retry') return c.json({ error: 'subscription could not be read; retry' }, 503);
        break;
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        await handleSubscriptionChange(c, eventId, type, object);
        break;
      case 'customer.deleted':
        await handleCustomerDeleted(c, eventId, object);
        break;
      case 'charge.refunded':
        if ((await handleChargeRefunded(c.env, eventId, object)) === 'retry') return c.json({ error: 'payment is not credited yet' }, 503);
        break;
      case 'charge.dispute.created':
        if ((await handleDisputeCreated(c.env, eventId, object)) === 'retry') return c.json({ error: 'payment is not credited yet' }, 503);
        break;
      case 'charge.dispute.closed':
        if ((await handleDisputeClosed(c.env, eventId, object)) === 'retry') return c.json({ error: 'payment is not credited yet' }, 503);
        break;
      default:
        await recordBillingAudit(c.env.DB, null, 'stripe.event', { eventId, type, outcome: 'ignored' });
        break;
    }
    return c.json({ received: true });
  });

  return r;
}
