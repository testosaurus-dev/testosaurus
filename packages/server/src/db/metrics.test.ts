import { describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createTestD1 } from '../test-env';
import { cohortWeekStarts, collectMetrics, computeMetrics, mondayStart } from './metrics';
import type { MetricsRaw } from './metrics';

const NOW = '2026-09-07T12:00:00.000Z';
const DAY = 86_400_000;

async function insertUser(db: D1Database, id: string, createdAt: string): Promise<void> {
  await db.prepare('INSERT INTO user (id, name, email, emailVerified, image, createdAt, updatedAt) VALUES (?, ?, ?, 0, NULL, ?, ?)')
    .bind(id, 'U', `${id}@x.test`, createdAt, createdAt)
    .run();
}

async function insertProject(db: D1Database, id: string, ownerId: string): Promise<void> {
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)')
    .bind(id, ownerId, `P ${id}`, NOW)
    .run();
}

async function insertSubmission(db: D1Database, id: string, projectId: string, createdAt: string): Promise<void> {
  await db.prepare("INSERT INTO submissions (id, project, client_key, raw, context, distill_state, created_at) VALUES (?, ?, 'c1', 'raw', '{}', 'pending', ?)")
    .bind(id, projectId, createdAt)
    .run();
}

async function insertSession(db: D1Database, id: string, userId: string, createdAt: string): Promise<void> {
  await db.prepare('INSERT INTO session (id, expiresAt, token, createdAt, updatedAt, userId) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, '2027-01-01T00:00:00.000Z', `tok-${id}`, createdAt, createdAt, userId)
    .run();
}

async function insertEvent(db: D1Database, id: string, userId: string, event: string, createdAt: string): Promise<void> {
  await db.prepare("INSERT INTO activation_events (id, user_id, project_id, event, meta_json, created_at) VALUES (?, ?, NULL, ?, '{}', ?)")
    .bind(id, userId, event, createdAt)
    .run();
}

async function insertBillingState(db: D1Database, userId: string, plan: string): Promise<void> {
  await db.prepare('INSERT INTO billing_state (user_id, plan, updated_at) VALUES (?, ?, ?)')
    .bind(userId, plan, NOW)
    .run();
}

async function seedScenario(db: D1Database): Promise<void> {
  await insertUser(db, 'u1', '2026-07-29T10:00:00.000Z');
  await insertUser(db, 'u2', '2026-08-18T10:00:00.000Z');
  await insertUser(db, 'u3', '2026-09-05T08:00:00.000Z');
  await insertUser(db, 'u4', '2026-07-24T10:00:00.000Z');
  await insertUser(db, 'u5', '2026-07-09T10:00:00.000Z');
  await insertProject(db, 'p1', 'u1');
  await insertProject(db, 'p2', 'u2');
  await insertProject(db, 'p3', 'u3');
  await insertSubmission(db, 's1a', 'p1', '2026-08-03T10:00:00.000Z');
  await insertSubmission(db, 's1b', 'p1', '2026-09-04T10:00:00.000Z');
  await insertSubmission(db, 's2', 'p2', '2026-08-30T10:00:00.000Z');
  await insertSubmission(db, 's3', 'p3', '2026-09-06T08:00:00.000Z');
  await insertSession(db, 'sess-u2', 'u2', '2026-09-06T09:00:00.000Z');
  await insertSession(db, 'sess-u4', 'u4', '2026-08-18T10:00:00.000Z');
  await insertEvent(db, 'ev-fs-u3', 'u3', 'first_submit', '2026-09-05T20:00:00.000Z');
  await insertEvent(db, 'ev-upg-u3', 'u3', 'upgrade', '2026-09-06T10:00:00.000Z');
  await insertBillingState(db, 'u1', 'pro');
  await insertBillingState(db, 'u2', 'free');
  await insertBillingState(db, 'u3', 'enterprise');
  await insertBillingState(db, 'u4', 'free');
  await insertBillingState(db, 'u5', 'free');
  await db.prepare('INSERT INTO billing_topups (id, user_id, micros, stripe_session_id, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind('top-old', 'u1', 5_000_000, 'cs_old', '2026-07-20T10:00:00.000Z')
    .run();
  await db.prepare('INSERT INTO billing_topups (id, user_id, micros, stripe_session_id, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind('top-new', 'u1', 2_500_000, 'cs_new', '2026-09-02T10:00:00.000Z')
    .run();
  await db.prepare("INSERT INTO billing_audit (id, user_id, action, payload_json, created_at) VALUES (?, ?, 'stripe.event', ?, ?)")
    .bind('audit-churn', 'u1', '{"type":"customer.subscription.deleted"}', '2026-09-03T10:00:00.000Z')
    .run();
  await db.prepare("INSERT INTO billing_audit (id, user_id, action, payload_json, created_at) VALUES (?, ?, 'stripe.event', ?, ?)")
    .bind('audit-churn-old', 'u1', '{"type":"customer.subscription.deleted"}', '2026-07-15T10:00:00.000Z')
    .run();
  await db.prepare("INSERT INTO billing_audit (id, user_id, action, payload_json, created_at) VALUES (?, ?, 'stripe.event', ?, ?)")
    .bind('audit-upd', 'u1', '{"type":"customer.subscription.updated"}', '2026-09-03T10:00:00.000Z')
    .run();
  await db.prepare("INSERT INTO billing_audit (id, user_id, action, payload_json, created_at) VALUES (?, ?, 'balance_drawn', ?, ?)")
    .bind('audit-draw', 'u1', '{}', '2026-09-03T10:00:00.000Z')
    .run();
}

function rawFixture(overrides: Partial<MetricsRaw> = {}): MetricsRaw {
  return {
    nowMs: Date.parse(NOW),
    users: [],
    firstSubmitEvents: [],
    firstSubmissions: [],
    submissionDays: [],
    sessionTimestamps: [],
    paidCount: 0,
    planMixRows: [],
    topups30d: { count: 0, micros: 0 },
    upgrades30d: 0,
    churn30d: 0,
    ...overrides
  };
}

describe('week helpers', () => {
  it('mondayStart snaps Sunday and mid-week days back to their Monday', () => {
    const monday = Date.parse('2026-09-07T00:00:00.000Z');
    expect(mondayStart(Date.parse('2026-09-06T22:00:00.000Z'))).toBe(Date.parse('2026-08-31T00:00:00.000Z'));
    expect(mondayStart(Date.parse('2026-09-09T15:30:00.000Z'))).toBe(monday);
    expect(mondayStart(monday)).toBe(monday);
  });

  it('cohortWeekStarts returns the last 8 Mondays ending with the current one', () => {
    const starts = cohortWeekStarts(Date.parse('2026-09-07T12:00:00.000Z')).map((ms) => new Date(ms).toISOString().slice(0, 10));
    expect(starts).toEqual([
      '2026-07-20',
      '2026-07-27',
      '2026-08-03',
      '2026-08-10',
      '2026-08-17',
      '2026-08-24',
      '2026-08-31',
      '2026-09-07'
    ]);
  });
});

describe('computeMetrics', () => {
  it('returns zeroed metrics for an empty database', () => {
    const doc = computeMetrics(rawFixture());
    expect(doc.funnel).toEqual({ signups30d: 0, signupsTotal: 0, integrated: 0, activated7d: 0, paid: 0 });
    expect(doc.ttv).toEqual({ medianMinutes: null, p90Minutes: null });
    expect(doc.activity).toEqual({ wau: 0, mau: 0 });
    expect(doc.cohorts).toHaveLength(8);
    for (const cohort of doc.cohorts) {
      expect(cohort.signups).toBe(0);
      expect(cohort.active).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    }
    expect(doc.revenue).toEqual({
      planMix: { free: 0, pro: 0, enterprise: 0 },
      topups30d: { count: 0, micros: 0 },
      upgrades30d: 0,
      churn30d: 0,
      churn30dApprox: true
    });
  });

  it('computes median and p90 over event-derived ttv minutes', () => {
    const base = Date.parse('2026-09-01T00:00:00.000Z');
    const users = ['a', 'b', 'c', 'd'].map((id) => ({ id, createdAt: new Date(base).toISOString() }));
    const firstSubmitEvents = ['a', 'b', 'c', 'd'].map((id, i) => ({
      user_id: id,
      ts: new Date(base + (i + 1) * 10 * 60_000).toISOString()
    }));
    const doc = computeMetrics(rawFixture({ nowMs: base + 30 * 60_000, users, firstSubmitEvents }));
    expect(doc.ttv).toEqual({ medianMinutes: 25, p90Minutes: 40 });
    expect(doc.funnel.signupsTotal).toBe(4);
    expect(doc.cohorts[7].signups).toBe(4);
  });

  it('clamps negative ttv when an event predates signup', () => {
    const base = Date.parse('2026-09-01T00:00:00.000Z');
    const doc = computeMetrics(rawFixture({
      nowMs: base + DAY,
      users: [{ id: 'a', createdAt: new Date(base + 60 * 60_000).toISOString() }],
      firstSubmitEvents: [{ user_id: 'a', ts: new Date(base).toISOString() }]
    }));
    expect(doc.ttv).toEqual({ medianMinutes: 0, p90Minutes: 0 });
  });
});

describe('collectMetrics', () => {
  it('returns zeroed funnel, null ttv, and 8 empty cohorts on an empty database', async () => {
    const db = await createTestD1();
    const doc = await collectMetrics(db, new Date(NOW));
    expect(doc.funnel.signupsTotal).toBe(0);
    expect(doc.ttv.medianMinutes).toBeNull();
    expect(doc.cohorts).toHaveLength(8);
    expect(doc.revenue.churn30dApprox).toBe(true);
  });

  it('computes funnel, ttv, activity, cohorts, and revenue from seeded rows', async () => {
    const db = await createTestD1();
    await seedScenario(db);
    const doc = await collectMetrics(db, new Date(NOW));

    expect(doc.generatedAt).toBe(NOW);
    expect(doc.funnel).toEqual({ signups30d: 2, signupsTotal: 5, integrated: 3, activated7d: 1, paid: 2 });
    expect(doc.ttv).toEqual({ medianMinutes: 7200, p90Minutes: 17280 });
    expect(doc.activity).toEqual({ wau: 3, mau: 4 });

    const byWeek = new Map(doc.cohorts.map((c) => [c.weekStart, c]));
    expect(byWeek.get('2026-07-20')?.signups).toBe(1);
    expect(byWeek.get('2026-07-20')?.active).toEqual([0, 0, 0, 0, 1, 0, 0, 0]);
    expect(byWeek.get('2026-07-27')?.signups).toBe(1);
    expect(byWeek.get('2026-07-27')?.active).toEqual([0, 1, 0, 0, 0, 1, 0, 0]);
    expect(byWeek.get('2026-08-17')?.signups).toBe(1);
    expect(byWeek.get('2026-08-17')?.active).toEqual([0, 1, 1, 0, 0, 0, 0, 0]);
    expect(byWeek.get('2026-08-31')?.signups).toBe(1);
    expect(byWeek.get('2026-08-31')?.active).toEqual([1, 0, 0, 0, 0, 0, 0, 0]);
    expect(byWeek.get('2026-08-03')?.signups).toBe(0);
    expect(byWeek.get('2026-08-10')?.signups).toBe(0);
    expect(byWeek.get('2026-08-24')?.signups).toBe(0);
    expect(byWeek.get('2026-09-07')?.signups).toBe(0);

    expect(doc.revenue).toEqual({
      planMix: { free: 3, pro: 1, enterprise: 1 },
      topups30d: { count: 1, micros: 2_500_000 },
      upgrades30d: 1,
      churn30d: 1,
      churn30dApprox: true
    });
  });
});
