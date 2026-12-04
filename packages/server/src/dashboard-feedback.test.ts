import { afterEach, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createApp } from './index';
import { createTestD1, seedUser } from './test-members';
import { dashboardFeedbackProjectId, dashboardFeedbackWidget, refusesCaptures, siteFeedbackKey } from './dashboard-feedback';
import type { Env } from './types';

const BASE = 'http://localhost:8787';
const SECRET = 'dashboard-feedback-test-secret-0123456789abcdef';
const PROJECT = 'feedback-project';

async function insertProject(db: D1Database, id: string, ownerId: string): Promise<void> {
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind(id, ownerId, 'Feedback', new Date().toISOString()).run();
}

async function insertToken(db: D1Database, projectId: string, token: string, options: { mode?: string; revoked?: boolean; createdAt?: string } = {}): Promise<void> {
  await db
    .prepare('INSERT INTO app_tokens (id, project_id, token, name, mode, created_at, revoked_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), projectId, token, 'token', options.mode ?? 'passive', options.createdAt ?? new Date().toISOString(), options.revoked ? new Date().toISOString() : null)
    .run();
}

describe('dashboardFeedbackProjectId', () => {
  it('trims the value and treats empty or absent as off', () => {
    expect(dashboardFeedbackProjectId({ DASHBOARD_FEEDBACK_PROJECT_ID: undefined })).toBeNull();
    expect(dashboardFeedbackProjectId({ DASHBOARD_FEEDBACK_PROJECT_ID: '' })).toBeNull();
    expect(dashboardFeedbackProjectId({ DASHBOARD_FEEDBACK_PROJECT_ID: '  ' })).toBeNull();
    expect(dashboardFeedbackProjectId({ DASHBOARD_FEEDBACK_PROJECT_ID: ' p1 ' })).toBe('p1');
  });
});

describe('dashboardFeedbackWidget', () => {
  it('returns the oldest passive token whoever owns the project', async () => {
    const db = await createTestD1();
    const owner = await seedUser(db, 'owner@x.test', 'password123', 'Owner');
    await insertProject(db, PROJECT, owner);
    await insertToken(db, PROJECT, 'pk_test-newer', { createdAt: '2026-10-02T00:00:00.000Z' });
    await insertToken(db, PROJECT, 'pk_test-older', { createdAt: '2026-10-01T00:00:00.000Z' });
    expect(await dashboardFeedbackWidget({ DB: db, DASHBOARD_FEEDBACK_PROJECT_ID: PROJECT })).toEqual({ apiKey: 'pk_test-older' });
  });

  it('skips revoked and test-session tokens', async () => {
    const db = await createTestD1();
    const owner = await seedUser(db, 'owner@x.test', 'password123', 'Owner');
    await insertProject(db, PROJECT, owner);
    await insertToken(db, PROJECT, 'pk_test-revoked', { revoked: true, createdAt: '2026-10-01T00:00:00.000Z' });
    await insertToken(db, PROJECT, 'pk_test-session', { mode: 'active', createdAt: '2026-10-01T00:00:01.000Z' });
    const env = { DB: db, DASHBOARD_FEEDBACK_PROJECT_ID: PROJECT };
    expect(await dashboardFeedbackWidget(env)).toBeNull();
    await insertToken(db, PROJECT, 'pk_test-live', { createdAt: '2026-10-03T00:00:00.000Z' });
    expect(await dashboardFeedbackWidget(env)).toEqual({ apiKey: 'pk_test-live' });
  });

  it('returns null when the variable is unset or the project has no passive token', async () => {
    const db = await createTestD1();
    const owner = await seedUser(db, 'owner@x.test', 'password123', 'Owner');
    await insertProject(db, PROJECT, owner);
    expect(await dashboardFeedbackWidget({ DB: db, DASHBOARD_FEEDBACK_PROJECT_ID: PROJECT })).toBeNull();
    await insertToken(db, PROJECT, 'pk_test-owned');
    expect(await dashboardFeedbackWidget({ DB: db, DASHBOARD_FEEDBACK_PROJECT_ID: undefined })).toBeNull();
    expect(await dashboardFeedbackWidget({ DB: db, DASHBOARD_FEEDBACK_PROJECT_ID: ' ' })).toBeNull();
  });
});

describe('siteFeedbackKey', () => {
  it('returns only the oldest passive key string', async () => {
    const db = await createTestD1();
    const owner = await seedUser(db, 'owner@x.test', 'password123', 'Owner');
    await insertProject(db, PROJECT, owner);
    await insertToken(db, PROJECT, 'pk_test-newer', { createdAt: '2026-10-02T00:00:00.000Z' });
    await insertToken(db, PROJECT, 'pk_test-older', { createdAt: '2026-10-01T00:00:00.000Z' });
    expect(await siteFeedbackKey({ DB: db, DASHBOARD_FEEDBACK_PROJECT_ID: PROJECT })).toBe('pk_test-older');
    expect(await siteFeedbackKey({ DB: db, DASHBOARD_FEEDBACK_PROJECT_ID: undefined })).toBeNull();
  });
});

describe('refusesCaptures', () => {
  it('is true only for the configured project', () => {
    expect(refusesCaptures({ DASHBOARD_FEEDBACK_PROJECT_ID: 'demo' }, 'demo')).toBe(true);
    expect(refusesCaptures({ DASHBOARD_FEEDBACK_PROJECT_ID: ' demo ' }, 'demo')).toBe(true);
    expect(refusesCaptures({ DASHBOARD_FEEDBACK_PROJECT_ID: 'demo' }, 'other')).toBe(false);
    expect(refusesCaptures({ DASHBOARD_FEEDBACK_PROJECT_ID: undefined }, 'demo')).toBe(false);
    expect(refusesCaptures({ DASHBOARD_FEEDBACK_PROJECT_ID: '' }, '')).toBe(false);
  });
});

describe('GET /api/account/access feedbackWidget', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function fixture(options: { operator?: boolean; ownsProject?: boolean; flag?: string | undefined; token?: boolean } = {}) {
    const db = await createTestD1();
    const userId = await seedUser(db, 'operator@x.test', 'password123', 'Operator');
    const otherId = await seedUser(db, 'other@x.test', 'password123', 'Other');
    await insertProject(db, PROJECT, options.ownsProject === false ? otherId : userId);
    if (options.token !== false) await insertToken(db, PROJECT, 'pk_test-route-widget');
    const env = {
      DB: db,
      AUTH_SECRET: SECRET,
      APP_BASE_URL: BASE,
      OPERATOR_USER_IDS: options.operator === false ? otherId : userId,
      DASHBOARD_FEEDBACK_PROJECT_ID: 'flag' in options ? options.flag : PROJECT
    } as unknown as Env;
    const app = createApp();
    const signIn = await app.request('/api/auth/sign-in/email', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'operator@x.test', password: 'password123' }) }, env);
    expect(signIn.status).toBe(200);
    const cookie = signIn.headers.get('set-cookie')!.split(';')[0];
    const read = async (): Promise<Record<string, unknown>> => {
      const res = await app.request('/api/account/access', { headers: { cookie } }, env);
      expect(res.status).toBe(200);
      return (await res.json()) as Record<string, unknown>;
    };
    const readPublic = async (): Promise<Response> => app.request('/api/site-feedback-key', {}, env);
    return { db, userId, otherId, read, readPublic };
  }

  it('gives an operator who owns the project the key', async () => {
    const { read } = await fixture();
    expect((await read()).feedbackWidget).toEqual({ apiKey: 'pk_test-route-widget' });
  });

  it('gives a non-operator owner the key', async () => {
    const { read } = await fixture({ operator: false });
    const body = await read();
    expect(body.operator).toBe(false);
    expect(body.feedbackWidget).toEqual({ apiKey: 'pk_test-route-widget' });
  });

  it('gives a user who does not own the project the key', async () => {
    const { read } = await fixture({ ownsProject: false, operator: false });
    expect((await read()).feedbackWidget).toEqual({ apiKey: 'pk_test-route-widget' });
  });

  it('gives a workspace member the key', async () => {
    const { db, userId, otherId, read } = await fixture();
    const now = new Date().toISOString();
    await db
      .prepare("INSERT INTO workspace_members (id, owner_id, user_id, email, role, status, invited_at, accepted_at) VALUES (?, ?, ?, 'you@example.com', 'member', 'active', ?, ?)")
      .bind(crypto.randomUUID(), otherId, userId, now, now)
      .run();
    const body = await read();
    expect(body.workspaceRole).toBe('member');
    expect(body.feedbackWidget).toEqual({ apiKey: 'pk_test-route-widget' });
  });

  it('gives null when the variable is unset or there is no passive token', async () => {
    expect((await (await fixture({ flag: undefined })).read()).feedbackWidget).toBeNull();
    expect((await (await fixture({ token: false })).read()).feedbackWidget).toBeNull();
  });

  it('gives null and logs only the event name when the token lookup fails', async () => {
    const { db, read } = await fixture();
    await db.prepare('DROP TABLE app_tokens').run();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const body = await read();
    expect(body).toHaveProperty('feedbackWidget');
    expect(body.feedbackWidget).toBeNull();
    const lines = errors.mock.calls.map((call) => String(call[0]));
    expect(lines).toContain(JSON.stringify({ event: 'dashboard_feedback.lookup_failed' }));
    expect(lines.join('\n')).not.toContain('pk_');
  });

  it('serves the public site key without a session, cached for five minutes', async () => {
    const { readPublic } = await fixture();
    const res = await readPublic();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=300');
    expect(await res.json()).toEqual({ apiKey: 'pk_test-route-widget' });
  });

  it('answers 204 for the public site key when the variable is unset or no passive token exists', async () => {
    const unset = await (await fixture({ flag: undefined })).readPublic();
    expect(unset.status).toBe(204);
    const none = await (await fixture({ token: false })).readPublic();
    expect(none.status).toBe(204);
  });
});
