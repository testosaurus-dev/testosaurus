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

function makeEnv(overrides: Partial<Env> = {}): Env & { bucket: FakeBucket; statements: string[]; limit: ReturnType<typeof vi.fn> } {
  const bucket: FakeBucket = {
    objects: new Map(),
    async put(key: string, value: ArrayBuffer) {
      this.objects.set(key, value);
      return {};
    }
  };
  const statements: string[] = [];
  const limit = vi.fn(async () => ({ success: true }));
  const db = {
    prepare(sql: string) {
      statements.push(sql);
      return {
        bind() {
          return {
            async run() {
              return { meta: { changes: 1 } };
            },
            async first() {
              return (sql.includes('app_tokens') ? { id: 'tok-1', project_id: 'demo', mode: 'passive' } : null) as DbRow | null;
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
    UPLOAD_LIMITER: { limit },
    AUTH_SECRET,
    ...overrides,
    bucket,
    statements,
    limit
  } as unknown as Env & { bucket: FakeBucket; statements: string[]; limit: ReturnType<typeof vi.fn> };
}

const screenshot = async (env: Env, ticketed = true): Promise<Response> =>
  createApp().request(`/api/screenshot${ticketed ? `?ticket=${await ticketFor('shots')}` : ''}`, { method: 'PUT', headers: { 'content-type': 'image/png', 'x-api-key': 'pk_demo' }, body: new Uint8Array([...PNG_SIGNATURE, 1, 2, 3]) }, env);

const replay = async (env: Env, ticketed = true): Promise<Response> =>
  createApp().request(`/api/replay${ticketed ? `?ticket=${await ticketFor('replays')}` : ''}`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-api-key': 'pk_demo' }, body: '[{"type":4}]' }, env);

describe('uploads for the dashboard feedback project', () => {
  it('refuses screenshot and replay uploads before the limiter, the body and any write', async () => {
    for (const upload of [screenshot, replay]) {
      const env = makeEnv({ DASHBOARD_FEEDBACK_PROJECT_ID: 'demo' });
      const res = await upload(env, false);
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ code: 'captures_off' });
      expect(env.bucket.objects.size).toBe(0);
      expect(env.limit).not.toHaveBeenCalled();
      expect(env.statements.filter((sql) => sql.includes('uploads'))).toEqual([]);
    }
  });

  it('keeps accepting uploads when the variable is unset or names another project', async () => {
    for (const flag of [undefined, 'other']) {
      for (const upload of [screenshot, replay]) {
        const env = makeEnv({ DASHBOARD_FEEDBACK_PROJECT_ID: flag });
        const res = await upload(env);
        expect(res.status).toBe(200);
        expect(((await res.json()) as { key: string }).key).toMatch(/^(shots|replays)\/demo\//);
        expect(env.limit).toHaveBeenCalled();
      }
    }
  });

  it('refuses an upload without a ticket with 403 ticket_invalid before the limiter and any write', async () => {
    for (const upload of [screenshot, replay]) {
      const env = makeEnv();
      const res = await upload(env, false);
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ code: 'ticket_invalid' });
      expect(env.bucket.objects.size).toBe(0);
      expect(env.limit).not.toHaveBeenCalled();
      expect(env.statements.filter((sql) => sql.includes('INSERT INTO uploads'))).toEqual([]);
    }
  });
});
