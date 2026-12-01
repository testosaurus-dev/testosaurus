import type { Env } from './types';
import { StripeRequestError, createCheckoutSession, stripeRequest } from './billing';
import type { CheckoutSessionOptions, StripeCheckoutSession } from './billing';
import { billingMode, stripeConfigured, stripeEnvironmentAllowed } from './billing-mode';
import { hasPriorPaidSubscription, stripeId, stripeObject } from './paid-invoices';
import type { StripeObject } from './paid-invoices';
import type { PaidProInvoice } from './paid-invoices';
import { resolveAccountAccess } from './account-access';

export type CommunityDiscountEnvironment = 'sandbox' | 'live';

export type CommunityDiscountStatus = 'redeemed' | 'expired' | 'waiting_for_billing' | 'eligible';

export interface CommunityDiscountState {
  percentOff: number;
  durationMonths: number;
  redeemBy: string | null;
  activatedAt: string | null;
  endsAt: string | null;
  status: CommunityDiscountStatus;
}

interface CommunityEligibilityRow {
  claimed_at: string;
  beta_ends_at: string | null;
  current_beta_ends_at: string | null;
}

interface CommunityRedemptionRow {
  redeem_by: string | null;
  activated_at: string | null;
  ends_at: string | null;
  checkout_attempt_id: string | null;
  checkout_created_at: string | null;
  checkout_expires_at: string | null;
  checkout_session_id: string | null;
}

export class CommunityBillingError extends Error {
  constructor(
    message: string,
    readonly status: 409 | 503
  ) {
    super(message);
  }
}

export class ProPriceError extends Error {}

const PRO_PRICE_UNIT_AMOUNT = 2900;
const PRO_PRODUCT_TAX_CODES = ['txcd_10103001', 'txcd_10105002'];

export function environment(env: Env): CommunityDiscountEnvironment {
  return billingMode(env) === 'sandbox' ? 'sandbox' : 'live';
}

async function redemption(env: Env, ownerId: string): Promise<CommunityRedemptionRow> {
  return env.DB.prepare('SELECT redeem_by,activated_at,ends_at,checkout_attempt_id,checkout_created_at,checkout_expires_at,checkout_session_id FROM community_discount_redemptions WHERE owner_id=? AND environment=?')
    .bind(ownerId, environment(env))
    .first() as Promise<CommunityRedemptionRow>;
}

export async function getCommunityDiscountState(env: Env, ownerId: string, now = new Date()): Promise<CommunityDiscountState | null> {
  const eligibility = await env.DB.prepare("SELECT e.claimed_at,e.beta_ends_at,a.expires_at AS current_beta_ends_at FROM community_discount_eligibility e LEFT JOIN account_access a ON a.owner_id=e.owner_id AND a.kind='beta' WHERE e.owner_id=?")
    .bind(ownerId)
    .first<CommunityEligibilityRow>();
  if (!eligibility) return null;
  const availability = Date.parse(env.BILLING_LIVE_AVAILABLE_AT ?? '');
  const betaEnd = Math.max(Date.parse(eligibility.beta_ends_at ?? eligibility.claimed_at), Date.parse(eligibility.current_beta_ends_at ?? eligibility.beta_ends_at ?? eligibility.claimed_at));
  const deadline = Number.isFinite(availability) && Number.isFinite(betaEnd) ? new Date(Math.max(availability, betaEnd) + 90 * 86_400_000).toISOString() : null;
  await env.DB.prepare(`INSERT INTO community_discount_redemptions(owner_id,environment,redeem_by) VALUES (?,?,?)
    ON CONFLICT(owner_id,environment) DO UPDATE SET redeem_by=CASE
      WHEN community_discount_redemptions.activated_at IS NOT NULL THEN community_discount_redemptions.redeem_by
      WHEN community_discount_redemptions.redeem_by IS NULL THEN excluded.redeem_by
      ELSE MAX(community_discount_redemptions.redeem_by,COALESCE(?,community_discount_redemptions.redeem_by)) END`)
    .bind(ownerId, environment(env), deadline, deadline)
    .run();
  const row = await redemption(env, ownerId);
  const status: CommunityDiscountStatus = row.activated_at
    ? 'redeemed'
    : row.redeem_by && row.redeem_by <= now.toISOString()
      ? 'expired'
      : !stripeConfigured(env) || !Number.isFinite(availability) || availability > now.getTime()
        ? 'waiting_for_billing'
        : 'eligible';
  return { percentOff: 30, durationMonths: 12, redeemBy: row.redeem_by, activatedAt: row.activated_at, endsAt: row.ends_at, status };
}

export async function readProPrice(env: Env): Promise<StripeObject> {
  const priceId = env.STRIPE_PRICE_PRO;
  const productId = env.STRIPE_PRODUCT_PRO;
  if (!priceId || !productId) throw new ProPriceError('pro price is not configured');
  let price: StripeObject;
  try {
    price = await stripeRequest(env, `/v1/prices/${encodeURIComponent(priceId)}?expand[]=product&expand[]=currency_options`, {}, 'GET');
  } catch (error) {
    console.error(JSON.stringify({ event: 'billing.pro_price_unreadable', status: error instanceof StripeRequestError ? error.status : null }));
    throw new ProPriceError('pro price could not be read');
  }
  const recurring = stripeObject(price.recurring);
  const product = stripeObject(price.product);
  const productTaxCode = stripeId(product.tax_code);
  const currencyOptions = Object.keys(stripeObject(price.currency_options));
  if (
    !stripeEnvironmentAllowed(env, price.livemode) ||
    price.id !== priceId ||
    price.currency !== 'eur' ||
    price.unit_amount !== PRO_PRICE_UNIT_AMOUNT ||
    currencyOptions.some((currency) => currency !== 'eur') ||
    recurring.interval !== 'month' ||
    recurring.interval_count !== 1 ||
    price.tax_behavior !== 'inclusive' ||
    product.id !== productId ||
    productTaxCode === null ||
    !PRO_PRODUCT_TAX_CODES.includes(productTaxCode)
  ) {
    console.error(JSON.stringify({ event: 'billing.pro_price_rejected', priceId }));
    throw new ProPriceError('pro price does not match the billing setup');
  }
  return price;
}

async function validateCommunityCoupon(env: Env): Promise<string> {
  const couponId = env.STRIPE_COMMUNITY_COUPON_ID;
  if (!couponId || !env.STRIPE_PRODUCT_PRO) throw new CommunityBillingError('community discount is not configured', 503);
  const coupon = await stripeRequest(env, `/v1/coupons/${encodeURIComponent(couponId)}?expand[]=applies_to`, {}, 'GET');
  const products = stripeObject(coupon.applies_to).products;
  if (
    !stripeEnvironmentAllowed(env, coupon.livemode) ||
    coupon.id !== couponId ||
    coupon.valid !== true ||
    coupon.percent_off !== 30 ||
    coupon.duration !== 'repeating' ||
    coupon.duration_in_months !== 12 ||
    !Array.isArray(products) ||
    products.length !== 1 ||
    products[0] !== env.STRIPE_PRODUCT_PRO
  ) throw new CommunityBillingError('community discount is not configured', 503);
  return couponId;
}

export async function createCommunityCheckout(env: Env, ownerId: string, options: CheckoutSessionOptions, now = new Date()): Promise<StripeCheckoutSession | null> {
  if (options.mode !== 'subscription' || options.priceId !== env.STRIPE_PRICE_PRO || !stripeConfigured(env)) return null;
  const state = await getCommunityDiscountState(env, ownerId, now);
  if (!state || state.status === 'expired' || state.status === 'redeemed') return null;
  if (state.status !== 'eligible') throw new CommunityBillingError('community discount is waiting for paid billing', 503);
  if (!(await resolveAccountAccess(env.DB, ownerId, now)).purchasesAllowed) throw new CommunityBillingError('this account cannot purchase a subscription', 409);
  if (!options.customer) throw new CommunityBillingError('billing customer is required', 503);
  let row = await redemption(env, ownerId);
  if (row.checkout_session_id) {
    const existing = await stripeRequest(env, `/v1/checkout/sessions/${encodeURIComponent(row.checkout_session_id)}`, {}, 'GET');
    if (!stripeEnvironmentAllowed(env, existing.livemode)) throw new CommunityBillingError('checkout belongs to another billing environment', 503);
    if (existing.status === 'open' && typeof existing.url === 'string' && typeof existing.expires_at === 'number' && existing.expires_at * 1000 > now.getTime()) return existing as unknown as StripeCheckoutSession;
    if (existing.status !== 'expired') throw new CommunityBillingError('subscription payment is being confirmed', 409);
    await env.DB.prepare('UPDATE community_discount_redemptions SET checkout_attempt_id=NULL,checkout_created_at=NULL,checkout_expires_at=NULL,checkout_session_id=NULL WHERE owner_id=? AND environment=? AND checkout_attempt_id=? AND activated_at IS NULL')
      .bind(ownerId, environment(env), row.checkout_attempt_id)
      .run();
  }
  const couponId = await validateCommunityCoupon(env);
  if (await hasPriorPaidSubscription(env, options.customer)) throw new CommunityBillingError('community discount applies only to your first Pro subscription', 409);
  const expiry = new Date(Math.min(now.getTime() + 24 * 3_600_000, Date.parse(state.redeemBy!)));
  expiry.setUTCMilliseconds(0);
  if (expiry.getTime() - now.getTime() < 30 * 60_000) throw new CommunityBillingError('community discount redemption window has ended', 409);
  await env.DB.prepare(`UPDATE community_discount_redemptions SET checkout_attempt_id=?,checkout_created_at=?,checkout_expires_at=?,checkout_session_id=NULL
    WHERE owner_id=? AND environment=? AND activated_at IS NULL AND (checkout_attempt_id IS NULL OR checkout_expires_at <= ?)`)
    .bind(crypto.randomUUID(), now.toISOString(), expiry.toISOString(), ownerId, environment(env), now.toISOString())
    .run();
  row = await redemption(env, ownerId);
  if (row.activated_at) return null;
  if (!row.checkout_attempt_id || !row.checkout_expires_at || Date.parse(row.checkout_expires_at) - now.getTime() < 30 * 60_000) throw new CommunityBillingError('checkout is pending; retry after it expires', 409);
  const session = await createCheckoutSession(env, { ...options, couponId, expiresAt: Math.floor(Date.parse(row.checkout_expires_at) / 1000), metadata: { ...options.metadata, userId: ownerId, communityDiscountAttempt: row.checkout_attempt_id }, subscriptionMetadata: { ...options.metadata, userId: ownerId, communityDiscountAttempt: row.checkout_attempt_id }, idempotencyKey: `community:${environment(env)}:${row.checkout_attempt_id}` });
  if (!stripeId(session.id) || !session.url) throw new CommunityBillingError('community checkout could not be created', 503);
  await env.DB.prepare('UPDATE community_discount_redemptions SET checkout_session_id=? WHERE owner_id=? AND environment=? AND checkout_attempt_id=? AND activated_at IS NULL')
    .bind(session.id, ownerId, environment(env), row.checkout_attempt_id)
    .run();
  return session;
}

export async function recordCommunityRedemption(env: Env, ownerId: string, invoice: PaidProInvoice): Promise<void> {
  if (!stripeConfigured(env) || typeof invoice.metadata.communityDiscountAttempt !== 'string') return;
  const end = new Date(invoice.paidAt);
  const day = end.getUTCDate();
  end.setUTCDate(1);
  end.setUTCFullYear(end.getUTCFullYear() + 1);
  const lastDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  end.setUTCDate(Math.min(day, lastDay));
  await env.DB.prepare(`UPDATE community_discount_redemptions SET activated_at=?,ends_at=?,subscription_id=?,invoice_id=?
    WHERE owner_id=? AND environment=? AND activated_at IS NULL AND checkout_attempt_id=?`)
    .bind(invoice.paidAt, end.toISOString(), invoice.subscriptionId, invoice.invoiceId, ownerId, environment(env), invoice.metadata.communityDiscountAttempt)
    .run();
}
