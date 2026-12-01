import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createTestD1, seedUser } from './test-env';
import { encryptSecret } from './integrations-shared';
import { createApp } from './index';
import { createCodingRun, reserveCodingRun, startAutomaticCodingRuns } from './coding-runs';
import type { CodingRole } from './coding-common';
import type { Env } from './types';

const STALE_ANALYSIS = 'New evidence on this issue is still being analyzed. Propose a fix after the updated analysis finishes.';
const BASE_SHA = 'b'.repeat(40);
const REAL_WIDGETS = JSON.stringify({ invisible: { sitekey: '0x4AAAAAAAPLATFORMINVIS0', secret: 'real-invisible-secret' }, managed: { sitekey: '0x4AAAAAAAPLATFORMMANAG0', secret: 'real-managed-secret' } });

const role = {
  slug: 'fixer',
  label: 'Fixer',
  model: 'alibaba/qwen-3-14b',
  kind: 'coding',
  coding: { baseBranch: 'main', allowedPaths: ['src'], testCommands: ['npm test'], maxRunMicros: 1_000_000, maxMonthlyMicros: 10_000_000, autoCategories: ['bug'] }
} as CodingRole;

let db: D1Database;
let ownerId: string;

function environment(overrides: Record<string, unknown> = {}): Env {
  return { DB: db, AUTH_SECRET: 'test-secret-0123456789abcdefghijklmnop', APP_BASE_URL: 'https://testosaurus.dev', LLM_GATEWAY_KEY: 'gateway-key', ...overrides } as unknown as Env;
}

async function seed(analysis: { distillState: string; evidenceRevision: number; analyzedEvidenceRevision: number }): Promise<void> {
  const env = environment();
  ownerId = await seedUser(db, 'owner@example.com', 'password-12345', 'Owner');
  const now = new Date().toISOString();
  const distilled = JSON.stringify({ title: 'Pay is broken', category: 'bug', severity: 'high', summary: 'Pay fails.', steps: [] });
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, github_repo, ai_settings) VALUES (?, ?, ?, ?, ?, ?)').bind('project-1', ownerId, 'Project', now, 'owner/repo', JSON.stringify({ roles: [role] })).run();
  await db.prepare('INSERT INTO integrations (owner_id, kind, config, created_at) VALUES (?, ?, ?, ?)').bind(ownerId, 'github', JSON.stringify({ tokenEnc: await encryptSecret('gh-token', env) }), now).run();
  const context = JSON.stringify({ url: 'https://shop.example.com', title: 'Shop', userAgent: 'UA', viewport: { width: 1, height: 1 }, language: 'en', console: [] });
  await db.prepare("INSERT INTO submissions (id, project, client_key, raw, context, distilled, created_at, issue_id) VALUES ('submission-1', 'project-1', 'key', 'Pay is broken', ?, ?, ?, 'issue-1')").bind(context, distilled, now).run();
  await db.prepare("INSERT INTO issue_groups (id, project_id, representative_submission_id, distilled, distill_state, evidence_revision, analyzed_evidence_revision, created_at, last_seen_at) VALUES ('issue-1', 'project-1', 'submission-1', ?, ?, ?, ?, ?, ?)")
    .bind(distilled, analysis.distillState, analysis.evidenceRevision, analysis.analyzedEvidenceRevision, now, now).run();
}

async function makeInternal(): Promise<void> {
  const now = new Date().toISOString();
  await db.prepare("INSERT INTO account_access (owner_id, kind, starts_at, created_by, updated_at) VALUES (?, 'internal', ?, 'test', ?)").bind(ownerId, now, now).run();
}

async function insertEarlierRuns(count: number, createdAt: string): Promise<void> {
  const period = new Date().toISOString().slice(0, 7);
  await db.batch(Array.from({ length: count }, (_, index) => db.prepare("INSERT INTO coding_runs (id, owner_id, project_id, submission_id, role_slug, role_json, repo, base_sha, period, status, max_run_micros, refunded, created_at, updated_at, expires_at) VALUES (?, ?, 'project-1', ?, 'fixer', ?, 'owner/repo', ?, ?, 'completed', 1000000, 1, ?, ?, ?)")
    .bind(`earlier-${createdAt}-${index}`, ownerId, `earlier-submission-${createdAt}-${index}`, JSON.stringify(role), BASE_SHA, period, createdAt, createdAt, createdAt)));
}

async function runCount(): Promise<number> {
  return (await db.prepare("SELECT COUNT(*) AS count FROM coding_runs WHERE submission_id = 'submission-1'").first<{ count: number }>())!.count;
}

function stubGithub(): void {
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    const method = init?.method ?? 'GET';
    if (method === 'GET' && url.pathname === '/repos/owner/repo/commits/main') return new Response(JSON.stringify({ sha: BASE_SHA }), { status: 200 });
    if (method === 'GET' && url.pathname === '/repos/owner/repo/contents/.github/workflows/testosaurus-fix.yml') return new Response(JSON.stringify({ type: 'file' }), { status: 200 });
    if (method === 'POST' && url.pathname === '/repos/owner/repo/actions/workflows/testosaurus-fix.yml/dispatches') return new Response(null, { status: 204 });
    throw new Error(`unexpected GitHub call ${method} ${url.pathname}`);
  }));
}

function loggedEvents(spy: { mock: { calls: unknown[][] } }): string[] {
  return spy.mock.calls.flatMap((call) => {
    try {
      return [String((JSON.parse(String(call[0])) as { event?: string }).event)];
    } catch {
      return [];
    }
  });
}

beforeEach(async () => {
  db = await createTestD1();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function reserve(env: Env) {
  return reserveCodingRun(env, { ownerId, projectId: 'project-1', submissionId: 'submission-1', role, repo: 'owner/repo', baseSha: BASE_SHA, dispatchRef: 'main', token: 'gh-token' });
}

describe('reserveCodingRun analysis currency', () => {
  const sandbox = { BILLING_MODE: 'sandbox', STRIPE_SECRET_KEY: 'sk_test_123' };

  it('rejects stale analysis with a clear 409 and runs nothing', async () => {
    await seed({ distillState: 'done', evidenceRevision: 2, analyzedEvidenceRevision: 1 });
    await expect(reserve(environment(sandbox))).rejects.toMatchObject({ message: STALE_ANALYSIS, status: 409 });
    expect(await runCount()).toBe(0);
  });

  it.each(['pending', 'processing', 'failed'])('rejects an issue whose analysis is %s', async (distillState) => {
    await seed({ distillState, evidenceRevision: 1, analyzedEvidenceRevision: 1 });
    await expect(reserve(environment(sandbox))).rejects.toMatchObject({ message: STALE_ANALYSIS, status: 409 });
  });

  it('refuses a run that the available credit cannot cover, tells the owner to add credit and calls no Stripe API', async () => {
    await seed({ distillState: 'done', evidenceRevision: 2, analyzedEvidenceRevision: 2 });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(reserve(environment(sandbox))).rejects.toMatchObject({ status: 409, message: 'Available credit cannot cover this role’s run budget. Add credit under settings → billing & usage.' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await runCount()).toBe(0);
  });
});

describe('startAutomaticCodingRuns limits', () => {
  beforeEach(async () => {
    await seed({ distillState: 'done', evidenceRevision: 1, analyzedEvidenceRevision: 1 });
    await makeInternal();
    stubGithub();
  });

  it('starts nothing for a project that still uses Cloudflare test Turnstile keys', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await startAutomaticCodingRuns(environment(), 'submission-1');
    expect(await runCount()).toBe(0);
    expect(loggedEvents(log)).toContain('coding.auto_start_capped');
  });

  it('starts nothing when the project has no effective Turnstile keys', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await startAutomaticCodingRuns(environment({ TURNSTILE_API_TOKEN: 'token' }), 'submission-1');
    expect(await runCount()).toBe(0);
    expect(loggedEvents(log)).toContain('coding.auto_start_capped');
  });

  it('starts one run for a project with real Turnstile keys', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await startAutomaticCodingRuns(environment({ TURNSTILE_PLATFORM_WIDGETS: REAL_WIDGETS, TURNSTILE_API_TOKEN: 'token' }), 'submission-1');
    expect(await runCount()).toBe(1);
    expect(loggedEvents(log)).not.toContain('coding.auto_start_capped');
  });

  it('starts nothing for a project that uses its own Cloudflare test keys', async () => {
    await db.prepare("UPDATE projects SET turnstile_source = 'byok', turnstile_sitekey = '1x00000000000000000000AA', turnstile_secret = '1x0000000000000000000000000000000AA' WHERE id = 'project-1'").run();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await startAutomaticCodingRuns(environment({ TURNSTILE_PLATFORM_WIDGETS: REAL_WIDGETS }), 'submission-1');
    expect(await runCount()).toBe(0);
  });

  it('skips the fourth run created within 24 hours', async () => {
    await insertEarlierRuns(3, new Date(Date.now() - 3_600_000).toISOString());
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await startAutomaticCodingRuns(environment({ TURNSTILE_PLATFORM_WIDGETS: REAL_WIDGETS, TURNSTILE_API_TOKEN: 'token' }), 'submission-1');
    expect(await runCount()).toBe(0);
    expect(loggedEvents(log)).toContain('coding.auto_start_capped');
  });

  it('starts the third run of the day', async () => {
    await insertEarlierRuns(2, new Date(Date.now() - 3_600_000).toISOString());
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await startAutomaticCodingRuns(environment({ TURNSTILE_PLATFORM_WIDGETS: REAL_WIDGETS, TURNSTILE_API_TOKEN: 'token' }), 'submission-1');
    expect(await runCount()).toBe(1);
  });

  it('does not count runs older than 24 hours', async () => {
    await insertEarlierRuns(3, new Date(Date.now() - 25 * 3_600_000).toISOString());
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await startAutomaticCodingRuns(environment({ TURNSTILE_PLATFORM_WIDGETS: REAL_WIDGETS, TURNSTILE_API_TOKEN: 'token' }), 'submission-1');
    expect(await runCount()).toBe(1);
  });
});

describe('reserveCodingRun automatic daily cap', () => {
  const DAILY_LIMIT = /3 coding runs in the last 24 hours/;

  beforeEach(async () => {
    await seed({ distillState: 'done', evidenceRevision: 1, analyzedEvidenceRevision: 1 });
    await makeInternal();
    stubGithub();
  });

  function reserveAutomatic(automatic: boolean) {
    return reserveCodingRun(environment(), { ownerId, projectId: 'project-1', submissionId: 'submission-1', role, repo: 'owner/repo', baseSha: BASE_SHA, dispatchRef: 'main', token: 'gh-token', automatic });
  }

  it('refuses an automatic run when three runs already exist in the last 24 hours, whatever the caller checked earlier', async () => {
    await insertEarlierRuns(3, new Date(Date.now() - 3_600_000).toISOString());
    await expect(reserveAutomatic(true)).rejects.toMatchObject({ status: 409, message: expect.stringMatching(DAILY_LIMIT) });
    expect(await runCount()).toBe(0);
  });

  it('reserves the third automatic run of the day', async () => {
    await insertEarlierRuns(2, new Date(Date.now() - 3_600_000).toISOString());
    await reserveAutomatic(true);
    expect(await runCount()).toBe(1);
  });

  it('does not count runs older than 24 hours', async () => {
    await insertEarlierRuns(3, new Date(Date.now() - 25 * 3_600_000).toISOString());
    await reserveAutomatic(true);
    expect(await runCount()).toBe(1);
  });

  it('leaves manual runs uncapped', async () => {
    await insertEarlierRuns(3, new Date(Date.now() - 3_600_000).toISOString());
    await reserveAutomatic(false);
    expect(await runCount()).toBe(1);
  });
});

describe('GET /api/submissions/:id/coding-runs', () => {
  async function fetchRuns(submissionId: string): Promise<{ status: number; body: { analysis?: unknown } }> {
    const env = environment({ APP_BASE_URL: 'http://localhost:8787' });
    const app = createApp();
    const signIn = await app.request('/api/auth/sign-in/email', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'owner@example.com', password: 'password-12345' }) }, env);
    expect(signIn.status).toBe(200);
    const cookie = signIn.headers.get('set-cookie')!.split(';')[0];
    const response = await app.request(`/api/submissions/${submissionId}/coding-runs`, { headers: { cookie } }, env);
    return { status: response.status, body: (await response.json()) as { analysis?: unknown } };
  }

  it('reports the shared issue analysis state so the panel can wait for it', async () => {
    await seed({ distillState: 'processing', evidenceRevision: 3, analyzedEvidenceRevision: 2 });
    const { status, body } = await fetchRuns('submission-1');
    expect(status).toBe(200);
    expect(body.analysis).toEqual({ distillState: 'processing', evidenceRevision: 3, analyzedEvidenceRevision: 2 });
  });

  it('reports no analysis state for a report without a shared issue', async () => {
    await seed({ distillState: 'done', evidenceRevision: 1, analyzedEvidenceRevision: 1 });
    await db.prepare("INSERT INTO submissions (id, project, client_key, raw, context, created_at) VALUES ('submission-2', 'project-1', 'key', 'Another', '{}', ?)").bind(new Date().toISOString()).run();
    const { status, body } = await fetchRuns('submission-2');
    expect(status).toBe(200);
    expect(body.analysis).toBeNull();
  });
});

describe('stored coding role settings', () => {
  it('fails before any GitHub call when a stored role still holds a glob, naming the fix', async () => {
    await seed({ distillState: 'done', evidenceRevision: 1, analyzedEvidenceRevision: 1 });
    const stored = { roles: [{ ...role, coding: { ...role.coding, allowedPaths: ['src/*.ts'] } }] };
    await db.prepare("UPDATE projects SET ai_settings = ? WHERE id = 'project-1'").bind(JSON.stringify(stored)).run();
    stubGithub();
    await expect(createCodingRun(environment(), ownerId, 'submission-1', 'fixer')).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/glob patterns are not supported/) });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('reads a stored trailing glob as the bare directory', async () => {
    await seed({ distillState: 'done', evidenceRevision: 1, analyzedEvidenceRevision: 1 });
    await makeInternal();
    const stored = { roles: [{ ...role, coding: { ...role.coding, allowedPaths: ['src/checkout/**'] } }] };
    await db.prepare("UPDATE projects SET ai_settings = ? WHERE id = 'project-1'").bind(JSON.stringify(stored)).run();
    stubGithub();
    const run = await createCodingRun(environment(), ownerId, 'submission-1', 'fixer');
    expect(JSON.parse(run.role_json).coding.allowedPaths).toEqual(['src/checkout']);
  });
});
