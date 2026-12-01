import { describe, expect, it, vi } from 'vitest';
import { createApp } from './index';
import type { Env } from './types';
import { SANDBOX_BILLING_ENV, createTestD1, seedUser } from './test-env';
import { clientIpKey, logRateLimit } from './middleware-ratelimit';
import { issueUploadTicket, reportGrantExpiry, type UploadKind } from './report-grants';

const body = JSON.stringify({
  raw: 'feedback',
  turnstileToken: 'test-token',
  context: {
    url: 'https://app.example.com/',
    title: 't',
    userAgent: 'ua',
    viewport: { width: 800, height: 600 },
    language: 'en',
    console: []
  }
});

const PROJECT_ROW = { turnstile_source: 'auto', turnstile_sitekey: null, turnstile_secret: null, domains: 'localhost' };
const SUBMIT_HEADERS = { 'content-type': 'application/json', 'x-api-key': 'pk_demo', origin: 'http://localhost:5173' };
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const AUTH_SECRET = 'test-secret-0123456789abcdefghijklmnop';
const TICKET_CSID = '3f2b8c1e-5d4a-4e6b-9a7c-1b2c3d4e5f60';

async function mintTicket(kind: UploadKind, backstop = false): Promise<string> {
  return (await issueUploadTicket(AUTH_SECRET, kind, 'demo', TICKET_CSID, reportGrantExpiry(), backstop)).ticket;
}

function makeEnv(overrides: Partial<Env> & Record<string, unknown> = {}, dbRows: Record<string, Record<string, unknown> | Array<Record<string, unknown>> | null> = {}, sqlLog: Array<{ sql: string; args: unknown[] }> = []): Env {
  const db = {
    prepare(sql: string) {
      return {
        bind(...args: unknown[]) {
          sqlLog.push({ sql, args });
          return {
            async first() {
              const hit = Object.entries(dbRows).find(([key]) => sql.includes(key));
              const val = hit?.[1];
              if (val !== undefined && val !== null && !Array.isArray(val)) {
                if (sql.includes('app_tokens') && val.revoked_at) return null;
                return val as Record<string, unknown> | null;
              }
              if (sql.includes('app_tokens')) {
                return { id: 't1', project_id: 'demo', mode: 'passive' };
              }
              return null;
            },
            async all() {
              const hit = Object.entries(dbRows).find(([key]) => sql.includes(key));
              const val = hit?.[1];
              if (Array.isArray(val)) return { results: val as Array<Record<string, unknown>> };
              return { results: [] };
            },
            async run() {
              return { success: true, meta: { changes: 1 } };
            }
          };
        }
      };
    }
  };
  return {
    DB: db,
    SCREENSHOTS: {} as Env['SCREENSHOTS'],
    RATE_LIMITER: { limit: async () => ({ success: true }) },
    SUBMIT_LIMITER: { limit: async () => ({ success: true }) },
    UPLOAD_LIMITER: { limit: async () => ({ success: true }) },
    DISTILL_QUEUE: { send: async () => undefined },
    ...overrides
  } as Env;
}

describe('protections', () => {
  it('responds to OPTIONS preflight with CORS headers', async () => {
    const env = makeEnv({ ALLOWED_ORIGINS: 'https://app.example.com' });
    const res = await createApp().request('/api/submit', {
      method: 'OPTIONS',
      headers: { origin: 'https://app.example.com', 'access-control-request-method': 'POST' }
    }, env);
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe('https://app.example.com');
    expect(res.headers.get('access-control-allow-headers')).toContain('x-api-key');
    expect(res.headers.get('access-control-allow-methods')).toContain('PATCH');
    expect(res.headers.get('access-control-allow-methods')).toContain('DELETE');
  });

  it('does not add CORS headers for disallowed origins', async () => {
    const env = makeEnv({ ALLOWED_ORIGINS: 'https://app.example.com' });
    const res = await createApp().request('/api/submit', {
      method: 'OPTIONS',
      headers: { origin: 'https://evil.test' }
    }, env);
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('grants CORS for a DB-registered origin when env ALLOWED_ORIGINS is unset', async () => {
    const env = makeEnv({ ALLOWED_ORIGINS: '' }, { 'allowed_origins': [{ origin: 'https://db.example.com' }] });
    const res = await createApp().request('/api/submit', {
      method: 'OPTIONS',
      headers: { origin: 'https://db.example.com', 'access-control-request-method': 'POST' }
    }, env);
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe('https://db.example.com');
  });

  it('does not grant CORS for an origin that is in neither env nor DB', async () => {
    const env = makeEnv({ ALLOWED_ORIGINS: '' }, { 'allowed_origins': [{ origin: 'https://db.example.com' }] });
    const res = await createApp().request('/api/submit', {
      method: 'OPTIONS',
      headers: { origin: 'https://other.test' }
    }, env);
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('grants CORS for a bare-host token project domain when the global list is empty', async () => {
    const env = makeEnv({ ALLOWED_ORIGINS: '' }, {
      'FROM app_tokens': { id: 't1', project_id: 'p1', mode: 'passive' },
      'FROM projects': { id: 'p1', domains: 'app.example.com' }
    });
    const res = await createApp().request('/api/config?apiKey=pk_test', {
      method: 'GET',
      headers: { Origin: 'https://app.example.com' }
    }, env);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://app.example.com');
    expect(res.headers.get('Vary')).toContain('Origin');
  });

  it('grants a localhost domain on any port', async () => {
    for (const origin of ['http://localhost:3000', 'http://localhost:4321']) {
      const env = makeEnv({ ALLOWED_ORIGINS: '' }, {
        'FROM app_tokens': { id: 't1', project_id: 'p1', mode: 'passive' },
        'FROM projects': { id: 'p1', domains: 'localhost' }
      });
      const res = await createApp().request('/api/config?apiKey=pk_test', { method: 'GET', headers: { Origin: origin } }, env);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe(origin);
    }
  });

  it('still grants CORS for legacy rows stored with a scheme or a port', async () => {
    for (const [domains, origin] of [['https://app.example.com', 'https://app.example.com'], ['localhost:3000', 'http://localhost:5173']]) {
      const env = makeEnv({ ALLOWED_ORIGINS: '' }, {
        'FROM app_tokens': { id: 't1', project_id: 'p1', mode: 'passive' },
        'FROM projects': { id: 'p1', domains }
      });
      const res = await createApp().request('/api/config?apiKey=pk_test', { method: 'GET', headers: { Origin: origin } }, env);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe(origin);
    }
  });

  it('does not grant CORS to subdomains, lookalike hosts, opaque or non-http origins', async () => {
    for (const origin of ['https://sub.app.example.com', 'https://app.example.com.evil.com', 'https://evil.example', 'null', 'ftp://app.example.com']) {
      const env = makeEnv({ ALLOWED_ORIGINS: '' }, {
        'FROM app_tokens': { id: 't1', project_id: 'p1', mode: 'passive' },
        'FROM projects': { id: 'p1', domains: 'app.example.com' }
      });
      const res = await createApp().request('/api/config?apiKey=pk_test', { method: 'GET', headers: { Origin: origin } }, env);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
    }
  });

  it('does not grant CORS to an origin absent from the token project domains', async () => {
    const env = makeEnv({ ALLOWED_ORIGINS: '' }, {
      'FROM app_tokens': { id: 't1', project_id: 'p1', mode: 'passive' },
      'FROM projects': { id: 'p1', domains: 'other.example.com' }
    });
    const res = await createApp().request('/api/config?apiKey=pk_test', {
      method: 'GET',
      headers: { Origin: 'https://app.example.com' }
    }, env);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('reflects any origin when the token project domains are a wildcard', async () => {
    const env = makeEnv({ ALLOWED_ORIGINS: '' }, {
      'FROM app_tokens': { id: 't1', project_id: 'p1', mode: 'passive' },
      'FROM projects': { id: 'p1', domains: '*' }
    });
    const res = await createApp().request('/api/config?apiKey=pk_test', {
      method: 'GET',
      headers: { Origin: 'https://unlisted.example.com' }
    }, env);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://unlisted.example.com');
  });

  it('does not grant CORS for a revoked token', async () => {
    const env = makeEnv({ ALLOWED_ORIGINS: '' }, {
      'FROM app_tokens': { id: 't1', project_id: 'p1', mode: 'passive', revoked_at: '2026-01-01T00:00:00Z' },
      'FROM projects': { id: 'p1', domains: 'app.example.com' }
    });
    const res = await createApp().request('/api/config?apiKey=pk_test', {
      method: 'GET',
      headers: { Origin: 'https://app.example.com' }
    }, env);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('answers a token-authenticated OPTIONS preflight with the project origin and Vary', async () => {
    const env = makeEnv({ ALLOWED_ORIGINS: '' }, {
      'FROM app_tokens': { id: 't1', project_id: 'p1', mode: 'passive' },
      'FROM projects': { id: 'p1', domains: 'app.example.com' }
    });
    const res = await createApp().request('/api/config?apiKey=pk_test', {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://app.example.com',
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Headers': 'x-api-key'
      }
    }, env);
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://app.example.com');
    expect(res.headers.get('Vary')).toContain('Origin');
  });

  it('answers an OPTIONS preflight from an unlisted origin without ACAO', async () => {
    const env = makeEnv({ ALLOWED_ORIGINS: '' }, {
      'FROM app_tokens': { id: 't1', project_id: 'p1', mode: 'passive' },
      'FROM projects': { id: 'p1', domains: 'app.example.com' }
    });
    const res = await createApp().request('/api/submit?apiKey=pk_test', {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' }
    }, env);
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('rejects oversized submit payloads with 413', async () => {
    const env = makeEnv();
    const big = { ...JSON.parse(body), raw: 'x'.repeat(100_001) };
    const res = await createApp().request('/api/submit', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': 'pk_demo' },
      body: JSON.stringify(big)
    }, env);
    expect(res.status).toBe(413);
  });

  it('returns 429 when rate limited', async () => {
    const env = makeEnv({
      RATE_LIMITER: { limit: vi.fn().mockResolvedValue({ success: false }) } as unknown as Env['RATE_LIMITER']
    });
    const res = await createApp().request('/api/submit', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': 'pk_demo' },
      body
    }, env);
    expect(res.status).toBe(429);
  });

  async function postSubmit(env: Env, headers: Record<string, string> = {}, payload: string = body): Promise<Response> {
    return createApp().request('/api/submit', { method: 'POST', headers: { ...SUBMIT_HEADERS, ...headers }, body: payload }, env);
  }

  it('rate limits by token even when the ip is not limited', async () => {
    const calls: string[] = [];
    const limiter = {
      limit: vi.fn(async (arg: { key: string }) => {
        calls.push(arg.key);
        return { success: !arg.key.startsWith('token:') };
      })
    };
    const env = makeEnv({ RATE_LIMITER: limiter as unknown as Env['RATE_LIMITER'] }, { turnstile_secret: PROJECT_ROW });
    const res = await postSubmit(env);
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: 'rate limited', code: 'rate_limited' });
    expect(calls).toContain('token:t1');
  });

  it('checks the per-token limiter after Turnstile so a failed verification never spends the budget', async () => {
    const limiter = { limit: vi.fn().mockResolvedValue({ success: true }) };
    const visitor = { limit: vi.fn().mockResolvedValue({ success: true }) };
    const env = makeEnv({ RATE_LIMITER: limiter as unknown as Env['RATE_LIMITER'], SUBMIT_LIMITER: visitor as unknown as Env['SUBMIT_LIMITER'] }, { turnstile_secret: PROJECT_ROW });
    const res = await postSubmit(env, {}, JSON.stringify({ ...JSON.parse(body), turnstileToken: undefined }));
    expect(res.status).toBe(403);
    expect(limiter.limit.mock.calls.map((call) => call[0].key)).not.toContain('token:t1');
    expect(visitor.limit).not.toHaveBeenCalled();
  });

  it('fails closed instead of accepting a report when the per-visitor limiter binding is missing', async () => {
    const sqlLog: Array<{ sql: string; args: unknown[] }> = [];
    const queue = { send: vi.fn(async () => undefined) };
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const env = makeEnv({ SUBMIT_LIMITER: undefined, DISTILL_QUEUE: queue as unknown as Env['DISTILL_QUEUE'] }, { turnstile_secret: PROJECT_ROW }, sqlLog);
    const res = await postSubmit(env);
    expect(res.status).toBe(500);
    expect(sqlLog.some((entry) => entry.sql.includes('INSERT INTO submissions'))).toBe(false);
    expect(queue.send).not.toHaveBeenCalled();
  });

  it('keys the per-visitor limiter by token id and the IPv6 /64 prefix', async () => {
    const keys: string[] = [];
    const visitor = { limit: vi.fn(async (arg: { key: string }) => { keys.push(arg.key); return { success: true }; }) };
    const env = makeEnv({ SUBMIT_LIMITER: visitor as unknown as Env['SUBMIT_LIMITER'] }, { turnstile_secret: PROJECT_ROW });
    await postSubmit(env, { 'cf-connecting-ip': '2001:db8::1' });
    await postSubmit(env, { 'cf-connecting-ip': '2001:db8::ffff' });
    await postSubmit(env, { 'cf-connecting-ip': '203.0.113.7' });
    expect(keys).toEqual([`t1:${clientIpKey('2001:db8::1')}`, `t1:${clientIpKey('2001:db8::1')}`, 't1:203.0.113.7']);
    expect(keys[0]).toContain('t1:');
    expect(keys[0]).toContain('/64');
  });

  it('answers 429 rate_limited from the per-visitor limiter and limits one /64 while another still passes', async () => {
    const used = new Map<string, number>();
    const visitor = {
      limit: vi.fn(async (arg: { key: string }) => {
        const count = (used.get(arg.key) ?? 0) + 1;
        used.set(arg.key, count);
        return { success: count <= 5 };
      })
    };
    const env = makeEnv({ SUBMIT_LIMITER: visitor as unknown as Env['SUBMIT_LIMITER'] }, { turnstile_secret: PROJECT_ROW });
    const statuses: number[] = [];
    for (let host = 1; host <= 6; host += 1) statuses.push((await postSubmit(env, { 'cf-connecting-ip': `2001:db8::${host}` })).status);
    expect(statuses).toEqual([201, 201, 201, 201, 201, 429]);
    const limited = await postSubmit(env, { 'cf-connecting-ip': '2001:db8::7' });
    expect(await limited.json()).toMatchObject({ code: 'rate_limited' });
    expect((await postSubmit(env, { 'cf-connecting-ip': '2001:db9::1' })).status).toBe(201);
  });

  it('enforces the per-token daily submit cap with a UTC range query', async () => {
    const sqlLog: Array<{ sql: string; args: unknown[] }> = [];
    const env = makeEnv({ TOKEN_DAILY_SUBMIT_LIMIT: '2' }, { turnstile_secret: PROJECT_ROW, 'COUNT(*)': { c: 2 } }, sqlLog);
    const res = await postSubmit(env);
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: 'daily limit reached', code: 'daily_limit' });
    const daily = sqlLog.find((entry) => entry.sql.includes('client_key = ? AND created_at >= ? AND created_at < ?'));
    expect(daily).toBeDefined();
    expect(sqlLog.some((entry) => entry.sql.includes('substr(created_at'))).toBe(false);
  });

  it('does not count submissions when Turnstile fails', async () => {
    const sqlLog: Array<{ sql: string; args: unknown[] }> = [];
    const env = makeEnv({ TOKEN_DAILY_SUBMIT_LIMIT: '2' }, { turnstile_secret: PROJECT_ROW, 'COUNT(*)': { c: 2 } }, sqlLog);
    const res = await postSubmit(env, {}, JSON.stringify({ ...JSON.parse(body), turnstileToken: undefined }));
    expect(res.status).toBe(403);
    expect(sqlLog.some((entry) => entry.sql.includes('FROM submissions'))).toBe(false);
  });

  it('rejects a screenshot upload when the storage quota is exceeded', async () => {
    const env = makeEnv({ AUTH_SECRET, RESOURCE_INCLUDED_STORAGE_FREE: String(1024 / 1024 ** 3) }, {
      'FROM projects p JOIN user u': { owner_id: 'u1', plan: 'free', balance_micros: 0 },
      'SUM(u.size)': { bytes: 2048, count: 2 }
    });
    const res = await createApp().request(`/api/screenshot?ticket=${await mintTicket('shots')}`, {
      method: 'PUT',
      headers: { 'content-type': 'image/png', 'x-api-key': 'pk_demo' },
      body: new Uint8Array([...PNG_SIGNATURE, 1, 2, 3])
    }, env);
    expect(res.status).toBe(413);
  });

  it('rejects a screenshot upload when the object count limit is exceeded', async () => {
    const env = makeEnv({ AUTH_SECRET, RESOURCE_HARDCAP_STORAGE_FREE: '1' }, {
      'FROM projects p JOIN user u': { owner_id: 'u1', plan: 'free', balance_micros: 0 },
      'SUM(u.size)': { bytes: 0, count: 1 }
    });
    const res = await createApp().request(`/api/screenshot?ticket=${await mintTicket('shots')}`, {
      method: 'PUT',
      headers: { 'content-type': 'image/png', 'x-api-key': 'pk_demo' },
      body: new Uint8Array([...PNG_SIGNATURE, 1, 2, 3])
    }, env);
    expect(res.status).toBe(413);
  });

  it('accepts a screenshot upload within quota and records it', async () => {
    const put = vi.fn().mockResolvedValue(undefined);
    const env = makeEnv(
      { AUTH_SECRET, RESOURCE_INCLUDED_STORAGE_FREE: '0.0009765625', SCREENSHOTS: { put } as unknown as Env['SCREENSHOTS'] },
      {
        'FROM projects p JOIN user u': { owner_id: 'u1', plan: 'free', balance_micros: 0 },
        'SUM(u.size)': { bytes: 0, count: 0 }
      }
    );
    const res = await createApp().request(`/api/screenshot?ticket=${await mintTicket('shots')}`, {
      method: 'PUT',
      headers: { 'content-type': 'image/png', 'x-api-key': 'pk_demo' },
      body: new Uint8Array([...PNG_SIGNATURE, 1, 2, 3])
    }, env);
    expect(res.status).toBe(200);
    expect(put).toHaveBeenCalledTimes(1);
  });

  function countingLimiter(visitorLimit: number, tokenLimit: number): { keys: string[]; limit: (arg: { key: string }) => Promise<{ success: boolean }> } {
    const counts = new Map<string, number>();
    const keys: string[] = [];
    return {
      keys,
      limit: async ({ key }) => {
        keys.push(key);
        const used = (counts.get(key) ?? 0) + 1;
        counts.set(key, used);
        return { success: used <= (key.startsWith('token:') ? tokenLimit : visitorLimit) };
      }
    };
  }

  async function putFrom(env: Env, ip: string, bytes: number[] = [...PNG_SIGNATURE, 1]): Promise<Response> {
    return Promise.resolve(createApp().request(`/api/screenshot?ticket=${await mintTicket('shots')}`, {
      method: 'PUT',
      headers: { 'content-type': 'image/png', 'x-api-key': 'pk_demo', 'cf-connecting-ip': ip },
      body: new Uint8Array(bytes)
    }, env));
  }

  it('spends the visitor budget first and the shared token budget only once an upload passed its checks', async () => {
    const limiter = countingLimiter(30, 30);
    const env = makeEnv({ AUTH_SECRET, UPLOAD_LIMITER: limiter as unknown as Env['UPLOAD_LIMITER'], SCREENSHOTS: { put: async () => undefined } as unknown as Env['SCREENSHOTS'] });
    expect((await putFrom(env, '203.0.113.7')).status).toBe(200);
    expect(limiter.keys).toEqual(['t1:203.0.113.7', 'token:t1']);
    limiter.keys.length = 0;
    for (const bytes of [[], [1, 2, 3]]) expect((await putFrom(env, '203.0.113.7', bytes)).status).toBe(400);
    expect(limiter.keys).toEqual(['t1:203.0.113.7', 't1:203.0.113.7']);
  });

  it('lets one visitor use up only its own upload budget and leaves the shared token budget to other visitors', async () => {
    const limiter = countingLimiter(3, 1);
    const env = makeEnv({ AUTH_SECRET, UPLOAD_LIMITER: limiter as unknown as Env['UPLOAD_LIMITER'], SCREENSHOTS: { put: async () => undefined } as unknown as Env['SCREENSHOTS'] });
    const flood: number[] = [];
    for (let attempt = 0; attempt < 5; attempt += 1) flood.push((await putFrom(env, '203.0.113.7', [])).status);
    expect(flood).toEqual([400, 400, 400, 429, 429]);
    expect((await putFrom(env, '198.51.100.9')).status).toBe(200);
    expect((await putFrom(env, '192.0.2.44')).status).toBe(429);
  });

  it('logs the visitor key when either upload limiter refuses', async () => {
    for (const [visitorLimit, tokenLimit] of [[0, 30], [30, 0]]) {
      const sqlLog: Array<{ sql: string; args: unknown[] }> = [];
      const limiter = countingLimiter(visitorLimit, tokenLimit);
      const env = makeEnv({ AUTH_SECRET, UPLOAD_LIMITER: limiter as unknown as Env['UPLOAD_LIMITER'], SCREENSHOTS: { put: async () => undefined } as unknown as Env['SCREENSHOTS'] }, {}, sqlLog);
      const limited = await putFrom(env, '2001:db8::1');
      expect(limited.status).toBe(429);
      expect(await limited.json()).toEqual({ error: 'rate limited', code: 'rate_limited' });
      const logged = sqlLog.find((entry) => entry.sql.includes('INSERT INTO rate_limit_events'));
      expect(logged!.args.slice(1, 3)).toEqual(['upload', `t1:${clientIpKey('2001:db8::1')}`]);
    }
  });

  it('refuses a screenshot body that is not a PNG with 400 before storing anything', async () => {
    const put = vi.fn().mockResolvedValue(undefined);
    const env = makeEnv({ AUTH_SECRET, SCREENSHOTS: { put } as unknown as Env['SCREENSHOTS'] });
    for (const bytes of [[1, 2, 3], [137, 80, 78, 71], [0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0]]) {
      const res = await createApp().request(`/api/screenshot?ticket=${await mintTicket('shots')}`, {
        method: 'PUT',
        headers: { 'content-type': 'image/png', 'x-api-key': 'pk_demo' },
        body: new Uint8Array(bytes)
      }, env);
      expect(res.status).toBe(400);
    }
    expect(put).not.toHaveBeenCalled();
  });

  it('refuses a replay body that does not start with [ with 400 before storing anything', async () => {
    const put = vi.fn().mockResolvedValue(undefined);
    const env = makeEnv({ AUTH_SECRET, SCREENSHOTS: { put } as unknown as Env['SCREENSHOTS'] });
    for (const text of ['{"type":4}', 'not json', ' [1]']) {
      const res = await createApp().request(`/api/replay?ticket=${await mintTicket('replays')}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', 'x-api-key': 'pk_demo' },
        body: new TextEncoder().encode(text)
      }, env);
      expect(res.status).toBe(400);
    }
    expect(put).not.toHaveBeenCalled();
  });

  it('rejects a url-only submission as link_only', async () => {
    const env = makeEnv();
    const res = await postSubmit(env, {}, JSON.stringify({ ...JSON.parse(body), raw: 'https://spam.example.com/buy-now' }));
    expect(res.status).toBe(400);
    expect((await res.json()) as { error: string }).toEqual({ error: 'spam detected', code: 'link_only' });
  });

  it('rejects a submission when the token exceeds the burst cap with a friendly 429', async () => {
    const env = makeEnv({ SPAM_BURST_LIMIT: '10' }, { turnstile_secret: PROJECT_ROW, 'client_key = ? AND created_at': { c: 10 } });
    const res = await postSubmit(env);
    expect(res.status).toBe(429);
    expect((await res.json()) as { error: string }).toEqual({ error: 'Too many reports from this site. Try again in a minute.', code: 'rate_limited' });
  });

  it('applies the default burst cap of 10 per 60 seconds when the variables are unset', async () => {
    const sqlLog: Array<{ sql: string; args: unknown[] }> = [];
    const allowed = await postSubmit(makeEnv({}, { turnstile_secret: PROJECT_ROW, 'client_key = ? AND created_at': { c: 9 } }, sqlLog));
    expect(allowed.status).toBe(201);
    const burst = sqlLog.find((entry) => entry.sql.includes('FROM submissions WHERE client_key = ? AND created_at >= ?') && entry.args.length === 2);
    const [clientKey, since] = burst!.args as [string, string];
    expect(clientKey).toBe('t1');
    const windowMs = Date.now() - new Date(since).getTime();
    expect(windowMs).toBeGreaterThanOrEqual(59_000);
    expect(windowMs).toBeLessThan(65_000);
    const blocked = await postSubmit(makeEnv({}, { turnstile_secret: PROJECT_ROW, 'client_key = ? AND created_at': { c: 10 } }));
    expect(blocked.status).toBe(429);
  });

  it('disables the burst cap when SPAM_BURST_LIMIT is 0', async () => {
    const env = makeEnv({ SPAM_BURST_LIMIT: '0', TOKEN_DAILY_SUBMIT_LIMIT: '0' }, { turnstile_secret: PROJECT_ROW, 'client_key = ? AND created_at': { c: 999 } });
    expect((await postSubmit(env)).status).toBe(201);
  });

  it('returns 401 (not 500) for /api/storage without a session', async () => {
    const db = await createTestD1();
    const env = makeEnv({ DB: db as Env['DB'], AUTH_SECRET: 'test-secret-0123456789abcdefghijklmnop' });
    const res = await createApp().request('/api/storage', {}, env);
    expect(res.status).toBe(401);
  });

  it('returns 401 (not 500) for /api/insights without a session', async () => {
    const db = await createTestD1();
    const env = makeEnv({ DB: db as Env['DB'], AUTH_SECRET: 'test-secret-0123456789abcdefghijklmnop' });
    const res = await createApp().request('/api/insights', {}, env);
    expect(res.status).toBe(401);
  });
});

describe('logRateLimit', () => {
  it('inserts a rate-limit event', async () => {
    const calls: Array<{ sql: string; args: unknown[] }> = [];
    const db = {
      prepare(sql: string) {
        return {
          bind(...args: unknown[]) {
            return {
              async run() {
                calls.push({ sql, args });
                return { meta: { changes: 1 } };
              }
            };
          }
        };
      }
    } as unknown as Env['DB'];
    await logRateLimit({ DB: db } as unknown as Env, 'ip', '1.2.3.4');
    expect(calls.some((c) => c.sql.includes('INSERT INTO rate_limit_events'))).toBe(true);
  });
});

describe('upload orphan protection', () => {
  const HOUR_MS = 60 * 60 * 1000;
  const MIB = 1024 * 1024;
  const VISITOR_A = '203.0.113.7';
  const VISITOR_B = '198.51.100.9';

  async function seedProject(db: Env['DB'], ownerId: string): Promise<{ projectId: string; token: string }> {
    const projectId = crypto.randomUUID();
    const token = `pk_${crypto.randomUUID()}`;
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, domains) VALUES (?, ?, ?, ?, ?)')
      .bind(projectId, ownerId, 'Orphans', new Date().toISOString(), 'localhost')
      .run();
    await db.prepare('INSERT INTO app_tokens (id, project_id, token, name, mode, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(crypto.randomUUID(), projectId, token, 'orphans', 'passive', new Date().toISOString())
      .run();
    return { projectId, token };
  }

  async function seedOrphans(db: Env['DB'], projectId: string, count: number, ageMs: number, size = 4, visitorKey: string | null = null): Promise<void> {
    const createdAt = new Date(Date.now() - ageMs).toISOString();
    const statements = Array.from({ length: count }, () =>
      db.prepare('INSERT INTO uploads (ref, project, kind, size, submission_id, created_at, visitor_key) VALUES (?, ?, ?, ?, NULL, ?, ?)')
        .bind(`shots/${projectId}/${crypto.randomUUID()}.png`, projectId, 'shots', size, createdAt, visitorKey)
    );
    await db.batch(statements);
  }

  async function storedVisitorKey(db: Env['DB'], projectId: string): Promise<string> {
    const row = (await db.prepare('SELECT visitor_key FROM uploads WHERE project = ? AND visitor_key IS NOT NULL').bind(projectId).first()) as { visitor_key: string } | null;
    return row!.visitor_key;
  }

  async function seedLinkedUpload(db: Env['DB'], projectId: string): Promise<void> {
    const submissionId = crypto.randomUUID();
    await db.prepare("INSERT INTO submissions (id, project, client_key, raw, context, distill_state, created_at) VALUES (?, ?, 'tok', 'raw', '{}', 'none', ?)")
      .bind(submissionId, projectId, new Date().toISOString())
      .run();
    await db.prepare('INSERT INTO uploads (ref, project, kind, size, submission_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(`shots/${projectId}/${crypto.randomUUID()}.png`, projectId, 'shots', 4, submissionId, new Date().toISOString())
      .run();
  }

  function uploadEnv(db: Env['DB'], overrides: Record<string, unknown> = {}): Env & { put: ReturnType<typeof vi.fn> } {
    const put = vi.fn().mockResolvedValue(undefined);
    return {
      DB: db,
      SCREENSHOTS: { put },
      RATE_LIMITER: { limit: async () => ({ success: true }) },
      UPLOAD_LIMITER: { limit: async () => ({ success: true }) },
      AUTH_SECRET,
      ...SANDBOX_BILLING_ENV,
      ...overrides,
      put
    } as unknown as Env & { put: ReturnType<typeof vi.fn> };
  }

  async function ticketFor(env: Env, token: string, kind: 'screenshot' | 'replay', ip: string): Promise<string> {
    const res = await createApp().request('/api/report-grant', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': token, 'cf-connecting-ip': ip, origin: 'http://localhost:5173' },
      body: JSON.stringify({ turnstileToken: 'test-token', clientSubmissionId: crypto.randomUUID(), attachments: [kind] })
    }, env);
    expect(res.status).toBe(201);
    return ((await res.json()) as { tickets: Record<string, string> }).tickets[kind];
  }

  async function putScreenshot(env: Env, token: string, bytes: number[] = [...PNG_SIGNATURE, 1, 2, 3], ip = VISITOR_A): Promise<Response> {
    const ticket = await ticketFor(env, token, 'screenshot', ip);
    return Promise.resolve(createApp().request(`/api/screenshot?ticket=${encodeURIComponent(ticket)}`, {
      method: 'PUT',
      headers: { 'content-type': 'image/png', 'x-api-key': token, 'cf-connecting-ip': ip },
      body: new Uint8Array(bytes)
    }, env));
  }

  async function putReplay(env: Env, token: string, bytes: number, ip = VISITOR_A): Promise<Response> {
    const ticket = await ticketFor(env, token, 'replay', ip);
    const payload = new Uint8Array(bytes).fill(0x20);
    payload[0] = 0x5b;
    return Promise.resolve(createApp().request(`/api/replay?ticket=${encodeURIComponent(ticket)}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', 'x-api-key': token, 'cf-connecting-ip': ip },
      body: payload
    }, env));
  }

  async function projectAtVisitorBudget(): Promise<{ db: Env['DB']; env: ReturnType<typeof uploadEnv>; projectId: string; token: string }> {
    const db = await createTestD1();
    const ownerId = await seedUser(db, `${crypto.randomUUID()}@x.test`, 'password123', 'B');
    const { projectId, token } = await seedProject(db, ownerId);
    const env = uploadEnv(db);
    expect((await putScreenshot(env, token)).status).toBe(200);
    await seedOrphans(db, projectId, 28, 5 * 60 * 1000, 4, await storedVisitorKey(db, projectId));
    expect((await putScreenshot(env, token)).status).toBe(200);
    return { db, env, projectId, token };
  }

  it('does not let 1000 old orphans block an upload that will be linked', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'orphans@x.test', 'password123', 'O');
    const { projectId, token } = await seedProject(db, ownerId);
    await seedOrphans(db, projectId, 1000, 2 * HOUR_MS);
    const env = uploadEnv(db);
    const res = await putScreenshot(env, token);
    expect(res.status).toBe(200);
    expect(env.put).toHaveBeenCalledTimes(1);
  });

  it('still counts linked uploads against the object cap', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'linked@x.test', 'password123', 'L');
    const { projectId, token } = await seedProject(db, ownerId);
    await seedLinkedUpload(db, projectId);
    await seedOrphans(db, projectId, 5, 2 * HOUR_MS);
    const env = uploadEnv(db, { RESOURCE_HARDCAP_STORAGE_FREE: '1' });
    const res = await putScreenshot(env, token);
    expect(res.status).toBe(413);
    expect(env.put).not.toHaveBeenCalled();
  });

  it('refuses the 31st unattached upload of one visitor within an hour with 429', async () => {
    const { env, token } = await projectAtVisitorBudget();
    const refused = await putScreenshot(env, token);
    expect(refused.status).toBe(429);
    expect(await refused.json()).toEqual({ error: 'too many unattached uploads', code: 'rate_limited' });
    expect(env.put).toHaveBeenCalledTimes(2);
  });

  it('does not let one visitor at the unattached budget block another visitor of the same project', async () => {
    const { env, token } = await projectAtVisitorBudget();
    expect((await putScreenshot(env, token, undefined, VISITOR_A)).status).toBe(429);
    expect((await putScreenshot(env, token, undefined, VISITOR_B)).status).toBe(200);
    expect((await putReplay(env, token, 64, VISITOR_B)).status).toBe(200);
  });

  it('counts a visitor unattached budget only for the last hour', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'hour@x.test', 'password123', 'H');
    const { projectId, token } = await seedProject(db, ownerId);
    const env = uploadEnv(db);
    expect((await putScreenshot(env, token)).status).toBe(200);
    await seedOrphans(db, projectId, 30, 2 * HOUR_MS, 4, await storedVisitorKey(db, projectId));
    expect((await putScreenshot(env, token)).status).toBe(200);
  });

  it('treats IPv6 addresses of one /64 as one visitor', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'sixtyfour@x.test', 'password123', 'S');
    const { projectId, token } = await seedProject(db, ownerId);
    const env = uploadEnv(db);
    expect((await putScreenshot(env, token, undefined, '2001:db8::1')).status).toBe(200);
    await seedOrphans(db, projectId, 29, 5 * 60 * 1000, 4, await storedVisitorKey(db, projectId));
    expect((await putScreenshot(env, token, undefined, '2001:db8::ffff')).status).toBe(429);
    expect((await putScreenshot(env, token, undefined, '2001:db9::1')).status).toBe(200);
  });

  it('refuses a visitor upload that would pass 30 MiB unattached within the hour and still serves others', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'bytes@x.test', 'password123', 'Y');
    const { projectId, token } = await seedProject(db, ownerId);
    const env = uploadEnv(db);
    expect((await putScreenshot(env, token)).status).toBe(200);
    await seedOrphans(db, projectId, 1, 5 * 60 * 1000, 30 * MIB - 4, await storedVisitorKey(db, projectId));
    const refused = await putScreenshot(env, token);
    expect(refused.status).toBe(429);
    expect(env.put).toHaveBeenCalledTimes(1);
    expect((await putScreenshot(env, token, undefined, VISITOR_B)).status).toBe(200);
  });

  it('stores a digest of the visitor and never the address', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'digest@x.test', 'password123', 'D');
    const { projectId, token } = await seedProject(db, ownerId);
    const env = uploadEnv(db);
    expect((await putScreenshot(env, token, undefined, '2001:db8::1')).status).toBe(200);
    expect((await putScreenshot(env, token, undefined, '2001:db8::2')).status).toBe(200);
    expect((await putScreenshot(env, token, undefined, VISITOR_A)).status).toBe(200);
    const rows = (await db.prepare('SELECT visitor_key, COUNT(*) AS uploads FROM uploads WHERE project = ? GROUP BY visitor_key ORDER BY uploads DESC').bind(projectId).all()).results as Array<{ visitor_key: string; uploads: number }>;
    expect(rows.map((row) => Number(row.uploads))).toEqual([2, 1]);
    for (const row of rows) expect(row.visitor_key).toMatch(/^[0-9a-f]{32}$/);
  });

  it('bounds all visitors of a project on Turnstile test keys with a larger project budget of 300 unattached objects', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'projectcap@x.test', 'password123', 'P');
    const busy = await seedProject(db, ownerId);
    const quiet = await seedProject(db, ownerId);
    const calm = await seedProject(db, ownerId);
    await seedOrphans(db, busy.projectId, 300, 5 * 60 * 1000);
    await seedOrphans(db, quiet.projectId, 300, 2 * HOUR_MS);
    await seedOrphans(db, calm.projectId, 299, 5 * 60 * 1000);
    const env = uploadEnv(db);
    expect((await putScreenshot(env, busy.token)).status).toBe(429);
    expect((await putScreenshot(env, quiet.token)).status).toBe(200);
    expect((await putScreenshot(env, calm.token)).status).toBe(200);
  });

  it('holds several 10 MiB replays under the project budget and refuses past 300 MiB unattached on Turnstile test keys', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'projectbytes@x.test', 'password123', 'Q');
    const { projectId, token } = await seedProject(db, ownerId);
    await seedOrphans(db, projectId, 1, 5 * 60 * 1000, 250 * MIB);
    const env = uploadEnv(db);
    expect((await putReplay(env, token, 10 * MIB)).status).toBe(200);
    await seedOrphans(db, projectId, 1, 5 * 60 * 1000, 40 * MIB);
    expect((await putReplay(env, token, 10 * MIB, VISITOR_B)).status).toBe(429);
  });

  it('a real-key project (ticket backstop 0) with 300 unattached uploads still accepts a visitor upload', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'realkeys@x.test', 'password123', 'R');
    const { projectId, token } = await seedProject(db, ownerId);
    await db.prepare("UPDATE projects SET turnstile_source = 'byok', turnstile_sitekey = ?, turnstile_secret = ? WHERE id = ?")
      .bind('0x4AAAAAAABYOKKEY0000000', 'byok-secret', projectId)
      .run();
    await seedOrphans(db, projectId, 300, 5 * 60 * 1000);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true, action: 'submit_feedback', hostname: 'testosaurus.dev', cdata: projectId }), { status: 200 })));
    try {
      const env = uploadEnv(db, { APP_BASE_URL: 'https://testosaurus.dev' });
      expect((await putScreenshot(env, token)).status).toBe(200);
      expect(env.put).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('serves the unattached budget check from a partial index on the project and creation time', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'plan@x.test', 'password123', 'I');
    const { token } = await seedProject(db, ownerId);
    const statements: string[] = [];
    const recording = new Proxy(db, {
      get(target, property) {
        if (property === 'prepare') return (sql: string) => { statements.push(sql); return target.prepare(sql); };
        const value = Reflect.get(target, property) as unknown;
        return typeof value === 'function' ? value.bind(target) : value;
      }
    });
    const env = uploadEnv(recording);
    expect((await putScreenshot(env, token)).status).toBe(200);
    const budgetQuery = statements.find((sql) => sql.includes('FROM uploads') && sql.includes('submission_id IS NULL') && sql.includes('created_at >'));
    expect(budgetQuery).toBeDefined();
    const placeholders = budgetQuery!.split('?').length - 1;
    const plan = (await db.prepare(`EXPLAIN QUERY PLAN ${budgetQuery}`).bind(...Array.from({ length: placeholders }, (_, index) => `value-${index}`)).all()).results as Array<{ detail: string }>;
    expect(plan.map((row) => row.detail).join(' ')).toContain('idx_uploads_unattached');
  });
});
