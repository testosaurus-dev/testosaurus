import { describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { SANDBOX_BILLING_ENV, createTestD1, seedUser } from './test-members';
import { setResourceSettings } from './db/metering';
import { addTopupCredit, applyPlanSync } from './db/billing';
import { projectsRouter } from './projects';
import { dashboardRoutes } from './dashboard';
import { managementKeysRoutes } from './management-keys';
import { createApp } from './index';
import { runDistillation } from './distill-pipeline';

type ActivationRow = {
  user_id: string | null;
  project_id: string | null;
  event: string;
  meta_json: string;
};

function sessionAuth(userId: string, email: string) {
  return {
    api: {
      getSession: vi.fn().mockResolvedValue({
        user: { id: userId, email },
        session: { id: 's1', expiresAt: new Date() }
      })
    }
  } as never;
}

const limiter = { limit: async () => ({ success: true }) };
const jsonHeaders = { 'content-type': 'application/json' };

async function insertOwnedProject(db: D1Database, projectId: string, ownerId: string): Promise<void> {
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)')
    .bind(projectId, ownerId, 'P', new Date().toISOString())
    .run();
}

async function insertSubmission(db: D1Database, submissionId: string, projectId: string): Promise<void> {
  await db.prepare(
    "INSERT INTO submissions (id, project, client_key, raw, context, distill_state, created_at) VALUES (?, ?, ?, ?, ?, 'pending', ?)"
  )
    .bind(submissionId, projectId, 'tok1', 'feedback', JSON.stringify(context), new Date().toISOString())
    .run();
}

async function listEvents(db: D1Database, event: string): Promise<ActivationRow[]> {
  const rows = await db.prepare('SELECT user_id, project_id, event, meta_json FROM activation_events WHERE event = ?')
    .bind(event)
    .all<ActivationRow>();
  return rows.results;
}

function throwingOnActivation(db: D1Database): D1Database {
  return new Proxy(db, {
    get(target, prop) {
      if (prop === 'prepare') {
        return (sql: string) => {
          if (sql.includes('INTO activation_events')) throw new Error('activation write failed');
          return target.prepare(sql);
        };
      }
      const value = Reflect.get(target, prop);
      return typeof value === 'function' ? value.bind(target) : value;
    }
  }) as D1Database;
}

const context = {
  url: 'https://app.example.com/checkout',
  title: 'Checkout',
  userAgent: 'Mozilla/5.0',
  viewport: { width: 1440, height: 900 },
  language: 'en-US',
  console: []
};

const turnstileTestSecret = '1x0000000000000000000000000000000AA';

const distillOkContent = '{"title":"Checkout broken","category":"bug","severity":"low","summary":"Could not pay","steps":["clicked"]}';

function okDistillFetch() {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: distillOkContent } }] }), { status: 200 })));
}

function submitEnv(db: D1Database): Record<string, unknown> {
  return { DB: db, SCREENSHOTS: {}, RATE_LIMITER: limiter, SUBMIT_LIMITER: limiter, DISTILL_QUEUE: { send: async () => undefined }, ...SANDBOX_BILLING_ENV };
}

function distillEnv(db: D1Database): Record<string, unknown> {
  return {
    DB: db,
    SCREENSHOTS: { get: async () => null },
    RATE_LIMITER: limiter,
    DISTILL_QUEUE: { send: async () => undefined },
    LLM_GATEWAY_BASE_URL: 'https://gw.example.com/v1',
    LLM_GATEWAY_KEY: 'sk-test',
    LLM_DEFAULT_MODEL: 'openai/gpt-4o-mini'
  };
}

async function seedSubmitProject(db: D1Database, projectId: string, ownerId: string, token: string): Promise<void> {
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, domains, turnstile_secret) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(projectId, ownerId, 'P', new Date().toISOString(), 'localhost', turnstileTestSecret)
    .run();
  await db.prepare('INSERT INTO app_tokens (id, project_id, token, name, mode, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), projectId, token, 't', 'passive', new Date().toISOString())
    .run();
}

async function submitFeedback(env: unknown, token: string, raw: string): Promise<Response> {
  return createApp().request('/api/submit', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': token, origin: 'http://localhost:5173' },
    body: JSON.stringify({ raw, turnstileToken: 'test-token', context })
  }, env as never);
}

describe('project_created activation', () => {
  it('records a project_created event when a project is created', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'act-p@x.test', 'password123', 'AP');
    const res = await projectsRouter(sessionAuth(ownerId, 'act-p@x.test')).request(
      '/projects',
      { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ name: 'P' }) },
      { DB: db } as never
    );
    expect(res.status).toBe(201);
    const rows = await listEvents(db, 'project_created');
    expect(rows.length).toBe(1);
    expect(rows[0].user_id).toBe(ownerId);
    expect(rows[0].project_id).toBeTruthy();
    expect(rows[0].meta_json).toBe('{}');
  });

  it('still creates the project when the activation write fails', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'act-pf@x.test', 'password123', 'APF');
    const res = await projectsRouter(sessionAuth(ownerId, 'act-pf@x.test')).request(
      '/projects',
      { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ name: 'P' }) },
      { DB: throwingOnActivation(db) } as never
    );
    expect(res.status).toBe(201);
    expect((await listEvents(db, 'project_created')).length).toBe(0);
    const project = (await db.prepare('SELECT id FROM projects WHERE owner_id = ?').bind(ownerId).first()) as { id: string } | null;
    expect(project?.id).toBeTruthy();
  });
});

describe('token_minted activation', () => {
  it('records a token_minted event when a token is created', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'act-t@x.test', 'password123', 'AT');
    await insertOwnedProject(db, 'p1', ownerId);
    const res = await projectsRouter(sessionAuth(ownerId, 'act-t@x.test')).request(
      '/projects/p1/tokens',
      { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ name: 't1' }) },
      { DB: db } as never
    );
    expect(res.status).toBe(201);
    const rows = await listEvents(db, 'token_minted');
    expect(rows.length).toBe(1);
    expect(rows[0].user_id).toBe(ownerId);
    expect(rows[0].project_id).toBe('p1');
  });
});

describe('first_resolve activation', () => {
  it('records first_resolve exactly once across two resolved submissions', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'act-r@x.test', 'password123', 'AR');
    await insertOwnedProject(db, 'p1', ownerId);
    await insertSubmission(db, 's1', 'p1');
    await insertSubmission(db, 's2', 'p1');
    const router = dashboardRoutes(sessionAuth(ownerId, 'act-r@x.test'));
    const first = await router.request(
      '/submissions/s1/status',
      { method: 'PATCH', headers: jsonHeaders, body: JSON.stringify({ status: 'resolved' }) },
      { DB: db } as never
    );
    expect(first.status).toBe(200);
    const second = await router.request(
      '/submissions/s2/status',
      { method: 'PATCH', headers: jsonHeaders, body: JSON.stringify({ status: 'resolved' }) },
      { DB: db } as never
    );
    expect(second.status).toBe(200);
    const rows = await listEvents(db, 'first_resolve');
    expect(rows.length).toBe(1);
    expect(rows[0].user_id).toBe(ownerId);
    expect(rows[0].project_id).toBe('p1');
    expect(JSON.parse(rows[0].meta_json)).toEqual({ projectId: 'p1' });
  });

  it('does not record first_resolve when dismissing', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'act-d@x.test', 'password123', 'AD');
    await insertOwnedProject(db, 'p1', ownerId);
    await insertSubmission(db, 's1', 'p1');
    const res = await dashboardRoutes(sessionAuth(ownerId, 'act-d@x.test')).request(
      '/submissions/s1/status',
      { method: 'PATCH', headers: jsonHeaders, body: JSON.stringify({ status: 'dismissed' }) },
      { DB: db } as never
    );
    expect(res.status).toBe(200);
    expect((await listEvents(db, 'first_resolve')).length).toBe(0);
  });
});

describe('mcp_key_created activation', () => {
  it('records an mcp_key_created event when a management key is minted', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'act-m@x.test', 'password123', 'AM');
    const res = await managementKeysRoutes(sessionAuth(ownerId, 'act-m@x.test')).request(
      '/management/keys',
      { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ name: 'ci' }) },
      { DB: db, MINT_LIMITER: limiter } as never
    );
    expect(res.status).toBe(201);
    const rows = await listEvents(db, 'mcp_key_created');
    expect(rows.length).toBe(1);
    expect(rows[0].user_id).toBe(ownerId);
    expect(rows[0].project_id).toBeNull();
    expect(rows[0].meta_json).toBe('{}');
  });
});

describe('first_submit activation', () => {
  it('records first_submit exactly once for the owner across two accepted submissions including an overage submission', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'act-s@x.test', 'password123', 'AS');
    await seedSubmitProject(db, 'p1', ownerId, 'pk_s1');
    await applyPlanSync(db, ownerId, 'pro', 'sub_activation');
    await addTopupCredit(db, ownerId, 1_000_000, 'cs_activation');
    await setResourceSettings(db, ownerId, 'submissions', { overageAllowed: true });
    const env = { ...submitEnv(db), PLAN_SUBMISSION_LIMIT_PRO: '1' };
    expect((await submitFeedback(env, 'pk_s1', 'first bug')).status).toBe(201);
    expect((await submitFeedback(env, 'pk_s1', 'second bug')).status).toBe(201);
    const rows = await listEvents(db, 'first_submit');
    expect(rows.length).toBe(1);
    expect(rows[0].user_id).toBe(ownerId);
    expect(rows[0].project_id).toBe('p1');
    expect(JSON.parse(rows[0].meta_json)).toEqual({ projectId: 'p1' });
    const usage = (await db.prepare('SELECT submissions, overage_submissions FROM usage_periods WHERE user_id = ?').bind(ownerId).first()) as { submissions?: unknown; overage_submissions?: unknown } | null;
    expect(Number(usage?.submissions)).toBe(2);
    expect(Number(usage?.overage_submissions)).toBe(1);
  });

  it('still accepts the submission when the activation write fails', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'act-sf@x.test', 'password123', 'ASF');
    await seedSubmitProject(db, 'p1', ownerId, 'pk_s2');
    const env = submitEnv(throwingOnActivation(db));
    const res = await submitFeedback(env, 'pk_s2', 'the button is broken');
    expect(res.status).toBe(201);
    expect((await listEvents(db, 'first_submit')).length).toBe(0);
    const stored = (await db.prepare('SELECT id FROM submissions WHERE project = ?').bind('p1').first()) as { id?: string } | null;
    expect(stored?.id).toBeTruthy();
  });
});

describe('first_distill activation', () => {
  it('records first_distill exactly once for the owner when distillation succeeds, including on redelivery', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'act-dd@x.test', 'password123', 'ADD');
    await db.prepare("UPDATE user SET plan = 'pro' WHERE id = ?").bind(ownerId).run();
    await insertOwnedProject(db, 'p1', ownerId);
    await insertSubmission(db, 's1', 'p1');
    okDistillFetch();
    const env = distillEnv(db);
    const message = { id: 's1', raw: 'feedback', context };
    expect(await runDistillation(message, env as never)).toEqual({ action: 'ack' });
    expect(await runDistillation(message, env as never)).toEqual({ action: 'ack' });
    vi.unstubAllGlobals();
    const rows = await listEvents(db, 'first_distill');
    expect(rows.length).toBe(1);
    expect(rows[0].user_id).toBe(ownerId);
    expect(rows[0].project_id).toBe('p1');
    expect(JSON.parse(rows[0].meta_json)).toEqual({ projectId: 'p1' });
    const state = (await db.prepare('SELECT distill_state FROM submissions WHERE id = ?').bind('s1').first()) as { distill_state?: string } | null;
    expect(state?.distill_state).toBe('done');
  });

  it('still completes distillation when the activation write fails', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'act-df@x.test', 'password123', 'ADF');
    await db.prepare("UPDATE user SET plan = 'pro' WHERE id = ?").bind(ownerId).run();
    await insertOwnedProject(db, 'p1', ownerId);
    await insertSubmission(db, 's1', 'p1');
    okDistillFetch();
    const outcome = await runDistillation({ id: 's1', raw: 'feedback', context }, distillEnv(throwingOnActivation(db)) as never);
    vi.unstubAllGlobals();
    expect(outcome).toEqual({ action: 'ack' });
    expect((await listEvents(db, 'first_distill')).length).toBe(0);
    const state = (await db.prepare('SELECT distill_state FROM submissions WHERE id = ?').bind('s1').first()) as { distill_state?: string } | null;
    expect(state?.distill_state).toBe('done');
  });
});
