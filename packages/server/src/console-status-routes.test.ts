import { describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import type { D1Database } from '@cloudflare/workers-types';
import { createApp } from './index';
import type { AppContext } from './index';
import { SANDBOX_BILLING_ENV, createTestD1, seedUser } from './test-members';
import { applyPlanSync } from './db/billing';
import { createManagementKey, revokeManagementKey } from './db/management-keys';
import type { Env } from './types';

const BASE = 'http://localhost:8787';

function sessionEnv(db: D1Database, overrides: Record<string, unknown> = {}): Env {
  return { DB: db, AUTH_SECRET: 'status-test-secret-0123456789abcdefghijklmnop', APP_BASE_URL: BASE, ...SANDBOX_BILLING_ENV, ...overrides } as unknown as Env;
}

interface Login {
  app: Hono<AppContext>;
  cookie: string;
  userId: string;
  env: Env;
}

async function signIn(db: D1Database, email: string, overrides: Record<string, unknown> = {}): Promise<Login> {
  const userId = await seedUser(db, email, 'password123', 'Status');
  const app = createApp();
  const response = await app.request('/api/auth/sign-in/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'password123' })
  }, sessionEnv(db, overrides));
  expect(response.status).toBe(200);
  return { app, cookie: response.headers.get('set-cookie')!.split(';')[0], userId, env: sessionEnv(db, overrides) };
}

async function getJson<T>(login: Login, path: string): Promise<{ status: number; body: T; headers: Headers }> {
  const response = await login.app.request(path, { headers: { cookie: login.cookie } }, login.env);
  return { status: response.status, body: (await response.json()) as T, headers: response.headers };
}

interface StatusBody {
  usage: { period: string; plan: string; allowance: number; submissions: number; access: Record<string, unknown> };
  keys: Array<Record<string, unknown>> | null;
  openIssues: number | null;
  apps: { limit: number | null };
}

interface UsageBody {
  period: string;
  plan: string;
  allowance: number;
  submissions: number;
  access: Record<string, unknown>;
}

async function status(login: Login, project?: string): Promise<StatusBody> {
  const result = await getJson<StatusBody>(login, `/api/console/status${project ? `?project=${project}` : ''}`);
  expect(result.status).toBe(200);
  return result.body;
}

async function expectUsageParity(login: Login, body: StatusBody): Promise<UsageBody> {
  const usage = (await getJson<UsageBody>(login, '/api/usage')).body;
  expect(body.usage).toEqual({ period: usage.period, plan: usage.plan, allowance: usage.allowance, submissions: usage.submissions, access: usage.access });
  return usage;
}

async function seedProject(db: D1Database, id: string, ownerId: string): Promise<void> {
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind(id, ownerId, `App ${id}`, '2026-10-01T00:00:00.000Z').run();
}

async function seedOpenAndClosedWork(db: D1Database, projectId: string): Promise<void> {
  const context = JSON.stringify({ url: 'https://app.example.com/', console: [] });
  const report = (id: string, status: string, issueId: string | null) => db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, distill_state, status, created_at, issue_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, projectId, 'key', `Report ${id}`, context, 'pending', status, '2026-10-05T00:00:00.000Z', issueId).run();
  const issue = (id: string, representative: string, status: string) => db.prepare("INSERT INTO issue_groups (id, project_id, representative_submission_id, distill_state, status, created_at, last_seen_at) VALUES (?, ?, ?, 'pending', ?, '2026-10-05T00:00:00.000Z', '2026-10-05T00:00:00.000Z')")
    .bind(id, projectId, representative, status).run();
  await report(`${projectId}-i1-a`, 'new', `${projectId}-i1`);
  await report(`${projectId}-i1-b`, 'new', `${projectId}-i1`);
  await issue(`${projectId}-i1`, `${projectId}-i1-a`, 'new');
  await report(`${projectId}-i2-a`, 'resolved', `${projectId}-i2`);
  await issue(`${projectId}-i2`, `${projectId}-i2-a`, 'resolved');
  await report(`${projectId}-u1`, 'new', null);
  await report(`${projectId}-u2`, 'new', null);
  await report(`${projectId}-u3`, 'dismissed', null);
}

async function seedRaisedIssue(db: D1Database, projectId: string): Promise<void> {
  const context = JSON.stringify({ url: 'https://app.example.com/', console: [] });
  await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, distill_state, status, created_at, issue_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(`${projectId}-i3-a`, projectId, 'key', 'Report raised', context, 'pending', 'raised', '2026-10-05T00:00:00.000Z', `${projectId}-i3`).run();
  await db.prepare("INSERT INTO issue_groups (id, project_id, representative_submission_id, distill_state, status, created_at, last_seen_at) VALUES (?, ?, ?, 'pending', 'raised', '2026-10-05T00:00:00.000Z', '2026-10-05T00:00:00.000Z')")
    .bind(`${projectId}-i3`, projectId, `${projectId}-i3-a`).run();
}

async function grantAccess(db: D1Database, ownerId: string, kind: 'beta' | 'internal'): Promise<void> {
  await db.prepare('INSERT INTO account_access (owner_id, kind, starts_at, expires_at, sponsored_balance_micros, sponsored_granted_micros, created_by, updated_at) VALUES (?, ?, ?, ?, 5000000, 5000000, ?, ?)')
    .bind(ownerId, kind, '2026-10-01T00:00:00.000Z', kind === 'beta' ? new Date(Date.now() + 30 * 86_400_000).toISOString() : null, 'operator', '2026-10-01T00:00:00.000Z').run();
}

async function inviteMember(db: D1Database, ownerId: string, memberId: string, email: string): Promise<void> {
  await db.prepare("INSERT INTO workspace_members (id, owner_id, user_id, email, role, status, invited_at, accepted_at) VALUES (?, ?, ?, ?, 'member', 'active', ?, ?)")
    .bind(crypto.randomUUID(), ownerId, memberId, email, '2026-10-01T00:00:00.000Z', '2026-10-01T00:00:00.000Z').run();
}

describe('GET /api/console/status', () => {
  it('matches /api/usage, /api/management/keys and the open issue count for a free owner', async () => {
    const db = await createTestD1();
    const owner = await signIn(db, 'free-owner@x.test');
    await seedProject(db, 'p1', owner.userId);
    await seedOpenAndClosedWork(db, 'p1');
    await db.prepare('INSERT INTO usage_periods (user_id, period, submissions, overage_submissions, storage_overage_bytes, charged_micros) VALUES (?, ?, 15, 0, 0, 0)')
      .bind(owner.userId, new Date().toISOString().slice(0, 7)).run();
    const first = await createManagementKey(db, owner.userId, 'Claude Code laptop', true, true);
    await createManagementKey(db, owner.userId, 'Deploy bot');
    await revokeManagementKey(db, owner.userId, first.id);

    const result = await getJson<StatusBody>(owner, '/api/console/status?project=p1');
    expect(result.status).toBe(200);
    expect(result.headers.get('cache-control')).toBe('private, no-store');
    const usage = await expectUsageParity(owner, result.body);
    expect(result.body.usage).toMatchObject({ plan: 'free', allowance: 100, submissions: 15 });
    expect(usage.period).toBe(new Date().toISOString().slice(0, 7));

    const keys = (await getJson<{ items: Array<Record<string, unknown>> }>(owner, '/api/management/keys')).body.items;
    expect(keys).toHaveLength(2);
    expect(result.body.keys).toEqual(keys);
    expect(Object.keys(result.body.keys![0]).sort()).toEqual(['client', 'createdAt', 'id', 'lastUsedAt', 'name', 'prefix', 'readonly', 'revokedAt', 'scope']);

    const list = await getJson<{ total: number }>(owner, '/api/issues?project=p1&status=open');
    expect(result.body.openIssues).toBe(list.body.total);
    expect(result.body.openIssues).toBe(3);
    await seedRaisedIssue(db, 'p1');
    const withRaised = await getJson<StatusBody>(owner, '/api/console/status?project=p1');
    expect(withRaised.body.openIssues).toBe(4);
    expect((await getJson<{ total: number }>(owner, '/api/issues?project=p1&status=open')).body.total).toBe(4);
    expect((await getJson<{ total: number }>(owner, '/api/issues?project=p1&status=new')).body.total).toBe(3);
    expect(result.body.apps).toEqual({ limit: 1 });
  });

  it('gives null for the open count without an app and for an app outside the workspace, never a 404', async () => {
    const db = await createTestD1();
    const owner = await signIn(db, 'null-owner@x.test');
    const stranger = await seedUser(db, 'stranger@x.test', 'password123', 'Stranger');
    await seedProject(db, 'mine', owner.userId);
    await seedProject(db, 'theirs', stranger);
    await seedOpenAndClosedWork(db, 'theirs');
    expect((await status(owner)).openIssues).toBeNull();
    expect((await status(owner, 'theirs')).openIssues).toBeNull();
    expect((await status(owner, 'missing')).openIssues).toBeNull();
    expect((await status(owner, 'mine')).openIssues).toBe(0);
  });

  it('applies the per-plan app limit override the way project creation does, and the plan route reports it too', async () => {
    const db = await createTestD1();
    const plain = await signIn(db, 'plain@x.test');
    expect((await status(plain)).apps.limit).toBe(1);
    const plainPlan = (await getJson<{ limits: Record<string, unknown> }>(plain, '/api/account/plan')).body;
    expect(plainPlan.limits).toMatchObject({ projects: 1, enforcedProjects: 1 });

    const db2 = await createTestD1();
    const raised = await signIn(db2, 'raised@x.test', { PLAN_PROJECT_LIMIT_FREE: '3' });
    expect((await status(raised)).apps.limit).toBe(3);
    const raisedPlan = (await getJson<{ limits: Record<string, unknown> }>(raised, '/api/account/plan')).body;
    expect(raisedPlan.limits).toMatchObject({ projects: 1, enforcedProjects: 3 });
  });

  it('follows a beta account to the pro plan and an internal account to no limit', async () => {
    const db = await createTestD1();
    const beta = await signIn(db, 'beta@x.test');
    await grantAccess(db, beta.userId, 'beta');
    const betaStatus = await status(beta);
    const betaUsage = await expectUsageParity(beta, betaStatus);
    expect(betaUsage.plan).toBe('pro');
    expect(betaStatus.apps.limit).toBe(10);
    expect((await getJson<{ limits: Record<string, unknown> }>(beta, '/api/account/plan')).body.limits).toMatchObject({ projects: 10, enforcedProjects: 10 });

    const internal = await signIn(db, 'internal@x.test');
    await grantAccess(db, internal.userId, 'internal');
    const internalStatus = await status(internal);
    await expectUsageParity(internal, internalStatus);
    expect(internalStatus.apps.limit).toBeNull();
    expect((await getJson<{ limits: Record<string, unknown> }>(internal, '/api/account/plan')).body.limits.enforcedProjects).toBeNull();
  });

  it('follows a plan override: pro has ten apps, enterprise none unless overridden', async () => {
    const db = await createTestD1();
    const pro = await signIn(db, 'pro@x.test');
    await applyPlanSync(db, pro.userId, 'pro', 'sub_pro');
    const proStatus = await status(pro);
    expect((await expectUsageParity(pro, proStatus)).plan).toBe('pro');
    expect(proStatus.apps.limit).toBe(10);

    const enterprise = await signIn(db, 'enterprise@x.test');
    await applyPlanSync(db, enterprise.userId, 'enterprise', 'sub_ent');
    const enterpriseStatus = await status(enterprise);
    await expectUsageParity(enterprise, enterpriseStatus);
    expect(enterpriseStatus.apps.limit).toBeNull();
    expect((await getJson<{ limits: Record<string, unknown> }>(enterprise, '/api/account/plan')).body.limits).toMatchObject({ projects: -1, enforcedProjects: null });

    const capped = await signIn(db, 'capped@x.test', { PLAN_PROJECT_LIMIT_ENTERPRISE: '7' });
    await applyPlanSync(db, capped.userId, 'enterprise', 'sub_cap');
    expect((await status(capped)).apps.limit).toBe(7);
  });

  it('gives a member the owner’s usage and app limit but no keys', async () => {
    const db = await createTestD1();
    const owner = await signIn(db, 'ws-owner@x.test');
    await applyPlanSync(db, owner.userId, 'pro', 'sub_ws');
    await seedProject(db, 'p1', owner.userId);
    await seedOpenAndClosedWork(db, 'p1');
    await createManagementKey(db, owner.userId, 'Owner key');
    const member = await signIn(db, 'ws-member@x.test');
    await inviteMember(db, owner.userId, member.userId, 'ws-member@x.test');

    const result = await status(member, 'p1');
    expect(result.keys).toBeNull();
    expect(result.openIssues).toBe(3);
    expect(result.apps.limit).toBe(10);
    expect(result.usage.plan).toBe('pro');
    await expectUsageParity(member, result);
    expect((await status(owner, 'p1')).keys).toHaveLength(1);
    expect((await getJson<unknown>(member, '/api/management/keys')).status).toBe(403);
  });

  it('requires a signed-in session', async () => {
    const db = await createTestD1();
    const response = await createApp().request('/api/console/status', {}, sessionEnv(db));
    expect(response.status).toBe(401);
  });
});

describe('server wiring for the console routes', () => {
  it('serves GET /api/fixes/recent only to a signed-in session', async () => {
    const db = await createTestD1();
    const anonymous = await createApp().request('/api/fixes/recent', {}, sessionEnv(db));
    expect(anonymous.status).toBe(401);
    const owner = await signIn(db, 'fixes@x.test');
    const result = await getJson<{ items: unknown[] }>(owner, '/api/fixes/recent');
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ items: [] });
    expect(result.headers.get('cache-control')).toBe('private, no-store');
  });
});
