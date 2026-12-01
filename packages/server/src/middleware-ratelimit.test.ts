import { afterEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import { createTestD1 } from './test-env';
import { clientIpKey, ipRateLimit, logRateLimit } from './middleware-ratelimit';
import type { Env } from './types';

async function storedEvents(db: Env['DB']): Promise<Array<{ scope: string; key: string; created_at: string }>> {
  const res = await db.prepare('SELECT scope, key, created_at FROM rate_limit_events ORDER BY created_at, key').all();
  return res.results as Array<{ scope: string; key: string; created_at: string }>;
}

describe('clientIpKey', () => {
  it('maps every address in one IPv6 /64 to the same key', () => {
    expect(clientIpKey('2001:db8::1')).toBe(clientIpKey('2001:db8::ffff'));
    expect(clientIpKey('2001:db8:0:0:aaaa:bbbb:cccc:dddd')).toBe(clientIpKey('2001:db8::1'));
    expect(clientIpKey('2001:0DB8:0000:0000:0000:0000:0000:0001')).toBe(clientIpKey('2001:db8::1'));
  });

  it('keeps different IPv6 /64 prefixes apart', () => {
    expect(clientIpKey('2001:db8:0:1::1')).not.toBe(clientIpKey('2001:db8::1'));
    expect(clientIpKey('2001:db9::1')).not.toBe(clientIpKey('2001:db8::1'));
  });

  it('leaves IPv4 and unparseable values unchanged', () => {
    expect(clientIpKey('203.0.113.7')).toBe('203.0.113.7');
    expect(clientIpKey('unknown')).toBe('unknown');
    expect(clientIpKey('not-an-ip')).toBe('not-an-ip');
  });

  it('reduces an IPv4-mapped IPv6 address to its IPv4 address', () => {
    expect(clientIpKey('::ffff:203.0.113.7')).toBe('203.0.113.7');
  });

  it('handles addresses that compress the first hextets', () => {
    expect(clientIpKey('::1')).toBe(clientIpKey('::2'));
    expect(clientIpKey('::1')).not.toBe(clientIpKey('2001:db8::1'));
  });
});

describe('logRateLimit', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('writes one row for 100 rejections of the same scope and key within a minute', async () => {
    const db = await createTestD1();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-10T12:00:05.000Z'));
    for (let i = 0; i < 100; i += 1) await logRateLimit({ DB: db } as Env, 'ip', '203.0.113.7');
    expect(await storedEvents(db)).toHaveLength(1);
  });

  it('writes a separate row per scope and per key', async () => {
    const db = await createTestD1();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-10T12:00:05.000Z'));
    await logRateLimit({ DB: db } as Env, 'ip', '203.0.113.7');
    await logRateLimit({ DB: db } as Env, 'ip', '203.0.113.8');
    await logRateLimit({ DB: db } as Env, 'upload', '203.0.113.7');
    expect((await storedEvents(db)).map((row) => `${row.scope}:${row.key}`).sort()).toEqual(['ip:203.0.113.7', 'ip:203.0.113.8', 'upload:203.0.113.7']);
  });

  it('writes a new row once the minute has passed', async () => {
    const db = await createTestD1();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-10T12:00:05.000Z'));
    await logRateLimit({ DB: db } as Env, 'ip', '203.0.113.7');
    vi.setSystemTime(new Date('2026-10-10T12:00:55.000Z'));
    await logRateLimit({ DB: db } as Env, 'ip', '203.0.113.7');
    vi.setSystemTime(new Date('2026-10-10T12:01:01.000Z'));
    await logRateLimit({ DB: db } as Env, 'ip', '203.0.113.7');
    expect(await storedEvents(db)).toHaveLength(2);
  });

  it('never throws when the table write fails', async () => {
    const db = { prepare: () => { throw new Error('d1 down'); } } as unknown as Env['DB'];
    await expect(logRateLimit({ DB: db } as Env, 'ip', '203.0.113.7')).resolves.toBeUndefined();
  });
});

describe('ipRateLimit', () => {
  function appWith(limiter: { limit: (arg: { key: string }) => Promise<{ success: boolean }> }, db: Env['DB']): { request: (ip: string) => Promise<Response> } {
    const app = new Hono<{ Bindings: Env }>();
    app.use('*', ipRateLimit);
    app.get('/', (c) => c.text('ok'));
    const env = { DB: db, RATE_LIMITER: limiter } as unknown as Env;
    return { request: (ip) => Promise.resolve(app.request('/', { headers: { 'cf-connecting-ip': ip } }, env)) };
  }

  it('shares one limiter key between two addresses in the same IPv6 /64', async () => {
    const keys: string[] = [];
    const db = await createTestD1();
    const app = appWith({ limit: async (arg) => { keys.push(arg.key); return { success: true }; } }, db);
    await app.request('2001:db8::1');
    await app.request('2001:db8::ffff');
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it('keys an IPv4 client by its address', async () => {
    const keys: string[] = [];
    const db = await createTestD1();
    const app = appWith({ limit: async (arg) => { keys.push(arg.key); return { success: true }; } }, db);
    await app.request('203.0.113.7');
    expect(keys).toEqual(['203.0.113.7']);
  });

  it('answers 429 with code rate_limited and logs the /64 key once per minute', async () => {
    const db = await createTestD1();
    const app = appWith({ limit: async () => ({ success: false }) }, db);
    const first = await app.request('2001:db8::1');
    await app.request('2001:db8::2');
    await app.request('2001:db8::3');
    expect(first.status).toBe(429);
    expect(await first.json()).toEqual({ error: 'rate limited', code: 'rate_limited' });
    const events = await storedEvents(db);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ scope: 'ip', key: clientIpKey('2001:db8::1') });
  });
});
