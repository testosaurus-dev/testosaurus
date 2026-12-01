import { describe, expect, it, vi } from 'vitest';
import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import { createApp } from './index';
import { SANDBOX_BILLING_ENV, createTestD1, seedUser } from './test-env';
import type { Env } from './types';
import { addTopupCredit, applyPlanSync } from './db/billing';
import { currentPeriod, getPeriodUsage } from './db/usage';
import { putSample, setResourceSettings } from './db/metering';
import { daysInMonth, previousPeriod } from './monetization';

const TEST_TURNSTILE_SECRET = '1x0000000000000000000000000000000AA';
const TEST_TURNSTILE_SITEKEY = '1x00000000000000000000AA';

const context = {
  url: 'https://app.example.com/checkout',
  title: 'Checkout',
  userAgent: 'Mozilla/5.0',
  viewport: { width: 1440, height: 900 },
  language: 'en-US',
  console: []
};

async function seedProject(db: D1Database, projectId: string, ownerId: string): Promise<void> {
  await db.prepare(
    'INSERT INTO projects (id, owner_id, name, created_at, domains, turnstile_secret, turnstile_sitekey) VALUES (?, ?, ?, ?, ?, ?, ?)'
  )
    .bind(projectId, ownerId, 'Demo', new Date().toISOString(), 'localhost', TEST_TURNSTILE_SECRET, TEST_TURNSTILE_SITEKEY)
    .run();
}

async function seedToken(db: D1Database, projectId: string, token: string): Promise<void> {
  await db.prepare('INSERT INTO app_tokens (id, project_id, token, name, mode, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), projectId, token, 'meter', 'passive', new Date().toISOString())
    .run();
}

async function seedUsage(db: D1Database, userId: string, period: string, submissions: number): Promise<void> {
  await db.prepare(
    'INSERT INTO usage_periods (user_id, period, submissions, overage_submissions, storage_overage_bytes, charged_micros, closed_at) VALUES (?, ?, ?, 0, 0, 0, NULL)'
  )
    .bind(userId, period, submissions)
    .run();
}

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

function png(extraBytes = 0): Uint8Array<ArrayBuffer> {
  return new Uint8Array([...PNG_SIGNATURE, ...new Array<number>(extraBytes).fill(7)]);
}

function linkedUploadStatements(db: D1Database, projectId: string, sizes: number[]): D1PreparedStatement[] {
  const submissionId = `seed-${projectId}`;
  const now = new Date().toISOString();
  return [
    db.prepare("INSERT OR IGNORE INTO submissions (id, project, client_key, raw, context, distill_state, created_at) VALUES (?, ?, 'seed', 'raw', '{}', 'none', ?)")
      .bind(submissionId, projectId, now),
    ...sizes.map((size) =>
      db.prepare('INSERT INTO uploads (ref, project, kind, size, submission_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(`shots/${projectId}/${crypto.randomUUID()}.png`, projectId, 'shots', size, submissionId, now)
    )
  ];
}

async function seedUpload(db: D1Database, projectId: string, size: number): Promise<void> {
  await db.batch(linkedUploadStatements(db, projectId, [size]));
}

interface SeededSubmit {
  userId: string;
  projectId: string;
  token: string;
}

async function seedSubmitOwner(db: D1Database, plan: 'free' | 'pro', balanceMicros: number): Promise<SeededSubmit> {
  const userId = await seedUser(db, `${crypto.randomUUID()}@x.test`, 'password123', 'Meter User');
  if (plan === 'pro') await applyPlanSync(db, userId, 'pro', 'sub_meter');
  if (balanceMicros > 0) await addTopupCredit(db, userId, balanceMicros, `cs_${crypto.randomUUID()}`);
  const projectId = crypto.randomUUID();
  await seedProject(db, projectId, userId);
  const token = `pk_${crypto.randomUUID()}`;
  await seedToken(db, projectId, token);
  return { userId, projectId, token };
}

function storageQuota(plan: 'free' | 'pro', bytes: number): Record<string, string> {
  return { [`RESOURCE_INCLUDED_STORAGE_${plan.toUpperCase()}`]: String(bytes / (1024 * 1024 * 1024)) };
}

function makeEnv(db: D1Database, overrides: Record<string, unknown> = {}): Env & { bucket: { put: ReturnType<typeof vi.fn> } } {
  const put = vi.fn().mockResolvedValue(undefined);
  return {
    DB: db,
    SCREENSHOTS: { put } as unknown as Env['SCREENSHOTS'],
    RATE_LIMITER: { limit: vi.fn().mockResolvedValue({ success: true }) },
    SUBMIT_LIMITER: { limit: vi.fn().mockResolvedValue({ success: true }) },
    UPLOAD_LIMITER: { limit: vi.fn().mockResolvedValue({ success: true }) },
    DISTILL_QUEUE: { send: vi.fn().mockResolvedValue(undefined) },
    AUTH_SECRET: 'test-secret-0123456789abcdefghijklmnop',
    ...SANDBOX_BILLING_ENV,
    ...overrides,
    bucket: { put }
  } as unknown as Env & { bucket: { put: ReturnType<typeof vi.fn> } };
}

async function submit(env: Env, token: string, raw: string): Promise<Response> {
  return createApp().request('/api/submit', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': token, origin: 'http://localhost:5173' },
    body: JSON.stringify({ raw, turnstileToken: 'test-token', context })
  }, env);
}

describe('submission meter enforcement (D8)', () => {
  it('accepts while under the monthly allowance and increments the period counter', async () => {
    const db = await createTestD1();
    const env = makeEnv(db);
    const { userId, token } = await seedSubmitOwner(db, 'free', 0);
    expect((await submit(env, token, 'feedback one')).status).toBe(201);
    expect((await submit(env, token, 'feedback two')).status).toBe(201);
    expect(await getPeriodUsage(db, userId, currentPeriod())).toMatchObject({ submissions: 2, overageSubmissions: 0 });
  });

  it('rejects with balance_exhausted at the allowance boundary without balance', async () => {
    const db = await createTestD1();
    const env = makeEnv(db, { PLAN_SUBMISSION_LIMIT_FREE: '1' });
    const { userId, token } = await seedSubmitOwner(db, 'free', 0);
    expect((await submit(env, token, 'first')).status).toBe(201);
    const second = await submit(env, token, 'second');
    expect(second.status).toBe(429);
    expect(await second.json()).toEqual({
      error: 'monthly submission allowance exhausted',
      code: 'balance_exhausted',
      upgradeUrl: '/docs/pricing'
    });
    expect(await getPeriodUsage(db, userId, currentPeriod())).toMatchObject({ submissions: 1, overageSubmissions: 0 });
  });

  it('refuses over-allowance submissions for a free plan even with a prepaid balance', async () => {
    const db = await createTestD1();
    const env = makeEnv(db, { PLAN_SUBMISSION_LIMIT_FREE: '1' });
    const { userId, token } = await seedSubmitOwner(db, 'free', 1_000_000);
    expect((await submit(env, token, 'first')).status).toBe(201);
    const refused = await submit(env, token, 'second');
    expect(refused.status).toBe(429);
    expect(await refused.json()).toMatchObject({ code: 'balance_exhausted' });
    expect(await getPeriodUsage(db, userId, currentPeriod())).toMatchObject({ submissions: 1, overageSubmissions: 0 });
  });

  it('refuses over-allowance submissions for a paid plan with balance until overage is opted in', async () => {
    const db = await createTestD1();
    const env = makeEnv(db, { PLAN_SUBMISSION_LIMIT_PRO: '1' });
    const { userId, token } = await seedSubmitOwner(db, 'pro', 1_000_000);
    expect((await submit(env, token, 'first')).status).toBe(201);
    const refused = await submit(env, token, 'second');
    expect(refused.status).toBe(429);
    expect(await refused.json()).toMatchObject({ code: 'balance_exhausted' });
    expect(await getPeriodUsage(db, userId, currentPeriod())).toMatchObject({ submissions: 1, overageSubmissions: 0 });
  });

  it('accepts over-allowance submissions for a paid plan once overage is opted in and counts them as overage', async () => {
    const db = await createTestD1();
    const env = makeEnv(db, { PLAN_SUBMISSION_LIMIT_PRO: '1' });
    const { userId, token } = await seedSubmitOwner(db, 'pro', 1_000_000);
    await setResourceSettings(db, userId, 'submissions', { overageAllowed: true });
    expect((await submit(env, token, 'first')).status).toBe(201);
    expect((await submit(env, token, 'second')).status).toBe(201);
    expect((await submit(env, token, 'third')).status).toBe(201);
    expect(await getPeriodUsage(db, userId, currentPeriod())).toMatchObject({ submissions: 3, overageSubmissions: 2 });
  });

  it('stops accepting overage once credit cannot cover the extra usage so far plus one more report', async () => {
    const db = await createTestD1();
    const env = makeEnv(db, { PLAN_SUBMISSION_LIMIT_PRO: '1' });
    const { userId, token } = await seedSubmitOwner(db, 'pro', 2_000);
    await setResourceSettings(db, userId, 'submissions', { overageAllowed: true });
    expect((await submit(env, token, 'first')).status).toBe(201);
    expect((await submit(env, token, 'second')).status).toBe(201);
    expect((await submit(env, token, 'third')).status).toBe(201);
    const refused = await submit(env, token, 'fourth');
    expect(refused.status).toBe(429);
    expect(await refused.json()).toMatchObject({ code: 'balance_exhausted' });
    expect(await getPeriodUsage(db, userId, currentPeriod())).toMatchObject({ submissions: 3, overageSubmissions: 2 });
  });

  it('counts last month\'s unsettled seat overage against the credit before accepting report overage', async () => {
    const db = await createTestD1();
    const env = makeEnv(db, { PLAN_SUBMISSION_LIMIT_PRO: '1' });
    const { userId, token } = await seedSubmitOwner(db, 'pro', 6_000_000);
    await setResourceSettings(db, userId, 'submissions', { overageAllowed: true });
    const previous = previousPeriod(currentPeriod());
    for (let day = 1; day <= daysInMonth(previous); day += 1) {
      await putSample(db, userId, 'seats', `${previous}-${String(day).padStart(2, '0')}`, 8);
    }
    expect((await submit(env, token, 'first')).status).toBe(201);
    const refused = await submit(env, token, 'second');
    expect(refused.status).toBe(429);
    expect(await refused.json()).toMatchObject({ code: 'balance_exhausted' });
  });

  it('refuses report overage when the balance is negative', async () => {
    const db = await createTestD1();
    const env = makeEnv(db, { PLAN_SUBMISSION_LIMIT_PRO: '1' });
    const { userId, token } = await seedSubmitOwner(db, 'pro', 1_000_000);
    await setResourceSettings(db, userId, 'submissions', { overageAllowed: true });
    await db.prepare('UPDATE billing_state SET balance_micros = -1 WHERE user_id = ?').bind(userId).run();
    expect((await submit(env, token, 'first')).status).toBe(201);
    expect((await submit(env, token, 'second')).status).toBe(429);
  });

  it('applies the plan default allowance when no override is set', async () => {
    const db = await createTestD1();
    const env = makeEnv(db, { APP_BASE_URL: 'https://testosaurus.example.com' });
    const { userId, token } = await seedSubmitOwner(db, 'pro', 0);
    await seedUsage(db, userId, currentPeriod(), 10_000);
    const res = await submit(env, token, 'over the pro allowance');
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({
      error: 'monthly submission allowance exhausted',
      code: 'balance_exhausted',
      upgradeUrl: 'https://testosaurus.example.com/docs/pricing'
    });
    expect(await getPeriodUsage(db, userId, currentPeriod())).toMatchObject({ submissions: 10_000, overageSubmissions: 0 });
  });

  it('rejects once a depleting balance is exhausted', async () => {
    const db = await createTestD1();
    const env = makeEnv(db, { PLAN_SUBMISSION_LIMIT_FREE: '1' });
    const { userId, token } = await seedSubmitOwner(db, 'free', 0);
    await seedUsage(db, userId, currentPeriod(), 1);
    const res = await submit(env, token, 'blocked');
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ code: 'balance_exhausted' });
    expect(await getPeriodUsage(db, userId, currentPeriod())).toMatchObject({ submissions: 1, overageSubmissions: 0 });
  });

  it('keeps the per-token daily cap as an independent gate from the monthly meter', async () => {
    const db = await createTestD1();
    const env = makeEnv(db, { TOKEN_DAILY_SUBMIT_LIMIT: '1' });
    const { userId, token } = await seedSubmitOwner(db, 'free', 0);
    expect((await submit(env, token, 'daily one')).status).toBe(201);
    const blocked = await submit(env, token, 'daily two');
    expect(blocked.status).toBe(429);
    expect(await blocked.json()).toEqual({ error: 'daily limit reached', code: 'daily_limit' });
    expect(await getPeriodUsage(db, userId, currentPeriod())).toMatchObject({ submissions: 1 });
  });

  it('lets exactly one of several concurrent submits take the last unit of the allowance', async () => {
    const db = await createTestD1();
    const env = makeEnv(db, { PLAN_SUBMISSION_LIMIT_FREE: '10', SPAM_BURST_LIMIT: '0' });
    const { userId, token } = await seedSubmitOwner(db, 'free', 0);
    await seedUsage(db, userId, currentPeriod(), 9);
    const responses = await Promise.all(Array.from({ length: 5 }, (_, index) => submit(env, token, `concurrent ${index}`)));
    const statuses = responses.map((response) => response.status).sort();
    expect(statuses).toEqual([201, 429, 429, 429, 429]);
    const refused = responses.find((response) => response.status === 429)!;
    expect(await refused.json()).toEqual({ error: 'monthly submission allowance exhausted', code: 'balance_exhausted', upgradeUrl: '/docs/pricing' });
    expect(await getPeriodUsage(db, userId, currentPeriod())).toMatchObject({ submissions: 10, overageSubmissions: 0 });
    const stored = (await db.prepare('SELECT COUNT(*) AS c FROM submissions').bind().first()) as { c: number };
    expect(Number(stored.c)).toBe(1);
  });

  it('never exceeds the allowance for a paid plan that has not opted in to overage', async () => {
    const db = await createTestD1();
    const env = makeEnv(db, { PLAN_SUBMISSION_LIMIT_PRO: '3', SPAM_BURST_LIMIT: '0' });
    const { userId, token } = await seedSubmitOwner(db, 'pro', 1_000_000);
    const responses = await Promise.all(Array.from({ length: 6 }, (_, index) => submit(env, token, `pro concurrent ${index}`)));
    expect(responses.filter((response) => response.status === 201)).toHaveLength(3);
    expect(responses.filter((response) => response.status === 429)).toHaveLength(3);
    expect(await getPeriodUsage(db, userId, currentPeriod())).toMatchObject({ submissions: 3, overageSubmissions: 0 });
  });

  it('accepts every concurrent submit for a paid owner with overage opted in at allowance minus one and bills the extras as overage', async () => {
    const db = await createTestD1();
    const env = makeEnv(db, { PLAN_SUBMISSION_LIMIT_PRO: '10', SPAM_BURST_LIMIT: '0' });
    const { userId, token } = await seedSubmitOwner(db, 'pro', 1_000_000);
    await setResourceSettings(db, userId, 'submissions', { overageAllowed: true });
    await seedUsage(db, userId, currentPeriod(), 9);
    const responses = await Promise.all(Array.from({ length: 5 }, (_, index) => submit(env, token, `overage concurrent ${index}`)));
    expect(responses.map((response) => response.status)).toEqual([201, 201, 201, 201, 201]);
    expect(await getPeriodUsage(db, userId, currentPeriod())).toMatchObject({ submissions: 14, overageSubmissions: 4 });
    const stored = (await db.prepare('SELECT COUNT(*) AS c FROM submissions').bind().first()) as { c: number };
    expect(Number(stored.c)).toBe(5);
  });

  it('keeps the atomic allowance guard for an owner who opted in to overage but has no balance', async () => {
    const db = await createTestD1();
    const env = makeEnv(db, { PLAN_SUBMISSION_LIMIT_PRO: '10', SPAM_BURST_LIMIT: '0' });
    const { userId, token } = await seedSubmitOwner(db, 'pro', 0);
    await setResourceSettings(db, userId, 'submissions', { overageAllowed: true });
    await seedUsage(db, userId, currentPeriod(), 9);
    const responses = await Promise.all(Array.from({ length: 4 }, (_, index) => submit(env, token, `no balance concurrent ${index}`)));
    expect(responses.map((response) => response.status).sort()).toEqual([201, 429, 429, 429]);
    const refused = responses.find((response) => response.status === 429)!;
    expect(await refused.json()).toMatchObject({ code: 'balance_exhausted' });
    expect(await getPeriodUsage(db, userId, currentPeriod())).toMatchObject({ submissions: 10, overageSubmissions: 0 });
  });

  it('rejects a submission once the allowance is exhausted with zero balance', async () => {
    const db = await createTestD1();
    const env = makeEnv(db);
    const { userId, token } = await seedSubmitOwner(db, 'free', 0);
    await seedUsage(db, userId, currentPeriod(), 100);
    const res = await submit(env, token, 'one over the free allowance');
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ code: 'balance_exhausted' });
    expect(await getPeriodUsage(db, userId, currentPeriod())).toMatchObject({ submissions: 100, overageSubmissions: 0 });
  });
});

describe('storage overage enforcement (D8)', () => {
  async function seedUploadOwner(db: D1Database, plan: 'free' | 'pro', balanceMicros: number): Promise<SeededSubmit> {
    const owner = await seedSubmitOwner(db, plan, balanceMicros);
    await seedUpload(db, owner.projectId, 4);
    return owner;
  }

  async function upload(env: Env, token: string, bytes: Uint8Array<ArrayBuffer>): Promise<Response> {
    const grant = await createApp().request('/api/report-grant', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': token, origin: 'http://localhost:5173' },
      body: JSON.stringify({ turnstileToken: 'test-token', clientSubmissionId: crypto.randomUUID(), attachments: ['screenshot'] })
    }, env);
    expect(grant.status).toBe(201);
    const { tickets } = (await grant.json()) as { tickets: { screenshot: string } };
    return createApp().request(`/api/screenshot?ticket=${encodeURIComponent(tickets.screenshot)}`, {
      method: 'PUT',
      headers: { 'content-type': 'image/png', 'x-api-key': token },
      body: bytes
    }, env);
  }

  it('accepts an over-quota upload for a paid plan with balance and leaves the usage meter untouched', async () => {
    const db = await createTestD1();
    const env = makeEnv(db, storageQuota('pro', 5));
    const { userId, token } = await seedUploadOwner(db, 'pro', 1_000_000);
    await setResourceSettings(db, userId, 'storage', { overageAllowed: true });
    const res = await upload(env, token, png(3));
    expect(res.status).toBe(200);
    expect(env.bucket.put).toHaveBeenCalledTimes(1);
    expect(await getPeriodUsage(db, userId, currentPeriod())).toBeNull();
  });

  it('accepts an over-quota upload only while credit covers one more GB-month', async () => {
    for (const [credit, status] of [[199_999, 413], [200_000, 200]] as const) {
      const db = await createTestD1();
      const env = makeEnv(db, storageQuota('pro', 5));
      const { userId, token } = await seedUploadOwner(db, 'pro', credit);
      await setResourceSettings(db, userId, 'storage', { overageAllowed: true });
      expect((await upload(env, token, png(3))).status).toBe(status);
    }
  });

  it('returns 500 and keeps only the pre-existing uploads when the object store write fails', async () => {
    const db = await createTestD1();
    const env = makeEnv(db, storageQuota('pro', 5));
    env.bucket.put.mockRejectedValueOnce(new Error('bucket unavailable'));
    const { userId, token } = await seedUploadOwner(db, 'pro', 1_000_000);
    await setResourceSettings(db, userId, 'storage', { overageAllowed: true });
    const res = await upload(env, token, png(3));
    expect(res.status).toBe(500);
    expect(env.bucket.put).toHaveBeenCalledTimes(1);
    const rows = (await db.prepare('SELECT COUNT(*) AS c FROM uploads').bind().first()) as { c: number };
    expect(Number(rows.c)).toBe(1);
  });

  it('rejects an over-quota upload for a paid plan without balance', async () => {
    const db = await createTestD1();
    const env = makeEnv(db, storageQuota('pro', 5));
    const { token } = await seedUploadOwner(db, 'pro', 0);
    const res = await upload(env, token, png(3));
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: 'storage quota exceeded' });
    expect(env.bucket.put).not.toHaveBeenCalled();
  });

  it('refuses an over-quota upload when the workspace disables storage overage', async () => {
    const db = await createTestD1();
    const env = makeEnv(db, storageQuota('pro', 5));
    const { userId, token } = await seedUploadOwner(db, 'pro', 1_000_000);
    await setResourceSettings(db, userId, 'storage', { overageAllowed: false });
    const res = await upload(env, token, png(3));
    expect(res.status).toBe(413);
    expect(env.bucket.put).not.toHaveBeenCalled();
  });

  it('keeps the free-plan storage hard stop even with balance', async () => {
    const db = await createTestD1();
    const env = makeEnv(db, storageQuota('free', 5));
    const { userId, token } = await seedUploadOwner(db, 'free', 1_000_000);
    const res = await upload(env, token, png(3));
    expect(res.status).toBe(413);
    expect(env.bucket.put).not.toHaveBeenCalled();
    expect(await getPeriodUsage(db, userId, currentPeriod())).toBeNull();
  });

  it('enforces the byte quota at the account level across the owner projects', async () => {
    const db = await createTestD1();
    const env = makeEnv(db, storageQuota('pro', 30));
    const owner = await seedSubmitOwner(db, 'pro', 0);
    await seedUpload(db, owner.projectId, 12);
    const otherProject = crypto.randomUUID();
    await seedProject(db, otherProject, owner.userId);
    const otherToken = `pk_${crypto.randomUUID()}`;
    await seedToken(db, otherProject, otherToken);
    const accepted = await upload(env, otherToken, png(8));
    expect(accepted.status).toBe(200);
    const refused = await upload(env, otherToken, png(14));
    expect(refused.status).toBe(413);
    expect(await refused.json()).toEqual({ error: 'storage quota exceeded' });
  });

  it('applies the catalog object-count cap at the account level', async () => {
    const db = await createTestD1();
    const env = makeEnv(db, { RESOURCE_HARDCAP_STORAGE_FREE: '249' });
    const owner = await seedUploadOwner(db, 'free', 0);
    await db.batch(linkedUploadStatements(db, owner.projectId, new Array<number>(249).fill(4)));
    const res = await upload(env, owner.token, png(3));
    expect(res.status).toBe(413);
    expect(env.bucket.put).not.toHaveBeenCalled();
  });

  it('honors the RESOURCE_HARDCAP override over the catalog object cap', async () => {
    const db = await createTestD1();
    const env = makeEnv(db, { RESOURCE_HARDCAP_STORAGE_FREE: '1' });
    const owner = await seedUploadOwner(db, 'free', 0);
    const res = await upload(env, owner.token, png(3));
    expect(res.status).toBe(413);
    expect(env.bucket.put).not.toHaveBeenCalled();
  });

  it('leaves the meter untouched for an in-quota paid upload', async () => {
    const db = await createTestD1();
    const env = makeEnv(db, storageQuota('pro', 1048576));
    const { userId, token } = await seedUploadOwner(db, 'pro', 1_000_000);
    const res = await upload(env, token, png(3));
    expect(res.status).toBe(200);
    expect(await getPeriodUsage(db, userId, currentPeriod())).toBeNull();
  });

  it('keeps the object-count limit a hard stop for paid plans with balance', async () => {
    const db = await createTestD1();
    const env = makeEnv(db, { RESOURCE_HARDCAP_STORAGE_PRO: '1' });
    const { userId, token } = await seedUploadOwner(db, 'pro', 1_000_000);
    const res = await upload(env, token, png(3));
    expect(res.status).toBe(413);
    expect(env.bucket.put).not.toHaveBeenCalled();
    expect(await getPeriodUsage(db, userId, currentPeriod())).toBeNull();
  });
});
