import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const stripeFixtureFiles = {
  pricePro: 'stripe-sandbox-price-pro.json',
  livePricePro: 'live-price-pro.json',
  liveOldPricePro: 'stripe-synthetic-live-old-price-pro.json',
  topupCompletedRo: 'stripe-sandbox-topup-completed-ro.json',
  topupCompletedGbp: 'stripe-sandbox-topup-completed-gbp.json',
  chargeRefundedFull: 'stripe-sandbox-charge-refunded-full.json',
  chargeRefundedPartialGbp: 'stripe-sandbox-charge-refunded-partial-gbp.json',
  disputeCreated: 'stripe-synthetic-dispute-created.json',
  disputeWon: 'stripe-synthetic-dispute-won.json',
  disputeCharge: 'stripe-synthetic-dispute-charge.json',
  inquiryCreated: 'stripe-synthetic-inquiry-created.json',
  inquiryClosed: 'stripe-synthetic-inquiry-closed.json',
  topupInvoicePaidRo: 'stripe-sandbox-topup-invoice-paid-ro.json',
  topupInvoicePaidGbp: 'stripe-sandbox-topup-invoice-paid-gbp.json',
  proCompleted: 'stripe-sandbox-pro-completed.json',
  proInvoicePaid: 'stripe-sandbox-pro-invoice-paid.json',
  proInvoice: 'stripe-sandbox-pro-invoice.json',
  proInvoicePayments: 'stripe-sandbox-pro-invoice-payments.json',
  proPaymentIntent: 'stripe-sandbox-pro-payment-intent.json',
  proCharge: 'stripe-sandbox-pro-charge.json',
  proInvoicePaidGbp: 'stripe-synthetic-pro-invoice-paid-gbp.json',
  subscriptionActive: 'stripe-sandbox-subscription-active.json',
  subscriptionUpdated: 'stripe-synthetic-subscription-updated.json',
  subscriptionDeleted: 'stripe-sandbox-subscription-deleted.json',
  customerDeleted: 'stripe-synthetic-customer-deleted.json',
  topupLarge: 'stripe-synthetic-topup-large.json',
  communityCompleted: 'stripe-synthetic-community-completed.json',
  communityInvoicePaid: 'stripe-synthetic-community-invoice-paid.json'
} as const;

export type StripeFixtureKey = keyof typeof stripeFixtureFiles;

export const awaitingRealCapture: readonly StripeFixtureKey[] = ['subscriptionUpdated'];

export type StripeFixtureSource = 'sandbox' | 'live' | 'synthetic';

export function loadStripeFixture<T = Record<string, any>>(key: StripeFixtureKey): T {
  return JSON.parse(readFileSync(fileURLToPath(new URL(stripeFixtureFiles[key], import.meta.url)), 'utf8')) as T;
}

export function stripeFixtureSource(key: StripeFixtureKey): StripeFixtureSource {
  const file: string = stripeFixtureFiles[key];
  if (file.startsWith('stripe-sandbox-')) return 'sandbox';
  if (file.startsWith('live-')) return 'live';
  return 'synthetic';
}
