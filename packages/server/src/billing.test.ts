import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCheckoutSession, createPortalSession, retrieveCheckoutSession, stripeRequest, verifyStripeSignature } from './billing';
import { SANDBOX_BILLING_ENV } from './test-env';
import type { Env } from './types';

const SECRET = 'whsec_test_secret_123';

async function hmacHex(secret: string, data: string): Promise<string> {
  const encoded = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoded.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const digest = await crypto.subtle.sign('HMAC', key, encoded.encode(data));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function signatureHeader(payload: string, timestamp = Math.floor(Date.now() / 1000), secret = SECRET): Promise<string> {
  return `t=${timestamp},v1=${await hmacHex(secret, `${timestamp}.${payload}`)}`;
}

describe('verifyStripeSignature', () => {
  it('accepts a signature computed over the timestamped payload', async () => {
    const payload = '{"id":"evt_1"}';
    const header = await signatureHeader(payload);
    expect(await verifyStripeSignature(payload, header, SECRET)).toBe(true);
  });

  it('rejects a tampered payload', async () => {
    const payload = '{"id":"evt_1"}';
    const header = await signatureHeader(payload);
    expect(await verifyStripeSignature('{"id":"evt_2"}', header, SECRET)).toBe(false);
  });

  it('rejects a tampered signature', async () => {
    const payload = '{"id":"evt_1"}';
    const header = await signatureHeader(payload);
    const tampered = header.slice(0, -4) + '0000';
    expect(await verifyStripeSignature(payload, tampered, SECRET)).toBe(false);
  });

  it('rejects a signature from a different secret', async () => {
    const payload = '{"id":"evt_1"}';
    const header = await signatureHeader(payload, Math.floor(Date.now() / 1000), 'whsec_other');
    expect(await verifyStripeSignature(payload, header, SECRET)).toBe(false);
  });

  it('rejects stale timestamps older than the 5-minute tolerance', async () => {
    const payload = '{"id":"evt_1"}';
    const stale = Math.floor(Date.now() / 1000) - 6 * 60;
    const header = await signatureHeader(payload, stale);
    expect(await verifyStripeSignature(payload, header, SECRET)).toBe(false);
  });

  it('rejects future timestamps beyond the tolerance', async () => {
    const payload = '{"id":"evt_1"}';
    const future = Math.floor(Date.now() / 1000) + 6 * 60;
    const header = await signatureHeader(payload, future);
    expect(await verifyStripeSignature(payload, header, SECRET)).toBe(false);
  });

  it('rejects a header without a v1 signature', async () => {
    const payload = '{"id":"evt_1"}';
    expect(await verifyStripeSignature(payload, `t=${Math.floor(Date.now() / 1000)}`, SECRET)).toBe(false);
  });

  it('rejects a header without a timestamp', async () => {
    const payload = '{"id":"evt_1"}';
    const header = `v1=${await hmacHex(SECRET, `${Math.floor(Date.now() / 1000)}.${payload}`)}`;
    expect(await verifyStripeSignature(payload, header, SECRET)).toBe(false);
  });

  it('rejects empty headers, payloads, or secrets', async () => {
    const payload = '{"id":"evt_1"}';
    expect(await verifyStripeSignature(payload, '', SECRET)).toBe(false);
    expect(await verifyStripeSignature('', await signatureHeader(payload), SECRET)).toBe(false);
    expect(await verifyStripeSignature(payload, await signatureHeader(payload), '')).toBe(false);
  });

  it('accepts when any one of several v1 signatures matches', async () => {
    const payload = '{"id":"evt_1"}';
    const now = Math.floor(Date.now() / 1000);
    const right = await hmacHex(SECRET, `${now}.${payload}`);
    const header = `t=${now},v1=deadbeef,v1=${right}`;
    expect(await verifyStripeSignature(payload, header, SECRET)).toBe(true);
  });

  it('tolerates surrounding whitespace in header pairs', async () => {
    const payload = '{"id":"evt_1"}';
    const bare = await signatureHeader(payload);
    expect(await verifyStripeSignature(payload, ` ${bare.replace(/,/g, ', ')} `, SECRET)).toBe(true);
  });
});

const envWithKey = { ...SANDBOX_BILLING_ENV } as unknown as Env;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('stripeRequest', () => {
  it('posts form-encoded params with a bearer token and parses the JSON response', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: 'cs_1', url: 'https://checkout.stripe.com/c/pay/cs_1' }));
    vi.stubGlobal('fetch', fetchMock);
    const json = await stripeRequest(envWithKey, '/v1/checkout/sessions', { mode: 'subscription', 'line_items[0][price]': 'price_1' });
    expect(json).toMatchObject({ id: 'cs_1', url: 'https://checkout.stripe.com/c/pay/cs_1' });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.stripe.com/v1/checkout/sessions');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer sk_test_123');
    expect((init.headers as Record<string, string>)['content-type']).toBe('application/x-www-form-urlencoded');
    expect((init.headers as Record<string, string>)['stripe-version']).toBe('2026-07-29.dahlia');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.body).toBe('mode=subscription&line_items%5B0%5D%5Bprice%5D=price_1');
  });

  it('refuses to call Stripe outside a sandbox or live billing mode, or with a key from the wrong environment', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);
    const disabled = 'Stripe requests are disabled for this billing environment';
    await expect(stripeRequest({ STRIPE_SECRET_KEY: 'sk_test_123' } as unknown as Env, '/v1/customers', {})).rejects.toThrow(disabled);
    await expect(stripeRequest({ BILLING_MODE: 'sandbox', STRIPE_SECRET_KEY: 'sk_live_123' } as unknown as Env, '/v1/customers', {})).rejects.toThrow(disabled);
    await expect(stripeRequest({ BILLING_MODE: 'live', STRIPE_SECRET_KEY: 'sk_test_123' } as unknown as Env, '/v1/customers', {})).rejects.toThrow(disabled);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a Stripe response whose livemode does not match the billing environment', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ id: 'cus_1', livemode: true })));
    await expect(stripeRequest(envWithKey, '/v1/customers', {})).rejects.toThrow('Stripe response belongs to a different billing environment');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ id: 'cus_2', livemode: false })));
    await expect(stripeRequest(envWithKey, '/v1/customers', {})).resolves.toMatchObject({ id: 'cus_2' });
  });

  it('sends DELETE requests with a form body and the idempotency key', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: 'sub_1', deleted: true }));
    vi.stubGlobal('fetch', fetchMock);
    await stripeRequest(envWithKey, '/v1/subscriptions/sub_1', {}, 'DELETE', 'ik_del');
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe('DELETE');
    expect((init.headers as Record<string, string>)['content-type']).toBe('application/x-www-form-urlencoded');
    expect((init.headers as Record<string, string>)['idempotency-key']).toBe('ik_del');
  });

  it('maps a Stripe error response to a thrown error with status and message', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ error: { message: 'card declined', code: 'card_declined' } }, 402));
    vi.stubGlobal('fetch', fetchMock);
    await expect(stripeRequest(envWithKey, '/v1/checkout/sessions', { mode: 'payment' })).rejects.toThrow(
      'stripe request failed: 402 card declined'
    );
  });

  it('throws when the secret key is not configured', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);
    await expect(stripeRequest({} as unknown as Env, '/v1/checkout/sessions', { mode: 'subscription' })).rejects.toThrow(
      'stripe secret key is not configured'
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('performs GET requests without a body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: 'cs_9' }));
    vi.stubGlobal('fetch', fetchMock);
    await stripeRequest(envWithKey, '/v1/checkout/sessions/cs_9', {}, 'GET');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.stripe.com/v1/checkout/sessions/cs_9');
    expect(init.method).toBe('GET');
    expect(init.body).toBeUndefined();
    expect((init.headers as Record<string, string>)['content-type']).toBeUndefined();
  });

  it('sends the Idempotency-Key header when an idempotency key is provided', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: 'cs_1' }));
    vi.stubGlobal('fetch', fetchMock);
    await stripeRequest(envWithKey, '/v1/checkout/sessions', { mode: 'subscription' }, 'POST', 'ik_abc123');
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>)['idempotency-key']).toBe('ik_abc123');
  });

  it('omits the Idempotency-Key header when no key is provided', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: 'cs_1' }));
    vi.stubGlobal('fetch', fetchMock);
    await stripeRequest(envWithKey, '/v1/checkout/sessions', { mode: 'subscription' });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>)['idempotency-key']).toBeUndefined();
  });
});

describe('checkout and portal helpers', () => {
  it('createCheckoutSession builds a subscription session with metadata and identity', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: 'cs_sub', url: 'https://checkout.stripe.com/c/pay/cs_sub' }));
    vi.stubGlobal('fetch', fetchMock);
    const session = await createCheckoutSession(envWithKey, {
      mode: 'subscription',
      priceId: 'price_pro',
      successUrl: 'https://app.example/success',
      cancelUrl: 'https://app.example/cancel',
      customer: 'cus_1',
      clientReferenceId: 'u_1',
      metadata: { kind: 'subscription', plan: 'pro' }
    });
    expect(session.id).toBe('cs_sub');
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = String(init.body);
    expect(body).toContain('mode=subscription');
    expect(body).toContain('line_items%5B0%5D%5Bprice%5D=price_pro');
    expect(body).toContain('line_items%5B0%5D%5Bquantity%5D=1');
    expect(body).toContain('success_url=https%3A%2F%2Fapp.example%2Fsuccess');
    expect(body).toContain('cancel_url=https%3A%2F%2Fapp.example%2Fcancel');
    expect(body).toContain('customer=cus_1');
    expect(body).toContain('client_reference_id=u_1');
    expect(body).toContain('metadata%5Bkind%5D=subscription');
    expect(body).toContain('metadata%5Bplan%5D=pro');
    expect(body).toMatch(/integration_identifier=testosaurus-[a-z]{8}(&|$)/);
    expect(body).not.toContain('payment_intent_data');
  });

  it('createCheckoutSession writes subscription metadata only in subscription mode', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: 'cs_sub', url: 'https://checkout.stripe.com/c/pay/cs_sub' }));
    vi.stubGlobal('fetch', fetchMock);
    await createCheckoutSession(envWithKey, {
      mode: 'subscription',
      priceId: 'price_pro',
      successUrl: 'https://app.example/success',
      cancelUrl: 'https://app.example/cancel',
      metadata: { kind: 'subscription' },
      subscriptionMetadata: { userId: 'u_1' }
    });
    const body = String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body);
    expect(body).toContain('subscription_data%5Bmetadata%5D%5BuserId%5D=u_1');
  });

  it('createCheckoutSession builds a payment top-up in EUR cents from micro-EUR', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: 'cs_top', url: 'https://checkout.stripe.com/c/pay/cs_top' }));
    vi.stubGlobal('fetch', fetchMock);
    await createCheckoutSession(envWithKey, {
      mode: 'payment',
      amountMicros: 5000000,
      successUrl: 'https://app.example/success',
      cancelUrl: 'https://app.example/cancel',
      metadata: { kind: 'topup', micros: '5000000', userId: 'u_1' }
    });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = String(init.body);
    expect(body).toContain('mode=payment');
    expect(body).toContain('line_items%5B0%5D%5Bprice_data%5D%5Bcurrency%5D=eur');
    expect(body).toContain('line_items%5B0%5D%5Bprice_data%5D%5Bunit_amount%5D=500');
    expect(body).toContain('metadata%5Bmicros%5D=5000000');
    expect(body).toContain('line_items%5B0%5D%5Bprice_data%5D%5Bproduct_data%5D%5Bname%5D=Testosaurus+prepaid+usage+credits');
    expect(body).toContain('line_items%5B0%5D%5Bprice_data%5D%5Bproduct_data%5D%5Btax_code%5D=txcd_10103001');
    expect(body).toContain('payment_intent_data%5Bmetadata%5D%5Bkind%5D=topup');
    expect(body).toContain('payment_intent_data%5Bmetadata%5D%5Bmicros%5D=5000000');
    expect(body).not.toContain('subscription_data');
  });

  it('createCheckoutSession turns Managed Payments on in both modes', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: 'cs_mp', url: 'https://checkout.stripe.com/c/pay/cs_mp', managed_payments: { enabled: true } }));
    vi.stubGlobal('fetch', fetchMock);
    await createCheckoutSession(envWithKey, { mode: 'subscription', priceId: 'price_pro', successUrl: 'https://app.example/success', cancelUrl: 'https://app.example/cancel' });
    await createCheckoutSession(envWithKey, { mode: 'payment', amountMicros: 10_000_000, successUrl: 'https://app.example/success', cancelUrl: 'https://app.example/cancel' });
    for (const [, init] of fetchMock.mock.calls as Array<[string, RequestInit]>) {
      expect(new URLSearchParams(String(init.body)).get('managed_payments[enabled]')).toBe('true');
    }
  });

  it('createCheckoutSession states the top-up tax behaviour and tax code explicitly', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: 'cs_top', url: 'https://checkout.stripe.com/c/pay/cs_top' }));
    vi.stubGlobal('fetch', fetchMock);
    await createCheckoutSession(envWithKey, { mode: 'payment', amountMicros: 10_000_000, successUrl: 'https://app.example/success', cancelUrl: 'https://app.example/cancel' });
    const body = new URLSearchParams(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body));
    expect(body.get('line_items[0][price_data][tax_behavior]')).toBe('exclusive');
    expect(body.get('line_items[0][price_data][product_data][tax_code]')).toBe('txcd_10103001');
  });

  it('createCheckoutSession never sends a key Managed Payments cannot run or an accounting id', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: 'cs_any', url: 'https://checkout.stripe.com/c/pay/cs_any' }));
    vi.stubGlobal('fetch', fetchMock);
    await createCheckoutSession(envWithKey, {
      mode: 'subscription', priceId: 'price_pro', successUrl: 'https://app.example/success', cancelUrl: 'https://app.example/cancel', customer: 'cus_1', clientReferenceId: 'u_1',
      couponId: 'coupon_1', expiresAt: 1_800_000_000, metadata: { userId: 'u_1', kind: 'subscription' }, subscriptionMetadata: { userId: 'u_1' }, idempotencyKey: 'ik_1'
    });
    await createCheckoutSession(envWithKey, {
      mode: 'payment', amountMicros: 10_000_000, successUrl: 'https://app.example/success', cancelUrl: 'https://app.example/cancel', customer: 'cus_1',
      metadata: { userId: 'u_1', kind: 'topup', micros: '10000000' }, idempotencyKey: 'ik_2'
    });
    const forbiddenPrefixes = [
      'automatic_tax', 'tax_id_collection', 'adaptive_pricing', 'payment_method_types', 'payment_method_configuration', 'excluded_payment_method_types',
      'customer_update', 'shipping_address_collection', 'shipping_options', 'invoice_creation', 'subscription_data[default_tax_rates]',
      'subscription_data[invoice_settings]', 'payment_intent_data[statement_descriptor]', 'payment_intent_data[statement_descriptor_suffix]',
      'payment_intent_data[receipt_email]', 'payment_intent_data[setup_future_usage]'
    ];
    for (const [, init] of fetchMock.mock.calls as Array<[string, RequestInit]>) {
      const keys = [...new URLSearchParams(String(init.body)).keys()];
      for (const prefix of forbiddenPrefixes) expect(keys.filter((key) => key.startsWith(prefix))).toEqual([]);
      expect(String(init.body)).not.toContain('accountingAttemptId');
      expect(String(init.body)).not.toContain('billingProfileId');
    }
  });

  it('createCheckoutSession forwards an idempotency key as the Idempotency-Key header', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: 'cs_sub', url: 'https://checkout.stripe.com/c/pay/cs_sub' }));
    vi.stubGlobal('fetch', fetchMock);
    await createCheckoutSession(envWithKey, {
      mode: 'subscription',
      priceId: 'price_pro',
      successUrl: 'https://app.example/success',
      cancelUrl: 'https://app.example/cancel',
      metadata: { kind: 'subscription', plan: 'pro' },
      idempotencyKey: '0123456789abcdef0123456789abcdef'
    });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>)['idempotency-key']).toBe('0123456789abcdef0123456789abcdef');
  });

  it('createPortalSession posts the customer and return url and returns the portal url', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: 'bps_1', url: 'https://billing.stripe.com/session/bps_1' }));
    vi.stubGlobal('fetch', fetchMock);
    const url = await createPortalSession(envWithKey, 'cus_1', 'https://app.example/dashboard');
    expect(url).toBe('https://billing.stripe.com/session/bps_1');
    const [target, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(target).toBe('https://api.stripe.com/v1/billing_portal/sessions');
    expect(String(init.body)).toBe('customer=cus_1&return_url=https%3A%2F%2Fapp.example%2Fdashboard');
  });

  it('retrieveCheckoutSession fetches the session by id', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ id: 'cs_1', url: 'https://checkout.stripe.com/c/pay/cs_1', mode: 'subscription', customer: 'cus_1', subscription: 'sub_1' })
    );
    vi.stubGlobal('fetch', fetchMock);
    const session = await retrieveCheckoutSession(envWithKey, 'cs_1');
    expect(session).toMatchObject({ id: 'cs_1', mode: 'subscription', customer: 'cus_1', subscription: 'sub_1' });
    const [target, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(target).toBe('https://api.stripe.com/v1/checkout/sessions/cs_1');
    expect(init.method).toBe('GET');
  });
});
