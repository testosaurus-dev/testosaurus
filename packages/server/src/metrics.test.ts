import { describe, expect, it, vi } from 'vitest';
import type { ScheduledController } from '@cloudflare/workers-types';
import worker, { createApp } from './index';
import { formatMetricsDigest, metricsDigestEmail } from './metrics-digest';
import { createTestD1, seedUser } from './test-members';
import type { MetricsDocument } from './db/metrics';
import type { Env } from './types';
import { stepUpThroughRoute, TEST_OPERATOR_TOTP_SECRET } from './operator-test-kit';

const BASE_URL = 'http://localhost:8787';
const TEST_SECRET = 'test-secret-0123456789abcdefghijklmnop';

function docFixture(overrides: Partial<MetricsDocument> = {}): MetricsDocument {
  return {
    generatedAt: '2026-09-07T12:00:00.000Z',
    funnel: { signups30d: 2, signupsTotal: 5, integrated: 3, activated7d: 1, paid: 2 },
    ttv: { medianMinutes: 7200, p90Minutes: 17280 },
    activity: { wau: 3, mau: 4 },
    cohorts: [
      { weekStart: '2026-08-31', signups: 1, active: [1, 0, 0, 0, 0, 0, 0, 0] },
      { weekStart: '2026-09-07', signups: 0, active: [0, 0, 0, 0, 0, 0, 0, 0] }
    ],
    revenue: {
      planMix: { free: 3, pro: 1, enterprise: 1 },
      topups30d: { count: 1, micros: 2_500_000 },
      upgrades30d: 1,
      churn30d: 1,
      churn30dApprox: true
    },
    ...overrides
  };
}

describe('formatMetricsDigest', () => {
  it('renders every section with the computed numbers', () => {
    const text = formatMetricsDigest(docFixture());
    expect(text).toContain('Testosaurus weekly metrics (2026-09-07)');
    expect(text).toContain('- signups: 2 in 30d, 5 total');
    expect(text).toContain('- integrated (>=1 project with a submission): 3');
    expect(text).toContain('- activated within 7d of signup: 1');
    expect(text).toContain('- paid: 2');
    expect(text).toContain('- median: 7200 min');
    expect(text).toContain('- p90: 17280 min');
    expect(text).toContain('- WAU: 3');
    expect(text).toContain('- MAU: 4');
    expect(text).toContain('- 2026-08-31: 1, 1 0 0 0 0 0 0 0');
    expect(text).toContain('- 2026-09-07: 0, 0 0 0 0 0 0 0 0');
    expect(text).toContain('- plans: free 3, pro 1, enterprise 1');
    expect(text).toContain('- topups 30d: 1 worth 2500000 micros');
    expect(text).toContain('- upgrades 30d: 1');
    expect(text).toContain('- churn 30d (approx): 1');
  });

  it('reports missing ttv as no activated accounts', () => {
    const text = formatMetricsDigest(docFixture({ ttv: { medianMinutes: null, p90Minutes: null } }));
    expect(text).toContain('- no activated accounts yet');
    expect(text).not.toContain('median:');
  });
});

describe('metricsDigestEmail', () => {
  it('renders a branded html email with a dated subject and the plain text digest', () => {
    const email = metricsDigestEmail({ APP_BASE_URL: 'https://testosaurus.dev' }, docFixture());
    expect(email.subject).toBe('Testosaurus weekly metrics (2026-09-07)');
    expect(email.text).toBe(formatMetricsDigest(docFixture()));
    expect(email.html).toContain('Your Testosaurus week');
    expect(email.html).toContain('testo-newsdesk.png');
    expect(email.html).toContain('width="88"');
    expect(email.html).not.toContain('ignore');
    expect(email.html).toContain('Goose Data S.R.L.');
    expect(email.html).toContain('2 / 5');
    expect(email.html).not.toContain('<script>');
  });

  it('links the dashboard of the configured host', () => {
    const email = metricsDigestEmail({ APP_BASE_URL: 'https://feedback.example.org' }, docFixture());
    expect(email.html).toContain('href="https://feedback.example.org/dashboard/"');
  });

  it('keeps the raw generatedAt in the subject and never emits script tags in the html body', () => {
    const email = metricsDigestEmail({ APP_BASE_URL: 'https://testosaurus.dev' }, docFixture({ generatedAt: '<script>x</script>' }));
    expect(email.subject).toContain('<script>');
    expect(email.html).not.toContain('<script>');
  });
});

describe('GET /api/ops/metrics', () => {
  it('rejects anonymous requests with 401', async () => {
    const db = await createTestD1();
    const env = { DB: db, AUTH_SECRET: TEST_SECRET, APP_BASE_URL: BASE_URL } as unknown as Env;
    const res = await createApp().request('/api/ops/metrics', {}, env);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'unauthorized' });
  });

  async function seedMetricsData(): Promise<{ db: Awaited<ReturnType<typeof createTestD1>>; userId: string }> {
    const db = await createTestD1();
    await db.prepare('INSERT INTO user (id, name, email, emailVerified, image, createdAt, updatedAt) VALUES (?, ?, ?, 0, NULL, ?, ?)')
      .bind('u1', 'U', 'u1@x.test', '2026-09-05T00:00:00.000Z', '2026-09-05T00:00:00.000Z')
      .run();
    const userId = await seedUser(db, 'u2@x.test', 'password123', 'U2');
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)')
      .bind('p1', 'u1', 'P', '2026-09-05T00:00:00.000Z')
      .run();
    await db.prepare("INSERT INTO submissions (id, project, client_key, raw, context, distill_state, created_at) VALUES ('s1', 'p1', 'c1', 'raw', '{}', 'pending', '2026-09-06T00:00:00.000Z')")
      .run();
    await db.prepare("INSERT INTO billing_state (user_id, plan, updated_at) VALUES ('u1', 'pro', '2026-09-06T00:00:00.000Z')")
      .run();
    return { db, userId };
  }

  async function requestMetrics(env: Env, userId: string, verified: 0 | 1, stepUp = false): Promise<Response> {
    const app = createApp();
    const signIn = await app.request('/api/auth/sign-in/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'u2@x.test', password: 'password123' })
    }, env);
    expect(signIn.status).toBe(200);
    const cookie = signIn.headers.get('set-cookie')!.split(';')[0];
    if (stepUp) expect((await stepUpThroughRoute(app, env, cookie)).status).toBe(200);
    await env.DB.prepare('UPDATE user SET emailVerified = ? WHERE id = ?').bind(verified, userId).run();
    return app.request('/api/ops/metrics', { headers: { cookie } }, env);
  }

  it('answers 403 to a signed-in user who is not a platform operator', async () => {
    const { db, userId } = await seedMetricsData();
    const res = await requestMetrics({ DB: db, AUTH_SECRET: TEST_SECRET, APP_BASE_URL: BASE_URL, OPERATOR_USER_IDS: 'u1' } as unknown as Env, userId, 1);
    expect(res.status).toBe(403);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ error: 'Platform operator access required' });
  });

  it('answers 401 to a session of a listed operator whose email is no longer verified', async () => {
    const { db, userId } = await seedMetricsData();
    const res = await requestMetrics({ DB: db, AUTH_SECRET: TEST_SECRET, APP_BASE_URL: BASE_URL, OPERATOR_USER_IDS: userId } as unknown as Env, userId, 0);
    expect(res.status).toBe(401);
  });

  it('answers 403 to a verified platform operator who has not entered an authenticator code', async () => {
    const { db, userId } = await seedMetricsData();
    const res = await requestMetrics({ DB: db, AUTH_SECRET: TEST_SECRET, APP_BASE_URL: BASE_URL, OPERATOR_USER_IDS: userId, OPERATOR_TOTP_SECRET: TEST_OPERATOR_TOTP_SECRET } as unknown as Env, userId, 1);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'Enter your authenticator code to use operator tools', code: 'operator_step_up_required' });
  });

  it('returns the metrics document to a verified platform operator who stepped up', async () => {
    const { db, userId } = await seedMetricsData();
    const res = await requestMetrics({ DB: db, AUTH_SECRET: TEST_SECRET, APP_BASE_URL: BASE_URL, OPERATOR_USER_IDS: userId, OPERATOR_TOTP_SECRET: TEST_OPERATOR_TOTP_SECRET } as unknown as Env, userId, 1, true);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = (await res.json()) as {
      funnel: { signupsTotal: number; integrated: number; paid: number };
      cohorts: Array<{ weekStart: string; active: number[] }>;
      revenue: { planMix: { pro: number }; churn30dApprox: boolean };
    };
    expect(body.funnel.signupsTotal).toBe(2);
    expect(body.funnel.integrated).toBe(1);
    expect(body.funnel.paid).toBe(1);
    expect(body.cohorts).toHaveLength(8);
    for (const cohort of body.cohorts) expect(cohort.active).toHaveLength(8);
    expect(body.revenue.planMix.pro).toBe(1);
    expect(body.revenue.churn30dApprox).toBe(true);
  });
});

describe('scheduled weekly digest', () => {
  const monday = Date.parse('2026-09-07T03:40:00.000Z');
  const tuesday = Date.parse('2026-09-08T03:40:00.000Z');

  async function runScheduled(scheduledTime: number, env: Env): Promise<void> {
    if (!worker.scheduled) throw new Error('no scheduled handler');
    await worker.scheduled({ scheduledTime } as unknown as ScheduledController, env);
  }

  it('sends the digest email on Mondays to OPERATOR_EMAIL', async () => {
    const db = await createTestD1();
    const send = vi.fn().mockResolvedValue({});
    const env = { DB: db, OPERATOR_EMAIL: 'founder@x.test', EMAIL: { send }, APP_BASE_URL: 'https://testosaurus.dev' } as unknown as Env;
    await runScheduled(monday, env);
    expect(send).toHaveBeenCalledTimes(1);
    const arg = send.mock.calls[0][0] as { to: string; from: { email: string; name: string }; subject: string; text: string; html: string };
    expect(arg.to).toBe('founder@x.test');
    expect(arg.from).toEqual({ email: 'alerts@testosaurus.dev', name: 'Testosaurus' });
    expect(arg.subject).toBe(`Testosaurus weekly metrics (${new Date(monday).toISOString().slice(0, 10)})`);
    expect(arg.text).toContain('Funnel');
    expect(arg.html).toContain('Your Testosaurus week');
  });

  it('skips non-Mondays', async () => {
    const db = await createTestD1();
    const send = vi.fn().mockResolvedValue({});
    const env = { DB: db, OPERATOR_EMAIL: 'founder@x.test', EMAIL: { send } } as unknown as Env;
    await runScheduled(tuesday, env);
    expect(send).not.toHaveBeenCalled();
  });

  it('skips silently when OPERATOR_EMAIL is unset', async () => {
    const db = await createTestD1();
    const send = vi.fn().mockResolvedValue({});
    const env = { DB: db, EMAIL: { send } } as unknown as Env;
    await runScheduled(monday, env);
    expect(send).not.toHaveBeenCalled();
  });

  it('does not throw when the email delivery fails', async () => {
    const db = await createTestD1();
    const send = vi.fn().mockRejectedValue(new Error('smtp down'));
    const env = { DB: db, OPERATOR_EMAIL: 'founder@x.test', EMAIL: { send } } as unknown as Env;
    await expect(runScheduled(monday, env)).resolves.toBeUndefined();
  });
});
