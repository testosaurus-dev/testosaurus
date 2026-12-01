import { describe, expect, it } from 'vitest';
import { createTestD1 } from './test-env';
import { createApp } from './index';
import { clientIpKey } from './middleware-ratelimit';
import { offerRoutes } from './offers-routes';
import type { Env } from './types';

const BASE_URL = 'http://localhost:8787';
const TEST_SECRET = 'test-secret-0123456789abcdefghijklmnop';
const IP = '203.0.113.10';

function makeEnv(db: Env['DB']): Env {
  return {
    DB: db,
    SCREENSHOTS: {} as Env['SCREENSHOTS'],
    RATE_LIMITER: { limit: async () => ({ success: true }) } as unknown as Env['RATE_LIMITER'],
    AUTH_SECRET: TEST_SECRET,
    APP_BASE_URL: BASE_URL
  } as unknown as Env;
}

function signInInit(email: string, password = 'wrong-password'): RequestInit {
  return {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': IP },
    body: JSON.stringify({ email, password })
  };
}

function signUpInit(email: string): RequestInit {
  return {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': IP },
    body: JSON.stringify({ email, password: 'password123', name: 'Rate' })
  };
}

describe('better auth login throttling', () => {
  it('returns 429 after the per-IP sign-in limit is exceeded', async () => {
    const env = makeEnv(await createTestD1());
    const app = createApp();

    for (let i = 0; i < 5; i++) {
      const res = await app.request('/api/auth/sign-in/email', signInInit('nobody@x.test'), env);
      expect(res.status).not.toBe(429);
    }

    const limited = await app.request('/api/auth/sign-in/email', signInInit('nobody@x.test'), env);
    expect(limited.status).toBe(429);
  });

  it('returns 429 after the per-IP sign-up limit is exceeded', async () => {
    const env = makeEnv(await createTestD1());
    const app = createApp();

    for (let i = 0; i < 5; i++) {
      const res = await app.request('/api/auth/sign-up/email', signUpInit(`u${i}@x.test`), env);
      expect(res.status).not.toBe(429);
    }

    const limited = await app.request('/api/auth/sign-up/email', signUpInit('u5@x.test'), env);
    expect(limited.status).toBe(429);
  });

  it('does not rate limit a different client IP', async () => {
    const env = makeEnv(await createTestD1());
    const app = createApp();

    for (let i = 0; i < 5; i++) {
      await app.request('/api/auth/sign-in/email', signInInit('nobody@x.test'), env);
    }

    const other = {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.20' },
      body: JSON.stringify({ email: 'nobody@x.test', password: 'wrong-password' })
    };
    const res = await app.request('/api/auth/sign-in/email', other, env);
    expect(res.status).not.toBe(429);
  });
});

describe('IPv6 /64 limiter keys', () => {
  function recordingEnv(db: Env['DB'], keys: string[], success: boolean): Env {
    return {
      ...makeEnv(db),
      RATE_LIMITER: { limit: async (arg: { key: string }) => { keys.push(arg.key); return { success }; } }
    } as unknown as Env;
  }

  it('shares one sign-up limiter key between two addresses in the same /64', async () => {
    const keys: string[] = [];
    const env = recordingEnv(await createTestD1(), keys, true);
    const app = createApp();
    for (const [index, ip] of ['2001:db8::1', '2001:db8::ffff'].entries()) {
      await app.request('/api/auth/sign-up/email', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
        body: JSON.stringify({ email: `v6-${index}@x.test`, password: 'password123', name: 'Rate' })
      }, env);
    }
    const signupKeys = keys.filter((key) => key.startsWith('signup:'));
    expect(signupKeys).toEqual([`signup:${clientIpKey('2001:db8::1')}`, `signup:${clientIpKey('2001:db8::1')}`]);
  });

  it('keys an IPv4 sign-up by its address', async () => {
    const keys: string[] = [];
    const env = recordingEnv(await createTestD1(), keys, true);
    await createApp().request('/api/auth/sign-up/email', signUpInit('v4@x.test'), env);
    expect(keys.filter((key) => key.startsWith('signup:'))).toEqual([`signup:${IP}`]);
  });

  it('shares one offers limiter key between two addresses in the same /64', async () => {
    const keys: string[] = [];
    const env = { ...recordingEnv(await createTestD1(), keys, false), APP_BASE_URL: BASE_URL } as unknown as Env;
    const app = offerRoutes();
    const statuses: number[] = [];
    for (const ip of ['2001:db8::1', '2001:db8::ffff']) {
      const res = await app.request('/offers/discount/inspect', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
        body: '{}'
      }, env);
      statuses.push(res.status);
    }
    expect(statuses).toEqual([429, 429]);
    expect(keys).toEqual([`offers:${clientIpKey('2001:db8::1')}`, `offers:${clientIpKey('2001:db8::1')}`]);
  });
});
