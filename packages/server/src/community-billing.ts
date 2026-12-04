import type { Env } from './types';
import { StripeRequestError, stripeRequest } from './billing';
import { billingMode, stripeConfigured, stripeEnvironmentAllowed } from './billing-mode';
import { stripeId, stripeObject } from './paid-invoices';
import type { StripeObject } from './paid-invoices';
import type { PaidProInvoice } from './paid-invoices';

export class ProPriceError extends Error {}

const PRO_PRICE_UNIT_AMOUNT = 900;
const PRO_PRODUCT_TAX_CODES = ['txcd_10103001', 'txcd_10105002'];

export function environment(env: Env): 'sandbox' | 'live' {
  return billingMode(env) === 'sandbox' ? 'sandbox' : 'live';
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
