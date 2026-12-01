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
}

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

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

describe('PUT /api/screenshot', () => {
  it('rejects an unknown key with 401', async () => {
    const env = makeEnv({}, { 'app_tokens': { first: null } });
    const res = await createApp().request('/api/screenshot', {
      method: 'PUT',
      headers: { 'content-type': 'image/png', 'x-api-key': 'pk_unknown' },
      body: new Uint8Array([1, 2, 3])
    }, env);
    expect(res.status).toBe(401);
  });

  it('rejects an empty body with 400', async () => {
    const env = makeEnv();
    const res = await createApp().request(`/api/screenshot?ticket=${await ticketFor('shots')}`, {
      method: 'PUT',
      headers: { 'content-type': 'image/png', 'x-api-key': 'pk_demo' },
      body: new Uint8Array([])
    }, env);
    expect(res.status).toBe(400);
  });

  it('stores the image and returns a key', async () => {
    const env = makeEnv();
    const body = new Uint8Array([...PNG_SIGNATURE, 1, 2, 3]);
    const res = await createApp().request(`/api/screenshot?ticket=${await ticketFor('shots')}`, {
      method: 'PUT',
      headers: { 'content-type': 'image/png', 'x-api-key': 'pk_demo' },
      body
    }, env);
    expect(res.status).toBe(200);
    const data = (await res.json()) as { key: string };
    expect(data.key).toMatch(/^shots\/demo\/[0-9a-f-]+\.png$/);
    expect(env.bucket.objects.has(data.key)).toBe(true);
  });

  it('rejects a body that is not a PNG with 400 and stores nothing', async () => {
    const env = makeEnv();
    for (const bytes of [[1, 2, 3], [0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0], [...PNG_SIGNATURE.slice(0, 7)]]) {
      const res = await createApp().request(`/api/screenshot?ticket=${await ticketFor('shots')}`, {
        method: 'PUT',
        headers: { 'content-type': 'image/png', 'x-api-key': 'pk_demo' },
        body: new Uint8Array(bytes)
      }, env);
      expect(res.status).toBe(400);
    }
    expect(env.bucket.objects.size).toBe(0);
  });

  it('rejects bodies over 2MB with 413', async () => {
    const env = makeEnv();
    const big = new Uint8Array(2 * 1024 * 1024 + 1);
    const res = await createApp().request(`/api/screenshot?ticket=${await ticketFor('shots')}`, {
      method: 'PUT',
      headers: { 'content-type': 'image/png', 'x-api-key': 'pk_demo' },
      body: big
    }, env);
    expect(res.status).toBe(413);
    expect(env.bucket.objects.size).toBe(0);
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
    const res = await createApp().request(`/api/screenshot?ticket=${await ticketFor('shots')}`, {
      method: 'PUT',
      headers: { 'content-type': 'image/png', 'x-api-key': 'pk_demo', 'cf-connecting-ip': '203.0.113.7' },
      body: new Uint8Array([1, 2, 3])
    }, env);
    expect(res.status).toBe(429);
    expect(calls).toEqual(['tok-1:203.0.113.7']);
    expect(env.bucket.objects.size).toBe(0);
  });

  it('stores the image when the visitor and token upload limiters allow the request', async () => {
    const uploadLimiter = { limit: vi.fn().mockResolvedValue({ success: true }) };
    const env = makeEnv({ UPLOAD_LIMITER: uploadLimiter as unknown as Env['UPLOAD_LIMITER'] });
    const res = await createApp().request(`/api/screenshot?ticket=${await ticketFor('shots')}`, {
      method: 'PUT',
      headers: { 'content-type': 'image/png', 'x-api-key': 'pk_demo' },
      body: new Uint8Array([...PNG_SIGNATURE, 1, 2, 3])
    }, env);
    expect(res.status).toBe(200);
    expect(uploadLimiter.limit).toHaveBeenCalledTimes(2);
    expect(env.bucket.objects.size).toBe(1);
  });

  it('rejects a missing, malformed, expired or foreign ticket with 403 ticket_invalid and writes nothing', async () => {
    const env = makeEnv();
    const body = new Uint8Array([...PNG_SIGNATURE, 1, 2, 3]);
    const tickets = [
      null,
      'not-a-ticket',
      await ticketFor('shots', 'demo', Math.floor(Date.now() / 1000) - 10),
      await ticketFor('shots', 'other-project'),
      await ticketFor('replays')
    ];
    for (const ticket of tickets) {
      const url = ticket === null ? '/api/screenshot' : `/api/screenshot?ticket=${encodeURIComponent(ticket)}`;
      const res = await createApp().request(url, { method: 'PUT', headers: { 'content-type': 'image/png', 'x-api-key': 'pk_demo' }, body }, env);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: 'upload ticket required', code: 'ticket_invalid' });
    }
    expect(env.bucket.objects.size).toBe(0);
  });

  it('rejects every upload with 403 ticket_invalid when AUTH_SECRET is unset', async () => {
    const env = makeEnv({ AUTH_SECRET: undefined });
    const res = await createApp().request(`/api/screenshot?ticket=${await ticketFor('shots')}`, {
      method: 'PUT',
      headers: { 'content-type': 'image/png', 'x-api-key': 'pk_demo' },
      body: new Uint8Array([...PNG_SIGNATURE, 1, 2, 3])
    }, env);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: 'ticket_invalid' });
    expect(env.bucket.objects.size).toBe(0);
  });
});
