import type { Env } from './types';
import { stripeRequest } from './billing';
import { stripeConfigured, stripeEnvironmentAllowed } from './billing-mode';

export type StripeObject = Record<string, unknown>;

export interface PaidProInvoice {
  invoiceId: string;
  customerId: string;
  subscriptionId: string;
  chargeId: string;
  amountPaid: number;
  paidAt: string;
  metadata: StripeObject;
}

export function stripeObject(value: unknown): StripeObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as StripeObject) : {};
}

export function stripeId(value: unknown): string | null {
  const id = typeof value === 'string' ? value : stripeObject(value).id;
  return typeof id === 'string' && /^[a-zA-Z0-9_]+$/.test(id) ? id : null;
}

function positiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

async function getStripeObject(env: Env, path: string): Promise<StripeObject | null> {
  try {
    return await stripeRequest(env, path, {}, 'GET');
  } catch (error) {
    if (error instanceof Error && error.message === 'Stripe response belongs to a different billing environment') return null;
    throw error;
  }
}

export async function hasPriorPaidSubscription(env: Env, customerId: string, invoice?: StripeObject): Promise<boolean> {
  const query = new URLSearchParams({ customer: customerId, status: 'paid', limit: '100' });
  const history = await getStripeObject(env, `/v1/invoices?${query}`);
  if (!history || history.has_more !== false || !Array.isArray(history.data)) return true;
  return history.data.some((value: unknown) => {
    const prior = stripeObject(value);
    if (!stripeEnvironmentAllowed(env, prior.livemode)) return true;
    if (prior.id === invoice?.id || !positiveInteger(prior.amount_paid) || stripeObject(prior.parent).type !== 'subscription_details') return false;
    if (!invoice) return true;
    const priorPaid = stripeObject(prior.status_transitions).paid_at;
    const currentPaid = stripeObject(invoice.status_transitions).paid_at;
    if (!positiveInteger(priorPaid) || !positiveInteger(currentPaid)) return true;
    return priorPaid < currentPaid || (priorPaid === currentPaid && String(prior.id) < String(invoice.id));
  });
}

export async function readPaidProInvoice(env: Env, invoiceId: string, customerId: string): Promise<PaidProInvoice | null> {
  if (!stripeConfigured(env) || !env.STRIPE_PRICE_PRO || !env.STRIPE_PRODUCT_PRO || !stripeId(invoiceId) || !stripeId(customerId)) return null;
  const invoice = await getStripeObject(env, `/v1/invoices/${invoiceId}`);
  if (
    !invoice ||
    !stripeEnvironmentAllowed(env, invoice.livemode) ||
    invoice.id !== invoiceId ||
    stripeId(invoice.customer) !== customerId ||
    invoice.status !== 'paid' ||
    invoice.currency !== 'eur' ||
    !positiveInteger(invoice.amount_paid) ||
    invoice.amount_remaining !== 0 ||
    invoice.collection_method !== 'charge_automatically' ||
    invoice.billing_reason !== 'subscription_create'
  ) return null;
  const parent = stripeObject(invoice.parent);
  const details = stripeObject(parent.subscription_details);
  const subscriptionId = stripeId(details.subscription);
  const paidAt = stripeObject(invoice.status_transitions).paid_at;
  if (parent.type !== 'subscription_details' || !subscriptionId || !positiveInteger(paidAt) || paidAt > 8_640_000_000_000) return null;
  const lines = stripeObject(invoice.lines);
  if (lines.has_more !== false || !Array.isArray(lines.data) || lines.data.length !== 1) return null;
  const line = stripeObject(lines.data[0]);
  const pricing = stripeObject(line.pricing);
  const priceDetails = stripeObject(pricing.price_details);
  const lineParent = stripeObject(line.parent);
  const subscriptionItem = stripeObject(lineParent.subscription_item_details);
  if (
    !positiveInteger(line.amount) ||
    line.currency !== 'eur' ||
    pricing.type !== 'price_details' ||
    stripeId(priceDetails.price) !== env.STRIPE_PRICE_PRO ||
    stripeId(priceDetails.product) !== env.STRIPE_PRODUCT_PRO ||
    lineParent.type !== 'subscription_item_details' ||
    subscriptionItem.proration !== false ||
    stripeId(subscriptionItem.subscription) !== subscriptionId
  ) return null;
  const price = await getStripeObject(env, `/v1/prices/${encodeURIComponent(env.STRIPE_PRICE_PRO)}`);
  const recurring = stripeObject(price?.recurring);
  if (
    !price ||
    !stripeEnvironmentAllowed(env, price.livemode) ||
    price.id !== env.STRIPE_PRICE_PRO ||
    stripeId(price.product) !== env.STRIPE_PRODUCT_PRO ||
    price.currency !== 'eur' ||
    recurring.interval !== 'month' ||
    recurring.interval_count !== 1
  ) return null;
  const query = new URLSearchParams({ invoice: invoiceId, status: 'paid', limit: '100' });
  const payments = await getStripeObject(env, `/v1/invoice_payments?${query}`);
  if (!payments || payments.has_more !== false || !Array.isArray(payments.data) || payments.data.length !== 1) return null;
  const payment = stripeObject(payments.data[0]);
  const paymentDetails = stripeObject(payment.payment);
  const intentId = stripeId(paymentDetails.payment_intent);
  if (
    !stripeEnvironmentAllowed(env, payment.livemode) ||
    stripeId(payment.invoice) !== invoiceId ||
    payment.status !== 'paid' ||
    payment.currency !== 'eur' ||
    payment.amount_paid !== invoice.amount_paid ||
    paymentDetails.type !== 'payment_intent' ||
    !intentId
  ) return null;
  const intent = await getStripeObject(env, `/v1/payment_intents/${intentId}?expand%5B%5D=latest_charge`);
  const charge = stripeObject(intent?.latest_charge);
  const chargeId = stripeId(charge.id);
  if (
    !intent ||
    !stripeEnvironmentAllowed(env, intent.livemode) ||
    intent.id !== intentId ||
    stripeId(intent.customer) !== customerId ||
    intent.status !== 'succeeded' ||
    intent.currency !== 'eur' ||
    !positiveInteger(intent.amount_received) ||
    intent.amount_received < invoice.amount_paid ||
    !chargeId ||
    !stripeEnvironmentAllowed(env, charge.livemode) ||
    stripeId(charge.customer) !== customerId ||
    charge.status !== 'succeeded' ||
    charge.paid !== true ||
    charge.captured !== true ||
    charge.currency !== 'eur' ||
    !positiveInteger(charge.amount_captured) ||
    charge.amount_captured < invoice.amount_paid ||
    charge.amount_refunded !== 0 ||
    charge.disputed !== false
  ) return null;
  if (await hasPriorPaidSubscription(env, customerId, invoice)) return null;
  return { invoiceId, customerId, subscriptionId, chargeId, amountPaid: invoice.amount_paid, paidAt: new Date(paidAt * 1000).toISOString(), metadata: stripeObject(details.metadata) };
}

export async function originalChargeReversed(env: Env, chargeId: string, customerId: string): Promise<boolean> {
  if (!stripeConfigured(env) || !stripeId(chargeId) || !stripeId(customerId)) throw new Error('Original payment cannot be verified');
  const charge = await stripeRequest(env, `/v1/charges/${chargeId}`, {}, 'GET');
  if (
    !stripeEnvironmentAllowed(env, charge.livemode) ||
    charge.id !== chargeId ||
    stripeId(charge.customer) !== customerId ||
    charge.currency !== 'eur' ||
    charge.paid !== true ||
    typeof charge.amount_refunded !== 'number' ||
    !Number.isSafeInteger(charge.amount_refunded) ||
    charge.amount_refunded < 0 ||
    typeof charge.disputed !== 'boolean'
  ) throw new Error('Original payment cannot be verified');
  return charge.amount_refunded > 0 || charge.disputed;
}
