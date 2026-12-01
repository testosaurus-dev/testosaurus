import { describe, expect, it, vi } from 'vitest';
import type { ScheduledController } from '@cloudflare/workers-types';
import worker, { createApp } from './index';
import { createTestD1, SANDBOX_BILLING_ENV, seedUser } from './test-members';
import type { Env } from './types';
import { stepUpThroughRoute, TEST_OPERATOR_TOTP_SECRET } from './operator-test-kit';

const BASE_URL = 'http://localhost:8787';
const TEST_SECRET = 'test-secret-0123456789abcdefghijklmnop';

const baseEnv = {
  SCREENSHOTS: {} as Env['SCREENSHOTS'],
  RATE_LIMITER: { limit: vi.fn().mockResolvedValue({ success: true }) }
};

describe('app', () => {
  it('GET /health returns ok when the database responds', async () => {
    const db = {
      prepare: () => ({
        bind: () => ({
          first: async () => ({ one: 1 })
        })
      })
    };
    const env = { DB: db, ...baseEnv } as unknown as Env;
    const res = await createApp().request('/health', {}, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('GET /health returns 503 when the database is unreachable', async () => {
    const db = {
      prepare: () => ({
        bind: () => ({
          first: async () => {
            throw new Error('db down');
          }
        })
      })
    };
    const env = { DB: db, ...baseEnv } as unknown as Env;
    const res = await createApp().request('/health', {}, env);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false });
  });
});

describe('GET /api/ops/rate-limits', () => {
  it('rejects anonymous requests with 401', async () => {
    const db = await createTestD1();
    const env = { DB: db, AUTH_SECRET: TEST_SECRET, APP_BASE_URL: BASE_URL, ...baseEnv } as unknown as Env;
    const res = await createApp().request('/api/ops/rate-limits', {}, env);
    expect(res.status).toBe(401);
  });

  async function requestRateLimits(verified: 0 | 1, operatorIds: (userId: string) => string, stepUp = false): Promise<Response> {
    const db = await createTestD1();
    const userId = await seedUser(db, 'ops@x.test', 'password123', 'Ops');
    const env = { DB: db, AUTH_SECRET: TEST_SECRET, APP_BASE_URL: BASE_URL, OPERATOR_USER_IDS: operatorIds(userId), OPERATOR_TOTP_SECRET: TEST_OPERATOR_TOTP_SECRET, ...baseEnv } as unknown as Env;
    const app = createApp();
    const signIn = await app.request('/api/auth/sign-in/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'ops@x.test', password: 'password123' })
    }, env);
    expect(signIn.status).toBe(200);
    const cookie = signIn.headers.get('set-cookie')!.split(';')[0];
    if (stepUp) expect((await stepUpThroughRoute(app, env, cookie)).status).toBe(200);
    await db.prepare('UPDATE user SET emailVerified = ? WHERE id = ?').bind(verified, userId).run();
    return app.request('/api/ops/rate-limits', { headers: { cookie } }, env);
  }

  it('answers 403 to a signed-in user who is not a platform operator', async () => {
    const res = await requestRateLimits(1, () => 'someone-else');
    expect(res.status).toBe(403);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ error: 'Platform operator access required' });
  });

  it('answers 401 to a session of a listed operator whose email is no longer verified', async () => {
    const res = await requestRateLimits(0, (userId) => userId);
    expect(res.status).toBe(401);
  });

  it('answers 403 to a verified platform operator who has not entered an authenticator code', async () => {
    const res = await requestRateLimits(1, (userId) => userId);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'Enter your authenticator code to use operator tools', code: 'operator_step_up_required' });
  });

  it('returns events to a verified platform operator who stepped up', async () => {
    const res = await requestRateLimits(1, (userId) => userId, true);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ events: [] });
  });
});

describe('scheduled period close', () => {
  it('closes due periods through the scheduled handler and is a no-op on a second run', async () => {
    const db = await createTestD1();
    const prior = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
    const uid = await seedUser(db, 'cron@x.test', 'password123', 'Cron');
    await db.prepare('INSERT INTO billing_state (user_id, balance_micros, status, updated_at) VALUES (?, ?, ?, ?)')
      .bind(uid, 5_000_000, 'active', new Date().toISOString())
      .run();
    await db.prepare(
      'INSERT INTO usage_periods (user_id, period, submissions, overage_submissions, storage_overage_bytes, charged_micros, closed_at) VALUES (?, ?, 120, 0, 0, 0, NULL)'
    )
      .bind(uid, prior)
      .run();
    const env = { DB: db, ...SANDBOX_BILLING_ENV } as unknown as Env;
    if (worker.scheduled) {
      const controller = { scheduledTime: Date.now(), cron: '0 3 * * *' } as ScheduledController;
      await worker.scheduled(controller, env);
      await worker.scheduled(controller, env);
    }
    const state = (await db.prepare('SELECT balance_micros FROM billing_state WHERE user_id = ?').bind(uid).first()) as { balance_micros: number };
    expect(Number(state.balance_micros)).toBe(4_980_000);
    const audits = (await db.prepare("SELECT COUNT(*) AS c FROM billing_audit WHERE action = 'balance_drawn'").bind().first()) as { c: number };
    expect(Number(audits.c)).toBe(1);
  });
});
