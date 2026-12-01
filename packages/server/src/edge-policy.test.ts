import { describe, expect, it, vi } from 'vitest';
import { createApp } from './index';
import { createTestD1 } from './test-env';
import type { Env } from './types';

const BRANDED_404 = "<!DOCTYPE html><title>404 — even Testo can't find this | Testosaurus</title>";
const TEST_SECRET = 'test-secret-0123456789abcdefghijklmnop';

function healthyDb(): Env['DB'] {
  return { prepare: () => ({ bind: () => ({ first: async () => ({ one: 1 }) }) }) } as unknown as Env['DB'];
}

function makeEnv(overrides: Partial<Env> = {}): { env: Env; assetsFetch: ReturnType<typeof vi.fn> } {
  const assetsFetch = vi.fn(async () => new Response(BRANDED_404, { headers: { 'content-type': 'text/html; charset=utf-8', etag: '"abc"' } }));
  const env = {
    DB: healthyDb(),
    ASSETS: { fetch: assetsFetch },
    RATE_LIMITER: { limit: vi.fn().mockResolvedValue({ success: true }) },
    SUBMIT_LIMITER: { limit: vi.fn().mockResolvedValue({ success: true }) },
    ...overrides
  } as unknown as Env;
  return { env, assetsFetch };
}

describe('not found responses', () => {
  it('answers unknown API paths with a JSON 404', async () => {
    const { env, assetsFetch } = makeEnv();
    const res = await createApp().request('https://testosaurus.dev/api/nope', {}, env);
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(await res.json()).toEqual({ error: 'not found' });
    expect(assetsFetch).not.toHaveBeenCalled();
  });

  it('answers unknown MCP and coding-runner paths with a JSON 404', async () => {
    const { env } = makeEnv();
    const app = createApp();
    for (const path of ['/mcp/unknown', '/api/coding-runner']) {
      const res = await app.request(`https://testosaurus.dev${path}`, {}, env);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: 'not found' });
    }
  });

  it('serves the branded 404 page fetched from /404 for unknown pages', async () => {
    const { env, assetsFetch } = makeEnv();
    const res = await createApp().request('https://testosaurus.dev/docs/nope', {}, env);
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(await res.text()).toBe(BRANDED_404);
    expect(assetsFetch).toHaveBeenCalledTimes(1);
    const requested = new URL(String(assetsFetch.mock.calls[0][0]));
    expect(requested.href).toBe('https://testosaurus.dev/404');
    expect(res.headers.get('etag')).toBeNull();
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('strict-transport-security')).toContain('max-age=');
  });

  it('falls back to a plain 404 when the branded page cannot be fetched', async () => {
    const { env } = makeEnv({ ASSETS: { fetch: vi.fn(async () => new Response(null, { status: 404 })) } as unknown as Env['ASSETS'] });
    const res = await createApp().request('https://testosaurus.dev/nope-404', {}, env);
    expect(res.status).toBe(404);
    expect(await res.text()).toBe('Not Found');
  });
});

describe('security headers', () => {
  it('sets nosniff, Referrer-Policy and HSTS on Worker responses without forcing no-store outside the API', async () => {
    const { env } = makeEnv();
    const res = await createApp().request('https://testosaurus.dev/health', {}, env);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(res.headers.get('strict-transport-security')).toBe('max-age=63072000; includeSubDomains');
    expect(res.headers.get('cache-control')).toBeNull();
  });

  it('marks API and MCP responses private, no-store when the route set no Cache-Control', async () => {
    const { env } = makeEnv();
    const app = createApp();
    const api = await app.request('https://testosaurus.dev/api/nope', {}, env);
    expect(api.headers.get('cache-control')).toBe('private, no-store');
    expect(api.headers.get('x-content-type-options')).toBe('nosniff');
    const mcp = await app.request('https://testosaurus.dev/mcp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }, env);
    expect(mcp.status).toBe(401);
    expect(mcp.headers.get('cache-control')).toBe('private, no-store');
  });

  it('keeps a Cache-Control header the route set itself', async () => {
    const db = await createTestD1();
    const { env } = makeEnv({ DB: db, AUTH_SECRET: TEST_SECRET, APP_BASE_URL: 'https://testosaurus.dev' });
    const res = await createApp().request('https://testosaurus.dev/api/offers', {}, env);
    expect(res.status).toBe(401);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('strict-transport-security')).toBe('max-age=63072000; includeSubDomains');
  });
});

describe('plain HTTP guard', () => {
  it('refuses a plain-HTTP request that carries an API key', async () => {
    const { env } = makeEnv();
    const res = await createApp().request('http://testosaurus.dev/api/v1/config', { headers: { 'x-api-key': 'x' } }, env);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'https required' });
    expect(res.headers.get('cache-control')).toBe('private, no-store');
  });

  it('refuses plain-HTTP requests with a cookie, an Authorization header or a non-GET method', async () => {
    const { env } = makeEnv();
    const app = createApp();
    const cookie = await app.request('http://testosaurus.dev/dashboard', { headers: { cookie: 'session=1' } }, env);
    const bearer = await app.request('http://testosaurus.dev/mcp', { headers: { authorization: 'Bearer sk_x' } }, env);
    const post = await app.request('http://testosaurus.dev/api/submit', { method: 'POST', body: '{}' }, env);
    for (const res of [cookie, bearer, post]) {
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: 'https required' });
    }
  });

  it('redirects an uncredentialed plain-HTTP GET or HEAD to https with a 301', async () => {
    const { env } = makeEnv();
    const app = createApp();
    const get = await app.request('http://testosaurus.dev/docs/quickstart.html?x=1', {}, env);
    expect(get.status).toBe(301);
    expect(get.headers.get('location')).toBe('https://testosaurus.dev/docs/quickstart.html?x=1');
    const head = await app.request('http://testosaurus.dev/health', { method: 'HEAD' }, env);
    expect(head.status).toBe(301);
    expect(head.headers.get('location')).toBe('https://testosaurus.dev/health');
  });

  it('leaves local development hosts on plain HTTP untouched', async () => {
    const { env } = makeEnv();
    const app = createApp();
    const loopback = await app.request('http://127.0.0.1:8787/health', {}, env);
    expect(loopback.status).toBe(200);
    expect(await loopback.json()).toEqual({ ok: true });
    const localhost = await app.request('http://localhost:8787/api/nope', { method: 'POST', headers: { 'x-api-key': 'x' } }, env);
    expect(localhost.status).toBe(404);
    expect(await localhost.json()).toEqual({ error: 'not found' });
  });
});
