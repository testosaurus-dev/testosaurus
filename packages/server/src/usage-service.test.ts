import { describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { buildUsageReport, getResourceUsage } from './usage-service';
import type { ResourceUsageRow, WorkspaceContext } from './usage-service';
import { SANDBOX_BILLING_ENV, createTestD1, seedUser } from './test-members';
import { RESOURCES } from './monetization';
import type { PlanId } from './monetization';
import { recordUsage, setResourceSettings } from './db/metering';
import { insertUpload } from './db/storage';
import { promotionalGrantStatement } from './db/promotional-grants';
import { resolveAccountAccess } from './account-access';
import { currentPeriod } from './db/usage';
const PERIOD = '2026-09';
const DAYS = 30;
const GB = 1024 * 1024 * 1024;

async function contextFor(db: D1Database, ownerId: string, plan: PlanId, env: Record<string, string | undefined> = {}): Promise<WorkspaceContext> {
  return { db, env: { ...SANDBOX_BILLING_ENV, ...env }, ownerId, plan };
}

async function seedUsagePeriod(
  db: D1Database,
  ownerId: string,
  period: string,
  submissions: number,
  overage: number,
  charged: number
): Promise<void> {
  await db.prepare(
    'INSERT INTO usage_periods (user_id, period, submissions, overage_submissions, storage_overage_bytes, charged_micros, closed_at) VALUES (?, ?, ?, ?, 0, ?, NULL)'
  )
    .bind(ownerId, period, submissions, overage, charged)
    .run();
}

async function seedRollup(db: D1Database, ownerId: string, resource: string, period: string, charged: number, units = '0'): Promise<void> {
  await db.prepare('INSERT INTO resource_usage (owner_id, period, resource, units, charged_micros) VALUES (?, ?, ?, ?, ?)')
    .bind(ownerId, period, resource, units, charged)
    .run();
}

async function seedSample(db: D1Database, ownerId: string, resource: string, day: string, units: number): Promise<void> {
  await db.prepare('INSERT OR REPLACE INTO resource_samples (owner_id, resource, day, units) VALUES (?, ?, ?, ?)')
    .bind(ownerId, resource, day, String(units))
    .run();
}

async function seedEvent(db: D1Database, ownerId: string, resource: string, period: string, units: string, meta: Record<string, unknown> = {}, createdAt = '2026-09-01T00:00:00.000Z'): Promise<void> {
  await db.prepare(
    'INSERT INTO usage_events (id, owner_id, resource, period, units, idempotency_key, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  )
    .bind(crypto.randomUUID(), ownerId, resource, period, units, `evt-${crypto.randomUUID()}`, JSON.stringify(meta), createdAt)
    .run();
}

async function seedBetaAccess(db: D1Database, ownerId: string, sponsoredMicros: number): Promise<void> {
  const now = new Date();
  await db.prepare("INSERT INTO account_access (owner_id, kind, starts_at, expires_at, sponsored_balance_micros, sponsored_granted_micros, created_by, updated_at) VALUES (?, 'beta', ?, ?, ?, ?, 'test', ?)")
    .bind(ownerId, now.toISOString(), new Date(now.getTime() + 30 * 86_400_000).toISOString(), sponsoredMicros, sponsoredMicros, now.toISOString())
    .run();
}

async function seedInternalAccess(db: D1Database, ownerId: string): Promise<void> {
  const now = new Date().toISOString();
  await db.prepare("INSERT INTO account_access (owner_id, kind, starts_at, expires_at, created_by, updated_at) VALUES (?, 'internal', ?, NULL, 'test', ?)")
    .bind(ownerId, now, now)
    .run();
}

async function seedPromotionalGrant(db: D1Database, ownerId: string, micros: number, expiresAt: string): Promise<void> {
  await promotionalGrantStatement(db, {
    ownerId,
    amountMicros: micros,
    source: 'referral',
    reference: `ref-${crypto.randomUUID()}`,
    reason: 'test grant',
    idempotencyKey: `grant-${crypto.randomUUID()}`,
    expiresAt
  }).run();
}

async function seedMember(db: D1Database, ownerId: string, email: string, status: string): Promise<void> {
  await db.prepare(
    "INSERT INTO workspace_members (id, owner_id, email, role, status, invited_at) VALUES (?, ?, ?, 'member', ?, ?)"
  )
    .bind(crypto.randomUUID(), ownerId, email, status, new Date().toISOString())
    .run();
}

async function seedBalance(db: D1Database, userId: string, micros: number): Promise<void> {
  await db.prepare('INSERT INTO billing_state (user_id, balance_micros, status, updated_at) VALUES (?, ?, ?, ?)')
    .bind(userId, micros, 'active', '2026-09-01T00:00:00.000Z')
    .run();
}

async function seedProjectWithUpload(db: D1Database, ownerId: string, projectId: string, ref: string, size: number): Promise<void> {
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)')
    .bind(projectId, ownerId, `Project ${projectId}`, '2026-09-01T00:00:00.000Z')
    .run();
  await insertUpload(db, ref, projectId, 'screenshot', size);
}

function findRow(report: { resources: ResourceUsageRow[] }, id: string): ResourceUsageRow {
  const row = report.resources.find((resource) => resource.id === id);
  if (!row) throw new Error(`missing resource row: ${id}`);
  return row;
}

describe('getResourceUsage', () => {
  it('reads submissions usage, tracked overage, and charged micros from the usage_periods row', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'svc-sub@x.test', 'password123', 'Svc');
    await seedUsagePeriod(db, uid, PERIOD, 10_050, 50, 50_000);
    const ctx = await contextFor(db, uid, 'pro');
    expect(await getResourceUsage(ctx, 'submissions', PERIOD)).toEqual({
      usage: 10_050,
      overageUnits: 50,
      chargedMicros: 50_000
    });
  });

  it('reports storage as accrued GB-months plus live bytes scoped to the owner', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'svc-storage@x.test', 'password123', 'Svc');
    const other = await seedUser(db, 'svc-storage-other@x.test', 'password123', 'Other');
    await seedProjectWithUpload(db, uid, 'p-own', 'shots/own/a.png', 512);
    await seedProjectWithUpload(db, uid, 'p-own-2', 'shots/own/b.png', 512);
    await seedProjectWithUpload(db, other, 'p-other', 'shots/other/c.png', 999_999);
    await seedSample(db, uid, 'storage', `${PERIOD}-01`, GB);
    await seedSample(db, uid, 'storage', `${PERIOD}-02`, GB);
    await seedRollup(db, uid, 'storage', PERIOD, 20_000);
    const ctx = await contextFor(db, uid, 'pro');
    const info = await getResourceUsage(ctx, 'storage', PERIOD);
    expect(info.currentBytes).toBe(1024);
    expect(info.usage).toBeCloseTo(2 / DAYS, 12);
    expect(info.overageUnits).toBe(0);
    expect(info.chargedMicros).toBe(20_000);
  });

  it('counts seats as occupied members plus the owner and accrues seat-months from samples', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'svc-seats@x.test', 'password123', 'Svc');
    await seedMember(db, uid, 'invited@x.test', 'invited');
    await seedMember(db, uid, 'active@x.test', 'active');
    await seedMember(db, uid, 'gone@x.test', 'removed');
    await seedSample(db, uid, 'seats', `${PERIOD}-01`, 3);
    await seedSample(db, uid, 'seats', `${PERIOD}-02`, 3);
    const ctx = await contextFor(db, uid, 'pro');
    const info = await getResourceUsage(ctx, 'seats', PERIOD);
    expect(info.currentUnits).toBe(3);
    expect(info.usage).toBeCloseTo(6 / DAYS, 12);
    expect(info.overageUnits).toBe(0);
  });

  it('sums ai usage event micros and rollup charges', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'svc-ai@x.test', 'password123', 'Svc');
    await seedEvent(db, uid, 'ai', PERIOD, '150');
    await seedEvent(db, uid, 'ai', PERIOD, '150');
    await seedEvent(db, uid, 'ai', PERIOD, '150');
    await seedRollup(db, uid, 'ai', PERIOD, 60_000, '450');
    const ctx = await contextFor(db, uid, 'pro');
    expect(await getResourceUsage(ctx, 'ai', PERIOD)).toEqual({
      usage: 450,
      overageUnits: 0,
      chargedMicros: 60_000
    });
  });
});

describe('buildUsageReport rows', () => {
  it('computes submissions overage, estimate, charged micros, and the overage policy on pro', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'report-sub@x.test', 'password123', 'Svc');
    await seedUsagePeriod(db, uid, PERIOD, 10_050, 50, 50_000);
    await setResourceSettings(db, uid, 'submissions', { overageAllowed: true });
    const report = await buildUsageReport(await contextFor(db, uid, 'pro'), PERIOD);
    expect(findRow(report, 'submissions')).toMatchObject({
      id: 'submissions',
      kind: 'metered',
      label: 'Submissions',
      unit: 'submission',
      usage: 10_050,
      usageLabel: '10050 submissions',
      included: 10_000,
      remaining: 0,
      overageUnits: 50,
      rateMicros: 1_000,
      estimatedOverageMicros: 50_000,
      chargedMicros: 50_000,
      period: PERIOD,
      overageAllowed: true,
      overageAvailable: true,
      policy: 'overage',
      alertThresholdPct: 80,
      alertable: true
    });
    expect(findRow(report, 'submissions').behavior).toContain('€0.001 / submission');
  });

  it('stops free plan ai usage at the credit and caps enterprise ai at its included credit', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'report-ai@x.test', 'password123', 'Svc');
    await seedEvent(db, uid, 'ai', PERIOD, '1500000');
    const free = await buildUsageReport(await contextFor(db, uid, 'free'), PERIOD);
    expect(findRow(free, 'ai')).toMatchObject({
      usage: 1_500_000,
      usageLabel: '€1.50',
      included: 1_000_000,
      remaining: 0,
      overageUnits: 500_000,
      rateMicros: 1,
      estimatedOverageMicros: 500_000,
      overageAllowed: false,
      overageAvailable: false,
      policy: 'stop'
    });
    expect(findRow(free, 'ai').behavior).toContain('Beyond the allowance, new AI processing stops.');
    const enterprise = await buildUsageReport(await contextFor(db, uid, 'enterprise'), PERIOD);
    expect(findRow(enterprise, 'ai')).toMatchObject({
      usage: 1_500_000,
      included: 20_000_000,
      remaining: 18_500_000,
      overageUnits: 0,
      estimatedOverageMicros: 0,
      overageAvailable: true,
      policy: 'stop'
    });
  });

  it('reports storage in GB-months with raw current bytes and rounds fractional overage estimates', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'report-storage@x.test', 'password123', 'Svc');
    await seedProjectWithUpload(db, uid, 'p-storage', 'shots/storage/a.png', 2048);
    await seedSample(db, uid, 'storage', `${PERIOD}-01`, GB);
    await seedSample(db, uid, 'storage', `${PERIOD}-02`, GB);
    const free = await buildUsageReport(await contextFor(db, uid, 'free', { RESOURCE_INCLUDED_STORAGE_FREE: '0.05' }), PERIOD);
    expect(findRow(free, 'storage')).toMatchObject({
      usage: 2 / DAYS,
      usageLabel: '0.07 GB-months',
      currentBytes: 2048,
      included: 0.05,
      remaining: 0,
      overageUnits: 2 / DAYS - 0.05,
      rateMicros: 200_000,
      estimatedOverageMicros: 3333,
      chargedMicros: 0,
      policy: 'stop'
    });
    const pro = await buildUsageReport(await contextFor(db, uid, 'pro'), PERIOD);
    const row = findRow(pro, 'storage');
    expect(row.included).toBe(25);
    expect(row.remaining).not.toBeNull();
    expect(row.remaining ?? 0).toBeCloseTo(25 - 2 / DAYS, 12);
    expect(row.overageUnits).toBe(0);
    expect(row.estimatedOverageMicros).toBe(0);
    expect(row.policy).toBe('stop');
    await setResourceSettings(db, uid, 'storage', { overageAllowed: true });
    const withOverage = findRow(await buildUsageReport(await contextFor(db, uid, 'pro'), PERIOD), 'storage');
    expect(withOverage.policy).toBe('overage');
    expect(withOverage.behavior).toContain('€0.20 / GB-month');
  });

  it('counts seats including the owner and reports charged seat-month micros', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'report-seats@x.test', 'password123', 'Svc');
    await seedMember(db, uid, 'a@x.test', 'active');
    await seedMember(db, uid, 'b@x.test', 'invited');
    await seedMember(db, uid, 'c@x.test', 'removed');
    await seedSample(db, uid, 'seats', `${PERIOD}-01`, 3);
    await seedSample(db, uid, 'seats', `${PERIOD}-02`, 3);
    await seedRollup(db, uid, 'seats', PERIOD, 5_000_000);
    const report = await buildUsageReport(await contextFor(db, uid, 'pro'), PERIOD);
    expect(findRow(report, 'seats')).toMatchObject({
      usage: 6 / DAYS,
      usageLabel: '0.2 seat-months',
      currentUnits: 3,
      included: 5,
      remaining: 5 - 6 / DAYS,
      overageUnits: 0,
      estimatedOverageMicros: 0,
      chargedMicros: 5_000_000,
      policy: 'stop'
    });
  });

  it('honors env overrides for included amounts and rates', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'report-env@x.test', 'password123', 'Svc');
    await seedSample(db, uid, 'seats', `${PERIOD}-01`, 3);
    await seedSample(db, uid, 'seats', `${PERIOD}-02`, 3);
    await seedEvent(db, uid, 'ai', PERIOD, '300');
    const ctx = await contextFor(db, uid, 'pro', {
      RESOURCE_INCLUDED_SEATS_PRO: '0.1',
      RESOURCE_RATE_MICROS_AI: '30000'
    });
    const report = await buildUsageReport(ctx, PERIOD);
    expect(findRow(report, 'seats')).toMatchObject({
      included: 0.1,
      overageUnits: 6 / DAYS - 0.1,
      estimatedOverageMicros: Math.round((6 / DAYS - 0.1) * 5_000_000)
    });
    expect(findRow(report, 'ai')).toMatchObject({
      included: 3_000_000,
      usage: 300,
      overageUnits: 0,
      rateMicros: 30_000
    });
  });

  it('builds a per-model breakdown from ai usage event meta', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'report-models@x.test', 'password123', 'Svc');
    await seedEvent(db, uid, 'ai', PERIOD, '315', { model: 'openai/gpt-4o-mini', promptTokens: 1500, completionTokens: 300 });
    await seedEvent(db, uid, 'ai', PERIOD, '630', { model: 'openai/gpt-4o-mini', promptTokens: 3000, completionTokens: 600 });
    await seedEvent(db, uid, 'ai', PERIOD, '500', { model: 'google/gemini-2.5-flash', promptTokens: 100, completionTokens: 250 });
    await seedEvent(db, uid, 'ai', PERIOD, '10', { estimated: true });
    await seedEvent(db, uid, 'submissions', PERIOD, '1', { model: 'openai/gpt-4o-mini' });
    const report = await buildUsageReport(await contextFor(db, uid, 'pro'), PERIOD);
    expect(report.modelBreakdown).toEqual([
      { model: 'openai/gpt-4o-mini', events: 2, promptTokens: 4500, completionTokens: 900, micros: 945 },
      { model: 'google/gemini-2.5-flash', events: 1, promptTokens: 100, completionTokens: 250, micros: 500 },
      { model: 'unknown', events: 1, promptTokens: 0, completionTokens: 0, micros: 10 }
    ]);
  });

  it('leaves usage alert events and failed calls out of the model breakdown', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'report-alert-row@x.test', 'password123', 'Svc');
    await seedEvent(db, uid, 'ai', PERIOD, '315', { model: 'openai/gpt-4o-mini', promptTokens: 1500, completionTokens: 300 });
    await recordUsage(db, { ownerId: uid, resource: 'ai', period: PERIOD, units: 0, idempotencyKey: `alert:ai:${uid}:${PERIOD}`, meta: { pct: 85, threshold: 80 } });
    await seedEvent(db, uid, 'ai', PERIOD, '0', { model: 'openai/gpt-4o-mini', promptTokens: 900, completionTokens: 512, estimated: true, failed: true, unbilled: true, providerCostMicros: 20 });
    const report = await buildUsageReport(await contextFor(db, uid, 'pro'), PERIOD);
    expect(report.modelBreakdown).toEqual([{ model: 'openai/gpt-4o-mini', events: 1, promptTokens: 1500, completionTokens: 300, micros: 315 }]);
  });

  it('carries the daily AI cap with today\'s spend and the next UTC midnight on the ai row', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'report-daily-cap@x.test', 'password123', 'Svc');
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    const period = today.slice(0, 7);
    await seedEvent(db, uid, 'ai', period, '400000', { model: 'openai/gpt-4o-mini' }, `${today}T00:00:01.000Z`);
    await seedEvent(db, uid, 'ai', period, '150000', { model: 'openai/gpt-4o-mini' }, now.toISOString());
    await seedEvent(db, uid, 'ai', period, '900000', { model: 'openai/gpt-4o-mini' }, new Date(Date.parse(`${today}T00:00:00.000Z`) - 1).toISOString());
    await seedEvent(db, uid, 'ai', period, '0', { model: 'openai/gpt-4o-mini', failed: true, unbilled: true, providerCostMicros: 50_000 }, now.toISOString());
    const report = await buildUsageReport(await contextFor(db, uid, 'pro'), period);
    const resetsAt = new Date(Date.parse(`${today}T00:00:00.000Z`) + 86_400_000).toISOString();
    expect(findRow(report, 'ai').dailyCap).toEqual({ usedMicros: 600_000, capMicros: 2_000_000, resetsAt });
    const tuned = await buildUsageReport(await contextFor(db, uid, 'pro', { AI_DAILY_CAP_MICROS: '5000000' }), period);
    expect(findRow(tuned, 'ai').dailyCap?.capMicros).toBe(5_000_000);
    expect(findRow(report, 'submissions').dailyCap).toBeUndefined();
  });

  it('omits the daily AI cap for internal workspaces', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'report-daily-internal@x.test', 'password123', 'Svc');
    await seedInternalAccess(db, uid);
    const ctx = { ...(await contextFor(db, uid, 'enterprise')), access: await resolveAccountAccess(db, uid) };
    const report = await buildUsageReport(ctx, PERIOD);
    expect(findRow(report, 'ai').dailyCap).toBeUndefined();
  });
});

describe('buildUsageReport entitlements', () => {
  it('serves only the retention and branding entitlements', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'report-ent-ids@x.test', 'password123', 'Svc');
    for (const plan of ['free', 'pro', 'enterprise'] as PlanId[]) {
      const report = await buildUsageReport(await contextFor(db, uid, plan), PERIOD);
      expect(report.resources.filter((row) => row.kind === 'entitlement').map((row) => row.id)).toEqual(['retention', 'branding.removal']);
    }
  });

  it('marks branding enabled on pro and locked on free', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'report-ent@x.test', 'password123', 'Svc');
    const free = await buildUsageReport(await contextFor(db, uid, 'free'), PERIOD);
    expect(findRow(free, 'branding.removal')).toMatchObject({
      kind: 'entitlement',
      usage: 0,
      usageLabel: 'Not included',
      included: 0,
      remaining: 0,
      overageUnits: 0,
      rateMicros: null,
      estimatedOverageMicros: 0,
      chargedMicros: 0,
      period: PERIOD,
      policy: 'included',
      alertable: false,
      behavior: 'Not included on your plan.',
      requiredPlan: 'pro'
    });
    expect(findRow(free, 'retention').requiredPlan).toBeNull();
    const pro = await buildUsageReport(await contextFor(db, uid, 'pro'), PERIOD);
    expect(findRow(pro, 'branding.removal')).toMatchObject({
      usage: 1,
      usageLabel: 'Enabled',
      included: -1,
      remaining: null,
      policy: 'included',
      behavior: 'Included with your plan.',
      requiredPlan: null
    });
  });

  it('returns the numeric retention value per plan', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'report-retention@x.test', 'password123', 'Svc');
    const free = await buildUsageReport(await contextFor(db, uid, 'free'), PERIOD);
    expect(findRow(free, 'retention')).toMatchObject({
      usage: 90,
      usageLabel: '90 days',
      included: -1,
      remaining: null,
      policy: 'included'
    });
    const enterprise = await buildUsageReport(await contextFor(db, uid, 'enterprise'), PERIOD);
    expect(findRow(enterprise, 'retention')).toMatchObject({
      usage: 3650,
      usageLabel: '3650 days'
    });
  });
});

describe('buildUsageReport document', () => {
  it('carries period, plan, purchased credit, and every catalog resource in order', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'report-doc@x.test', 'password123', 'Svc');
    await seedBalance(db, uid, 12_500_000);
    const report = await buildUsageReport(await contextFor(db, uid, 'pro'), PERIOD);
    expect(report.period).toBe(PERIOD);
    expect(report.plan).toBe('pro');
    expect(report).toMatchObject({ purchasedMicros: 12_500_000, promotionalMicros: 0, promotionalExpiresAt: null, sponsoredMicros: 0 });
    expect(report.resources).toHaveLength(RESOURCES.length);
    expect(report.resources.map((row) => row.id)).toEqual(RESOURCES.map((def) => def.id));
  });

  it('reports a zero balance and zeroed metered usage for a fresh workspace', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'report-fresh@x.test', 'password123', 'Svc');
    const report = await buildUsageReport(await contextFor(db, uid, 'free'), PERIOD);
    expect(report.purchasedMicros).toBe(0);
    expect(findRow(report, 'submissions')).toMatchObject({ usage: 0, remaining: 100, overageUnits: 0, policy: 'stop' });
    expect(findRow(report, 'storage')).toMatchObject({ usage: 0, currentBytes: 0, remaining: 1 });
    expect(findRow(report, 'seats')).toMatchObject({ usage: 0, currentUnits: 1 });
    expect(findRow(report, 'ai')).toMatchObject({ usage: 0, remaining: 1_000_000, usageLabel: '€0' });
    expect(report.modelBreakdown).toEqual([]);
  });
});

describe('buildUsageReport funding sources', () => {
  it('splits a beta owner\'s promotional and sponsored credit from purchased credit', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'report-beta-funding@x.test', 'password123', 'Svc');
    await seedBetaAccess(db, uid, 4_000_000);
    const expiresAt = new Date(Date.now() + 60 * 86_400_000).toISOString();
    await seedPromotionalGrant(db, uid, 3_000_000, expiresAt);
    const ctx = { ...(await contextFor(db, uid, 'pro')), access: await resolveAccountAccess(db, uid) };
    const report = await buildUsageReport(ctx, PERIOD);
    expect(report).toMatchObject({ purchasedMicros: 0, promotionalMicros: 3_000_000, promotionalExpiresAt: expiresAt, sponsoredMicros: 4_000_000 });
  });

  it('keeps purchased credit separate from promotional credit for a standard owner', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'report-standard-funding@x.test', 'password123', 'Svc');
    await seedBalance(db, uid, 7_000_000);
    const expiresAt = new Date(Date.now() + 30 * 86_400_000).toISOString();
    await seedPromotionalGrant(db, uid, 2_000_000, expiresAt);
    const ctx = { ...(await contextFor(db, uid, 'pro')), access: await resolveAccountAccess(db, uid) };
    const report = await buildUsageReport(ctx, PERIOD);
    expect(report).toMatchObject({ purchasedMicros: 7_000_000, promotionalMicros: 2_000_000, promotionalExpiresAt: expiresAt, sponsoredMicros: 0 });
  });

  it('reports no commercial, promotional or sponsored credit for internal workspaces', async () => {
    const db = await createTestD1();
    const uid = await seedUser(db, 'report-internal-funding@x.test', 'password123', 'Svc');
    await seedBalance(db, uid, 7_000_000);
    await seedInternalAccess(db, uid);
    const ctx = { ...(await contextFor(db, uid, 'enterprise')), access: await resolveAccountAccess(db, uid) };
    const report = await buildUsageReport(ctx, PERIOD);
    expect(report).toMatchObject({ purchasedMicros: 0, promotionalMicros: 0, promotionalExpiresAt: null, sponsoredMicros: 0 });
  });
});

describe('buildUsageReport overage pause', () => {
  async function paidOwner(email: string, balance: number, overage = true): Promise<{ db: D1Database; uid: string }> {
    const db = await createTestD1();
    const uid = await seedUser(db, email, 'password123', 'Svc');
    await seedBalance(db, uid, balance);
    await seedUsagePeriod(db, uid, currentPeriod(), 10_050, 50, 0);
    if (overage) await setResourceSettings(db, uid, 'submissions', { overageAllowed: true });
    return { db, uid };
  }

  it('blocks a report overage row until credit covers the month so far plus one more report', async () => {
    const short = await paidOwner('pause-short@x.test', 50_999);
    expect(findRow(await buildUsageReport(await contextFor(short.db, short.uid, 'pro'), currentPeriod()), 'submissions').overageBlocked).toBe(true);
    const covered = await paidOwner('pause-covered@x.test', 51_000);
    expect(findRow(await buildUsageReport(await contextFor(covered.db, covered.uid, 'pro'), currentPeriod()), 'submissions').overageBlocked).toBe(false);
  });

  async function lowCreditRow(resource: 'submissions' | 'storage' | 'seats', prepare: (db: D1Database, uid: string) => Promise<void>): Promise<ResourceUsageRow> {
    const db = await createTestD1();
    const uid = await seedUser(db, `pause-${resource}-${crypto.randomUUID()}@x.test`, 'password123', 'Svc');
    await seedBalance(db, uid, 0);
    await setResourceSettings(db, uid, resource, { overageAllowed: true });
    await prepare(db, uid);
    return findRow(await buildUsageReport(await contextFor(db, uid, 'pro'), currentPeriod()), resource);
  }

  it('does not block a submissions row under its allowance even with low credit', async () => {
    expect((await lowCreditRow('submissions', (db, uid) => seedUsagePeriod(db, uid, currentPeriod(), 9_999, 0, 0))).overageBlocked).toBe(false);
  });

  it('blocks a submissions row at its allowance with low credit', async () => {
    expect((await lowCreditRow('submissions', (db, uid) => seedUsagePeriod(db, uid, currentPeriod(), 10_000, 0, 0))).overageBlocked).toBe(true);
  });

  it('does not block a storage row under its allowance even with low credit', async () => {
    const row = await lowCreditRow('storage', (db, uid) => seedProjectWithUpload(db, uid, 'p-under', 'shots/under/a.png', 25 * GB - 1));
    expect(row.overageBlocked).toBe(false);
  });

  it('blocks a storage row at its allowance with low credit', async () => {
    const row = await lowCreditRow('storage', (db, uid) => seedProjectWithUpload(db, uid, 'p-at', 'shots/at/a.png', 25 * GB));
    expect(row.overageBlocked).toBe(true);
  });

  it('does not block a seats row under its allowance even with low credit', async () => {
    const row = await lowCreditRow('seats', async (db, uid) => {
      for (const email of ['a@x.test', 'b@x.test', 'c@x.test']) await seedMember(db, uid, email, 'active');
    });
    expect(row).toMatchObject({ currentUnits: 4, overageBlocked: false });
  });

  it('blocks a seats row at its allowance with low credit', async () => {
    const row = await lowCreditRow('seats', async (db, uid) => {
      for (const email of ['a@x.test', 'b@x.test', 'c@x.test', 'd@x.test']) await seedMember(db, uid, email, 'active');
    });
    expect(row).toMatchObject({ currentUnits: 5, overageBlocked: true });
  });

  it('blocks overage that is on when the balance is empty or negative', async () => {
    for (const [index, balance] of [0, -1_000].entries()) {
      const owner = await paidOwner(`pause-empty${index}@x.test`, balance);
      expect(findRow(await buildUsageReport(await contextFor(owner.db, owner.uid, 'pro'), currentPeriod()), 'submissions').overageBlocked).toBe(true);
    }
  });

  it('never blocks a resource with overage off, the ai row, entitlements, beta or internal workspaces', async () => {
    const off = await paidOwner('pause-off@x.test', 0, false);
    const offReport = await buildUsageReport(await contextFor(off.db, off.uid, 'pro'), currentPeriod());
    expect(offReport.resources.every((row) => row.overageBlocked === false)).toBe(true);

    const on = await paidOwner('pause-on@x.test', 0);
    await setResourceSettings(on.db, on.uid, 'ai', { overageAllowed: true });
    const onReport = await buildUsageReport(await contextFor(on.db, on.uid, 'pro'), currentPeriod());
    expect(findRow(onReport, 'ai').overageBlocked).toBe(false);
    expect(findRow(onReport, 'retention').overageBlocked).toBe(false);
    expect(findRow(onReport, 'branding.removal').overageBlocked).toBe(false);

    const beta = await buildUsageReport(await contextFor(on.db, on.uid, 'pro', { BILLING_MODE: 'beta' }), currentPeriod());
    expect(beta.resources.every((row) => row.overageBlocked === false)).toBe(true);

    await seedInternalAccess(on.db, on.uid);
    const internalCtx = { ...(await contextFor(on.db, on.uid, 'enterprise')), access: await resolveAccountAccess(on.db, on.uid) };
    const internal = await buildUsageReport(internalCtx, currentPeriod());
    expect(internal.resources.every((row) => row.overageBlocked === false)).toBe(true);
  });
});
