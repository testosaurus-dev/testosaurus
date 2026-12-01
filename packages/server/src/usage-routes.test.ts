import { describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import type { D1Database } from '@cloudflare/workers-types';
import { createApp } from './index';
import type { AppContext } from './index';
import { SANDBOX_BILLING_ENV, createTestD1, seedUser } from './test-members';
import { addTopupCredit, applyPlanSync } from './db/billing';
import { getResourceSettings, setResourceSettings } from './db/metering';
import { insertUpload } from './db/storage';
import type { Env } from './types';

const SESSION_SECRET = 'usage-test-secret-0123456789abcdefghijklmnop';
const BASE = 'http://localhost:8787';

const MB = 1024 * 1024;

interface UsageResourceRow {
  id: string;
  kind: string;
  usage: number;
  usageLabel: string;
  currentBytes?: number;
  currentUnits?: number;
  included: number;
  remaining: number | null;
  overageUnits: number;
  rateMicros: number | null;
  estimatedOverageMicros: number;
  chargedMicros: number;
  period: string;
  overageAllowed: boolean;
  overageBlocked: boolean;
  policy: string;
  alertThresholdPct: number;
  alertable: boolean;
  behavior: string;
  dailyCap?: { usedMicros: number; capMicros: number; resetsAt: string };
}

interface UsageDoc {
  period: string;
  plan: string;
  allowance: number;
  submissions: number;
  overageSubmissions: number;
  storage: { usedBytes: number; quotaBytes: number; objectCount: number };
  balanceMicros: number;
  promotionalMicros: number;
  promotionalExpiresAt: string | null;
  sponsoredMicros: number;
  balanceAlerts: boolean;
  resources: UsageResourceRow[];
  modelBreakdown: Array<{ model: string; events: number; promptTokens: number; completionTokens: number; micros: number }>;
  projects: Array<{ name: string; submissions: number }>;
  history: Array<{
    period: string;
    submissions: number;
    overageSubmissions: number;
    chargedMicros: number;
    charges: { submissions: number; storage: number; seats: number; ai: number; coding: number };
    closedAt: string;
  }>;
}

function sessionEnv(db: D1Database, overrides: Record<string, unknown> = {}): Env {
  return {
    DB: db,
    AUTH_SECRET: SESSION_SECRET,
    APP_BASE_URL: BASE,
    ...SANDBOX_BILLING_ENV,
    ...overrides
  } as unknown as Env;
}

async function signInUser(db: D1Database, email = 'usage@x.test'): Promise<{ app: Hono<AppContext>; cookie: string; uid: string }> {
  const uid = await seedUser(db, email, 'password123', 'Usage');
  const app = createApp();
  const signIn = await app.request('/api/auth/sign-in/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'password123' })
  }, sessionEnv(db));
  expect(signIn.status).toBe(200);
  const cookie = signIn.headers.get('set-cookie')!.split(';')[0];
  return { app, cookie, uid };
}

async function seedProject(db: D1Database, projectId: string, ownerId: string, name: string): Promise<void> {
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)')
    .bind(projectId, ownerId, name, new Date().toISOString())
    .run();
}

async function seedSubmission(db: D1Database, projectId: string, clientKey: string, createdAt: string): Promise<void> {
  await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, distill_state, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), projectId, clientKey, 'raw at ' + createdAt, '{}', 'pending', createdAt)
    .run();
}

function currentPeriod(): string {
  return new Date().toISOString().slice(0, 7);
}

async function seedUsageRow(
  db: D1Database,
  userId: string,
  period: string,
  submissions: number,
  extra: { overage?: number; storageBytes?: number; charged?: number; closedAt?: string | null } = {}
): Promise<void> {
  await db.prepare('INSERT INTO usage_periods (user_id, period, submissions, overage_submissions, storage_overage_bytes, charged_micros, closed_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(userId, period, submissions, extra.overage ?? 0, extra.storageBytes ?? 0, extra.charged ?? 0, extra.closedAt ?? null)
    .run();
}

async function seedBalance(db: D1Database, userId: string, micros: number): Promise<void> {
  await db.prepare('INSERT INTO billing_state (user_id, balance_micros, status, updated_at) VALUES (?, ?, ?, ?)')
    .bind(userId, micros, 'active', new Date().toISOString())
    .run();
}

async function seedClosedRollup(db: D1Database, ownerId: string, period: string, resource: string, chargedMicros: number, closedAt: string | null): Promise<void> {
  await db.prepare('INSERT INTO resource_usage (owner_id, period, resource, units, charged_micros, closed_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(ownerId, period, resource, '0', chargedMicros, closedAt)
    .run();
}

async function seedResourceDraw(db: D1Database, ownerId: string, period: string, drawnMicros: number): Promise<void> {
  await db.prepare("INSERT INTO accounting_credit_journal (id, owner_id, kind, reference, available_delta_micros, evidence_json, created_at) VALUES (?, ?, 'consumption', ?, ?, '{}', ?)")
    .bind(crypto.randomUUID(), ownerId, `resource:${period}`, -drawnMicros, `${currentPeriod()}-01T03:00:00.000Z`)
    .run();
}

async function seedCodingConsumption(db: D1Database, ownerId: string, spentMicros: number, createdAt: string): Promise<void> {
  const runId = crypto.randomUUID();
  await db.prepare("INSERT INTO accounting_credit_journal (id, owner_id, kind, reference, available_delta_micros, reserved_delta_micros, evidence_json, created_at) VALUES (?, ?, 'reservation', ?, ?, ?, '{}', ?)")
    .bind(crypto.randomUUID(), ownerId, `coding:${runId}`, -spentMicros - 80_000, spentMicros + 80_000, createdAt)
    .run();
  await db.prepare("INSERT INTO accounting_credit_journal (id, owner_id, kind, reference, available_delta_micros, reserved_delta_micros, evidence_json, created_at) VALUES (?, ?, 'consumption', ?, 0, ?, '{}', ?)")
    .bind(crypto.randomUUID(), ownerId, `coding:${runId}`, -spentMicros, createdAt)
    .run();
  await db.prepare("INSERT INTO accounting_credit_journal (id, owner_id, kind, reference, available_delta_micros, reserved_delta_micros, evidence_json, created_at) VALUES (?, ?, 'release', ?, 80000, -80000, '{}', ?)")
    .bind(crypto.randomUUID(), ownerId, `coding:${runId}`, createdAt)
    .run();
  await db.prepare("INSERT INTO accounting_credit_journal (id, owner_id, kind, reference, available_delta_micros, reserved_delta_micros, evidence_json, created_at) VALUES (?, ?, 'consumption', ?, -350000, 0, '{}', ?)")
    .bind(crypto.randomUUID(), ownerId, `ai:${crypto.randomUUID()}`, createdAt)
    .run();
}

async function getUsage(app: Hono<AppContext>, cookie: string, env: Env): Promise<{ status: number; body: UsageDoc | { error: string } }> {
  const res = await app.request('/api/usage', { headers: { cookie } }, env);
  return { status: res.status, body: (await res.json()) as UsageDoc | { error: string } };
}

function findResource(doc: UsageDoc, id: string): UsageResourceRow {
  const row = doc.resources.find((resource) => resource.id === id);
  if (!row) throw new Error(`missing resource row: ${id}`);
  return row;
}

function previousPeriod(offset = 1): string {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - offset, 1)).toISOString().slice(0, 7);
}

async function inviteAndAcceptMember(
  db: D1Database,
  owner: { app: Hono<AppContext>; cookie: string },
  email: string
): Promise<{ app: Hono<AppContext>; cookie: string; uid: string }> {
  const invite = await owner.app.request('/api/members', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: owner.cookie },
    body: JSON.stringify({ email })
  }, sessionEnv(db));
  expect(invite.status).toBe(201);
  const member = await signInUser(db, email);
  const accept = await member.app.request('/api/members/accept', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: member.cookie },
    body: JSON.stringify({ inviteToken: (await invite.json() as { inviteToken: string }).inviteToken })
  }, sessionEnv(db));
  expect(accept.status).toBe(200);
  return member;
}

describe('GET /api/usage', () => {
  it('answers 401 without a session', async () => {
    const db = await createTestD1();
    const res = await createApp().request('/api/usage', {}, sessionEnv(db));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'unauthorized' });
  });

  it('returns a zeroed but meaningful document for a fresh account', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'fresh@x.test');
    await seedProject(db, 'proj-fresh', uid, 'Fresh App');
    const { status, body } = await getUsage(app, cookie, sessionEnv(db));
    expect(status).toBe(200);
    const doc = body as UsageDoc;
    expect(doc.period).toBe(currentPeriod());
    expect(doc).toMatchObject({
      plan: 'free',
      allowance: 100,
      submissions: 0,
      overageSubmissions: 0,
      balanceMicros: 0,
      promotionalMicros: 0,
      promotionalExpiresAt: null,
      sponsoredMicros: 0,
      balanceAlerts: true,
      projects: [],
      history: []
    });
    expect(doc.storage).toEqual({ usedBytes: 0, quotaBytes: 1024 * MB, objectCount: 0 });
  });

  it('serves an ai resource row and per-model breakdown built from usage event meta', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'ai-usage@x.test');
    for (let i = 0; i < 2; i += 1) {
      await db.prepare(
        'INSERT INTO usage_events (id, owner_id, resource, period, units, idempotency_key, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
        .bind(crypto.randomUUID(), uid, 'ai', currentPeriod(), '315', `evt-${crypto.randomUUID()}`, JSON.stringify({ model: 'openai/gpt-4o-mini', promptTokens: 1500, completionTokens: 300, submissionId: `s${i}` }), new Date().toISOString())
        .run();
    }
    await db.prepare(
      'INSERT INTO usage_events (id, owner_id, resource, period, units, idempotency_key, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )
      .bind(crypto.randomUUID(), uid, 'ai', currentPeriod(), '500', `evt-${crypto.randomUUID()}`, JSON.stringify({ model: 'google/gemini-2.5-flash', promptTokens: 100, completionTokens: 250 }), new Date().toISOString())
      .run();
    const doc = (await getUsage(app, cookie, sessionEnv(db))).body as UsageDoc;
    expect(findResource(doc, 'ai')).toMatchObject({
      usage: 1130,
      usageLabel: '€0.00113',
      included: 1_000_000,
      remaining: 998_870
    });
    expect(doc.modelBreakdown).toEqual([
      { model: 'openai/gpt-4o-mini', events: 2, promptTokens: 3000, completionTokens: 600, micros: 630 },
      { model: 'google/gemini-2.5-flash', events: 1, promptTokens: 100, completionTokens: 250, micros: 500 }
    ]);
  });

  it('reports only the signed-in owner submissions and storage', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'owner@x.test');
    const other = await seedUser(db, 'other@x.test', 'password123', 'Other');
    const now = new Date().toISOString();
    await seedProject(db, 'proj-own', uid, 'Own App');
    await seedProject(db, 'proj-other', other, 'Other App');
    await seedSubmission(db, 'proj-own', 'tok-own', now);
    await seedSubmission(db, 'proj-own', 'tok-own', now);
    await seedSubmission(db, 'proj-other', 'tok-other', now);
    await insertUpload(db, 'shots/proj-own/a.png', 'proj-own', 'screenshot', 1024);
    await insertUpload(db, 'shots/proj-other/b.png', 'proj-other', 'screenshot', 999999);
    const { status, body } = await getUsage(app, cookie, sessionEnv(db));
    expect(status).toBe(200);
    const doc = body as UsageDoc;
    expect(doc.submissions).toBe(0);
    expect(doc.projects).toEqual([{ name: 'Own App', submissions: 2 }]);
    expect(doc.storage.usedBytes).toBe(1024);
    expect(doc.storage.objectCount).toBe(1);
  });

  it('surfaces the period meter, plan allowance, balance, and env-tuned quota', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'meter@x.test');
    const period = currentPeriod();
    await seedBalance(db, uid, 12_500_000);
    await applyPlanSync(db, uid, 'pro', 'sub_1');
    await seedUsageRow(db, uid, period, 120, { overage: 20, storageBytes: 7 });
    await seedProject(db, 'proj-a', uid, 'Alpha');
    await seedProject(db, 'proj-b', uid, 'Beta');
    const now = new Date().toISOString();
    for (let i = 0; i < 3; i += 1) await seedSubmission(db, 'proj-a', 'tok-a', now);
    await seedSubmission(db, 'proj-b', 'tok-b', now);
    const env = sessionEnv(db, { PLAN_SUBMISSION_LIMIT_PRO: '10000', RESOURCE_INCLUDED_STORAGE_PRO: String(200 / 1024) });
    const { status, body } = await getUsage(app, cookie, env);
    expect(status).toBe(200);
    const doc = body as UsageDoc;
    expect(doc).toMatchObject({
      plan: 'pro',
      allowance: 10_000,
      period,
      submissions: 120,
      overageSubmissions: 20,
      balanceMicros: 12_500_000
    });
    expect(doc.storage).toEqual({ usedBytes: 0, quotaBytes: 200 * MB, objectCount: 0 });
    expect(doc.projects).toEqual([
      { name: 'Alpha', submissions: 3 },
      { name: 'Beta', submissions: 1 }
    ]);
  });

  it('caps history at the 6 most recent closed periods in descending order and excludes open and foreign rows', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'history@x.test');
    const other = await seedUser(db, 'history-other@x.test', 'password123', 'History');
    const open = currentPeriod();
    for (let i = 1; i <= 8; i += 1) {
      const period = previousPeriod(i);
      await seedUsageRow(db, uid, period, 10 + i, { overage: i, storageBytes: i * 100, charged: i * 1000, closedAt: `${period}-28T03:00:00.000Z` });
      await seedUsageRow(db, other, period, 999, { closedAt: `${period}-28T03:00:00.000Z` });
    }
    await seedUsageRow(db, uid, open, 5);
    const { status, body } = await getUsage(app, cookie, sessionEnv(db));
    expect(status).toBe(200);
    const doc = body as UsageDoc;
    expect(doc.submissions).toBe(5);
    expect(doc.history).toHaveLength(6);
    expect(doc.history.map((h) => h.period)).toEqual([1, 2, 3, 4, 5, 6].map((i) => previousPeriod(i)));
    expect(doc.history[0]).toEqual({
      period: previousPeriod(1),
      submissions: 11,
      overageSubmissions: 1,
      chargedMicros: 1000,
      charges: { submissions: 1000, storage: 0, seats: 0, ai: 0, coding: 0 },
      closedAt: `${previousPeriod(1)}-28T03:00:00.000Z`
    });
  });

  it('includes storage, seat and AI settlements and coding draws in each closed period charge', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'history-charges@x.test');
    const charged = previousPeriod(1);
    const resourceOnly = previousPeriod(2);
    await seedUsageRow(db, uid, charged, 40, { overage: 0, charged: 1000, closedAt: `${charged}-28T03:00:00.000Z` });
    await seedClosedRollup(db, uid, charged, 'storage', 200_000, `${charged}-28T03:00:00.000Z`);
    await seedClosedRollup(db, uid, charged, 'seats', 5_000_000, `${charged}-28T03:00:00.000Z`);
    await seedResourceDraw(db, uid, charged, 5_200_000);
    await seedClosedRollup(db, uid, charged, 'ai', 350_000, `${charged}-28T03:00:00.000Z`);
    await seedCodingConsumption(db, uid, 420_000, `${charged}-15T10:00:00.000Z`);
    await seedClosedRollup(db, uid, resourceOnly, 'storage', 60_000, `${resourceOnly}-28T03:00:00.000Z`);
    await seedResourceDraw(db, uid, resourceOnly, 60_000);
    await seedClosedRollup(db, uid, currentPeriod(), 'storage', 999_999, null);
    const doc = (await getUsage(app, cookie, sessionEnv(db))).body as UsageDoc;
    expect(doc.history).toEqual([
      {
        period: charged,
        submissions: 40,
        overageSubmissions: 0,
        chargedMicros: 1000 + 200_000 + 5_000_000 + 350_000 + 420_000,
        charges: { submissions: 1000, storage: 200_000, seats: 5_000_000, ai: 350_000, coding: 420_000 },
        closedAt: `${charged}-28T03:00:00.000Z`
      },
      {
        period: resourceOnly,
        submissions: 0,
        overageSubmissions: 0,
        chargedMicros: 60_000,
        charges: { submissions: 0, storage: 60_000, seats: 0, ai: 0, coding: 0 },
        closedAt: `${resourceOnly}-28T03:00:00.000Z`
      }
    ]);
  });

  it('reports what the storage and seat settlement actually drew, not the computed charge', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'history-drawn@x.test');
    const unpaid = previousPeriod(1);
    const partial = previousPeriod(2);
    await seedClosedRollup(db, uid, unpaid, 'storage', 1_000_000, `${unpaid}-28T03:00:00.000Z`);
    await seedClosedRollup(db, uid, partial, 'storage', 1_000_000, `${partial}-28T03:00:00.000Z`);
    await seedClosedRollup(db, uid, partial, 'seats', 3_000_000, `${partial}-28T03:00:00.000Z`);
    await seedResourceDraw(db, uid, partial, 2_000_000);
    const doc = (await getUsage(app, cookie, sessionEnv(db))).body as UsageDoc;
    expect(doc.history.map((h) => ({ period: h.period, chargedMicros: h.chargedMicros, charges: h.charges }))).toEqual([
      { period: unpaid, chargedMicros: 0, charges: { submissions: 0, storage: 0, seats: 0, ai: 0, coding: 0 } },
      { period: partial, chargedMicros: 2_000_000, charges: { submissions: 0, storage: 500_000, seats: 1_500_000, ai: 0, coding: 0 } }
    ]);
  });

  it('shows split funding sources and the daily AI cap to the owner', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'funding-split@x.test');
    await seedBalance(db, uid, 4_000_000);
    const doc = (await getUsage(app, cookie, sessionEnv(db))).body as UsageDoc;
    expect(doc).toMatchObject({ balanceMicros: 4_000_000, promotionalMicros: 0, sponsoredMicros: 0 });
    expect(findResource(doc, 'ai').dailyCap).toMatchObject({ usedMicros: 0, capMicros: 2_000_000 });
  });
});

describe('GET /api/usage resources report', () => {
  it('adds the generic resources report beside the legacy fields', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'resources@x.test');
    await applyPlanSync(db, uid, 'pro', 'sub_resources');
    await setResourceSettings(db, uid, 'submissions', { overageAllowed: true });
    await seedUsageRow(db, uid, currentPeriod(), 10_050, { overage: 50, charged: 50_000 });
    await seedProject(db, 'proj-res', uid, 'Res App');
    await insertUpload(db, 'shots/res/a.png', 'proj-res', 'screenshot', 4096);
    const { status, body } = await getUsage(app, cookie, sessionEnv(db));
    expect(status).toBe(200);
    const doc = body as UsageDoc;
    expect(doc.resources.map((row) => row.id)).toEqual(['submissions', 'storage', 'ai', 'seats', 'retention', 'branding.removal']);
    expect(findResource(doc, 'submissions')).toMatchObject({
      kind: 'metered',
      usage: doc.submissions,
      usageLabel: '10050 submissions',
      included: 10_000,
      remaining: 0,
      overageUnits: 50,
      rateMicros: 1_000,
      estimatedOverageMicros: 50_000,
      chargedMicros: 50_000,
      period: doc.period,
      overageAllowed: true,
      policy: 'overage',
      alertThresholdPct: 80,
      alertable: true
    });
    expect(findResource(doc, 'submissions').behavior).toContain('€0.001 / submission');
    expect(findResource(doc, 'storage').currentBytes).toBe(doc.storage.usedBytes);
    expect(findResource(doc, 'seats').currentUnits).toBe(1);
    expect(findResource(doc, 'seats').included).toBe(5);
    expect(findResource(doc, 'ai').included).toBe(3_000_000);
    expect(findResource(doc, 'branding.removal')).toMatchObject({ kind: 'entitlement', usage: 1, usageLabel: 'Enabled' });
    expect(doc.resources.some((row) => /^(integration\.|sso$|audit-log$|eu-residency$|custom-retention$)/.test(row.id))).toBe(false);
  });

  it('scopes the report by workspace so members see the owner plan and usage', async () => {
    const db = await createTestD1();
    const owner = await signInUser(db, 'scope-usage-owner@x.test');
    await applyPlanSync(db, owner.uid, 'pro', 'sub_scope_usage');
    await seedUsageRow(db, owner.uid, currentPeriod(), 250, { overage: 0 });
    const member = await inviteAndAcceptMember(db, owner, 'scope-usage-member@x.test');
    const outsider = await signInUser(db, 'scope-usage-outsider@x.test');

    const memberRes = await getUsage(member.app, member.cookie, sessionEnv(db));
    expect(memberRes.status).toBe(200);
    const memberDoc = memberRes.body as UsageDoc;
    expect(memberDoc.plan).toBe('pro');
    expect(memberDoc.submissions).toBe(250);
    expect(findResource(memberDoc, 'submissions').usage).toBe(250);
    expect(findResource(memberDoc, 'seats').included).toBe(5);
    expect('balanceMicros' in memberDoc).toBe(false);
    expect('promotionalMicros' in memberDoc).toBe(false);
    expect('sponsoredMicros' in memberDoc).toBe(false);
    expect('balanceAlerts' in memberDoc).toBe(false);
    expect('history' in memberDoc).toBe(false);

    const ownerRes = await getUsage(owner.app, owner.cookie, sessionEnv(db));
    expect(ownerRes.status).toBe(200);
    const ownerDoc = ownerRes.body as UsageDoc;
    expect('balanceMicros' in ownerDoc).toBe(true);
    expect(ownerDoc.balanceMicros).toBe(0);
    expect(ownerDoc.history).toEqual([]);

    const outsiderRes = await getUsage(outsider.app, outsider.cookie, sessionEnv(db));
    const outsiderDoc = outsiderRes.body as UsageDoc;
    expect(outsiderDoc.plan).toBe('free');
    expect(outsiderDoc.submissions).toBe(0);
    expect(findResource(outsiderDoc, 'submissions').usage).toBe(0);
    expect(findResource(outsiderDoc, 'seats').included).toBe(1);
  });
});

describe('PATCH /api/usage/settings/:resource', () => {
  it('updates workspace settings, persists them, and returns the updated row', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'settings@x.test');
    const patch = await app.request('/api/usage/settings/seats', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ overageAllowed: false, alertThresholdPct: 90 })
    }, sessionEnv(db));
    expect(patch.status).toBe(200);
    const row = (await patch.json()) as UsageResourceRow;
    expect(row).toMatchObject({ id: 'seats', overageAllowed: false, alertThresholdPct: 90 });
    expect(await getResourceSettings(db, uid, 'seats')).toEqual({ overageAllowed: false, alertThresholdPct: 90 });

    const partial = await app.request('/api/usage/settings/seats', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ alertThresholdPct: 50 })
    }, sessionEnv(db));
    expect(partial.status).toBe(200);
    const partialRow = (await partial.json()) as UsageResourceRow;
    expect(partialRow.overageAllowed).toBe(false);
    expect(partialRow.alertThresholdPct).toBe(50);

    const doc = (await getUsage(app, cookie, sessionEnv(db))).body as UsageDoc;
    expect(findResource(doc, 'seats')).toMatchObject({ overageAllowed: false, alertThresholdPct: 50, policy: 'stop' });
  });

  it('returns a paused row when turning on report overage with no credit, and an open one once credit covers it', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'settings-pause@x.test');
    await applyPlanSync(db, uid, 'pro', 'sub_settings_pause');
    await seedUsageRow(db, uid, currentPeriod(), 10_000);
    const turnOn = async (): Promise<UsageResourceRow> => {
      const res = await app.request('/api/usage/settings/submissions', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ overageAllowed: true })
      }, sessionEnv(db));
      expect(res.status).toBe(200);
      return (await res.json()) as UsageResourceRow;
    };
    expect(await turnOn()).toMatchObject({ id: 'submissions', overageAllowed: true, overageBlocked: true });
    await addTopupCredit(db, uid, 1_000, 'cs_settings_pause');
    expect(await turnOn()).toMatchObject({ overageAllowed: true, overageBlocked: false });
  });

  it('rejects members with 403 and owners with 422 for unknown resources and invalid payloads', async () => {
    const db = await createTestD1();
    const owner = await signInUser(db, 'settings-guard@x.test');
    await applyPlanSync(db, owner.uid, 'pro', 'sub_settings_guard');
    const member = await inviteAndAcceptMember(db, owner, 'settings-member@x.test');

    const memberPatch = await member.app.request('/api/usage/settings/seats', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: member.cookie },
      body: JSON.stringify({ overageAllowed: false })
    }, sessionEnv(db));
    expect(memberPatch.status).toBe(403);
    expect(await memberPatch.json()).toEqual({ error: 'owner role required' });

    const patch = async (resource: string, body: Record<string, unknown>): Promise<{ status: number; payload: { error?: string } }> => {
      const res = await owner.app.request(`/api/usage/settings/${resource}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', cookie: owner.cookie },
        body: JSON.stringify(body)
      }, sessionEnv(db));
      return { status: res.status, payload: (await res.json()) as { error?: string } };
    };

    expect(await patch('banana', { overageAllowed: false })).toMatchObject({ status: 422 });
    expect(await patch('retention', { alertThresholdPct: 50 })).toMatchObject({ status: 422 });
    for (const pct of [5, 9, 101, 12.5, -1, 'x']) {
      expect(await patch('storage', { alertThresholdPct: pct }).then((r) => r.status)).toBe(422);
    }
    expect(await patch('balance', { overageAllowed: true })).toMatchObject({ status: 422 });
    expect(await patch('balance', { alertThresholdPct: 5 })).toMatchObject({ status: 422 });
    expect(await patch('storage', { overageAllowed: 'yes' })).toMatchObject({ status: 422 });
    expect(await patch('storage', {})).toMatchObject({ status: 422 });
    expect(await getResourceSettings(db, owner.uid, 'storage')).toEqual({ overageAllowed: false, alertThresholdPct: 80 });
  });

  it('accepts threshold 0 as Off', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'settings-off@x.test');
    const res = await app.request('/api/usage/settings/storage', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ alertThresholdPct: 0 })
    }, sessionEnv(db));
    expect(res.status).toBe(200);
    expect(((await res.json()) as UsageResourceRow).alertThresholdPct).toBe(0);
    expect(await getResourceSettings(db, uid, 'storage')).toEqual({ overageAllowed: false, alertThresholdPct: 0 });
  });

  it('switches balance alerts off and on through the balance resource', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'settings-balance@x.test');
    const patchBalance = async (alertThresholdPct: number): Promise<{ status: number; body: unknown }> => {
      const res = await app.request('/api/usage/settings/balance', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ alertThresholdPct })
      }, sessionEnv(db));
      return { status: res.status, body: await res.json() };
    };

    expect(await patchBalance(0)).toEqual({ status: 200, body: { balanceAlerts: false } });
    expect(await getResourceSettings(db, uid, 'balance')).toEqual({ overageAllowed: false, alertThresholdPct: 0 });
    expect(((await getUsage(app, cookie, sessionEnv(db))).body as UsageDoc).balanceAlerts).toBe(false);

    expect(await patchBalance(80)).toEqual({ status: 200, body: { balanceAlerts: true } });
    expect(((await getUsage(app, cookie, sessionEnv(db))).body as UsageDoc).balanceAlerts).toBe(true);
  });
});
