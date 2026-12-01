import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './index';
import type { Env } from './types';
import { SANDBOX_BILLING_ENV, createTestD1, seedUser } from './test-env';
import { findStoredUploadRefs } from './db/submissions';
import { currentPeriod } from './db/usage';
import { issueUploadTicket, readUploadTicket, reportGrantExpiry, signReportGrant } from './report-grants';

const AUTH_SECRET = 'test-secret-0123456789abcdefghijklmnop';
const ORIGIN = { origin: 'http://localhost:5173' };
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const BYOK_SITEKEY = '0x4AAAAAAABYOKKEY0000000';
const PLATFORM_HOST_ENV = { APP_BASE_URL: 'https://testosaurus.dev' };

const context = {
  url: 'https://app.example.com/checkout',
  title: 'Checkout',
  userAgent: 'Mozilla/5.0',
  viewport: { width: 1440, height: 900 },
  language: 'en-US',
  console: []
};

type Kind = 'screenshot' | 'replay';

interface Limiter {
  keys: string[];
  refuseToken: boolean;
  limit: (arg: { key: string }) => Promise<{ success: boolean }>;
}

function makeLimiter(): Limiter {
  const limiter: Limiter = {
    keys: [],
    refuseToken: false,
    limit: async ({ key }) => {
      limiter.keys.push(key);
      return { success: !(limiter.refuseToken && key.startsWith('token:')) };
    }
  };
  return limiter;
}

interface Fixture {
  db: Env['DB'];
  env: Env;
  put: ReturnType<typeof vi.fn>;
  queue: { send: ReturnType<typeof vi.fn> };
  limiter: Limiter;
  userId: string;
  projectId: string;
  token: string;
}

interface FixtureOptions {
  byok?: boolean;
  secret?: string | undefined;
  overrides?: Record<string, unknown>;
}

async function seedProject(db: Env['DB'], userId: string, byok: boolean): Promise<{ projectId: string; token: string }> {
  const projectId = crypto.randomUUID();
  const token = `pk_${crypto.randomUUID()}`;
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, domains) VALUES (?, ?, ?, ?, ?)')
    .bind(projectId, userId, 'Grants', new Date().toISOString(), 'localhost')
    .run();
  if (byok) {
    await db.prepare("UPDATE projects SET turnstile_source = 'byok', turnstile_sitekey = ?, turnstile_secret = ? WHERE id = ?")
      .bind(BYOK_SITEKEY, 'byok-secret', projectId)
      .run();
  }
  await db.prepare('INSERT INTO app_tokens (id, project_id, token, name, mode, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), projectId, token, 'grants', 'passive', new Date().toISOString())
    .run();
  return { projectId, token };
}

async function fixture(options: FixtureOptions = {}): Promise<Fixture> {
  const db = (await createTestD1()) as Env['DB'];
  const userId = await seedUser(db, `${crypto.randomUUID()}@x.test`, 'password123', 'Owner');
  const { projectId, token } = await seedProject(db, userId, options.byok === true);
  const put = vi.fn().mockResolvedValue(undefined);
  const queue = { send: vi.fn().mockResolvedValue(undefined) };
  const limiter = makeLimiter();
  const env = {
    DB: db,
    SCREENSHOTS: { put },
    RATE_LIMITER: { limit: async () => ({ success: true }) },
    SUBMIT_LIMITER: { limit: async () => ({ success: true }) },
    UPLOAD_LIMITER: limiter,
    DISTILL_QUEUE: queue,
    ...(options.secret === undefined && 'secret' in options ? {} : { AUTH_SECRET: options.secret ?? AUTH_SECRET }),
    ...PLATFORM_HOST_ENV,
    ...SANDBOX_BILLING_ENV,
    ...options.overrides
  } as unknown as Env;
  return { db, env, put, queue, limiter, userId, projectId, token };
}

function stubSiteverify(verdict: Record<string, unknown>): ReturnType<typeof vi.fn> {
  const siteverify = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ 'error-codes': [], ...verdict }), { status: 200 }));
  vi.stubGlobal('fetch', siteverify);
  return siteverify;
}

function realVerdict(projectId: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { success: true, action: 'submit_feedback', hostname: 'testosaurus.dev', cdata: projectId, ...extra };
}

function requestGrant(f: Fixture, payload: unknown, headers: Record<string, string> = ORIGIN, key: string | null = f.token): Promise<Response> {
  return Promise.resolve(createApp().request('/api/report-grant', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(key ? { 'x-api-key': key } : {}), ...headers },
    body: typeof payload === 'string' ? payload : JSON.stringify(payload)
  }, f.env));
}

interface Granted {
  grant: string;
  tickets: Partial<Record<Kind, string>>;
  clientSubmissionId: string;
}

async function grantFor(f: Fixture, attachments: Kind[] = ['screenshot', 'replay'], clientSubmissionId: string = crypto.randomUUID()): Promise<Granted> {
  const res = await requestGrant(f, { turnstileToken: 'test-token', clientSubmissionId, attachments });
  expect(res.status).toBe(201);
  const body = (await res.json()) as { grant: string; tickets: Partial<Record<Kind, string>> };
  return { ...body, clientSubmissionId };
}

function putUpload(f: Fixture, kind: Kind, ticket: string | null, ip = '203.0.113.7'): Promise<Response> {
  const body = kind === 'screenshot' ? new Uint8Array([...PNG_SIGNATURE, 1, 2, 3]) : new TextEncoder().encode('[{"type":4}]');
  const query = ticket === null ? '' : `?ticket=${encodeURIComponent(ticket)}`;
  return Promise.resolve(createApp().request(`/api/${kind}${query}`, {
    method: 'PUT',
    headers: { 'content-type': kind === 'screenshot' ? 'image/png' : 'application/json', 'x-api-key': f.token, 'cf-connecting-ip': ip },
    body
  }, f.env));
}

function submit(f: Fixture, payload: Record<string, unknown>, headers: Record<string, string> = ORIGIN): Promise<Response> {
  return Promise.resolve(createApp().request('/api/submit', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': f.token, ...headers },
    body: JSON.stringify({ raw: 'The checkout button does nothing', context, ...payload })
  }, f.env));
}

async function scalar(f: Fixture, sql: string, ...args: unknown[]): Promise<number> {
  const row = (await f.db.prepare(sql).bind(...args).first()) as { c: number } | null;
  return Number(row?.c ?? 0);
}

interface UploadRow {
  ref: string;
  client_submission_id: string | null;
  submission_id: string | null;
  kind: string;
}

async function uploadRows(f: Fixture): Promise<UploadRow[]> {
  return (await f.db.prepare('SELECT ref, client_submission_id, submission_id, kind FROM uploads WHERE project = ? ORDER BY ref').bind(f.projectId).all()).results as unknown as UploadRow[];
}

async function refOf(f: Fixture, kind: 'shots' | 'replays', ticket: string): Promise<string> {
  const read = await readUploadTicket(AUTH_SECRET, kind, f.projectId, ticket);
  return read!.ref;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('POST /api/report-grant', () => {
  it('answers 401 without an api key', async () => {
    const f = await fixture();
    const res = await requestGrant(f, { turnstileToken: 'test-token', clientSubmissionId: crypto.randomUUID(), attachments: [] }, ORIGIN, null);
    expect(res.status).toBe(401);
  });

  it('answers 400 invalid_payload for a bad uuid, an unknown kind, three kinds and a broken body', async () => {
    const f = await fixture();
    const id = crypto.randomUUID();
    const bodies: unknown[] = [
      { turnstileToken: 'test-token', clientSubmissionId: 'nope', attachments: [] },
      { turnstileToken: 'test-token', clientSubmissionId: id, attachments: ['video'] },
      { turnstileToken: 'test-token', clientSubmissionId: id, attachments: ['screenshot', 'replay', 'screenshot'] },
      { turnstileToken: 'test-token', attachments: [] },
      '{not json'
    ];
    for (const payload of bodies) {
      const res = await requestGrant(f, payload);
      expect(res.status).toBe(400);
      expect(((await res.json()) as { code: string }).code).toBe('invalid_payload');
    }
  });

  it('answers 413 too_large above 4096 bytes', async () => {
    const f = await fixture();
    const res = await requestGrant(f, { turnstileToken: 'a'.repeat(5000), clientSubmissionId: crypto.randomUUID(), attachments: [] });
    expect(res.status).toBe(413);
    expect(((await res.json()) as { code: string }).code).toBe('too_large');
  });

  it('answers 403 domain_mismatch for a disallowed origin without calling siteverify', async () => {
    const f = await fixture({ byok: true });
    const siteverify = stubSiteverify(realVerdict(f.projectId));
    const res = await requestGrant(f, { turnstileToken: 'tok', clientSubmissionId: crypto.randomUUID(), attachments: [] }, { origin: 'http://evil.test' });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { code: string }).code).toBe('domain_mismatch');
    expect(siteverify).not.toHaveBeenCalled();
  });

  it('answers 403 verification_required without a token', async () => {
    const f = await fixture();
    const res = await requestGrant(f, { clientSubmissionId: crypto.randomUUID(), attachments: ['screenshot'] });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { code: string }).code).toBe('verification_required');
  });

  it('answers 403 verification_failed for a verdict with no cdata, an empty cdata or another project cdata', async () => {
    const f = await fixture({ byok: true });
    const { cdata: _omitted, ...withoutCData } = realVerdict(f.projectId);
    for (const verdict of [withoutCData, realVerdict(f.projectId, { cdata: '' }), realVerdict(f.projectId, { cdata: 'another-project' })]) {
      stubSiteverify(verdict);
      const res = await requestGrant(f, { turnstileToken: 'tok', clientSubmissionId: crypto.randomUUID(), attachments: ['screenshot'] });
      expect(res.status).toBe(403);
      expect(((await res.json()) as { code: string }).code).toBe('verification_failed');
    }
  });

  it('answers 201 with a grant and tickets only for the requested kinds', async () => {
    const f = await fixture();
    const only = await requestGrant(f, { turnstileToken: 'test-token', clientSubmissionId: crypto.randomUUID(), attachments: ['screenshot'] });
    expect(only.status).toBe(201);
    const onlyBody = (await only.json()) as { grant: string; tickets: Record<string, string> };
    expect(onlyBody.grant).toMatch(/^\d{10}\.[0-9a-f]{64}$/);
    expect(Object.keys(onlyBody.tickets)).toEqual(['screenshot']);
    const repeated = await requestGrant(f, { turnstileToken: 'test-token', clientSubmissionId: crypto.randomUUID(), attachments: ['replay', 'replay'] });
    expect(Object.keys(((await repeated.json()) as { tickets: Record<string, string> }).tickets)).toEqual(['replay']);
    const none = await requestGrant(f, { turnstileToken: 'test-token', clientSubmissionId: crypto.randomUUID(), attachments: [] });
    expect(((await none.json()) as { tickets: object }).tickets).toEqual({});
    const both = await grantFor(f);
    expect(Object.keys(both.tickets).sort()).toEqual(['replay', 'screenshot']);
  });

  it('issues a grant that lives fifteen minutes', async () => {
    const f = await fixture();
    const before = Math.floor(Date.now() / 1000);
    const granted = await grantFor(f, []);
    const exp = Number(granted.grant.split('.')[0]);
    expect(exp).toBeGreaterThanOrEqual(before + 900);
    expect(exp).toBeLessThanOrEqual(before + 905);
  });

  it('answers an empty ticket set for the dashboard feedback project', async () => {
    const f = await fixture();
    f.env = { ...f.env, DASHBOARD_FEEDBACK_PROJECT_ID: f.projectId } as Env;
    const res = await requestGrant(f, { turnstileToken: 'test-token', clientSubmissionId: crypto.randomUUID(), attachments: ['screenshot', 'replay'] });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { grant: string; tickets: object };
    expect(body.tickets).toEqual({});
    expect(body.grant).toMatch(/^\d{10}\./);
  });

  it('answers 503 without AUTH_SECRET before the token is spent', async () => {
    const f = await fixture({ byok: true, secret: undefined });
    const siteverify = stubSiteverify(realVerdict(f.projectId));
    const res = await requestGrant(f, { turnstileToken: 'tok', clientSubmissionId: crypto.randomUUID(), attachments: ['screenshot'] });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'upload tickets unavailable' });
    expect(siteverify).not.toHaveBeenCalled();
  });

  it('signs backstop 1 on a test-key project and 0 on a real-key project', async () => {
    const testKeys = await fixture();
    const testGranted = await grantFor(testKeys, ['screenshot']);
    expect((await readUploadTicket(AUTH_SECRET, 'shots', testKeys.projectId, testGranted.tickets.screenshot!))?.projectBackstop).toBe(true);
    const realKeys = await fixture({ byok: true });
    stubSiteverify(realVerdict(realKeys.projectId));
    const res = await requestGrant(realKeys, { turnstileToken: 'tok', clientSubmissionId: crypto.randomUUID(), attachments: ['screenshot'] });
    expect(res.status).toBe(201);
    const { tickets } = (await res.json()) as { tickets: { screenshot: string } };
    expect((await readUploadTicket(AUTH_SECRET, 'shots', realKeys.projectId, tickets.screenshot))?.projectBackstop).toBe(false);
  });

  it('runs no submit limiter, no burst check and no meter', async () => {
    const f = await fixture({ overrides: { SUBMIT_LIMITER: { limit: async () => ({ success: false }) } } });
    await grantFor(f);
    expect(await scalar(f, 'SELECT COUNT(*) AS c FROM usage_periods WHERE user_id = ?', f.userId)).toBe(0);
  });
});

describe('ticketed uploads', () => {
  it('stores a ticketed upload under the ticket ref with its clientSubmissionId', async () => {
    const f = await fixture();
    const granted = await grantFor(f);
    const res = await putUpload(f, 'screenshot', granted.tickets.screenshot!);
    expect(res.status).toBe(200);
    const { key } = (await res.json()) as { key: string };
    expect(key).toBe(await refOf(f, 'shots', granted.tickets.screenshot!));
    expect(f.put).toHaveBeenCalledTimes(1);
    expect(f.put.mock.calls[0][0]).toBe(key);
    expect(await uploadRows(f)).toEqual([{ ref: key, client_submission_id: granted.clientSubmissionId, submission_id: null, kind: 'shots' }]);
    const replay = await putUpload(f, 'replay', granted.tickets.replay!);
    expect(replay.status).toBe(200);
    expect(((await replay.json()) as { key: string }).key).toMatch(new RegExp(`^replays/${f.projectId}/[0-9a-f-]{36}\\.json$`));
  });

  it('answers 403 ticket_invalid and writes nothing without a valid ticket', async () => {
    const f = await fixture();
    const other = await fixture();
    const granted = await grantFor(f);
    const otherGranted = await grantFor(other, ['screenshot']);
    const expired = (await issueUploadTicket(AUTH_SECRET, 'shots', f.projectId, crypto.randomUUID(), Math.floor(Date.now() / 1000) - 10, false)).ticket;
    const cases: Array<[Kind, string | null]> = [
      ['screenshot', null],
      ['screenshot', 'not-a-ticket'],
      ['screenshot', expired],
      ['screenshot', otherGranted.tickets.screenshot!],
      ['replay', granted.tickets.screenshot!],
      ['screenshot', granted.tickets.replay!]
    ];
    for (const [kind, ticket] of cases) {
      const res = await putUpload(f, kind, ticket);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: 'upload ticket required', code: 'ticket_invalid' });
    }
    expect(f.put).not.toHaveBeenCalled();
    expect(await uploadRows(f)).toEqual([]);
  });

  it('answers 403 ticket_invalid for every upload when AUTH_SECRET is unset', async () => {
    const f = await fixture({ secret: undefined });
    const signed = (await issueUploadTicket(AUTH_SECRET, 'shots', f.projectId, crypto.randomUUID(), reportGrantExpiry(), false)).ticket;
    for (const ticket of [signed, null]) {
      const res = await putUpload(f, 'screenshot', ticket);
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ code: 'ticket_invalid' });
    }
    expect(f.put).not.toHaveBeenCalled();
    expect(await uploadRows(f)).toEqual([]);
  });

  it('answers 409 ticket_used for the same ticket twice and stores one object', async () => {
    const f = await fixture();
    const granted = await grantFor(f, ['screenshot']);
    expect((await putUpload(f, 'screenshot', granted.tickets.screenshot!)).status).toBe(200);
    const again = await putUpload(f, 'screenshot', granted.tickets.screenshot!);
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ error: 'upload ticket already used', code: 'ticket_used' });
    expect(f.put).toHaveBeenCalledTimes(1);
    expect(await uploadRows(f)).toHaveLength(1);
  });

  it('lets exactly one of two concurrent uses of a ticket store an object', async () => {
    const f = await fixture();
    const granted = await grantFor(f, ['screenshot']);
    const responses = await Promise.all([putUpload(f, 'screenshot', granted.tickets.screenshot!), putUpload(f, 'screenshot', granted.tickets.screenshot!)]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(f.put).toHaveBeenCalledTimes(1);
    expect(await uploadRows(f)).toHaveLength(1);
  });

  it('answers a used ticket with 409 without spending either upload limiter key', async () => {
    const f = await fixture();
    const granted = await grantFor(f, ['screenshot']);
    expect((await putUpload(f, 'screenshot', granted.tickets.screenshot!)).status).toBe(200);
    expect(f.limiter.keys).toHaveLength(2);
    f.limiter.keys.length = 0;
    expect((await putUpload(f, 'screenshot', granted.tickets.screenshot!)).status).toBe(409);
    expect(f.limiter.keys).toEqual([]);
  });

  it('spends the shared token key at most once for 30 concurrent uses of one ticket', async () => {
    const f = await fixture();
    const granted = await grantFor(f, ['screenshot']);
    const responses = await Promise.all(Array.from({ length: 30 }, () => putUpload(f, 'screenshot', granted.tickets.screenshot!)));
    const statuses = responses.map((response) => response.status);
    expect(statuses.filter((status) => status === 200)).toHaveLength(1);
    expect(statuses.filter((status) => status === 409)).toHaveLength(29);
    expect(f.limiter.keys.filter((key) => key.startsWith('token:'))).toHaveLength(1);
    expect(f.put).toHaveBeenCalledTimes(1);
  });

  it('answers 429 when the token limiter refuses, releases the claim and lets the same ticket succeed later', async () => {
    const f = await fixture();
    const granted = await grantFor(f, ['screenshot']);
    f.limiter.refuseToken = true;
    const refused = await putUpload(f, 'screenshot', granted.tickets.screenshot!);
    expect(refused.status).toBe(429);
    expect(await refused.json()).toEqual({ error: 'rate limited', code: 'rate_limited' });
    expect(f.put).not.toHaveBeenCalled();
    expect(await uploadRows(f)).toEqual([]);
    f.limiter.refuseToken = false;
    expect((await putUpload(f, 'screenshot', granted.tickets.screenshot!)).status).toBe(200);
    expect(await uploadRows(f)).toHaveLength(1);
  });

  it('answers 413 when the storage allowance refuses and releases the claim', async () => {
    const f = await fixture({ overrides: { RESOURCE_HARDCAP_STORAGE_FREE: '1' } });
    await f.db.prepare("INSERT INTO submissions (id, project, client_key, raw, context, distill_state, created_at) VALUES ('seed', ?, 'tok', 'raw', '{}', 'none', ?)")
      .bind(f.projectId, new Date().toISOString())
      .run();
    await f.db.prepare("INSERT INTO uploads (ref, project, kind, size, submission_id, created_at) VALUES (?, ?, 'shots', 4, 'seed', ?)")
      .bind(`shots/${f.projectId}/linked.png`, f.projectId, new Date().toISOString())
      .run();
    const granted = await grantFor(f, ['screenshot']);
    const res = await putUpload(f, 'screenshot', granted.tickets.screenshot!);
    expect(res.status).toBe(413);
    expect(f.put).not.toHaveBeenCalled();
    expect((await uploadRows(f)).map((row) => row.ref)).toEqual([`shots/${f.projectId}/linked.png`]);
  });

  it('answers 500 when the object store fails, removes the row and lets the same ticket succeed', async () => {
    const f = await fixture();
    const granted = await grantFor(f, ['screenshot']);
    f.put.mockRejectedValueOnce(new Error('bucket unavailable'));
    const failed = await putUpload(f, 'screenshot', granted.tickets.screenshot!);
    expect(failed.status).toBe(500);
    expect(await failed.json()).toEqual({ error: 'upload failed' });
    expect(await uploadRows(f)).toEqual([]);
    expect((await putUpload(f, 'screenshot', granted.tickets.screenshot!)).status).toBe(200);
    expect(await uploadRows(f)).toHaveLength(1);
  });
});

describe('POST /api/submit with a grant', () => {
  async function granted(f: Fixture, attachments: Kind[] = ['screenshot', 'replay']): Promise<Granted & { screenshotRef?: string; replayRef?: string }> {
    const g = await grantFor(f, attachments);
    const result: Granted & { screenshotRef?: string; replayRef?: string } = { ...g };
    if (g.tickets.screenshot) {
      result.screenshotRef = ((await (await putUpload(f, 'screenshot', g.tickets.screenshot)).json()) as { key: string }).key;
    }
    if (g.tickets.replay) {
      result.replayRef = ((await (await putUpload(f, 'replay', g.tickets.replay)).json()) as { key: string }).key;
    }
    return result;
  }

  it('creates the report with the grant and its refs without calling siteverify', async () => {
    const f = await fixture();
    const siteverify = vi.fn();
    vi.stubGlobal('fetch', siteverify);
    const g = await granted(f);
    const res = await submit(f, { grant: g.grant, clientSubmissionId: g.clientSubmissionId, context: { ...context, screenshotRef: g.screenshotRef, replayRef: g.replayRef } });
    expect(res.status).toBe(201);
    const { id } = (await res.json()) as { id: string };
    const rows = await uploadRows(f);
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(row.submission_id).toBe(id);
    const stored = (await f.db.prepare('SELECT context FROM submissions WHERE id = ?').bind(id).first()) as { context: string };
    expect(JSON.parse(stored.context)).toMatchObject({ screenshotRef: g.screenshotRef, replayRef: g.replayRef });
    expect(siteverify).not.toHaveBeenCalled();
  });

  it('answers a reused grant with 200 and the first id, stores one report and counts it once', async () => {
    const f = await fixture();
    const g = await grantFor(f, []);
    const first = await submit(f, { grant: g.grant, clientSubmissionId: g.clientSubmissionId });
    expect(first.status).toBe(201);
    const { id } = (await first.json()) as { id: string };
    const second = await submit(f, { grant: g.grant, clientSubmissionId: g.clientSubmissionId });
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({ id, ok: true });
    expect(await scalar(f, 'SELECT COUNT(*) AS c FROM submissions WHERE project = ?', f.projectId)).toBe(1);
    expect(await scalar(f, 'SELECT COALESCE(SUM(submissions), 0) AS c FROM usage_periods WHERE user_id = ?', f.userId)).toBe(1);
    expect(f.queue.send).toHaveBeenCalledTimes(1);
  });

  it('lets exactly one of three concurrent uses of a grant create the report', async () => {
    const f = await fixture();
    const g = await grantFor(f, []);
    const responses = await Promise.all([1, 2, 3].map(() => submit(f, { grant: g.grant, clientSubmissionId: g.clientSubmissionId })));
    expect(responses.map((response) => response.status).sort()).toEqual([200, 200, 201]);
    const ids = await Promise.all(responses.map(async (response) => ((await response.json()) as { id: string }).id));
    expect(new Set(ids).size).toBe(1);
    expect(await scalar(f, 'SELECT COUNT(*) AS c FROM submissions WHERE project = ?', f.projectId)).toBe(1);
    expect(await scalar(f, 'SELECT COALESCE(SUM(submissions), 0) AS c FROM usage_periods WHERE user_id = ?', f.userId)).toBe(1);
  });

  it('answers 403 verification_failed for a wrong clientSubmissionId, another project grant or an expired grant', async () => {
    const f = await fixture();
    const other = await fixture();
    const g = await grantFor(f, []);
    const foreign = await grantFor(other, []);
    const expired = await signReportGrant(AUTH_SECRET, f.projectId, g.clientSubmissionId, Math.floor(Date.now() / 1000) - 10);
    const attempts: Array<Record<string, unknown>> = [
      { grant: g.grant, clientSubmissionId: crypto.randomUUID() },
      { grant: g.grant },
      { grant: foreign.grant, clientSubmissionId: foreign.clientSubmissionId },
      { grant: expired, clientSubmissionId: g.clientSubmissionId },
      { grant: 'garbage', clientSubmissionId: g.clientSubmissionId }
    ];
    for (const attempt of attempts) {
      const res = await submit(f, attempt);
      expect(res.status).toBe(403);
      expect(((await res.json()) as { code: string }).code).toBe('verification_failed');
    }
    expect(await scalar(f, 'SELECT COUNT(*) AS c FROM submissions WHERE project = ?', f.projectId)).toBe(0);
  });

  it('answers 403 verification_failed when AUTH_SECRET is unset', async () => {
    const f = await fixture({ secret: undefined });
    const clientSubmissionId = crypto.randomUUID();
    const signed = await signReportGrant(AUTH_SECRET, f.projectId, clientSubmissionId, reportGrantExpiry());
    const res = await submit(f, { grant: signed, clientSubmissionId });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { code: string }).code).toBe('verification_failed');
  });

  it('answers 403 domain_mismatch for a disallowed origin even with a valid grant', async () => {
    const f = await fixture();
    const g = await grantFor(f, []);
    const res = await submit(f, { grant: g.grant, clientSubmissionId: g.clientSubmissionId }, { origin: 'http://evil.test' });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { code: string }).code).toBe('domain_mismatch');
  });

  describe('keeps every other submit protection', () => {
    it('answers 400 link_only for a link-only body', async () => {
      const f = await fixture();
      const g = await grantFor(f, []);
      const res = await submit(f, { raw: 'https://spam.example.com/buy', grant: g.grant, clientSubmissionId: g.clientSubmissionId });
      expect(res.status).toBe(400);
      expect(((await res.json()) as { code: string }).code).toBe('link_only');
    });

    it('answers 400 honeypot for a filled hp field', async () => {
      const f = await fixture();
      const g = await grantFor(f, []);
      const res = await submit(f, { hp: 'gotcha', grant: g.grant, clientSubmissionId: g.clientSubmissionId });
      expect(res.status).toBe(400);
      expect(((await res.json()) as { code: string }).code).toBe('honeypot');
    });

    it('answers 429 rate_limited when the submit limiter refuses', async () => {
      const f = await fixture({ overrides: { SUBMIT_LIMITER: { limit: async () => ({ success: false }) } } });
      const g = await grantFor(f, []);
      const res = await submit(f, { grant: g.grant, clientSubmissionId: g.clientSubmissionId });
      expect(res.status).toBe(429);
      expect(((await res.json()) as { code: string }).code).toBe('rate_limited');
    });

    it('answers 429 balance_exhausted once the Free allowance is used up', async () => {
      const f = await fixture();
      await f.db.prepare('INSERT INTO usage_periods (user_id, period, submissions, overage_submissions, storage_overage_bytes, charged_micros, closed_at) VALUES (?, ?, 100, 0, 0, 0, NULL)')
        .bind(f.userId, currentPeriod())
        .run();
      const g = await grantFor(f, []);
      const res = await submit(f, { grant: g.grant, clientSubmissionId: g.clientSubmissionId });
      expect(res.status).toBe(429);
      expect(((await res.json()) as { code: string }).code).toBe('balance_exhausted');
    });

    it('answers 400 invalid_payload for another project screenshotRef', async () => {
      const f = await fixture();
      const g = await grantFor(f, []);
      const res = await submit(f, { grant: g.grant, clientSubmissionId: g.clientSubmissionId, context: { ...context, screenshotRef: 'shots/another-project/a.png' } });
      expect(res.status).toBe(400);
      expect(((await res.json()) as { code: string }).code).toBe('invalid_payload');
    });
  });

  describe('attaches refs only to their own report', () => {
    it('drops a ref that was ticketed for another clientSubmissionId and leaves it unattached', async () => {
      const f = await fixture();
      const uploaded = await granted(f, ['screenshot']);
      const mine = await grantFor(f, []);
      const res = await submit(f, { grant: mine.grant, clientSubmissionId: mine.clientSubmissionId, context: { ...context, screenshotRef: uploaded.screenshotRef } });
      expect(res.status).toBe(201);
      const { id } = (await res.json()) as { id: string };
      const stored = (await f.db.prepare('SELECT context FROM submissions WHERE id = ?').bind(id).first()) as { context: string };
      expect(JSON.parse(stored.context)).not.toHaveProperty('screenshotRef');
      expect((await uploadRows(f))[0].submission_id).toBeNull();
    });

    it('attaches refs whose clientSubmissionId matches on the token path and drops rows with a NULL one', async () => {
      const f = await fixture();
      const clientSubmissionId = crypto.randomUUID();
      const keptRef = `shots/${f.projectId}/${crypto.randomUUID()}.png`;
      const legacyRef = `replays/${f.projectId}/${crypto.randomUUID()}.json`;
      await f.db.prepare('INSERT INTO uploads (ref, project, kind, size, submission_id, created_at, client_submission_id) VALUES (?, ?, ?, ?, NULL, ?, ?)')
        .bind(keptRef, f.projectId, 'shots', 10, new Date().toISOString(), clientSubmissionId)
        .run();
      await f.db.prepare('INSERT INTO uploads (ref, project, kind, size, submission_id, created_at) VALUES (?, ?, ?, ?, NULL, ?)')
        .bind(legacyRef, f.projectId, 'replays', 10, new Date().toISOString())
        .run();
      const res = await submit(f, { turnstileToken: 'test-token', clientSubmissionId, context: { ...context, screenshotRef: keptRef, replayRef: legacyRef } });
      expect(res.status).toBe(201);
      const { id } = (await res.json()) as { id: string };
      const rows = await uploadRows(f);
      expect(rows.find((row) => row.ref === keptRef)?.submission_id).toBe(id);
      expect(rows.find((row) => row.ref === legacyRef)?.submission_id).toBeNull();
      const stored = (await f.db.prepare('SELECT context FROM submissions WHERE id = ?').bind(id).first()) as { context: string };
      expect(JSON.parse(stored.context)).toMatchObject({ screenshotRef: keptRef });
      expect(JSON.parse(stored.context)).not.toHaveProperty('replayRef');
    });

    it('strips both refs when the payload has no clientSubmissionId', async () => {
      const f = await fixture();
      const ref = `shots/${f.projectId}/${crypto.randomUUID()}.png`;
      await f.db.prepare('INSERT INTO uploads (ref, project, kind, size, submission_id, created_at, client_submission_id) VALUES (?, ?, ?, ?, NULL, ?, ?)')
        .bind(ref, f.projectId, 'shots', 10, new Date().toISOString(), crypto.randomUUID())
        .run();
      const res = await submit(f, { turnstileToken: 'test-token', context: { ...context, screenshotRef: ref } });
      expect(res.status).toBe(201);
      expect((await uploadRows(f))[0].submission_id).toBeNull();
    });

    it('never moves a ref that is already attached', async () => {
      const f = await fixture();
      const csid = crypto.randomUUID();
      const ref = `shots/${f.projectId}/${crypto.randomUUID()}.png`;
      await f.db.prepare("INSERT INTO submissions (id, project, client_key, raw, context, distill_state, created_at) VALUES ('first', ?, 'tok', 'raw', '{}', 'none', ?)")
        .bind(f.projectId, new Date().toISOString())
        .run();
      await f.db.prepare("INSERT INTO uploads (ref, project, kind, size, submission_id, created_at, client_submission_id) VALUES (?, ?, 'shots', 10, 'first', ?, ?)")
        .bind(ref, f.projectId, new Date().toISOString(), csid)
        .run();
      expect(await findStoredUploadRefs(f.db, f.projectId, csid, [ref])).toEqual([]);
      const res = await submit(f, { turnstileToken: 'test-token', clientSubmissionId: csid, context: { ...context, screenshotRef: ref } });
      expect(res.status).toBe(201);
      expect((await uploadRows(f))[0].submission_id).toBe('first');
    });
  });
});
