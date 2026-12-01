import { describe, expect, it, vi } from 'vitest';
import { invitesRouter } from './invites';
import type { Env } from './types';

const session = { user: { id: 'u1', email: 'a@x.test' }, session: { id: 's1', expiresAt: new Date() } };
const auth = { api: { getSession: vi.fn().mockResolvedValue(session) } } as never;

function makeEnv(overrides: Partial<Env> = {}) {
  const calls: Array<{ sql: string; args: unknown[] }> = [];
  const db = {
    prepare(sql: string) {
      return {
        bind(...args: unknown[]) {
          return {
            async run() {
              calls.push({ sql, args });
              return { meta: { changes: 1 } };
            },
            async first() {
              calls.push({ sql, args });
              return null;
            },
            async all() {
              calls.push({ sql, args });
              return { results: [] };
            }
          };
        }
      };
    }
  };
  return { env: { DB: db, ...overrides, calls } as unknown as Env & { calls: Array<{ sql: string; args: unknown[] }> }, calls };
}

describe('POST /api/invites', () => {
  it('creates an invite code and returns it', async () => {
    const { env, calls } = makeEnv();
    const res = await invitesRouter(auth as never).request('/invites', { method: 'POST' }, env);
    expect(res.status).toBe(201);
    const { code } = (await res.json()) as { code: string };
    expect(code.length).toBeGreaterThanOrEqual(8);
    const ins = calls.find((c) => c.sql.includes('INSERT INTO invites'));
    expect(ins).toBeDefined();
    expect(ins!.args).toContain(code);
  });

  it('stores no expiry when expiresInMs is omitted', async () => {
    const { env, calls } = makeEnv();
    await invitesRouter(auth as never).request('/invites', { method: 'POST' }, env);
    const ins = calls.find((c) => c.sql.includes('INSERT INTO invites'));
    expect(ins).toBeDefined();
    expect(ins!.args[3]).toBeNull();
  });

  it('stores an expiry near now + expiresInMs when provided', async () => {
    const { env, calls } = makeEnv();
    const before = Date.now();
    await invitesRouter(auth as never).request(
      '/invites',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ expiresInMs: 60_000 })
      },
      env
    );
    const after = Date.now();
    const ins = calls.find((c) => c.sql.includes('INSERT INTO invites'));
    expect(ins).toBeDefined();
    const expiresAt = Date.parse(ins!.args[3] as string);
    expect(expiresAt).toBeGreaterThanOrEqual(before + 60_000);
    expect(expiresAt).toBeLessThanOrEqual(after + 60_000);
  });
});
