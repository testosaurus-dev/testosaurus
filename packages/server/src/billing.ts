import type { Env } from './types';
import { stripeConfigured, stripeEnvironmentAllowed } from './billing-mode';
import { brandedEmail, escapeHtml } from './email-template';
import { mailboxAddress } from './email-send';

const API_BASE = 'https://api.stripe.com';
const SIGNATURE_TOLERANCE_SECONDS = 5 * 60;
export const TESTOSAURUS_USAGE_TAX_CODE = 'txcd_10103001';

export class StripeRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly paymentIntent?: Record<string, unknown>
  ) {
    super(message);
  }
}

interface StripeErrorBody {
  error?: { message?: string; payment_intent?: Record<string, unknown> };
}

export interface StripeCheckoutSession {
  id: string;
  url: string | null;
  mode: string | null;
  customer: string | null;
  subscription: string | null;
  managed_payments?: { enabled?: boolean } | null;
}

export interface CheckoutSessionOptions {
  mode: 'subscription' | 'payment';
  successUrl: string;
  cancelUrl: string;
  customer?: string;
  clientReferenceId?: string;
  metadata?: Record<string, string>;
  subscriptionMetadata?: Record<string, string>;
  paymentIntentMetadata?: Record<string, string>;
  couponId?: string;
  expiresAt?: number;
  priceId?: string;
  amountMicros?: number;
  idempotencyKey?: string;
}

async function hmacSha256Hex(secret: string, data: string): Promise<string> {
  const encoded = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoded.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, encoded.encode(data));
  return [...new Uint8Array(signature)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

export async function verifyStripeSignature(payload: string, header: string, secret: string): Promise<boolean> {
  if (payload.length === 0 || header.length === 0 || secret.length === 0) return false;
  const timestamps: number[] = [];
  const signatures: string[] = [];
  for (const pair of header.split(',')) {
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    const key = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    if (key === 't') {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) timestamps.push(parsed);
    } else if (key === 'v1' && value.length > 0) {
      signatures.push(value);
    }
  }
  if (timestamps.length === 0 || signatures.length === 0) return false;
  const nowSeconds = Math.floor(Date.now() / 1000);
  for (const timestamp of timestamps) {
    if (Math.abs(nowSeconds - timestamp) > SIGNATURE_TOLERANCE_SECONDS) continue;
    const expected = await hmacSha256Hex(secret, `${timestamp}.${payload}`);
    if (signatures.some((s) => constantTimeEqual(s.toLowerCase(), expected))) return true;
  }
  return false;
}

export async function stripeRequest(
  env: Env,
  path: string,
  params: Record<string, string>,
  method: 'GET' | 'POST' | 'DELETE' = 'POST',
  idempotencyKey?: string
): Promise<Record<string, unknown>> {
  const secretKey = env.STRIPE_SECRET_KEY;
  if (!secretKey) throw new Error('stripe secret key is not configured');
  if (!stripeConfigured(env)) throw new Error('Stripe requests are disabled for this billing environment');
  const response = await fetch(API_BASE + path, {
    method,
    signal: AbortSignal.timeout(20_000),
    headers: {
      authorization: `Bearer ${secretKey}`,
      'stripe-version': '2026-07-29.dahlia',
      ...(method !== 'GET' ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
      ...(method !== 'GET' && idempotencyKey ? { 'idempotency-key': idempotencyKey } : {})
    },
    ...(method !== 'GET' ? { body: new URLSearchParams(params).toString() } : {})
  });
  let json: unknown = null;
  try {
    json = await response.json();
  } catch {
    json = null;
  }
  if (!response.ok) {
    const stripeError = (json as StripeErrorBody | null)?.error;
    throw new StripeRequestError(`stripe request failed: ${response.status}${stripeError?.message ? ` ${stripeError.message}` : ''}`, response.status, stripeError?.payment_intent);
  }
  if (json && typeof json === 'object' && 'livemode' in json && !stripeEnvironmentAllowed(env, json.livemode)) throw new Error('Stripe response belongs to a different billing environment');
  return (json ?? {}) as Record<string, unknown>;
}

export async function createCheckoutSession(env: Env, options: CheckoutSessionOptions): Promise<StripeCheckoutSession> {
  const params: Record<string, string> = {
    mode: options.mode,
    success_url: options.successUrl,
    cancel_url: options.cancelUrl,
    'managed_payments[enabled]': 'true',
    integration_identifier: `testosaurus-${(options.idempotencyKey ?? crypto.randomUUID()).replace(/[0-9]/g, (digit) => String.fromCharCode(103 + Number(digit))).replace(/[^a-z]/g, '').padEnd(8, 'a').slice(0, 8)}`
  };
  if (options.customer) params.customer = options.customer;
  if (options.clientReferenceId) params.client_reference_id = options.clientReferenceId;
  if (options.expiresAt !== undefined) params.expires_at = String(options.expiresAt);
  if (options.mode === 'subscription' && options.couponId) params['discounts[0][coupon]'] = options.couponId;
  if (options.mode === 'subscription') {
    for (const [key, value] of Object.entries(options.subscriptionMetadata ?? {})) params[`subscription_data[metadata][${key}]`] = value;
  }
  if (options.mode === 'payment') {
    for (const [key, value] of Object.entries(options.paymentIntentMetadata ?? options.metadata ?? {})) params[`payment_intent_data[metadata][${key}]`] = value;
  }
  if (options.priceId) {
    params['line_items[0][price]'] = options.priceId;
    params['line_items[0][quantity]'] = '1';
  } else if (options.mode === 'payment' && typeof options.amountMicros === 'number') {
    params['line_items[0][price_data][currency]'] = 'eur';
    params['line_items[0][price_data][unit_amount]'] = String(Math.round(options.amountMicros / 10000));
    params['line_items[0][price_data][tax_behavior]'] = 'exclusive';
    params['line_items[0][price_data][product_data][name]'] = 'Testosaurus prepaid usage credits';
    params['line_items[0][price_data][product_data][tax_code]'] = TESTOSAURUS_USAGE_TAX_CODE;
    params['line_items[0][quantity]'] = '1';
  }
  for (const [key, value] of Object.entries(options.metadata ?? {})) {
    params[`metadata[${key}]`] = value;
  }
  return (await stripeRequest(env, '/v1/checkout/sessions', params, 'POST', options.idempotencyKey)) as unknown as StripeCheckoutSession;
}

export async function managedPaymentsMissing(env: Env, session: StripeCheckoutSession): Promise<boolean> {
  if (session.managed_payments?.enabled === true) return false;
  console.error(JSON.stringify({ event: 'billing.managed_payments_off', sessionId: session.id }));
  try {
    await stripeRequest(env, `/v1/checkout/sessions/${encodeURIComponent(session.id)}/expire`, {}, 'POST');
  } catch (error) {
    if (!(error instanceof StripeRequestError && error.status === 404)) console.error(JSON.stringify({ event: 'billing.managed_payments_expire_failed', sessionId: session.id }));
  }
  return true;
}

export async function createPortalSession(env: Env, customer: string, returnUrl: string): Promise<string> {
  const json = await stripeRequest(env, '/v1/billing_portal/sessions', { customer, return_url: returnUrl });
  return String(json.url ?? '');
}

export async function retrieveCheckoutSession(env: Env, sessionId: string): Promise<StripeCheckoutSession> {
  return (await stripeRequest(env, `/v1/checkout/sessions/${sessionId}`, {}, 'GET')) as unknown as StripeCheckoutSession;
}

export async function notifyOperator(env: Env, heading: string, lines: string[]): Promise<void> {
  if (!env.EMAIL || !env.OPERATOR_EMAIL) return;
  const mail = brandedEmail(env, { heading, bodyText: lines.join('\n'), bodyHtml: lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('') });
  try {
    await env.EMAIL.send({ to: env.OPERATOR_EMAIL, from: { email: mailboxAddress(env, 'alerts'), name: 'Testosaurus' }, subject: heading, text: mail.text, html: mail.html });
  } catch {
    console.error(JSON.stringify({ event: 'billing.operator_email_failed', heading }));
  }
}

export function asString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export function metadataOf(object: { metadata?: unknown }): Record<string, string> {
  const raw = object.metadata;
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string') out[key] = value;
  }
  return out;
}
