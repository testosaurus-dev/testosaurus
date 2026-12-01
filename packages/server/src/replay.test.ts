import { describe, expect, it, vi } from 'vitest';
import { createApp } from './index';
import type { Env } from './types';
import { issueUploadTicket, reportGrantExpiry, type UploadKind } from './report-grants';

const AUTH_SECRET = 'test-secret-0123456789abcdefghijklmnop';
const TICKET_CSID = '3f2b8c1e-5d4a-4e6b-9a7c-1b2c3d4e5f60';

async function ticketFor(kind: UploadKind, project = 'demo', exp = reportGrantExpiry()): Promise<string> {
  return (await issueUploadTicket(AUTH_SECRET, kind, project, TICKET_CSID, exp, false)).ticket;
}

interface FakeBucket {
  objects: Map<string, ArrayBuffer>;
  put(key: string, value: ArrayBuffer): Promise<unknown>;
  get(key: string): Promise<{ body: ArrayBuffer; httpMetadata?: { contentType?: string } } | null>;
}

type DbRow = Record<string, unknown>;

interface DbRoute {
  first?: DbRow | null;
}

function makeEnv(
  overrides: Partial<Env> = {},
  routes: Record<string, DbRoute> = { 'app_tokens': { first: { project_id: 'demo', mode: 'passive' } } }
): Env & { bucket: FakeBucket } {
  const bucket: FakeBucket = {
    objects: new Map(),
    async put(key: string, value: ArrayBuffer) {
      this.objects.set(key, value);
      return {};
    },
    async get(key: string) {
      const body = this.objects.get(key);
      return body ? { body } : null;
    }
  };
  const db = {
    prepare(sql: string) {
      return {
        bind(...args: unknown[]) {
          return {
            async run() {
              return { meta: { changes: 1 } };
            },
            async first() {
              const hit = Object.entries(routes).find(([key]) => sql.includes(key));
              return (hit?.[1].first ?? null) as DbRow | null;
            },
            async all() {
              return { results: [] };
            }
          };
        }
      };
    }
  };
  return {
    DB: db,
    SCREENSHOTS: bucket,
    RATE_LIMITER: { limit: async () => ({ success: true }) },
    UPLOAD_LIMITER: { limit: async () => ({ success: true }) },
    AUTH_SECRET,
    ...overrides,
    bucket
  } as unknown as Env & { bucket: FakeBucket };
}

describe('PUT /api/replay', () => {
  it('rejects an unknown key with 401', async () => {
    const env = makeEnv({}, { 'app_tokens': { first: null } });
    const res = await createApp().request('/api/replay', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', 'x-api-key': 'pk_unknown' },
      body: new TextEncoder().encode('[{"type":4}]')
    }, env);
    expect(res.status).toBe(401);
  });

  it('rejects an empty body with 400', async () => {
    const env = makeEnv();
    const res = await createApp().request(`/api/replay?ticket=${await ticketFor('replays')}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', 'x-api-key': 'pk_demo' },
      body: new Uint8Array([])
    }, env);
    expect(res.status).toBe(400);
  });

  it('stores the replay and returns a key', async () => {
    const env = makeEnv();
    const body = new TextEncoder().encode('[{"type":4,"data":{"href":"https://x/"}}]');
    const res = await createApp().request(`/api/replay?ticket=${await ticketFor('replays')}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', 'x-api-key': 'pk_demo' },
      body
    }, env);
    expect(res.status).toBe(200);
    const data = (await res.json()) as { key: string };
    expect(data.key).toMatch(/^replays\/demo\/[0-9a-f-]+\.json$/);
    expect(env.bucket.objects.has(data.key)).toBe(true);
  });

  it('rejects a body that does not start with [ with 400 and stores nothing', async () => {
    const env = makeEnv();
    for (const text of ['{"type":4}', 'not json', ' [1]']) {
      const res = await createApp().request(`/api/replay?ticket=${await ticketFor('replays')}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', 'x-api-key': 'pk_demo' },
        body: new TextEncoder().encode(text)
      }, env);
      expect(res.status).toBe(400);
    }
    expect(env.bucket.objects.size).toBe(0);
  });

  it('rejects bodies over 10MB with 413', async () => {
    const env = makeEnv();
    const big = new Uint8Array(10 * 1024 * 1024 + 1);
    const res = await createApp().request(`/api/replay?ticket=${await ticketFor('replays')}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', 'x-api-key': 'pk_demo' },
      body: big
    }, env);
    expect(res.status).toBe(413);
  });

  it('returns 429 from the visitor upload limiter before the shared token budget is spent', async () => {
    const calls: string[] = [];
    const limiter = {
      limit: vi.fn(async (arg: { key: string }) => {
        calls.push(arg.key);
        return { success: false };
      })
    };
    const env = makeEnv(
      { UPLOAD_LIMITER: limiter as unknown as Env['UPLOAD_LIMITER'] },
      { 'app_tokens': { first: { id: 'tok-1', project_id: 'demo', mode: 'passive' } } }
    );
    const res = await createApp().request(`/api/replay?ticket=${await ticketFor('replays')}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', 'x-api-key': 'pk_demo', 'cf-connecting-ip': '203.0.113.7' },
      body: new TextEncoder().encode('[{}]')
    }, env);
    expect(res.status).toBe(429);
    expect(calls).toEqual(['tok-1:203.0.113.7']);
    expect(env.bucket.objects.size).toBe(0);
  });

  it('stores the replay when the visitor and token upload limiters allow the request', async () => {
    const uploadLimiter = { limit: vi.fn().mockResolvedValue({ success: true }) };
    const env = makeEnv({ UPLOAD_LIMITER: uploadLimiter as unknown as Env['UPLOAD_LIMITER'] });
    const res = await createApp().request(`/api/replay?ticket=${await ticketFor('replays')}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', 'x-api-key': 'pk_demo' },
      body: new TextEncoder().encode('[{"type":4,"data":{"href":"https://x/"}}]')
    }, env);
    expect(res.status).toBe(200);
    expect(uploadLimiter.limit).toHaveBeenCalledTimes(2);
    expect(env.bucket.objects.size).toBe(1);
  });

  it('rejects a missing, malformed, expired or foreign ticket with 403 ticket_invalid and writes nothing', async () => {
    const env = makeEnv();
    const body = new TextEncoder().encode('[{"type":4}]');
    const tickets = [
      null,
      'not-a-ticket',
      await ticketFor('replays', 'demo', Math.floor(Date.now() / 1000) - 10),
      await ticketFor('replays', 'other-project'),
      await ticketFor('shots')
    ];
    for (const ticket of tickets) {
      const url = ticket === null ? '/api/replay' : `/api/replay?ticket=${encodeURIComponent(ticket)}`;
      const res = await createApp().request(url, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-api-key': 'pk_demo' }, body }, env);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: 'upload ticket required', code: 'ticket_invalid' });
    }
    expect(env.bucket.objects.size).toBe(0);
  });
});
