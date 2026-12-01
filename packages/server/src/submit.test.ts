import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './index';
import { defaultWidgetTheme } from '@testosaurus/shared';
import type { Env } from './types';
import { SANDBOX_BILLING_ENV, createTestD1, seedUser, withD1Batch } from './test-env';

type DbRow = Record<string, unknown>;

interface DbRoute {
  first?: DbRow | null;
}

function makeEnv(
  overrides: Partial<Env> = {},
  routes: Record<string, DbRoute> = {
    'app_tokens': { first: { id: 'tok-1', project_id: 'demo', mode: 'passive' } },
    'projects': { first: { turnstile_secret: '1x0000000000000000000000000000000AA', domains: 'localhost' } }
  }
): Env & { calls: Array<{ sql: string; args: unknown[] }>; queue: { send: ReturnType<typeof vi.fn> } } {
  const calls: Array<{ sql: string; args: unknown[] }> = [];
  const queue = { send: vi.fn().mockResolvedValue({ metadata: { metrics: {} } }) };
  const db = withD1Batch({
    calls,
    prepare(sql: string) {
      return {
        bind(...args: unknown[]) {
          return {
            async run() {
              calls.push({ sql, args });
              return { success: true, meta: { changes: 1 } };
            },
            async first() {
              calls.push({ sql, args });
              const hit = Object.entries(routes).find(([key]) => sql.includes(key));
              return (hit?.[1].first ?? null) as DbRow | null;
            },
            async all() {
              calls.push({ sql, args });
              return { results: [] };
            }
          };
        }
      };
    }
  });
  return {
    DB: db,
    SCREENSHOTS: {},
    RATE_LIMITER: { limit: async () => ({ success: true }) },
    SUBMIT_LIMITER: { limit: async () => ({ success: true }) },
    DISTILL_QUEUE: queue,
    ...overrides,
    calls,
    queue
  } as unknown as Env & { calls: Array<{ sql: string; args: unknown[] }>; queue: { send: ReturnType<typeof vi.fn> } };
}

const body = {
  raw: 'The checkout button does nothing',
  turnstileToken: 'test-token',
  context: {
    url: 'https://app.example.com/checkout',
    title: 'Checkout',
    userAgent: 'Mozilla/5.0',
    viewport: { width: 1440, height: 900 },
    language: 'en-US',
    console: []
  }
};

const ALLOWED_ORIGIN = { origin: 'http://localhost:5173' };
const PROJECT_ID = 'demo';
const PLATFORM_WIDGETS = {
  invisible: { sitekey: '0x4AAAAAAAPLATFORMINVIS0', secret: '0xPLATFORM-INVISIBLE-SECRET' },
  managed: { sitekey: '0x4AAAAAAAPLATFORMMANAG0', secret: '0xPLATFORM-MANAGED-SECRET' }
};
const PLATFORM_ENV = {
  APP_BASE_URL: 'https://testosaurus.dev',
  TURNSTILE_API_TOKEN: 'token',
  TURNSTILE_PLATFORM_WIDGETS: JSON.stringify(PLATFORM_WIDGETS)
} as unknown as Partial<Env>;
const BYOK_SITEKEY = '0x4AAAAAAABYOKKEY0000000';

async function submitRequest(env: Env, payload: unknown = body, headers: Record<string, string> = ALLOWED_ORIGIN): Promise<Response> {
  return createApp().request('/api/submit', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': 'pk_demo', ...headers },
    body: typeof payload === 'string' ? payload : JSON.stringify(payload)
  }, env);
}

function stubSiteverify(verdict: Record<string, unknown>): ReturnType<typeof vi.fn> {
  const siteverify = vi.fn().mockResolvedValue(new Response(JSON.stringify({ 'error-codes': [], ...verdict }), { status: 200 }));
  vi.stubGlobal('fetch', siteverify);
  return siteverify;
}

function siteverifySecret(siteverify: ReturnType<typeof vi.fn>): string | null {
  const init = siteverify.mock.calls[0]?.[1] as RequestInit | undefined;
  return new URLSearchParams(String(init?.body ?? '')).get('secret');
}

function platformEnv(project: Record<string, unknown>, token: Record<string, unknown> = { id: 'tok-1', project_id: PROJECT_ID, mode: 'passive' }) {
  return makeEnv(PLATFORM_ENV, { 'app_tokens': { first: token }, 'projects': { first: { turnstile_source: 'auto', turnstile_mode: 'invisible', ...project } } });
}

const VALID_VERDICT = { success: true, action: 'submit_feedback', hostname: 'testosaurus.dev', cdata: PROJECT_ID };

describe('POST /api/submit', () => {
  it('rejects an unknown api key with 401', async () => {
    const env = makeEnv({}, { 'app_tokens': { first: null } });
    const res = await submitRequest(env);
    expect(res.status).toBe(401);
    expect(env.calls.some((c) => c.sql.includes('INSERT INTO submissions'))).toBe(false);
  });

  it('rejects an invalid payload with 400 invalid_payload', async () => {
    const env = makeEnv();
    const res = await submitRequest(env, { raw: '', context: body.context });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid payload', code: 'invalid_payload' });
  });

  it('stores the row and returns 201', async () => {
    const env = makeEnv();
    const res = await submitRequest(env);
    expect(res.status).toBe(201);
    const data = (await res.json()) as { ok: boolean; id: string };
    expect(data.ok).toBe(true);
    expect(typeof data.id).toBe('string');
    const insert = env.calls.find((c) => c.sql.includes('INSERT INTO submissions'));
    expect(insert).toBeDefined();
    expect(insert!.args[1]).toBe('demo');
    expect(JSON.parse(insert!.args[4] as string).url).toBe('https://app.example.com/checkout');
    expect(insert!.args[6]).toBe('pending');
  });

  it('stores the token id, not the raw key, in client_key', async () => {
    const env = makeEnv({}, { 'app_tokens': { first: { id: 'tok-1', project_id: 'demo', mode: 'passive' } }, 'projects': { first: { turnstile_secret: '1x0000000000000000000000000000000AA', domains: 'localhost' } } });
    const res = await submitRequest(env);
    expect(res.status).toBe(201);
    const insert = env.calls.find((c) => c.sql.includes('INSERT INTO submissions'));
    expect(insert!.args[2]).toBe('tok-1');
    expect(insert!.args[2]).not.toBe('pk_demo');
  });

  it('adds exactly one extra D1 statement on the accepted-submit path', async () => {
    const env = makeEnv({}, {
      'app_tokens': { first: { id: 'tok-1', project_id: 'demo', mode: 'passive', owner_id: 'owner-1', plan: 'free', balance_micros: 0, submissions: 0 } },
      'projects': { first: { turnstile_secret: '1x0000000000000000000000000000000AA', domains: 'localhost' } }
    });
    const res = await submitRequest(env);
    expect(res.status).toBe(201);
    const usageWrites = env.calls.filter((c) => c.sql.startsWith('INSERT INTO usage_periods'));
    expect(usageWrites).toHaveLength(1);
    expect(usageWrites[0].sql).toContain('ON CONFLICT');
    expect(env.calls.filter((c) => c.sql.includes('INSERT INTO submissions'))).toHaveLength(1);
    const insertIndex = env.calls.findIndex((c) => c.sql.includes('INSERT INTO submissions'));
    expect(env.calls[insertIndex + 1].sql).toContain('INSERT INTO usage_periods');
    expect(env.calls[insertIndex + 2].sql).toContain('INTO activation_events');
    expect(env.calls[insertIndex + 2].args).toContain('first_submit');
    expect(env.calls).toHaveLength(9);
  });

  it('sends a distillation message to the queue without needing a gateway key', async () => {
    const env = makeEnv();
    const res = await submitRequest(env);
    expect(res.status).toBe(201);
    expect(env.queue.send).toHaveBeenCalledTimes(1);
    const sent = env.queue.send.mock.calls[0][0] as { id: string; raw: string; context: { url: string } };
    expect(typeof sent.id).toBe('string');
    expect(sent.raw).toBe(body.raw);
    expect(sent.context.url).toBe('https://app.example.com/checkout');
  });

  it('rejects a screenshotRef from another project with 400 invalid_payload', async () => {
    const env = makeEnv();
    const res = await submitRequest(env, { ...body, context: { ...body.context, screenshotRef: 'shots/other-project/abc.png' } });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { code: string }).code).toBe('invalid_payload');
  });

  it('accepts a screenshotRef within the caller project', async () => {
    const env = makeEnv();
    const res = await submitRequest(env, { ...body, context: { ...body.context, screenshotRef: 'shots/demo/abc.png' } });
    expect(res.status).toBe(201);
  });

  it('rejects a replayRef from another project with 400 invalid_payload', async () => {
    const env = makeEnv();
    const res = await submitRequest(env, { ...body, context: { ...body.context, replayRef: 'replays/other-project/abc.json' } });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { code: string }).code).toBe('invalid_payload');
  });

  it('still returns 201 when the queue send fails', async () => {
    const env = makeEnv({ LLM_GATEWAY_KEY: 'sk-test' });
    env.queue.send.mockRejectedValue(new Error('queue down'));
    const res = await submitRequest(env);
    expect(res.status).toBe(201);
  });

  it('rejects a body larger than 100KB based on actual bytes with too_large', async () => {
    const env = makeEnv();
    const res = await submitRequest(env, { ...body, hp: '', raw: 'x'.repeat(100_001) });
    expect(res.status).toBe(413);
    expect(((await res.json()) as { code: string }).code).toBe('too_large');
  });

  it('rejects unparseable JSON with invalid_payload', async () => {
    const env = makeEnv();
    const res = await submitRequest(env, '{not json');
    expect(res.status).toBe(400);
    expect(((await res.json()) as { code: string }).code).toBe('invalid_payload');
  });

  it('rejects a url-only report with link_only', async () => {
    const env = makeEnv();
    const res = await submitRequest(env, { ...body, raw: 'https://spam.example.com/buy-now' });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { code: string }).code).toBe('link_only');
  });

  it('rejects a submission with a filled honeypot with code honeypot', async () => {
    const env = makeEnv({}, { 'app_tokens': { first: { id: 'tok-1', project_id: 'demo', mode: 'passive' } } });
    const res = await submitRequest(env, { ...body, hp: 'http://spam.example' });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { code: string }).code).toBe('honeypot');
  });

  it('answers the daily cap with 429 daily_limit', async () => {
    const env = makeEnv({ TOKEN_DAILY_SUBMIT_LIMIT: '1' }, {
      'COUNT(*)': { first: { c: 1 } },
      'app_tokens': { first: { id: 'tok-1', project_id: 'demo', mode: 'passive' } },
      'FROM projects': { first: { turnstile_secret: '1x0000000000000000000000000000000AA', domains: 'localhost' } }
    });
    const res = await submitRequest(env);
    expect(res.status).toBe(429);
    expect(((await res.json()) as { code: string }).code).toBe('daily_limit');
  });

  it('rejects a submission with no turnstile token with verification_required', async () => {
    const env = makeEnv({}, { 'app_tokens': { first: { id: 'tok-1', project_id: 'demo', mode: 'passive' } }, 'projects': { first: { domains: 'localhost' } } });
    const res = await submitRequest(env, { ...body, turnstileToken: undefined });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'verification required', code: 'verification_required' });
  });

  it('serves the Cloudflare test keys to auto projects outside production and accepts their tokens', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const env = makeEnv({}, { 'app_tokens': { first: { id: 'tok-1', project_id: 'demo', mode: 'passive' } }, 'projects': { first: { turnstile_source: 'auto', turnstile_sitekey: null, turnstile_secret: null, domains: 'localhost' } } });
    const res = await submitRequest(env);
    expect(res.status).toBe(201);
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('rejects a submission with a failed turnstile verification with verification_failed', async () => {
    stubSiteverify({ success: false, 'error-codes': ['invalid-input-response'] });
    const env = platformEnv({ domains: 'localhost' });
    const res = await submitRequest(env, { ...body, turnstileToken: 'dummy' });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { code: string }).code).toBe('verification_failed');
    vi.unstubAllGlobals();
  });

  it('fails closed when siteverify is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));
    const env = platformEnv({ domains: 'localhost' });
    const res = await submitRequest(env, { ...body, turnstileToken: 'x' });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { code: string }).code).toBe('verification_failed');
    vi.unstubAllGlobals();
  });

  it('rejects with 403 when siteverify returns a non-object body', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('null', { status: 200 })));
    const env = platformEnv({ domains: 'localhost' });
    const res = await submitRequest(env, { ...body, turnstileToken: 'dummy' });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { code: string }).code).toBe('verification_failed');
    vi.unstubAllGlobals();
  });

  it('refuses every auto project when production has no platform widget, without calling siteverify', async () => {
    const siteverify = stubSiteverify(VALID_VERDICT);
    const env = makeEnv({ APP_BASE_URL: 'https://testosaurus.dev', TURNSTILE_API_TOKEN: 'token' } as Partial<Env>, {
      'app_tokens': { first: { id: 'tok-1', project_id: 'demo', mode: 'passive' } },
      'projects': { first: { turnstile_source: 'auto', turnstile_sitekey: '1x00000000000000000000AA', turnstile_secret: '1x0000000000000000000000000000000AA', domains: 'localhost' } }
    });
    const res = await submitRequest(env);
    expect(res.status).toBe(403);
    expect(((await res.json()) as { code: string }).code).toBe('verification_required');
    expect(siteverify).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe('POST /api/submit platform verification', () => {
  it('accepts a platform-host token from a listed Origin and verifies with the platform secret for the mode', async () => {
    const siteverify = stubSiteverify(VALID_VERDICT);
    const env = platformEnv({ domains: 'app.example.com' });
    const res = await submitRequest(env, body, { origin: 'https://app.example.com' });
    expect(res.status).toBe(201);
    expect(siteverify).toHaveBeenCalledTimes(1);
    expect(siteverifySecret(siteverify)).toBe(PLATFORM_WIDGETS.invisible.secret);
    vi.unstubAllGlobals();
  });

  it('uses the managed platform widget secret for a managed-mode project', async () => {
    const siteverify = stubSiteverify(VALID_VERDICT);
    const env = platformEnv({ domains: 'app.example.com', turnstile_mode: 'managed' });
    const res = await submitRequest(env, body, { origin: 'https://app.example.com' });
    expect(res.status).toBe(201);
    expect(siteverifySecret(siteverify)).toBe(PLATFORM_WIDGETS.managed.secret);
    vi.unstubAllGlobals();
  });

  it('ignores a legacy per-project widget stored on an auto project', async () => {
    const siteverify = stubSiteverify(VALID_VERDICT);
    const env = platformEnv({ domains: 'app.example.com', turnstile_sitekey: '0x4AAAAAAALEGACYKEY00000', turnstile_secret: 'legacy-secret' });
    const res = await submitRequest(env, body, { origin: 'https://app.example.com' });
    expect(res.status).toBe(201);
    expect(siteverifySecret(siteverify)).toBe(PLATFORM_WIDGETS.invisible.secret);
    vi.unstubAllGlobals();
  });

  it('accepts a localhost Origin on any port for a localhost domain', async () => {
    stubSiteverify(VALID_VERDICT);
    const env = platformEnv({ domains: 'localhost' });
    const res = await submitRequest(env, body, { origin: 'http://localhost:5173' });
    expect(res.status).toBe(201);
    vi.unstubAllGlobals();
  });

  it('rejects an unlisted or missing Origin with 403 domain_mismatch before any siteverify call', async () => {
    const origins: Array<Record<string, string>> = [{ origin: 'https://evil.example' }, { origin: 'https://app.example.com.evil.com' }, { origin: 'null' }, {}];
    for (const headers of origins) {
      const siteverify = stubSiteverify(VALID_VERDICT);
      const env = platformEnv({ domains: 'app.example.com' });
      const res = await submitRequest(env, body, headers);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: 'origin not allowed', code: 'domain_mismatch' });
      expect(siteverify).not.toHaveBeenCalled();
      expect(env.calls.some((c) => c.sql.includes('INSERT INTO submissions'))).toBe(false);
      vi.unstubAllGlobals();
    }
  });

  it('rejects a token whose siteverify hostname is not the platform host', async () => {
    stubSiteverify({ ...VALID_VERDICT, hostname: 'app.example.com' });
    const env = platformEnv({ domains: 'app.example.com' });
    const res = await submitRequest(env, body, { origin: 'https://app.example.com' });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { code: string }).code).toBe('verification_failed');
    vi.unstubAllGlobals();
  });

  it('rejects a token issued for another action', async () => {
    stubSiteverify({ ...VALID_VERDICT, action: 'login' });
    const env = platformEnv({ domains: 'app.example.com' });
    const res = await submitRequest(env, body, { origin: 'https://app.example.com' });
    expect(res.status).toBe(403);
    vi.unstubAllGlobals();
  });

  it('accepts the platform origin for the playground and docs even when it is not a project domain', async () => {
    stubSiteverify(VALID_VERDICT);
    const env = platformEnv({ domains: 'app.example.com' });
    const res = await submitRequest(env, body, { origin: 'https://testosaurus.dev' });
    expect(res.status).toBe(201);
    vi.unstubAllGlobals();
  });

  it('rejects a token whose cdata names another project', async () => {
    stubSiteverify({ ...VALID_VERDICT, cdata: 'other-project' });
    const env = platformEnv({ domains: 'app.example.com' });
    const res = await submitRequest(env, body, { origin: 'https://app.example.com' });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { code: string }).code).toBe('verification_failed');
    vi.unstubAllGlobals();
  });

  it("accepts the project's cdata", async () => {
    stubSiteverify({ ...VALID_VERDICT, cdata: PROJECT_ID });
    const env = platformEnv({ domains: 'app.example.com' });
    const res = await submitRequest(env, body, { origin: 'https://app.example.com' });
    expect(res.status).toBe(201);
    vi.unstubAllGlobals();
  });

  it('rejects a missing or empty cdata with 403 verification_failed', async () => {
    const { cdata: _omitted, ...withoutCData } = VALID_VERDICT;
    for (const verdict of [withoutCData, { ...VALID_VERDICT, cdata: '' }]) {
      stubSiteverify(verdict);
      const env = platformEnv({ domains: 'app.example.com' });
      const res = await submitRequest(env, body, { origin: 'https://app.example.com' });
      expect(res.status).toBe(403);
      expect(((await res.json()) as { code: string }).code).toBe('verification_failed');
      vi.unstubAllGlobals();
    }
  });

  it('verifies a BYOK project with its own secret and still requires the platform hostname', async () => {
    const siteverify = stubSiteverify(VALID_VERDICT);
    const env = platformEnv({ domains: 'app.example.com', turnstile_source: 'byok', turnstile_sitekey: BYOK_SITEKEY, turnstile_secret: 'byok-secret' });
    const res = await submitRequest(env, body, { origin: 'https://app.example.com' });
    expect(res.status).toBe(201);
    expect(siteverifySecret(siteverify)).toBe('byok-secret');
    vi.unstubAllGlobals();
    stubSiteverify({ ...VALID_VERDICT, hostname: 'app.example.com' });
    const rejected = await submitRequest(platformEnv({ domains: 'app.example.com', turnstile_source: 'byok', turnstile_sitekey: BYOK_SITEKEY, turnstile_secret: 'byok-secret' }), body, { origin: 'https://app.example.com' });
    expect(rejected.status).toBe(403);
    vi.unstubAllGlobals();
  });

  it('records referral widget evidence for the embedding host and never for the platform host', async () => {
    const owner = { id: 'tok-1', project_id: PROJECT_ID, mode: 'passive', owner_id: 'owner-1', plan: 'free', balance_micros: 0, submissions: 0 };
    const evidence = async (domains: string, origin: string) => {
      stubSiteverify(VALID_VERDICT);
      const env = platformEnv({ domains }, owner);
      const res = await submitRequest(env, body, { origin });
      expect(res.status).toBe(201);
      vi.unstubAllGlobals();
      return env.calls.find((c) => c.sql.includes('referral_widget_evidence'));
    };
    const customer = await evidence('app.acme.io', 'https://app.acme.io');
    expect(customer!.args[3]).toBe('app.acme.io');
    expect(customer!.args[5]).toBe(1);
    const platform = await evidence('app.acme.io', 'https://testosaurus.dev');
    expect(platform!.args[3]).toBe('testosaurus.dev');
    expect(platform!.args[5]).toBe(0);
  });
});

describe('GET /api/config', () => {
  it('returns a BYOK project its own sitekey and the project id as turnstile cdata', async () => {
    const env = makeEnv({}, { 'app_tokens': { first: { id: 'tok-1', project_id: 'demo', mode: 'passive' } }, 'projects': { first: { turnstile_source: 'byok', turnstile_sitekey: BYOK_SITEKEY, turnstile_secret: 'byok-secret' } } });
    const res = await createApp().request('/api/config', { headers: { 'x-api-key': 'pk_demo' } }, env);
    expect(res.status).toBe(200);
    const data = (await res.json()) as Record<string, unknown>;
    expect(data.mode).toBe('passive');
    expect(data.turnstileSiteKey).toBe(BYOK_SITEKEY);
    expect(data.turnstileCData).toBe('demo');
    expect(JSON.stringify(data)).not.toContain('byok-secret');
  });

  it('returns an auto project the platform sitekey for its mode, ignoring a stored legacy key', async () => {
    for (const [mode, sitekey] of [['invisible', PLATFORM_WIDGETS.invisible.sitekey], ['managed', PLATFORM_WIDGETS.managed.sitekey], [null, PLATFORM_WIDGETS.invisible.sitekey]] as const) {
      const env = platformEnv({ turnstile_mode: mode, turnstile_sitekey: '0x4AAAAAAALEGACYKEY00000', turnstile_secret: 'legacy' });
      const res = await createApp().request('/api/config', { headers: { 'x-api-key': 'pk_demo' } }, env);
      const data = (await res.json()) as { turnstileSiteKey: string | null; turnstileCData: string };
      expect(data.turnstileSiteKey).toBe(sitekey);
      expect(data.turnstileCData).toBe('demo');
    }
  });

  it('serves the Cloudflare test sitekey outside production and none when production lacks the platform widget', async () => {
    const dev = makeEnv({}, { 'app_tokens': { first: { id: 'tok-1', project_id: 'demo', mode: 'passive' } }, 'projects': { first: { turnstile_source: 'auto' } } });
    expect(((await (await createApp().request('/api/config', { headers: { 'x-api-key': 'pk_demo' } }, dev)).json()) as { turnstileSiteKey: string }).turnstileSiteKey).toBe('1x00000000000000000000AA');
    const prod = makeEnv({ TURNSTILE_API_TOKEN: 'token' }, { 'app_tokens': { first: { id: 'tok-1', project_id: 'demo', mode: 'passive' } }, 'projects': { first: { turnstile_source: 'auto', turnstile_sitekey: '1x00000000000000000000AA' } } });
    expect(((await (await createApp().request('/api/config', { headers: { 'x-api-key': 'pk_demo' } }, prod)).json()) as { turnstileSiteKey: string | null }).turnstileSiteKey).toBeNull();
  });

  it('defaults showBranding to true when the project has no branding setting', async () => {
    const env = makeEnv({}, { 'app_tokens': { first: { id: 'tok-1', project_id: 'demo', mode: 'passive', plan: 'pro' } }, 'projects': { first: { turnstile_sitekey: null } } });
    const res = await createApp().request('/api/config', { headers: { 'x-api-key': 'pk_demo' } }, env);
    expect(res.status).toBe(200);
    const data = (await res.json()) as { showBranding: boolean };
    expect(data.showBranding).toBe(true);
  });

  it('returns showBranding true for a free owner even when the project setting is false', async () => {
    const env = makeEnv({}, { 'app_tokens': { first: { id: 'tok-1', project_id: 'demo', mode: 'passive', plan: 'free' } }, 'projects': { first: { turnstile_sitekey: null, show_branding: 0 } } });
    const res = await createApp().request('/api/config', { headers: { 'x-api-key': 'pk_demo' } }, env);
    const data = (await res.json()) as { showBranding: boolean };
    expect(data.showBranding).toBe(true);
  });

  it('returns showBranding false for a paid owner with the project setting disabled', async () => {
    const env = makeEnv({}, { 'app_tokens': { first: { id: 'tok-1', project_id: 'demo', mode: 'passive', plan: 'pro' } }, 'projects': { first: { turnstile_sitekey: null, show_branding: 0 } } });
    const res = await createApp().request('/api/config', { headers: { 'x-api-key': 'pk_demo' } }, env);
    const data = (await res.json()) as { showBranding: boolean };
    expect(data.showBranding).toBe(false);
  });

  it('serves the exact default theme when no widget theme is stored', async () => {
    const env = makeEnv({}, { 'app_tokens': { first: { id: 'tok-1', project_id: 'demo', mode: 'passive', plan: 'free' } }, 'projects': { first: { turnstile_sitekey: null } } });
    const res = await createApp().request('/api/config', { headers: { 'x-api-key': 'pk_demo' } }, env);
    expect(res.status).toBe(200);
    const data = (await res.json()) as { theme: unknown };
    expect(data.theme).toEqual(defaultWidgetTheme);
    expect(env.calls.some((c) => c.sql.includes('widget_theme'))).toBe(true);
  });

  it('strips pro theme fields for a free owner but keeps free fields', async () => {
    const env = makeEnv({}, {
      'app_tokens': { first: { id: 'tok-1', project_id: 'demo', mode: 'passive', plan: 'free' } },
      'projects': { first: { turnstile_sitekey: null, widget_theme: JSON.stringify({ accentColor: '#ff0000', position: 'bottom-left' }) } }
    });
    const res = await createApp().request('/api/config', { headers: { 'x-api-key': 'pk_demo' } }, env);
    const data = (await res.json()) as { theme: { accentColor: string; position: string } };
    expect(data.theme.accentColor).toBe('#4ade80');
    expect(data.theme.position).toBe('bottom-left');
  });

  it('serves stored pro theme fields for a paid owner', async () => {
    const env = makeEnv({}, {
      'app_tokens': { first: { id: 'tok-1', project_id: 'demo', mode: 'passive', plan: 'pro' } },
      'projects': { first: { turnstile_sitekey: null, widget_theme: JSON.stringify({ accentColor: '#ff0000' }) } }
    });
    const res = await createApp().request('/api/config', { headers: { 'x-api-key': 'pk_demo' } }, env);
    const data = (await res.json()) as { theme: { accentColor: string } };
    expect(data.theme.accentColor).toBe('#ff0000');
  });
});

describe('POST /api/submit integrity', () => {
  interface Fixture {
    db: Env['DB'];
    env: Env & { queue: { send: ReturnType<typeof vi.fn> } };
    userId: string;
    projectId: string;
    tokenId: string;
    token: string;
  }

  async function fixture(): Promise<Fixture> {
    const db = (await createTestD1()) as Env['DB'];
    const userId = await seedUser(db, `${crypto.randomUUID()}@x.test`, 'password123', 'Owner');
    const projectId = crypto.randomUUID();
    const tokenId = crypto.randomUUID();
    const token = `pk_${crypto.randomUUID()}`;
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, domains) VALUES (?, ?, ?, ?, ?)')
      .bind(projectId, userId, 'Integrity', new Date().toISOString(), 'localhost')
      .run();
    await db.prepare('INSERT INTO app_tokens (id, project_id, token, name, mode, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(tokenId, projectId, token, 'integrity', 'passive', new Date().toISOString())
      .run();
    const queue = { send: vi.fn().mockResolvedValue(undefined) };
    const env = {
      DB: db,
      SCREENSHOTS: {},
      RATE_LIMITER: { limit: async () => ({ success: true }) },
      SUBMIT_LIMITER: { limit: async () => ({ success: true }) },
      DISTILL_QUEUE: queue,
      ...SANDBOX_BILLING_ENV,
      queue
    } as unknown as Fixture['env'];
    return { db, env, userId, projectId, tokenId, token };
  }

  async function send(f: Fixture, payload: Record<string, unknown> = {}, headers: Record<string, string> = ALLOWED_ORIGIN): Promise<Response> {
    return createApp().request('/api/submit', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': f.token, ...headers },
      body: JSON.stringify({ ...body, ...payload })
    }, f.env);
  }

  async function count(f: Fixture, sql: string, ...args: unknown[]): Promise<number> {
    const row = (await f.db.prepare(sql).bind(...args).first()) as { c: number } | null;
    return Number(row?.c ?? 0);
  }

  async function storedRow(f: Fixture, id: string): Promise<{ context: string; distill_state: string; distill_error: string | null; client_submission_id: string | null }> {
    return (await f.db.prepare('SELECT context, distill_state, distill_error, client_submission_id FROM submissions WHERE id = ?').bind(id).first()) as {
      context: string;
      distill_state: string;
      distill_error: string | null;
      client_submission_id: string | null;
    };
  }

  async function rejection(f: Fixture): Promise<{ code: string | null; host: string | null; at: string | null }> {
    const row = (await f.db.prepare('SELECT last_rejection_code AS code, last_rejection_host AS host, last_rejection_at AS at FROM app_tokens WHERE id = ?').bind(f.tokenId).first()) as {
      code: string | null;
      host: string | null;
      at: string | null;
    };
    return row;
  }

  afterEach(() => {
    vi.useRealTimers();
  });

  it('answers a resent report with the first id and stores, meters, queues and announces it once', async () => {
    const f = await fixture();
    const clientSubmissionId = crypto.randomUUID();
    const first = await send(f, { clientSubmissionId });
    expect(first.status).toBe(201);
    const { id } = (await first.json()) as { id: string };
    const second = await send(f, { clientSubmissionId });
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({ id, ok: true });
    expect(await count(f, 'SELECT COUNT(*) AS c FROM submissions WHERE project = ?', f.projectId)).toBe(1);
    expect(await count(f, 'SELECT COALESCE(SUM(submissions), 0) AS c FROM usage_periods WHERE user_id = ?', f.userId)).toBe(1);
    expect(f.env.queue.send).toHaveBeenCalledTimes(1);
    expect((await storedRow(f, id)).client_submission_id).toBe(clientSubmissionId);
  });

  it('lets exactly one of two concurrent resends create the report', async () => {
    const f = await fixture();
    const clientSubmissionId = crypto.randomUUID();
    const responses = await Promise.all([send(f, { clientSubmissionId }), send(f, { clientSubmissionId })]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 201]);
    const ids = await Promise.all(responses.map(async (response) => ((await response.json()) as { id: string }).id));
    expect(ids[0]).toBe(ids[1]);
    expect(await count(f, 'SELECT COUNT(*) AS c FROM submissions WHERE project = ?', f.projectId)).toBe(1);
    expect(await count(f, 'SELECT COALESCE(SUM(submissions), 0) AS c FROM usage_periods WHERE user_id = ?', f.userId)).toBe(1);
    expect(f.env.queue.send).toHaveBeenCalledTimes(1);
  });

  it('scopes a clientSubmissionId to its project and treats reports without one as distinct', async () => {
    const f = await fixture();
    const other = await fixture();
    const clientSubmissionId = crypto.randomUUID();
    const ids = [await send(f, { clientSubmissionId }), await send(other, { clientSubmissionId })].map(async (response) => {
      expect(response.status).toBe(201);
      return ((await response.json()) as { id: string }).id;
    });
    expect(new Set(await Promise.all(ids)).size).toBe(2);
    expect((await send(f, {})).status).toBe(201);
    expect((await send(f, {})).status).toBe(201);
    expect(await count(f, 'SELECT COUNT(*) AS c FROM submissions WHERE project = ?', f.projectId)).toBe(3);
  });

  it('retries a failed queue send once and keeps the row pending when the retry succeeds', async () => {
    const f = await fixture();
    f.env.queue.send.mockRejectedValueOnce(new Error('queue hiccup'));
    const res = await send(f);
    expect(res.status).toBe(201);
    const { id } = (await res.json()) as { id: string };
    expect(f.env.queue.send).toHaveBeenCalledTimes(2);
    expect(await storedRow(f, id)).toMatchObject({ distill_state: 'pending', distill_error: null });
  });

  it('marks the stored row failed when the queue send fails twice and still answers 201', async () => {
    const f = await fixture();
    f.env.queue.send.mockRejectedValue(new Error('queue down'));
    const res = await send(f);
    expect(res.status).toBe(201);
    const { id } = (await res.json()) as { id: string };
    expect(f.env.queue.send).toHaveBeenCalledTimes(2);
    expect(await storedRow(f, id)).toMatchObject({ distill_state: 'failed', distill_error: 'Could not queue analysis' });
    expect(await count(f, 'SELECT COALESCE(SUM(submissions), 0) AS c FROM usage_periods WHERE user_id = ?', f.userId)).toBe(1);
  });

  it('drops a context ref that has no uploads row, links the one that does, and queues the cleaned context', async () => {
    const f = await fixture();
    const replayRef = `replays/${f.projectId}/${crypto.randomUUID()}.json`;
    const screenshotRef = `shots/${f.projectId}/${crypto.randomUUID()}.png`;
    const clientSubmissionId = crypto.randomUUID();
    await f.db.prepare('INSERT INTO uploads (ref, project, kind, size, submission_id, created_at, client_submission_id) VALUES (?, ?, ?, ?, NULL, ?, ?)')
      .bind(replayRef, f.projectId, 'replays', 10, new Date().toISOString(), clientSubmissionId)
      .run();
    const res = await send(f, { clientSubmissionId, context: { ...body.context, screenshotRef, replayRef } });
    expect(res.status).toBe(201);
    const { id } = (await res.json()) as { id: string };
    const context = JSON.parse((await storedRow(f, id)).context) as { screenshotRef?: string; replayRef?: string };
    expect(context.screenshotRef).toBeUndefined();
    expect(context.replayRef).toBe(replayRef);
    const linked = (await f.db.prepare('SELECT submission_id FROM uploads WHERE ref = ?').bind(replayRef).first()) as { submission_id: string };
    expect(linked.submission_id).toBe(id);
    const queued = f.env.queue.send.mock.calls[0][0] as { context: { screenshotRef?: string; replayRef?: string } };
    expect(queued.context.screenshotRef).toBeUndefined();
    expect(queued.context.replayRef).toBe(replayRef);
  });

  it('forgets the visitor digest of an upload once a report links it', async () => {
    const f = await fixture();
    const linkedRef = `shots/${f.projectId}/${crypto.randomUUID()}.png`;
    const orphanRef = `shots/${f.projectId}/${crypto.randomUUID()}.png`;
    const clientSubmissionId = crypto.randomUUID();
    for (const ref of [linkedRef, orphanRef]) {
      await f.db.prepare('INSERT INTO uploads (ref, project, kind, size, submission_id, created_at, visitor_key, client_submission_id) VALUES (?, ?, ?, ?, NULL, ?, ?, ?)')
        .bind(ref, f.projectId, 'shots', 10, new Date().toISOString(), 'digest', clientSubmissionId)
        .run();
    }
    const res = await send(f, { clientSubmissionId, context: { ...body.context, screenshotRef: linkedRef } });
    expect(res.status).toBe(201);
    const keys = (await f.db.prepare('SELECT ref, visitor_key FROM uploads WHERE project = ?').bind(f.projectId).all()).results as Array<{ ref: string; visitor_key: string | null }>;
    expect(keys.find((row) => row.ref === linkedRef)!.visitor_key).toBeNull();
    expect(keys.find((row) => row.ref === orphanRef)!.visitor_key).toBe('digest');
  });

  it('records a domain_mismatch on the token once per 60 seconds', async () => {
    const f = await fixture();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-10T12:00:00.000Z'));
    const unlisted = { origin: 'http://127.0.0.1:3000' };
    const first = await send(f, {}, unlisted);
    expect(first.status).toBe(403);
    expect(await rejection(f)).toEqual({ code: 'domain_mismatch', host: '127.0.0.1', at: '2026-10-10T12:00:00.000Z' });
    vi.setSystemTime(new Date('2026-10-10T12:00:30.000Z'));
    expect((await send(f, {}, { origin: 'http://127.0.0.1:3001' })).status).toBe(403);
    expect(await rejection(f)).toEqual({ code: 'domain_mismatch', host: '127.0.0.1', at: '2026-10-10T12:00:00.000Z' });
    vi.setSystemTime(new Date('2026-10-10T12:01:01.000Z'));
    expect((await send(f, {}, { origin: 'http://192.0.2.1:3000' })).status).toBe(403);
    expect(await rejection(f)).toEqual({ code: 'domain_mismatch', host: '192.0.2.1', at: '2026-10-10T12:01:01.000Z' });
  });

  it('records a different rejection code immediately and keeps a null host without an Origin', async () => {
    const f = await fixture();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-10T12:00:00.000Z'));
    expect((await send(f, {}, {})).status).toBe(403);
    expect(await rejection(f)).toEqual({ code: 'domain_mismatch', host: null, at: '2026-10-10T12:00:00.000Z' });
    vi.setSystemTime(new Date('2026-10-10T12:00:05.000Z'));
    expect((await send(f, { turnstileToken: undefined })).status).toBe(403);
    expect(await rejection(f)).toEqual({ code: 'verification_required', host: 'localhost', at: '2026-10-10T12:00:05.000Z' });
  });

  it('records payload rejections such as a url-only report and leaves an accepted send untouched', async () => {
    const f = await fixture();
    expect((await send(f, { raw: 'https://spam.example.com' })).status).toBe(400);
    expect((await rejection(f)).code).toBe('link_only');
    const other = await fixture();
    expect((await send(other)).status).toBe(201);
    expect(await rejection(other)).toEqual({ code: null, host: null, at: null });
  });
});
