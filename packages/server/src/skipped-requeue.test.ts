import { afterEach, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createApp } from './index';
import { SANDBOX_BILLING_ENV, createTestD1, seedUser } from './test-members';
import { requeueRolledOverSkippedIssues, requeueSkippedIssues } from './skipped-requeue';
import { ownerHasAiFunds } from './ai-funding';
import { minimumAnalysisCeilingMicros } from './distill-pipeline';
import { acquireProjectIssueLease, releaseProjectIssueLease } from './db/issue-group-leases';
import { createBetaInvitation } from './db/account-access';
import { loadStripeFixture } from './fixtures/stripe-fixtures';
import { currentPeriod } from './db/usage';
import type { Env } from './types';
import { stepUpThroughRoute, TEST_OPERATOR_TOTP_SECRET } from './operator-test-kit';

const CONTEXT = JSON.stringify({ url: 'https://app.example/checkout', title: 'Checkout', console: [] });

type QueueStub = { send: ReturnType<typeof vi.fn> };

interface IssueState {
  distill_state: string;
  distill_error: string | null;
}

function queueStub(): QueueStub {
  return { send: vi.fn(async () => undefined) };
}

function envFor(db: D1Database, queue: QueueStub, extra: Partial<Env> = {}): Env {
  return { DB: db, DISTILL_QUEUE: queue, ...extra } as unknown as Env;
}

async function seedProject(db: D1Database, ownerId: string, projectId: string): Promise<void> {
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind(projectId, ownerId, `Project ${projectId}`, '2026-10-01T00:00:00.000Z').run();
}

async function seedIssue(db: D1Database, projectId: string, issueId: string, state: string, error: string | null, mergedInto: string | null = null): Promise<string> {
  const submissionId = `sub-${issueId}`;
  await db
    .prepare('INSERT INTO issue_groups (id, project_id, representative_submission_id, distill_state, distill_error, status, created_at, last_seen_at, merged_into_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(issueId, projectId, submissionId, state, error, 'new', '2026-10-01T00:00:00.000Z', '2026-10-02T00:00:00.000Z', mergedInto)
    .run();
  await db
    .prepare('INSERT INTO submissions (id, project, client_key, raw, context, distill_state, distill_error, issue_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(submissionId, projectId, 'client', `Checkout fails for ${issueId}`, CONTEXT, state, error, issueId, '2026-10-01T00:00:00.000Z')
    .run();
  return submissionId;
}

async function issueState(db: D1Database, issueId: string): Promise<IssueState> {
  const issue = await db.prepare('SELECT distill_state, distill_error FROM issue_groups WHERE id = ?').bind(issueId).first<IssueState>();
  const submission = await db.prepare('SELECT distill_state, distill_error FROM submissions WHERE issue_id = ?').bind(issueId).first<IssueState>();
  expect(submission).toEqual(issue);
  return issue as IssueState;
}

function sentIds(queue: QueueStub): string[] {
  return queue.send.mock.calls.map((call) => (call[0] as { id: string }).id).sort();
}

async function exhaustIncludedCredit(db: D1Database, ownerId: string): Promise<void> {
  await db.prepare("INSERT INTO usage_events (id, owner_id, resource, period, units, idempotency_key, meta_json, created_at) VALUES (?, ?, 'ai', ?, '100000000', ?, '{}', ?)")
    .bind(crypto.randomUUID(), ownerId, currentPeriod(), `exhaust:${ownerId}`, new Date().toISOString())
    .run();
}

const FREE_INCLUDED_MICROS = 1_000_000;

async function useIncludedCredit(db: D1Database, ownerId: string, micros: number): Promise<void> {
  await db.prepare("INSERT INTO usage_events (id, owner_id, resource, period, units, idempotency_key, meta_json, created_at) VALUES (?, ?, 'ai', ?, ?, ?, '{}', ?)")
    .bind(crypto.randomUUID(), ownerId, currentPeriod(), String(micros), `use:${ownerId}`, new Date().toISOString())
    .run();
}

async function twoOwners(db: D1Database): Promise<{ ownerA: string; ownerB: string }> {
  const ownerA = await seedUser(db, 'a@x.test', 'password123', 'A');
  const ownerB = await seedUser(db, 'b@x.test', 'password123', 'B');
  await seedProject(db, ownerA, 'pa');
  await seedProject(db, ownerB, 'pb');
  return { ownerA, ownerB };
}

describe('requeueSkippedIssues', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('re-enqueues only that owner\'s credit and cap skips, never disabled or unrelated issues', async () => {
    const db = await createTestD1();
    const { ownerA } = await twoOwners(db);
    await seedIssue(db, 'pa', 'credit', 'skipped', 'ai_credit_exhausted');
    await seedIssue(db, 'pa', 'cap', 'skipped', 'ai_daily_cap');
    await seedIssue(db, 'pa', 'disabled', 'skipped', 'ai_disabled');
    await seedIssue(db, 'pa', 'gateway', 'skipped', 'ai_gateway_missing');
    await seedIssue(db, 'pa', 'failed', 'failed', 'ai_credit_exhausted');
    await seedIssue(db, 'pa', 'done', 'done', null);
    await seedIssue(db, 'pa', 'merged', 'skipped', 'ai_credit_exhausted', 'credit');
    await seedIssue(db, 'pb', 'other', 'skipped', 'ai_credit_exhausted');
    const queue = queueStub();
    expect(await requeueSkippedIssues(envFor(db, queue), ownerA)).toBe(2);
    expect(sentIds(queue)).toEqual(['sub-cap', 'sub-credit']);
    expect(queue.send.mock.calls[0][0]).toMatchObject({ raw: expect.stringContaining('Checkout fails'), context: { url: 'https://app.example/checkout' } });
    expect(await issueState(db, 'credit')).toEqual({ distill_state: 'pending', distill_error: null });
    expect(await issueState(db, 'cap')).toEqual({ distill_state: 'pending', distill_error: null });
    expect(await issueState(db, 'disabled')).toEqual({ distill_state: 'skipped', distill_error: 'ai_disabled' });
    expect(await issueState(db, 'gateway')).toEqual({ distill_state: 'skipped', distill_error: 'ai_gateway_missing' });
    expect(await issueState(db, 'failed')).toEqual({ distill_state: 'failed', distill_error: 'ai_credit_exhausted' });
    expect(await issueState(db, 'merged')).toEqual({ distill_state: 'skipped', distill_error: 'ai_credit_exhausted' });
    expect(await issueState(db, 'other')).toEqual({ distill_state: 'skipped', distill_error: 'ai_credit_exhausted' });
    expect(await db.prepare('SELECT COUNT(*) AS n FROM issue_group_leases').first<number>('n')).toBe(0);
  });

  it('marks the re-enqueued analysis as queued so a Re-analyze is refused until it runs', async () => {
    const db = await createTestD1();
    const { ownerA } = await twoOwners(db);
    await seedIssue(db, 'pa', 'credit', 'skipped', 'ai_credit_exhausted');
    await db.prepare('UPDATE issue_groups SET evidence_revision = 3 WHERE id = ?').bind('credit').run();
    await requeueSkippedIssues(envFor(db, queueStub()), ownerA);
    const row = await db.prepare('SELECT distill_state, evidence_revision, queued_evidence_revision FROM issue_groups WHERE id = ?').bind('credit').first();
    expect(row).toEqual({ distill_state: 'pending', evidence_revision: 3, queued_evidence_revision: 3 });
  });

  it('finds nothing left to re-enqueue on a second call', async () => {
    const db = await createTestD1();
    const { ownerA } = await twoOwners(db);
    await seedIssue(db, 'pa', 'credit', 'skipped', 'ai_credit_exhausted');
    const queue = queueStub();
    await requeueSkippedIssues(envFor(db, queue), ownerA);
    expect(await requeueSkippedIssues(envFor(db, queue), ownerA)).toBe(0);
    expect(queue.send).toHaveBeenCalledTimes(1);
  });

  it('leaves a project alone while its analysis lease is held', async () => {
    const db = await createTestD1();
    const { ownerA } = await twoOwners(db);
    await seedIssue(db, 'pa', 'credit', 'skipped', 'ai_credit_exhausted');
    expect(await acquireProjectIssueLease(db, 'pa')).not.toBeNull();
    const queue = queueStub();
    expect(await requeueSkippedIssues(envFor(db, queue), ownerA)).toBe(0);
    expect(queue.send).not.toHaveBeenCalled();
    expect(await issueState(db, 'credit')).toEqual({ distill_state: 'skipped', distill_error: 'ai_credit_exhausted' });
  });

  it('keeps the issue skipped when the queue refuses the message', async () => {
    const db = await createTestD1();
    const { ownerA } = await twoOwners(db);
    await seedIssue(db, 'pa', 'credit', 'skipped', 'ai_credit_exhausted');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const queue = { send: vi.fn(async () => { throw new Error('queue down'); }) };
    expect(await requeueSkippedIssues(envFor(db, queue), ownerA)).toBe(0);
    expect(await issueState(db, 'credit')).toEqual({ distill_state: 'skipped', distill_error: 'ai_credit_exhausted' });
    expect(await db.prepare('SELECT COUNT(*) AS n FROM issue_group_leases').first<number>('n')).toBe(0);
  });
});

describe('requeueRolledOverSkippedIssues', () => {
  it('re-enqueues daily-cap skips every day and the credit skips of owners without funds only on the first of a month', async () => {
    const db = await createTestD1();
    const { ownerA, ownerB } = await twoOwners(db);
    await exhaustIncludedCredit(db, ownerA);
    await exhaustIncludedCredit(db, ownerB);
    await seedIssue(db, 'pa', 'cap-a', 'skipped', 'ai_daily_cap');
    await seedIssue(db, 'pb', 'cap-b', 'skipped', 'ai_daily_cap');
    await seedIssue(db, 'pa', 'credit-a', 'skipped', 'ai_credit_exhausted');
    await seedIssue(db, 'pb', 'disabled-b', 'skipped', 'ai_disabled');
    const queue = queueStub();
    expect(await requeueRolledOverSkippedIssues(envFor(db, queue), new Date('2026-10-12T03:00:00.000Z'))).toBe(2);
    expect(sentIds(queue)).toEqual(['sub-cap-a', 'sub-cap-b']);
    expect(await issueState(db, 'credit-a')).toEqual({ distill_state: 'skipped', distill_error: 'ai_credit_exhausted' });
    queue.send.mockClear();
    expect(await requeueRolledOverSkippedIssues(envFor(db, queue), new Date('2026-11-01T03:00:00.000Z'))).toBe(1);
    expect(sentIds(queue)).toEqual(['sub-credit-a']);
    expect(await issueState(db, 'disabled-b')).toEqual({ distill_state: 'skipped', distill_error: 'ai_disabled' });
  });

  it('also re-enqueues credit skips on any day for owners who now have funds, and leaves owners still without funds alone', async () => {
    const db = await createTestD1();
    const { ownerB } = await twoOwners(db);
    await exhaustIncludedCredit(db, ownerB);
    await seedIssue(db, 'pa', 'credit-a', 'skipped', 'ai_credit_exhausted');
    await seedIssue(db, 'pb', 'credit-b', 'skipped', 'ai_credit_exhausted');
    await seedIssue(db, 'pb', 'cap-b', 'skipped', 'ai_daily_cap');
    await seedIssue(db, 'pa', 'disabled-a', 'skipped', 'ai_disabled');
    const queue = queueStub();
    expect(await requeueRolledOverSkippedIssues(envFor(db, queue), new Date('2026-10-12T03:00:00.000Z'))).toBe(2);
    expect(sentIds(queue)).toEqual(['sub-cap-b', 'sub-credit-a']);
    expect(await issueState(db, 'credit-a')).toEqual({ distill_state: 'pending', distill_error: null });
    expect(await issueState(db, 'credit-b')).toEqual({ distill_state: 'skipped', distill_error: 'ai_credit_exhausted' });
    expect(await issueState(db, 'disabled-a')).toEqual({ distill_state: 'skipped', distill_error: 'ai_disabled' });
  });

  it('keeps credit skips of an owner whose remaining credit cannot cover one analysis until the first of the month', async () => {
    const db = await createTestD1();
    const { ownerA } = await twoOwners(db);
    await useIncludedCredit(db, ownerA, FREE_INCLUDED_MICROS - 1000);
    await seedIssue(db, 'pa', 'credit-a', 'skipped', 'ai_credit_exhausted');
    const queue = queueStub();
    const env = envFor(db, queue);
    expect(minimumAnalysisCeilingMicros(env)).toBeGreaterThan(1000);
    expect(await requeueRolledOverSkippedIssues(env, new Date('2026-10-12T03:00:00.000Z'))).toBe(0);
    expect(queue.send).not.toHaveBeenCalled();
    expect(await issueState(db, 'credit-a')).toEqual({ distill_state: 'skipped', distill_error: 'ai_credit_exhausted' });
  });

  it('picks up a project whose lease was busy when its owner was credited on the next daily run', async () => {
    const db = await createTestD1();
    const { ownerA } = await twoOwners(db);
    await seedIssue(db, 'pa', 'credit-a', 'skipped', 'ai_credit_exhausted');
    const lease = await acquireProjectIssueLease(db, 'pa');
    const queue = queueStub();
    expect(await requeueSkippedIssues(envFor(db, queue), ownerA)).toBe(0);
    await releaseProjectIssueLease(db, lease!);
    expect(await requeueRolledOverSkippedIssues(envFor(db, queue), new Date('2026-10-12T03:00:00.000Z'))).toBe(1);
    expect(sentIds(queue)).toEqual(['sub-credit-a']);
  });

  it('shares the same cap and round-robin between owners for the funded credit retry', async () => {
    const db = await createTestD1();
    await twoOwners(db);
    const crowd = Array.from({ length: 205 }, (_, index) =>
      db
        .prepare("INSERT INTO issue_groups (id, project_id, representative_submission_id, distill_state, distill_error, status, created_at, last_seen_at) VALUES (?, 'pa', NULL, 'skipped', 'ai_credit_exhausted', 'new', '2026-10-01T00:00:00.000Z', ?)")
        .bind(`crowd-${index}`, `2026-10-02T00:00:${String(index % 60).padStart(2, '0')}.000Z`)
    );
    await db.batch(crowd);
    await seedIssue(db, 'pb', 'late-owner', 'skipped', 'ai_credit_exhausted');
    const queue = queueStub();
    expect(await requeueRolledOverSkippedIssues(envFor(db, queue), new Date('2026-10-12T03:00:00.000Z'))).toBe(1);
    expect(sentIds(queue)).toEqual(['sub-late-owner']);
  });

  it('spreads a full batch across owners instead of letting the first project use every slot', async () => {
    const db = await createTestD1();
    await twoOwners(db);
    const crowd = Array.from({ length: 205 }, (_, index) =>
      db
        .prepare("INSERT INTO issue_groups (id, project_id, representative_submission_id, distill_state, distill_error, status, created_at, last_seen_at) VALUES (?, 'pa', NULL, 'skipped', 'ai_daily_cap', 'new', '2026-10-01T00:00:00.000Z', ?)")
        .bind(`crowd-${index}`, `2026-10-02T00:00:${String(index % 60).padStart(2, '0')}.000Z`)
    );
    await db.batch(crowd);
    await seedIssue(db, 'pb', 'late-owner', 'skipped', 'ai_daily_cap');
    const queue = queueStub();
    expect(await requeueRolledOverSkippedIssues(envFor(db, queue), new Date('2026-10-12T03:00:00.000Z'))).toBe(1);
    expect(sentIds(queue)).toEqual(['sub-late-owner']);
    expect(await issueState(db, 'late-owner')).toEqual({ distill_state: 'pending', distill_error: null });
  });
});

describe('ai_report_cap skips', () => {
  async function seedCrowd(db: D1Database, ownerIndex: number, count: number, error: string): Promise<void> {
    const projectId = `cap-p${ownerIndex}`;
    const statements = Array.from({ length: count }, (_, index) => [
      db.prepare("INSERT INTO issue_groups (id, project_id, representative_submission_id, distill_state, distill_error, status, created_at, last_seen_at) VALUES (?, ?, ?, 'skipped', ?, 'new', '2026-09-01T00:00:00.000Z', ?)")
        .bind(`cap-${ownerIndex}-${index}`, projectId, `sub-cap-${ownerIndex}-${index}`, error, `2026-09-02T00:${String(index % 60).padStart(2, '0')}:00.000Z`),
      db.prepare("INSERT INTO submissions (id, project, client_key, raw, context, distill_state, distill_error, issue_id, created_at) VALUES (?, ?, 'client', 'raw', ?, 'skipped', ?, ?, '2026-09-01T00:00:00.000Z')")
        .bind(`sub-cap-${ownerIndex}-${index}`, projectId, CONTEXT, error, `cap-${ownerIndex}-${index}`)
    ]).flat();
    await db.batch(statements);
  }

  it('requeues 450 skipped reports across three owners within three daily runs, starting on the 1st', async () => {
    const db = await createTestD1();
    for (let owner = 0; owner < 3; owner += 1) {
      const ownerId = await seedUser(db, `cap${owner}@x.test`, 'password123', `Cap ${owner}`);
      await seedProject(db, ownerId, `cap-p${owner}`);
      await seedCrowd(db, owner, 150, 'ai_report_cap');
    }
    const queue = queueStub();
    const counts: number[] = [];
    for (const day of ['01', '02', '03']) counts.push(await requeueRolledOverSkippedIssues(envFor(db, queue), new Date(`2026-10-${day}T03:00:00.000Z`)));
    expect(counts).toEqual([200, 200, 50]);
    expect(new Set(sentIds(queue)).size).toBe(450);
    const left = await db.prepare("SELECT COUNT(*) AS n FROM issue_groups WHERE distill_state = 'skipped'").first<{ n: number }>();
    expect(left?.n).toBe(0);
  });

  it('spreads the first batch across the owners', async () => {
    const db = await createTestD1();
    for (let owner = 0; owner < 3; owner += 1) {
      const ownerId = await seedUser(db, `fair${owner}@x.test`, 'password123', `Fair ${owner}`);
      await seedProject(db, ownerId, `cap-p${owner}`);
      await seedCrowd(db, owner, 150, 'ai_report_cap');
    }
    const queue = queueStub();
    await requeueRolledOverSkippedIssues(envFor(db, queue), new Date('2026-10-01T03:00:00.000Z'));
    const perOwner = [0, 1, 2].map((owner) => sentIds(queue).filter((id) => id.startsWith(`sub-cap-${owner}-`)).length);
    expect(Math.min(...perOwner)).toBeGreaterThanOrEqual(66);
  });

  it('leaves the skips of an owner who is still at the report cap alone after the 1st', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'atcap@x.test', 'password123', 'At cap');
    await seedProject(db, ownerId, 'cap-p0');
    await seedCrowd(db, 0, 3, 'ai_report_cap');
    await db.prepare("INSERT INTO usage_events (id, owner_id, resource, period, units, idempotency_key, meta_json, created_at) VALUES (?, ?, 'ai_reports', ?, '100', 'seed:cap', '{}', ?)")
      .bind(crypto.randomUUID(), ownerId, currentPeriod(), new Date().toISOString()).run();
    const queue = queueStub();
    expect(await requeueRolledOverSkippedIssues(envFor(db, queue), new Date('2026-10-12T03:00:00.000Z'))).toBe(0);
    expect(await requeueRolledOverSkippedIssues(envFor(db, queue), new Date('2026-10-01T03:00:00.000Z'))).toBe(3);
  });
});

describe('ownerHasAiFunds', () => {
  it('is true only when the funding left covers the required amount', async () => {
    const db = await createTestD1();
    const { ownerA } = await twoOwners(db);
    const left = 5000;
    await useIncludedCredit(db, ownerA, FREE_INCLUDED_MICROS - left);
    const env = envFor(db, queueStub());
    expect(await ownerHasAiFunds(env, ownerA, left)).toBe(true);
    expect(await ownerHasAiFunds(env, ownerA, left + 1)).toBe(false);
  });
});

describe('operator grants and extensions', () => {
  async function fixture(): Promise<{ app: ReturnType<typeof createApp>; db: D1Database; env: Env; queue: QueueStub; cookie: string; testerId: string }> {
    const db = await createTestD1();
    const operatorId = await seedUser(db, 'operator@x.test', 'password123', 'Operator');
    const testerId = await seedUser(db, 'tester@x.test', 'password123', 'Tester');
    await seedProject(db, testerId, 'pt');
    await db.prepare("INSERT INTO account_access(owner_id,kind,starts_at,expires_at,created_by,updated_at) VALUES (?,'beta',?,?,'operator-1',?)").bind(testerId, '2026-10-01T00:00:00.000Z', '2099-12-31T23:59:59.999Z', '2026-10-01T00:00:00.000Z').run();
    await seedIssue(db, 'pt', 'stalled', 'skipped', 'ai_credit_exhausted');
    const queue = queueStub();
    const env = envFor(db, queue, { AUTH_SECRET: 'requeue-test-secret-0123456789abcdefghij', APP_BASE_URL: 'http://localhost:8787', OPERATOR_USER_IDS: operatorId, OPERATOR_TOTP_SECRET: TEST_OPERATOR_TOTP_SECRET });
    const app = createApp();
    const signIn = await app.request('/api/auth/sign-in/email', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'operator@x.test', password: 'password123' }) }, env);
    expect(signIn.status).toBe(200);
    const cookie = signIn.headers.get('set-cookie')!.split(';')[0];
    expect((await stepUpThroughRoute(app, env, cookie)).status).toBe(200);
    return { app, db, env, queue, cookie, testerId };
  }

  function post(fx: Awaited<ReturnType<typeof fixture>>, path: string, body: unknown): Promise<Response> {
    return Promise.resolve(fx.app.request(`/api${path}`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: fx.cookie }, body: JSON.stringify(body) }, fx.env));
  }

  it('re-enqueues the tester\'s stalled analyses after a sponsored grant', async () => {
    const fx = await fixture();
    const res = await post(fx, `/operator/beta/accounts/${fx.testerId}/grants`, { amountMicros: 5_000_000, reason: 'More credit', idempotencyKey: 'grant-route-1' });
    expect(res.status).toBe(200);
    expect(sentIds(fx.queue)).toEqual(['sub-stalled']);
    expect(await issueState(fx.db, 'stalled')).toEqual({ distill_state: 'pending', distill_error: null });
  });

  it('re-enqueues a new tester\'s stalled analyses when their invitation is claimed', async () => {
    const fx = await fixture();
    const newcomer = await seedUser(fx.db, 'newcomer@x.test', 'password123', 'Newcomer');
    await seedProject(fx.db, newcomer, 'pn');
    await seedIssue(fx.db, 'pn', 'newcomer-stalled', 'skipped', 'ai_credit_exhausted');
    const { token } = await createBetaInvitation(fx.db, 'operator-1', 'newcomer@x.test');
    const signIn = await fx.app.request('/api/auth/sign-in/email', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'newcomer@x.test', password: 'password123' }) }, fx.env);
    const cookie = signIn.headers.get('set-cookie')!.split(';')[0];
    const res = await fx.app.request('/api/beta/claim', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ token }) }, fx.env);
    expect(res.status).toBe(200);
    expect(sentIds(fx.queue)).toEqual(['sub-newcomer-stalled']);
    expect(await issueState(fx.db, 'newcomer-stalled')).toEqual({ distill_state: 'pending', distill_error: null });
    expect(await issueState(fx.db, 'stalled')).toEqual({ distill_state: 'skipped', distill_error: 'ai_credit_exhausted' });
  });

  it('re-enqueues after an extension too, and a queue failure does not fail the grant', async () => {
    const fx = await fixture();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fx.queue.send.mockRejectedValue(new Error('queue down'));
    const res = await post(fx, `/operator/beta/accounts/${fx.testerId}/extend`, { days: 30, reason: 'More time', idempotencyKey: 'extend-route-1' });
    expect(res.status).toBe(200);
    expect(fx.queue.send).toHaveBeenCalledTimes(1);
    expect(await issueState(fx.db, 'stalled')).toEqual({ distill_state: 'skipped', distill_error: 'ai_credit_exhausted' });
  });
});

describe('customer top-ups', () => {
  const WEBHOOK_SECRET = 'whsec_requeue_test_secret';

  async function sign(body: string): Promise<string> {
    const timestamp = Math.floor(Date.now() / 1000);
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(WEBHOOK_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${timestamp}.${body}`));
    return `t=${timestamp},v1=${[...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')}`;
  }

  async function stalledOwner(email: string): Promise<{ db: D1Database; ownerId: string }> {
    const db = await createTestD1();
    const ownerId = await seedUser(db, email, 'password123', 'Buyer');
    await seedProject(db, ownerId, 'pa');
    await seedIssue(db, 'pa', 'stalled', 'skipped', 'ai_credit_exhausted');
    return { db, ownerId };
  }

  async function postTopup(env: Env, ownerId: string, sessionId: string): Promise<Response> {
    const event = loadStripeFixture('topupCompletedRo');
    event.id = `evt_${sessionId}`;
    event.data.object.id = sessionId;
    event.data.object.payment_intent = `pi_${sessionId}`;
    event.data.object.metadata.userId = ownerId;
    event.data.object.client_reference_id = ownerId;
    const body = JSON.stringify(event);
    return createApp().request('/api/billing/webhook', { method: 'POST', headers: { 'content-type': 'application/json', 'stripe-signature': await sign(body) }, body }, env);
  }

  function stripeEnv(db: D1Database, queue: QueueStub): Env {
    return envFor(db, queue, { ...SANDBOX_BILLING_ENV, STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET });
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('re-enqueues the buyer\'s stalled analyses right after a checkout top-up is credited', async () => {
    const { db, ownerId } = await stalledOwner('topup@x.test');
    const queue = queueStub();
    expect((await postTopup(stripeEnv(db, queue), ownerId, 'cs_requeue_1')).status).toBe(200);
    expect(sentIds(queue)).toEqual(['sub-stalled']);
    expect(await issueState(db, 'stalled')).toEqual({ distill_state: 'pending', distill_error: null });
  });

  it('does not re-enqueue again when Stripe repeats a top-up that was already credited', async () => {
    const { db, ownerId } = await stalledOwner('repeat@x.test');
    const queue = queueStub();
    const env = stripeEnv(db, queue);
    expect((await postTopup(env, ownerId, 'cs_requeue_2')).status).toBe(200);
    await seedIssue(db, 'pa', 'later', 'skipped', 'ai_credit_exhausted');
    queue.send.mockClear();
    expect((await postTopup(env, ownerId, 'cs_requeue_2')).status).toBe(200);
    expect(queue.send).not.toHaveBeenCalled();
    expect(await issueState(db, 'later')).toEqual({ distill_state: 'skipped', distill_error: 'ai_credit_exhausted' });
  });

  it('still credits the top-up and answers 200 when the queue refuses the message', async () => {
    const { db, ownerId } = await stalledOwner('queue-down@x.test');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const queue = { send: vi.fn(async () => { throw new Error('queue down'); }) };
    expect((await postTopup(stripeEnv(db, queue), ownerId, 'cs_requeue_3')).status).toBe(200);
    expect(await db.prepare('SELECT balance_micros FROM billing_state WHERE user_id = ?').bind(ownerId).first<number>('balance_micros')).toBe(10_000_000);
    expect(await issueState(db, 'stalled')).toEqual({ distill_state: 'skipped', distill_error: 'ai_credit_exhausted' });
  });
});
