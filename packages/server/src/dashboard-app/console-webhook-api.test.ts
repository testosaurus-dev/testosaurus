// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { createFixture, installFetch } from './console-test-kit';
import { fetchWebhook, newSigningSecret, saveWebhook, testWebhook } from './console-webhook-api';

describe('webhook api', () => {
  it('makes 64 hex characters from 32 random bytes', () => {
    const first = newSigningSecret();
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(newSigningSecret()).not.toBe(first);
  });

  it('reads and saves through the app webhook route', async () => {
    const fixture = createFixture();
    fixture.route = ({ method, url, body }) => {
      if (url.pathname !== '/api/projects/p%201/webhook') return undefined;
      return method === 'GET' ? { status: 200, data: { url: null, host: null, secretSet: false } } : { status: 200, data: { ok: true, secret: body ? 'x' : null } };
    };
    installFetch(fixture);
    expect(await fetchWebhook('p 1')).toEqual({ url: null, host: null, secretSet: false });
    expect(await saveWebhook('p 1', { url: 'https://example.com/in' })).toEqual({ ok: true, secret: 'x' });
    expect(fixture.requests.at(-1)).toMatchObject({ method: 'PATCH', body: { url: 'https://example.com/in' } });
  });

  it('reads a 429 as a wait and any other failure as an error', async () => {
    const fixture = createFixture();
    let reply: { status: number; data: unknown } = { status: 429, data: { error: 'rate_limited', retryAfterSeconds: 61.2 } };
    fixture.route = ({ url }) => (url.pathname === '/api/projects/p1/webhook/test' ? reply : undefined);
    installFetch(fixture);
    expect(await testWebhook('p1')).toEqual({ limited: true, retryAfterSeconds: 62 });
    reply = { status: 429, data: {} };
    expect(await testWebhook('p1')).toEqual({ limited: true, retryAfterSeconds: 1 });
    reply = { status: 500, data: { error: 'down' } };
    await expect(testWebhook('p1')).rejects.toThrow('down');
    reply = { status: 401, data: {} };
    await expect(testWebhook('p1')).rejects.toThrow();
  });
});
