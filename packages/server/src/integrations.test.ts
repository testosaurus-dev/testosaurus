import { describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { integrationsRouter, encryptSecret, decryptSecret, maskToken, buildIssueBody, buildAuthorizeUrl, exchangeCode } from './integrations';
import { acquireProjectIssueLease, attachSubmissionToIssue, releaseProjectIssueLease } from './db/issue-groups';
import { createTestD1 } from './test-env';

const AUTH_SECRET = 'test-secret';

const session = { user: { id: 'u1', email: 'a@x.test' }, session: { id: 's1', expiresAt: new Date() } };
const auth = { api: { getSession: vi.fn().mockResolvedValue(session) } } as never;
const noSession = { api: { getSession: vi.fn().mockResolvedValue(null) } } as never;

type LinearFixture = 'standard' | 'no-team' | 'none' | 'corrupt' | { teamId?: string; expiresAt?: number };

type GithubFixture = 'standard' | 'none' | 'corrupt' | 'repo-only' | 'coding';

async function githubConfigJson(github: Exclude<GithubFixture, 'none'>): Promise<string> {
  if (github === 'corrupt') return '{not json';
  const scopes = github === 'repo-only' ? { scopes: ['repo'] } : github === 'coding' ? { scopes: ['repo', 'workflow'] } : {};
  return JSON.stringify({ tokenEnc: await encryptSecret('gho_secret', { AUTH_SECRET } as never), tokenLast4: 'cret', ...scopes });
}

async function linearConfigJson(linear: Exclude<LinearFixture, 'none'>): Promise<string> {
  if (linear === 'corrupt') return '{not json';
  const fixture = typeof linear === 'object' ? linear : {};
  const teamId = linear === 'no-team' ? undefined : fixture.teamId ?? 'lin_team_1';
  const expiresAt = fixture.expiresAt ?? Date.now() + 24 * 60 * 60 * 1000;
  return JSON.stringify({
    tokenEnc: await encryptSecret('lin_access_1234', { AUTH_SECRET } as never),
    refreshEnc: await encryptSecret('lin_refresh_5678', { AUTH_SECRET } as never),
    expiresAt,
    teamId,
    tokenLast4: '1234'
  });
}

function baseEnv(
  rows: Record<string, Record<string, unknown>> = {},
  github: GithubFixture = 'standard',
  linear: LinearFixture = 'none',
  overrides: Record<string, unknown> = {}
) {
  const calls: Array<{ sql: string; args: unknown[] }> = [];
  const db = {
    prepare(sql: string) {
      return {
        bind(...args: unknown[]) {
          return {
            async run() {
              calls.push({ sql, args });
              return { meta: { changes: 1 } };
            },
            async first() {
              calls.push({ sql, args });
              // findIntegrationConfig binds kind as a param: SELECT config ... WHERE owner_id = ? AND kind = ?
              const boundKind = sql.includes('FROM integrations') && sql.includes('kind = ?') ? args[1] : sql.match(/kind = '(\w+)'/)?.[1];
              if (boundKind === 'github') return github === 'none' ? null : { config: await githubConfigJson(github) };
              if (boundKind === 'linear') return linear === 'none' ? null : { config: await linearConfigJson(linear) };
              const hit = Object.entries(rows).find(([key]) => sql.includes(key));
              return hit?.[1] ?? null;
            },
            async all() {
              calls.push({ sql, args });
              return { results: [] };
            }
          };
        }
      };
    }
  };
  return {
    env: { DB: db, AUTH_SECRET, APP_BASE_URL: 'https://t.test', GH_CLIENT_ID: 'gh_client', GH_CLIENT_SECRET: 'gh_secret', LIN_CLIENT_ID: 'lin_client', LIN_CLIENT_SECRET: 'lin_secret', ...overrides } as never,
    calls
  };
}

interface RaiseSeed {
  raw: string;
  distilled: string | null;
  status?: string;
  raised_ref?: string | null;
  github_repo?: string | null;
  github_labels?: string | null;
  linear_team_id?: string | null;
}

const reportContext = { url: 'https://app.example.com/cart', title: 'Cart', userAgent: 'vitest', viewport: { width: 1280, height: 720 }, language: 'en', console: [] };

async function raiseEnv(seed: RaiseSeed, github: 'standard' | 'none' = 'standard', linear: LinearFixture = 'none') {
  const db = await createTestD1();
  const now = new Date().toISOString();
  await db.prepare('INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)').bind('u1', 'Owner', 'a@x.test', now, now).run();
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, github_repo, github_labels, linear_team_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind('p1', 'u1', 'Demo', now, seed.github_repo ?? null, seed.github_labels ?? null, seed.linear_team_id ?? null)
    .run();
  await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, distilled, distill_state, status, raised_ref, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind('s1', 'p1', 'tok_p1', seed.raw, JSON.stringify(reportContext), seed.distilled, seed.distilled ? 'done' : 'pending', seed.status ?? 'new', seed.raised_ref ?? null, now)
    .run();
  if (github !== 'none') await db.prepare('INSERT INTO integrations (owner_id, kind, config, created_at) VALUES (?, ?, ?, ?)').bind('u1', 'github', await githubConfigJson(github), now).run();
  if (linear !== 'none') await db.prepare('INSERT INTO integrations (owner_id, kind, config, created_at) VALUES (?, ?, ?, ?)').bind('u1', 'linear', await linearConfigJson(linear), now).run();
  return {
    env: { DB: db, AUTH_SECRET, APP_BASE_URL: 'https://t.test', GH_CLIENT_ID: 'gh_client', GH_CLIENT_SECRET: 'gh_secret', LIN_CLIENT_ID: 'lin_client', LIN_CLIENT_SECRET: 'lin_secret' } as never,
    db
  };
}

async function seedPendingLink(db: D1Database, provider: 'github' | 'linear', destination: string): Promise<void> {
  const now = new Date().toISOString();
  await db.prepare("INSERT INTO issue_groups (id, project_id, representative_submission_id, status, created_at, last_seen_at) VALUES ('g1', 'p1', 's1', 'new', ?, ?)").bind(now, now).run();
  await db.prepare("UPDATE submissions SET issue_id = 'g1' WHERE id = 's1'").run();
  await db.prepare("INSERT INTO issue_links (issue_id, provider, destination, state, claim_token, created_at, updated_at) VALUES ('g1', ?, ?, 'creating', 'claim-1', ?, ?)").bind(provider, destination, now, now).run();
}

async function seedCreatedLink(db: D1Database, provider: 'github' | 'linear', destination: string, url: string, issueStatus: string): Promise<void> {
  const now = new Date().toISOString();
  await db.prepare("INSERT INTO issue_groups (id, project_id, representative_submission_id, status, created_at, last_seen_at) VALUES ('g1', 'p1', 's1', ?, ?, ?)").bind(issueStatus, now, now).run();
  await db.prepare('UPDATE submissions SET issue_id = ?, status = ? WHERE id = ?').bind('g1', issueStatus, 's1').run();
  await db.prepare("INSERT INTO issue_links (issue_id, provider, destination, state, url, created_at, updated_at) VALUES ('g1', ?, ?, 'created', ?, ?, ?)").bind(provider, destination, url, now, now).run();
}

async function submissionState(db: D1Database) {
  return db.prepare('SELECT status, raised_ref FROM submissions WHERE id = ?').bind('s1').first<{ status: string; raised_ref: string | null }>();
}

async function issueLinkStates(db: D1Database) {
  return (await db.prepare('SELECT provider, destination, state, url FROM issue_links ORDER BY provider, destination').all<{ provider: string; destination: string; state: string; url: string | null }>()).results;
}

async function startOAuthFlow(env: never) {
  const connect = await integrationsRouter(auth as never).request('/integrations/github/connect', {}, env);
  const location = connect.headers.get('location') ?? '';
  const state = new URL(location).searchParams.get('state') ?? '';
  const cookie = (connect.headers.get('set-cookie') ?? '').split(';')[0];
  return { location, state, cookie };
}

describe('github integration', () => {
  it('returns 401 without a session', async () => {
    const { env } = baseEnv();
    const res = await integrationsRouter(noSession as never).request('/integrations', {}, env);
    expect(res.status).toBe(401);
  });

  it('encrypt/decrypt round-trips and masks', async () => {
    const enc = await encryptSecret('gho_abcdef', { AUTH_SECRET: 'k' } as never);
    expect(await decryptSecret(enc, { AUTH_SECRET: 'k' } as never)).toBe('gho_abcdef');
    expect(enc).not.toContain('gho_abcdef');
    expect(maskToken('gho_abcdef', 'gh')).toBe('gh:\u2022\u2022\u2022\u2022\u2022\u2022cdef');
    expect(maskToken('lin_access_1234', 'lin')).toBe('lin:\u2022\u2022\u2022\u2022\u2022\u20221234');
  });

  it('GET returns configured github with a masked token', async () => {
    const { env } = baseEnv();
    const res = await integrationsRouter(auth as never).request('/integrations', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { configured: string; github: { maskedToken: string } | null; linear: { maskedToken: string } | null };
    expect(body.configured).toBe('github');
    expect(body.github!.maskedToken).not.toContain('gho_secret');
    expect(body.linear).toBeNull();
  });

  it.each([
    ['repo-only', ['repo']],
    ['coding', ['repo', 'workflow']],
    ['standard', []]
  ] as const)('GET lists the granted GitHub scopes for a %s connection', async (fixture, scopes) => {
    const { env } = baseEnv({}, fixture);
    const res = await integrationsRouter(auth as never).request('/integrations', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { github: { maskedToken: string; scopes: string[] } | null };
    expect(body.github?.scopes).toEqual(scopes);
    expect(JSON.stringify(body)).not.toContain('gho_secret');
  });

  it('GET returns null config when no integration row exists', async () => {
    const { env } = baseEnv({}, 'none', 'none');
    const res = await integrationsRouter(auth as never).request('/integrations', {}, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ configured: null, github: null, linear: null });
  });

  it('connect redirects to GitHub authorize with a state cookie', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env } = baseEnv();
    const { location, state, cookie } = await startOAuthFlow(env);
    expect(location.startsWith('https://github.com/login/oauth/authorize?')).toBe(true);
    expect(location).toContain('client_id=gh_client');
    expect(location).toContain('scope=repo');
    expect(state).toMatch(/^[0-9a-f]{32}$/);
    expect(cookie.startsWith('ts_gh_state=')).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('connect asks GitHub only for the repo scope by default', async () => {
    const { env } = baseEnv();
    const { location } = await startOAuthFlow(env);
    expect(new URL(location).searchParams.get('scope')).toBe('repo');
  });

  it('connect asks GitHub for repo and workflow when coding is requested', async () => {
    const { env } = baseEnv();
    const res = await integrationsRouter(auth as never).request('/integrations/github/connect?coding=1', {}, env);
    expect(new URL(res.headers.get('location') ?? '').searchParams.get('scope')).toBe('repo workflow');
  });

  it('connect ignores any other coding value', async () => {
    const { env } = baseEnv();
    const res = await integrationsRouter(auth as never).request('/integrations/github/connect?coding=yes', {}, env);
    expect(new URL(res.headers.get('location') ?? '').searchParams.get('scope')).toBe('repo');
  });

  it('connect returns 503 when OAuth secrets are missing', async () => {
    const { env } = baseEnv({}, 'standard', 'none', { GH_CLIENT_ID: undefined, GH_CLIENT_SECRET: undefined });
    const res = await integrationsRouter(auth as never).request('/integrations/github/connect', {}, env);
    expect(res.status).toBe(503);
    expect((await res.json()) as { error: string }).toMatchObject({ error: 'GitHub OAuth is not configured' });
  });

  it('connect returns 503 when APP_BASE_URL is missing', async () => {
    const { env } = baseEnv({}, 'standard', 'none', { APP_BASE_URL: undefined });
    const res = await integrationsRouter(auth as never).request('/integrations/github/connect', {}, env);
    expect(res.status).toBe(503);
    expect((await res.json()) as { error: string }).toMatchObject({ error: 'APP_BASE_URL is not configured' });
  });

  it('connect sets an HttpOnly SameSite=Lax state cookie with Max-Age 600', async () => {
    const { env } = baseEnv();
    const res = await integrationsRouter(auth as never).request('/integrations/github/connect', {}, env);
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).toContain('Max-Age=600');
  });

  it('callback exchanges the code and stores the encrypted token', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ access_token: 'gho_abcdef' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env, calls } = baseEnv();
    const { state, cookie } = await startOAuthFlow(env);
    const res = await integrationsRouter(auth as never).request(`/integrations/github/callback?code=abc123&state=${state}`, { headers: { cookie } }, env);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toContain('gh_connected=1');
    expect(fetchMock).toHaveBeenCalledWith('https://github.com/login/oauth/access_token', expect.objectContaining({ method: 'POST' }));
    const insert = calls.find((c) => c.sql.includes('INSERT INTO integrations'));
    expect(insert).toBeTruthy();
    const stored = JSON.parse(insert!.args[2] as string) as { tokenEnc: string; tokenLast4: string; repo?: unknown };
    expect(stored.tokenEnc).not.toContain('gho_abcdef');
    expect(stored.tokenLast4).toBe('cdef');
    expect(stored.repo).toBeUndefined();
    vi.unstubAllGlobals();
  });

  it.each([
    ['repo', ['repo']],
    ['repo,workflow', ['repo', 'workflow']],
    ['', []]
  ])('callback stores the granted scope %j as %j', async (scope, scopes) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ access_token: 'gho_abcdef', scope }), { status: 200 })));
    const { env, calls } = baseEnv();
    const { state, cookie } = await startOAuthFlow(env);
    await integrationsRouter(auth as never).request(`/integrations/github/callback?code=abc123&state=${state}`, { headers: { cookie } }, env);
    const insert = calls.find((c) => c.sql.includes('INSERT INTO integrations'));
    expect((JSON.parse(insert!.args[2] as string) as { scopes: string[] }).scopes).toEqual(scopes);
    vi.unstubAllGlobals();
  });

  it('callback rejects a mismatched state', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env, calls } = baseEnv();
    const { cookie } = await startOAuthFlow(env);
    const res = await integrationsRouter(auth as never).request('/integrations/github/callback?code=abc123&state=deadbeefdeadbeefdeadbeefdeadbeef', { headers: { cookie } }, env);
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(calls.some((c) => c.sql.includes('INSERT INTO integrations'))).toBe(false);
    vi.unstubAllGlobals();
  });

  it('callback redirects with an error on exchange failure', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'bad_verification_code', error_description: 'The code passed is incorrect' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env, calls } = baseEnv();
    const { state, cookie } = await startOAuthFlow(env);
    const res = await integrationsRouter(auth as never).request(`/integrations/github/callback?code=bad&state=${state}`, { headers: { cookie } }, env);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toContain('gh_error=The%20code%20passed%20is%20incorrect');
    expect(calls.some((c) => c.sql.includes('INSERT INTO integrations'))).toBe(false);
    vi.unstubAllGlobals();
  });

  it('callback redirects with a gh_error when the token exchange throws', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('boom'));
    vi.stubGlobal('fetch', fetchMock);
    const { env } = baseEnv();
    const { state, cookie } = await startOAuthFlow(env);
    const res = await integrationsRouter(auth as never).request(`/integrations/github/callback?code=abc123&state=${state}`, { headers: { cookie } }, env);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toContain('gh_error=github%20authorization%20failed');
    vi.unstubAllGlobals();
  });

  it('callback redirects when the user cancels on GitHub', async () => {
    const { env, calls } = baseEnv();
    const { state, cookie } = await startOAuthFlow(env);
    const res = await integrationsRouter(auth as never).request(`/integrations/github/callback?error=access_denied&state=${state}`, { headers: { cookie } }, env);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toContain('gh_error=access_denied');
    expect(calls.some((c) => c.sql.includes('INSERT INTO integrations'))).toBe(false);
  });

  it('DELETE removes the github integration', async () => {
    const { env, calls } = baseEnv();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    const res = await integrationsRouter(auth as never).request('/integrations/github', { method: 'DELETE' }, env);
    expect(res.status).toBe(200);
    expect(calls.some((c) => c.sql.includes('DELETE FROM integrations'))).toBe(true);
    vi.unstubAllGlobals();
  });

  it('DELETE revokes the whole GitHub grant for the stored token after removing it', async () => {
    const { env } = baseEnv();
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    const res = await integrationsRouter(auth as never).request('/integrations/github', { method: 'DELETE' }, env);
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.github.com/applications/gh_client/grant');
    expect(init.method).toBe('DELETE');
    expect(JSON.parse(String(init.body))).toEqual({ access_token: 'gho_secret' });
    expect((init.headers as Record<string, string>).authorization).toBe(`Basic ${btoa('gh_client:gh_secret')}`);
    vi.unstubAllGlobals();
  });

  it('DELETE still succeeds when the github revoke fails', async () => {
    const { env, calls } = baseEnv();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));
    const res = await integrationsRouter(auth as never).request('/integrations/github', { method: 'DELETE' }, env);
    expect(res.status).toBe(200);
    expect(calls.some((c) => c.sql.includes('DELETE FROM integrations'))).toBe(true);
    vi.unstubAllGlobals();
  });

  it('raise creates the issue and marks the submission raised', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ html_url: 'https://github.com/a/b/issues/1' }), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env, db } = await raiseEnv({ raw: 'the bug', distilled: '{"title":"Checkout broken","summary":"Could not pay","steps":["clicked","nothing"],"severity":"high","category":"bug"}', github_repo: 'a/b', github_labels: 'bug' });
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1' }) }, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; url: string };
    expect(body.url).toBe('https://github.com/a/b/issues/1');
    expect(await submissionState(db)).toEqual({ status: 'raised', raised_ref: 'https://github.com/a/b/issues/1' });
    expect(fetchMock).toHaveBeenCalledWith('https://api.github.com/repos/a/b/issues', expect.objectContaining({ method: 'POST' }));
    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse((init as RequestInit).body as string).title).toBe('Checkout broken');
    vi.unstubAllGlobals();
  });

  it('raise falls back to the raw snippet for the title when distilled is null', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ html_url: 'https://github.com/a/b/issues/1' }), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const raw = 'a'.repeat(120);
    const { env } = await raiseEnv({ raw, distilled: null, github_repo: 'a/b' });
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1' }) }, env);
    expect(res.status).toBe(200);
    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse((init as RequestInit).body as string).title).toBe(`${raw.slice(0, 71)}\u2026`);
    vi.unstubAllGlobals();
  });

  it('raise returns 400 when the distilled JSON is corrupt', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env, calls } = baseEnv({ 'SELECT submissions.raw': { raw: 'the bug', context: '{}', distilled: '{not json', project: 'Demo', github_repo: 'a/b' } });
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1' }) }, env);
    expect(res.status).toBe(400);
    expect((await res.json()) as { error: string }).toMatchObject({ error: 'invalid submission data' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(calls.some((c) => c.sql.includes('UPDATE submissions'))).toBe(false);
    vi.unstubAllGlobals();
  });

  it('raise returns the existing issue URL when the submission is already raised', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ html_url: 'https://github.com/a/b/issues/10', number: 10 }), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env, db } = await raiseEnv({ raw: 'the bug', distilled: null, status: 'raised', raised_ref: 'https://github.com/a/b/issues/9', github_repo: 'a/b' });
    try {
      const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1' }) }, env);
      expect(res.status).toBe(200);
      const body = (await res.json()) as { ok: boolean; url: string };
      expect(body.url).toBe('https://github.com/a/b/issues/9');
      expect(fetchMock).not.toHaveBeenCalled();
      expect(await submissionState(db)).toEqual({ status: 'raised', raised_ref: 'https://github.com/a/b/issues/9' });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('raise returns the existing tracker link when the issue was already raised to the same repo', async () => {
    const firstFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ html_url: 'https://github.com/a/b/issues/1', number: 1 }), { status: 201 }));
    vi.stubGlobal('fetch', firstFetch);
    const { env, db } = await raiseEnv({ raw: 'the bug', distilled: null, github_repo: 'a/b' });
    const first = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1' }) }, env);
    expect(first.status).toBe(200);
    const secondFetch = vi.fn();
    vi.stubGlobal('fetch', secondFetch);
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1' }) }, env);
    expect(res.status).toBe(200);
    expect((await res.json()) as { ok: boolean; url: string; status: string }).toEqual({ ok: true, url: 'https://github.com/a/b/issues/1', status: 'raised' });
    expect(secondFetch).not.toHaveBeenCalled();
    expect(await issueLinkStates(db)).toEqual([{ provider: 'github', destination: 'a/b', state: 'created', url: 'https://github.com/a/b/issues/1' }]);
    vi.unstubAllGlobals();
  });

  it('raise returns 409 while issue creation for the same repo is still in progress', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env, db } = await raiseEnv({ raw: 'the bug', distilled: null, github_repo: 'a/b' });
    await seedPendingLink(db, 'github', 'a/b');
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1' }) }, env);
    expect(res.status).toBe(409);
    expect((await res.json()) as { error: string }).toMatchObject({ error: 'Issue creation is already in progress. If the request was interrupted, check the tracker before retrying.' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await submissionState(db)).toEqual({ status: 'new', raised_ref: null });
    vi.unstubAllGlobals();
  });

  it('raise returns the existing link when the stored repository casing changed and the issue first went to Linear', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env, db } = await raiseEnv({ raw: 'the bug', distilled: null, status: 'raised', raised_ref: 'https://linear.app/acme/issue/TS-1', github_repo: 'A/B' });
    await seedCreatedLink(db, 'github', 'a/b', 'https://github.com/a/b/issues/1', 'raised');
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1' }) }, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, url: 'https://github.com/a/b/issues/1', status: 'raised' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await issueLinkStates(db)).toEqual([{ provider: 'github', destination: 'a/b', state: 'created', url: 'https://github.com/a/b/issues/1' }]);
    vi.unstubAllGlobals();
  });

  it('raise returns 409 for an in-progress link stored under another casing of the repository', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env, db } = await raiseEnv({ raw: 'the bug', distilled: null, status: 'raised', raised_ref: 'https://linear.app/acme/issue/TS-1', github_repo: 'A/B' });
    await seedPendingLink(db, 'github', 'a/b');
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1' }) }, env);
    expect(res.status).toBe(409);
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('a report that joins an issue after it was raised carries the same tracker link', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ html_url: 'https://github.com/a/b/issues/1', number: 1 }), { status: 201 })));
    const { env, db } = await raiseEnv({ raw: 'the bug', distilled: null, github_repo: 'a/b' });
    const now = new Date().toISOString();
    await db.prepare("INSERT INTO issue_groups (id, project_id, representative_submission_id, status, created_at, last_seen_at) VALUES ('g1', 'p1', 's1', 'new', ?, ?)").bind(now, now).run();
    await db.prepare("UPDATE submissions SET issue_id = 'g1' WHERE id = 's1'").run();
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1' }) }, env);
    expect(res.status).toBe(200);
    await db.prepare("INSERT INTO submissions (id, project, client_key, raw, context, status, created_at) VALUES ('s2', 'p1', 'tok_p1', 'again', ?, 'new', ?)").bind(JSON.stringify(reportContext), now).run();
    await db.prepare("INSERT INTO submissions (id, project, client_key, raw, context, status, raised_ref, created_at) VALUES ('s3', 'p1', 'tok_p1', 'own link', ?, 'raised', 'https://github.com/a/b/issues/5', ?)").bind(JSON.stringify(reportContext), now).run();
    const lease = await acquireProjectIssueLease(db, 'p1');
    try {
      for (const id of ['s2', 's3']) await attachSubmissionToIssue(db, { lease: lease!, submissionId: id, issueId: 'g1', fingerprint: `fp-${id}`, reason: 'Same feedback, page and error evidence', evidenceChanged: false });
    } finally {
      await releaseProjectIssueLease(db, lease!);
    }
    const members = await db.prepare("SELECT id, status, raised_ref FROM submissions WHERE issue_id = 'g1' ORDER BY id").all<{ id: string; status: string; raised_ref: string | null }>();
    expect(members.results).toEqual([
      { id: 's1', status: 'raised', raised_ref: 'https://github.com/a/b/issues/1' },
      { id: 's2', status: 'raised', raised_ref: 'https://github.com/a/b/issues/1' },
      { id: 's3', status: 'raised', raised_ref: 'https://github.com/a/b/issues/5' }
    ]);
    vi.unstubAllGlobals();
  });

  it('raise still creates an issue when the raised_ref points at another repository', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ html_url: 'https://github.com/a/b/issues/1', number: 1 }), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env, db } = await raiseEnv({ raw: 'the bug', distilled: null, status: 'raised', raised_ref: 'https://github.com/other/repo/issues/9', github_repo: 'a/b' });
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1' }) }, env);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { url: string }).url).toBe('https://github.com/a/b/issues/1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await issueLinkStates(db)).toEqual([{ provider: 'github', destination: 'a/b', state: 'created', url: 'https://github.com/a/b/issues/1' }]);
    vi.unstubAllGlobals();
  });

  it('raise adopts the raised_ref as the issue link and stores a created link row', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env, db } = await raiseEnv({ raw: 'the bug', distilled: null, status: 'raised', raised_ref: 'https://github.com/A/B/issues/9', github_repo: 'a/b' });
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1' }) }, env);
    expect(await res.json()).toEqual({ ok: true, url: 'https://github.com/A/B/issues/9', status: 'raised' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await issueLinkStates(db)).toEqual([{ provider: 'github', destination: 'a/b', state: 'created', url: 'https://github.com/A/B/issues/9' }]);
    vi.unstubAllGlobals();
  });

  it('raise adopts a raised_ref from another report of the same issue and marks a new issue raised', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env, db } = await raiseEnv({ raw: 'the bug', distilled: null, github_repo: 'a/b' });
    const now = new Date().toISOString();
    await db.prepare("INSERT INTO issue_groups (id, project_id, representative_submission_id, status, created_at, last_seen_at) VALUES ('g1', 'p1', 's1', 'new', ?, ?)").bind(now, now).run();
    await db.prepare("UPDATE submissions SET issue_id = 'g1' WHERE id = 's1'").run();
    await db.prepare("INSERT INTO submissions (id, project, client_key, raw, context, issue_id, status, raised_ref, created_at) VALUES ('s2', 'p1', 'tok_p1', 'again', ?, 'g1', 'new', 'https://github.com/a/b/issues/7', ?)").bind(JSON.stringify(reportContext), now).run();
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1' }) }, env);
    expect(await res.json()).toEqual({ ok: true, url: 'https://github.com/a/b/issues/7', status: 'raised' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await db.prepare("SELECT status FROM issue_groups WHERE id = 'g1'").first<{ status: string }>())?.status).toBe('raised');
    expect(await submissionState(db)).toMatchObject({ status: 'raised' });
    vi.unstubAllGlobals();
  });

  it('raise sets an issue with an existing tracker link to raised when it was new', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env, db } = await raiseEnv({ raw: 'the bug', distilled: null, github_repo: 'a/b' });
    await seedCreatedLink(db, 'github', 'a/b', 'https://github.com/a/b/issues/4', 'new');
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1' }) }, env);
    expect(await res.json()).toEqual({ ok: true, url: 'https://github.com/a/b/issues/4', status: 'raised' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await submissionState(db)).toEqual({ status: 'raised', raised_ref: 'https://github.com/a/b/issues/4' });
    expect((await db.prepare("SELECT status, revision FROM issue_groups WHERE id = 'g1'").first<{ status: string; revision: number }>())).toMatchObject({ status: 'raised', revision: 2 });
    vi.unstubAllGlobals();
  });

  it('raise leaves a resolved issue with an existing tracker link resolved', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env, db } = await raiseEnv({ raw: 'the bug', distilled: null, github_repo: 'a/b' });
    await seedCreatedLink(db, 'github', 'a/b', 'https://github.com/a/b/issues/4', 'resolved');
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1' }) }, env);
    expect(await res.json()).toEqual({ ok: true, url: 'https://github.com/a/b/issues/4', status: 'resolved' });
    expect((await db.prepare("SELECT status, revision FROM issue_groups WHERE id = 'g1'").first<{ status: string; revision: number }>())).toMatchObject({ status: 'resolved', revision: 1 });
    expect(await submissionState(db)).toMatchObject({ status: 'resolved' });
    vi.unstubAllGlobals();
  });

  it('raise ends with the issue raised when an analysis changes it between the claim and the finish', async () => {
    const { env, db } = await raiseEnv({ raw: 'the bug', distilled: null, github_repo: 'a/b' });
    const fetchMock = vi.fn(async () => {
      await db.prepare('UPDATE issue_groups SET revision = revision + 1, evidence_revision = evidence_revision + 1').run();
      return new Response(JSON.stringify({ html_url: 'https://github.com/a/b/issues/1', number: 1 }), { status: 201 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1' }) }, env);
    expect(await res.json()).toEqual({ ok: true, url: 'https://github.com/a/b/issues/1', status: 'raised' });
    expect((await db.prepare('SELECT status FROM issue_groups').first<{ status: string }>())?.status).toBe('raised');
    expect(await submissionState(db)).toMatchObject({ status: 'raised' });
    vi.unstubAllGlobals();
  });

  it('raise does not reopen an issue that was resolved while the tracker issue was being created', async () => {
    const { env, db } = await raiseEnv({ raw: 'the bug', distilled: null, github_repo: 'a/b' });
    const fetchMock = vi.fn(async () => {
      await db.prepare("UPDATE issue_groups SET status = 'resolved', revision = revision + 1").run();
      return new Response(JSON.stringify({ html_url: 'https://github.com/a/b/issues/1', number: 1 }), { status: 201 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1' }) }, env);
    expect(await res.json()).toEqual({ ok: true, url: 'https://github.com/a/b/issues/1', status: 'resolved' });
    expect((await db.prepare('SELECT status FROM issue_groups').first<{ status: string }>())?.status).toBe('resolved');
    vi.unstubAllGlobals();
  });

  it('raise surfaces a GitHub failure and leaves status unchanged', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: 'Bad credentials' }), { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env, db } = await raiseEnv({ raw: 'the bug', distilled: null, github_repo: 'a/b' });
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1' }) }, env);
    expect(res.status).toBe(502);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('Bad credentials');
    expect(await submissionState(db)).toEqual({ status: 'new', raised_ref: null });
    vi.unstubAllGlobals();
  });

  it('raise requires a configured repo', async () => {
    const { env, calls } = baseEnv({ 'SELECT submissions.raw': { raw: 'the bug', context: '{}', distilled: null, project: 'Demo', github_repo: '', github_labels: null } });
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1' }) }, env);
    expect(res.status).toBe(400);
    expect((await res.json()) as { error: string }).toMatchObject({ error: 'github repo not configured' });
    expect(calls.some((c) => c.sql.includes('UPDATE submissions'))).toBe(false);
  });

  it('raise requires an account token', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env, calls } = baseEnv({ 'SELECT submissions.raw': { raw: 'the bug', context: '{}', distilled: null, project: 'Demo', github_repo: 'a/b' } }, 'none');
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1' }) }, env);
    expect(res.status).toBe(400);
    expect((await res.json()) as { error: string }).toMatchObject({ error: 'github not configured' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(calls.some((c) => c.sql.includes('UPDATE submissions'))).toBe(false);
    vi.unstubAllGlobals();
  });

  it('builds the issue body from a distilled report', () => {
    const body = buildIssueBody({ raw: 'x', distilled: { summary: 'Could not pay', steps: ['clicked', 'nothing'], severity: 'high', category: 'bug' }, project: 'Demo' }, null, { reportCount: 1 }, 'https://t.test/dashboard/');
    expect(body).toContain('Could not pay');
    expect(body).toContain('1. clicked');
    expect(body).toContain('https://t.test/dashboard/');
  });

  it('buildAuthorizeUrl includes the OAuth params', () => {
    const url = buildAuthorizeUrl({ GH_CLIENT_ID: 'gh_client' } as never, 'st4', 'https://t.test/api/integrations/github/callback');
    expect(url).toContain('client_id=gh_client');
    expect(url).toContain('redirect_uri=https%3A%2F%2Ft.test%2Fapi%2Fintegrations%2Fgithub%2Fcallback');
    expect(new URL(url).searchParams.get('scope')).toBe('repo');
    expect(url).toContain('state=st4');
  });

  it('buildAuthorizeUrl requests the given scopes', () => {
    const url = buildAuthorizeUrl({ GH_CLIENT_ID: 'gh_client' } as never, 'st4', 'https://t.test/cb', 'repo workflow');
    expect(new URL(url).searchParams.get('scope')).toBe('repo workflow');
  });

  it('exchangeCode posts the code and returns the token', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ access_token: 'gho_x' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const gh = await exchangeCode({ GH_CLIENT_ID: 'cid', GH_CLIENT_SECRET: 'csec' } as never, 'code9', 'https://t.test/cb');
    expect(gh.access_token).toBe('gho_x');
    expect(fetchMock).toHaveBeenCalledWith('https://github.com/login/oauth/access_token', expect.objectContaining({ method: 'POST' }));
    vi.unstubAllGlobals();
  });
});

async function startLinearOAuthFlow(env: never) {
  const connect = await integrationsRouter(auth as never).request('/integrations/linear/connect', {}, env);
  const location = connect.headers.get('location') ?? '';
  const state = new URL(location).searchParams.get('state') ?? '';
  const cookie = (connect.headers.get('set-cookie') ?? '').split(';')[0];
  return { location, state, cookie };
}

describe('linear integration', () => {
  it('connect redirects to Linear authorize with a state cookie', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env } = baseEnv();
    const { location, state, cookie } = await startLinearOAuthFlow(env);
    expect(location.startsWith('https://linear.app/oauth/authorize?')).toBe(true);
    const q = new URL(location).searchParams;
    expect(q.get('client_id')).toBe('lin_client');
    expect(q.get('response_type')).toBe('code');
    expect(q.get('scope')).toBe('read,issues:create');
    expect(q.get('redirect_uri')).toBe('https://t.test/api/integrations/linear/callback');
    expect(state).toMatch(/^[0-9a-f]{32}$/);
    expect(q.get('state')).toBe(state);
    expect(cookie.startsWith('ts_lin_state=')).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('connect returns 503 when Linear OAuth secrets are missing', async () => {
    const { env } = baseEnv({}, 'standard', 'none', { LIN_CLIENT_ID: undefined, LIN_CLIENT_SECRET: undefined });
    const res = await integrationsRouter(auth as never).request('/integrations/linear/connect', {}, env);
    expect(res.status).toBe(503);
    expect((await res.json()) as { error: string }).toMatchObject({ error: 'Linear OAuth is not configured' });
  });

  it('connect sets an HttpOnly SameSite=Lax state cookie with Max-Age 600', async () => {
    const { env } = baseEnv();
    const res = await integrationsRouter(auth as never).request('/integrations/linear/connect', {}, env);
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).toContain('Max-Age=600');
  });

  it('callback exchanges the code and stores the encrypted tokens with expiresAt', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ access_token: 'lin_access_abcdef', refresh_token: 'lin_refresh_uvwxyz', expires_in: 86400 }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env, calls } = baseEnv();
    const { state, cookie } = await startLinearOAuthFlow(env);
    const res = await integrationsRouter(auth as never).request(`/integrations/linear/callback?code=abc123&state=${state}`, { headers: { cookie } }, env);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toContain('lin_connected=1');
    expect(fetchMock).toHaveBeenCalledWith('https://api.linear.app/oauth/token', expect.objectContaining({ method: 'POST' }));
    const [, init] = fetchMock.mock.calls[0];
    expect((init as RequestInit).headers).toMatchObject({ 'content-type': 'application/x-www-form-urlencoded' });
    const body = new URLSearchParams((init as RequestInit).body as string);
    expect(body.get('grant_type')).toBe('authorization_code');
    expect(body.get('code')).toBe('abc123');
    expect(body.get('client_id')).toBe('lin_client');
    expect(body.get('client_secret')).toBe('lin_secret');
    expect(body.get('redirect_uri')).toBe('https://t.test/api/integrations/linear/callback');
    const insert = calls.find((c) => c.sql.includes('INSERT INTO integrations'));
    expect(insert).toBeTruthy();
    const stored = JSON.parse(insert!.args[2] as string) as { tokenEnc: string; refreshEnc: string; expiresAt: number; tokenLast4: string };
    expect(stored.tokenEnc).not.toContain('lin_access_abcdef');
    expect(stored.refreshEnc).not.toContain('lin_refresh_uvwxyz');
    expect(stored.tokenLast4).toBe('cdef');
    expect(stored.expiresAt).toBeGreaterThan(Date.now());
    vi.unstubAllGlobals();
  });

  it('a reconnect over an existing connection keeps the default team', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ access_token: 'lin_access_newer', refresh_token: 'lin_refresh_newer', expires_in: 86400 }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env, db } = await raiseEnv({ raw: 'x', distilled: null, linear_team_id: 'team-app' }, 'none', { teamId: 'team-1' });
    const { state, cookie } = await startLinearOAuthFlow(env);
    const res = await integrationsRouter(auth as never).request(`/integrations/linear/callback?code=abc123&state=${state}`, { headers: { cookie } }, env);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toContain('lin_connected=1');
    const row = (await db.prepare("SELECT config FROM integrations WHERE owner_id = 'u1' AND kind = 'linear'").first()) as { config: string };
    const stored = JSON.parse(row.config) as { tokenLast4: string; tokenEnc: string; teamId?: string };
    expect(stored.tokenLast4).toBe('ewer');
    expect(await decryptSecret(stored.tokenEnc, { AUTH_SECRET } as never)).toBe('lin_access_newer');
    expect(stored.teamId).toBe('team-1');
    const project = (await db.prepare("SELECT linear_team_id FROM projects WHERE id = 'p1'").first()) as { linear_team_id: string };
    expect(project.linear_team_id).toBe('team-app');
    vi.unstubAllGlobals();
  });

  it('a first connect stores no team', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ access_token: 'lin_access_first', refresh_token: 'lin_refresh_first', expires_in: 86400 }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env, db } = await raiseEnv({ raw: 'x', distilled: null }, 'none', 'none');
    const { state, cookie } = await startLinearOAuthFlow(env);
    await integrationsRouter(auth as never).request(`/integrations/linear/callback?code=abc123&state=${state}`, { headers: { cookie } }, env);
    const row = (await db.prepare("SELECT config FROM integrations WHERE owner_id = 'u1' AND kind = 'linear'").first()) as { config: string };
    expect(JSON.parse(row.config)).not.toHaveProperty('teamId');
    vi.unstubAllGlobals();
  });

  it('a first connect never copies a team from another owner\'s Linear row', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ access_token: 'lin_access_first', refresh_token: 'lin_refresh_first', expires_in: 86400 }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env, db } = await raiseEnv({ raw: 'x', distilled: null }, 'none', 'none');
    const now = new Date().toISOString();
    await db.prepare('INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)').bind('u2', 'Other', 'b@x.test', now, now).run();
    await db.prepare('INSERT INTO integrations (owner_id, kind, config, created_at) VALUES (?, ?, ?, ?)').bind('u2', 'linear', await linearConfigJson({ teamId: 'team-other' }), now).run();
    const { state, cookie } = await startLinearOAuthFlow(env);
    const res = await integrationsRouter(auth as never).request(`/integrations/linear/callback?code=abc123&state=${state}`, { headers: { cookie } }, env);
    expect(res.status).toBe(302);
    const row = (await db.prepare("SELECT config FROM integrations WHERE owner_id = 'u1' AND kind = 'linear'").first()) as { config: string };
    expect(JSON.parse(row.config)).not.toHaveProperty('teamId');
    const other = (await db.prepare("SELECT config FROM integrations WHERE owner_id = 'u2' AND kind = 'linear'").first()) as { config: string };
    expect((JSON.parse(other.config) as { teamId?: string }).teamId).toBe('team-other');
    vi.unstubAllGlobals();
  });

  it('a reconnect does not revoke anything', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ access_token: 'lin_access_newer', refresh_token: 'lin_refresh_newer', expires_in: 86400 }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env } = await raiseEnv({ raw: 'x', distilled: null }, 'none', { teamId: 'team-1' });
    const { state, cookie } = await startLinearOAuthFlow(env);
    await integrationsRouter(auth as never).request(`/integrations/linear/callback?code=abc123&state=${state}`, { headers: { cookie } }, env);
    const urls = (fetchMock.mock.calls as Array<[string]>).map(([url]) => url);
    expect(urls).toEqual(['https://api.linear.app/oauth/token']);
    vi.unstubAllGlobals();
  });

  it('callback rejects a mismatched state', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env, calls } = baseEnv();
    const { cookie } = await startLinearOAuthFlow(env);
    const res = await integrationsRouter(auth as never).request('/integrations/linear/callback?code=abc123&state=deadbeefdeadbeefdeadbeefdeadbeef', { headers: { cookie } }, env);
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(calls.some((c) => c.sql.includes('INSERT INTO integrations'))).toBe(false);
    vi.unstubAllGlobals();
  });

  it('callback redirects with a lin_error on exchange failure', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'The code is invalid' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env, calls } = baseEnv();
    const { state, cookie } = await startLinearOAuthFlow(env);
    const res = await integrationsRouter(auth as never).request(`/integrations/linear/callback?code=bad&state=${state}`, { headers: { cookie } }, env);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toContain('lin_error=The%20code%20is%20invalid');
    expect(calls.some((c) => c.sql.includes('INSERT INTO integrations'))).toBe(false);
    vi.unstubAllGlobals();
  });

  it('callback redirects with a lin_error when the token exchange throws', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('boom'));
    vi.stubGlobal('fetch', fetchMock);
    const { env } = baseEnv();
    const { state, cookie } = await startLinearOAuthFlow(env);
    const res = await integrationsRouter(auth as never).request(`/integrations/linear/callback?code=abc123&state=${state}`, { headers: { cookie } }, env);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toContain('lin_error=linear%20authorization%20failed');
    vi.unstubAllGlobals();
  });

  it('callback redirects when the user cancels on Linear', async () => {
    const { env, calls } = baseEnv();
    const { state, cookie } = await startLinearOAuthFlow(env);
    const res = await integrationsRouter(auth as never).request(`/integrations/linear/callback?error=access_denied&state=${state}`, { headers: { cookie } }, env);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toContain('lin_error=access_denied');
    expect(calls.some((c) => c.sql.includes('INSERT INTO integrations'))).toBe(false);
  });

  it('DELETE removes the linear integration and revokes its token at Linear', async () => {
    const { env, calls } = baseEnv({}, 'standard', 'standard');
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const res = await integrationsRouter(auth as never).request('/integrations/linear', { method: 'DELETE' }, env);
    expect(res.status).toBe(200);
    expect(calls.some((c) => c.sql.includes('DELETE FROM integrations') && c.args[1] === 'linear')).toBe(true);
    const revokes = (fetchMock.mock.calls as Array<[string, RequestInit]>).map(([url, init]) => ({ url, body: Object.fromEntries(new URLSearchParams(String(init.body))) }));
    expect(revokes).toEqual([
      { url: 'https://api.linear.app/oauth/revoke', body: { token: 'lin_refresh_5678', token_type_hint: 'refresh_token' } },
      { url: 'https://api.linear.app/oauth/revoke', body: { token: 'lin_access_1234', token_type_hint: 'access_token' } }
    ]);
    vi.unstubAllGlobals();
  });

  it('DELETE revokes the refresh token of a linear integration whose access token has expired', async () => {
    const { env } = baseEnv({}, 'standard', { expiresAt: Date.now() - 60_000 });
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const res = await integrationsRouter(auth as never).request('/integrations/linear', { method: 'DELETE' }, env);
    expect(res.status).toBe(200);
    const revokes = (fetchMock.mock.calls as Array<[string, RequestInit]>).map(([url, init]) => ({ url, body: Object.fromEntries(new URLSearchParams(String(init.body))) }));
    expect(revokes).toEqual([{ url: 'https://api.linear.app/oauth/revoke', body: { token: 'lin_refresh_5678', token_type_hint: 'refresh_token' } }]);
    vi.unstubAllGlobals();
  });

  it('PUT /integrations/linear/team stores the teamId', async () => {
    const { env, calls } = baseEnv({}, 'standard', 'standard');
    const res = await integrationsRouter(auth as never).request('/integrations/linear/team', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ teamId: 'lin_team_9' }) }, env);
    expect(res.status).toBe(200);
    expect((await res.json()) as { ok: boolean }).toEqual({ ok: true });
    const update = calls.find((c) => c.sql.includes('UPDATE integrations SET config'));
    expect(update).toBeDefined();
    expect(JSON.parse(update!.args[0] as string) as { teamId?: string }).toMatchObject({ teamId: 'lin_team_9' });
  });

  it('PUT /integrations/linear/team rejects missing teamId and missing config', async () => {
    const { env } = baseEnv({}, 'standard', 'standard');
    const bad = await integrationsRouter(auth as never).request('/integrations/linear/team', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({}) }, env);
    expect(bad.status).toBe(400);
    const none = await integrationsRouter(auth as never).request('/integrations/linear/team', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ teamId: 'x' }) }, baseEnv({}, 'standard', 'none').env);
    expect(none.status).toBe(400);
    expect((await none.json()) as { error: string }).toMatchObject({ error: 'linear not configured' });
  });

  it('GET returns configured linear when only a linear row exists', async () => {
    const { env } = baseEnv({}, 'none', 'standard');
    const res = await integrationsRouter(auth as never).request('/integrations', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { configured: string; github: { maskedToken: string } | null; linear: { maskedToken: string; teamId: string } | null };
    expect(body.configured).toBe('linear');
    expect(body.github).toBeNull();
    expect(body.linear!.maskedToken).toBe('lin:\u2022\u2022\u2022\u2022\u2022\u20221234');
    expect(body.linear!.teamId).toBe('lin_team_1');
  });

  it('GET prefers github when both rows exist', async () => {
    const { env } = baseEnv({}, 'standard', 'standard');
    const res = await integrationsRouter(auth as never).request('/integrations', {}, env);
    const body = (await res.json()) as { configured: string; github: { maskedToken: string } | null; linear: { maskedToken: string } | null };
    expect(body.configured).toBe('github');
    expect(body.github!.maskedToken).toContain('gh:');
    expect(body.linear!.maskedToken).toContain('lin:');
  });
});

describe('linear raise', () => {
  it('raise with kind github follows the github path', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ html_url: 'https://github.com/a/b/issues/1' }), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env } = await raiseEnv({ raw: 'the bug', distilled: null, github_repo: 'a/b' });
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1', kind: 'github' }) }, env);
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledWith('https://api.github.com/repos/a/b/issues', expect.objectContaining({ method: 'POST' }));
    vi.unstubAllGlobals();
  });

  it('raise with kind linear returns 400 when linear is not configured', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env, calls } = baseEnv({ 'SELECT submissions.raw': { raw: 'the bug', context: '{}', distilled: null, project: 'Demo' } }, 'none', 'none');
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1', kind: 'linear' }) }, env);
    expect(res.status).toBe(400);
    expect((await res.json()) as { error: string }).toMatchObject({ error: 'linear not configured' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(calls.some((c) => c.sql.includes('UPDATE submissions'))).toBe(false);
    vi.unstubAllGlobals();
  });

  it('raise with kind linear returns 400 when no team is set', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env, calls } = baseEnv({ 'SELECT submissions.raw': { raw: 'the bug', context: '{}', distilled: null, project: 'Demo' } }, 'none', 'no-team');
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1', kind: 'linear' }) }, env);
    expect(res.status).toBe(400);
    expect((await res.json()) as { error: string }).toMatchObject({ error: 'linear team not configured' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(calls.some((c) => c.sql.includes('UPDATE submissions'))).toBe(false);
    vi.unstubAllGlobals();
  });

  it('raise with kind linear creates the issue and marks the submission raised', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { issueCreate: { success: true, issue: { id: 'i1', url: 'https://linear.app/acme/issue/TS-1', identifier: 'TS-1' } } } }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env, db } = await raiseEnv({ raw: 'the bug', distilled: '{"title":"Checkout broken","summary":"Could not pay","steps":["clicked","nothing"],"severity":"high","category":"bug"}' }, 'none', 'standard');
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1', kind: 'linear' }) }, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; url: string };
    expect(body.url).toBe('https://linear.app/acme/issue/TS-1');
    expect(await submissionState(db)).toEqual({ status: 'raised', raised_ref: 'https://linear.app/acme/issue/TS-1' });
    expect(fetchMock).toHaveBeenCalledWith('https://api.linear.app/graphql', expect.objectContaining({ method: 'POST' }));
    const [, init] = fetchMock.mock.calls[0];
    const requestInit = init as RequestInit;
    expect(requestInit.headers).toMatchObject({ Authorization: 'Bearer lin_access_1234' });
    const payload = JSON.parse(requestInit.body as string) as { query: string; variables: { input: { teamId: string; title: string; description: string } } };
    expect(payload.query).toContain('mutation IssueCreate');
    expect(payload.query).toContain('issueCreate(input: $input)');
    expect(payload.variables.input.teamId).toBe('lin_team_1');
    expect(payload.variables.input.title).toBe('Checkout broken');
    expect(payload.variables.input.description).toContain('Could not pay');
    expect(payload.variables.input.description).toContain('https://t.test/dashboard/?view=submissions&id=s1');
    vi.unstubAllGlobals();
  });

  it('raise prefers the project linear team over the account default', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { issueCreate: { success: true, issue: { id: 'i2', url: 'https://linear.app/acme/issue/TS-2', identifier: 'TS-2' } } } }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env } = await raiseEnv({ raw: 'the bug', distilled: null, linear_team_id: 'lin_team_project' }, 'none', 'standard');
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1', kind: 'linear' }) }, env);
    expect(res.status).toBe(200);
    const [, init] = fetchMock.mock.calls[0];
    const payload = JSON.parse((init as RequestInit).body as string) as { variables: { input: { teamId: string } } };
    expect(payload.variables.input.teamId).toBe('lin_team_project');
    vi.unstubAllGlobals();
  });

  it('raise returns 502 when issueCreate reports success false', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { issueCreate: { success: false, issue: null } }, errors: [{ message: 'Issue creation rejected' }] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env, db } = await raiseEnv({ raw: 'the bug', distilled: null }, 'none', 'standard');
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1', kind: 'linear' }) }, env);
    expect(res.status).toBe(502);
    expect((await res.json()) as { error: string }).toMatchObject({ error: 'Issue creation rejected' });
    expect(await submissionState(db)).toEqual({ status: 'new', raised_ref: null });
    vi.unstubAllGlobals();
  });

  it('raise returns 502 when the graphql response carries errors', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ errors: [{ message: 'Something went wrong' }] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env, db } = await raiseEnv({ raw: 'the bug', distilled: null }, 'none', 'standard');
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1', kind: 'linear' }) }, env);
    expect(res.status).toBe(502);
    expect((await res.json()) as { error: string }).toMatchObject({ error: 'Something went wrong' });
    expect(await submissionState(db)).toEqual({ status: 'new', raised_ref: null });
    vi.unstubAllGlobals();
  });

  it('raise returns 502 when the linear fetch throws', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('boom'));
    vi.stubGlobal('fetch', fetchMock);
    const { env, db } = await raiseEnv({ raw: 'the bug', distilled: null }, 'none', 'standard');
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1', kind: 'linear' }) }, env);
    expect(res.status).toBe(502);
    expect((await res.json()) as { error: string }).toMatchObject({ error: 'linear issue creation failed' });
    expect(await submissionState(db)).toEqual({ status: 'new', raised_ref: null });
    vi.unstubAllGlobals();
  });

  it('raise refreshes an expired token before creating the issue', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: 'lin_access_refreshed', refresh_token: 'lin_refresh_refreshed', expires_in: 3600 }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { issueCreate: { success: true, issue: { url: 'https://linear.app/acme/issue/TS-9' } } } }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env, db } = await raiseEnv({ raw: 'the bug', distilled: null }, 'none', { expiresAt: Date.now() - 1000 });
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1', kind: 'linear' }) }, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; url: string };
    expect(body.url).toBe('https://linear.app/acme/issue/TS-9');
    expect(fetchMock).toHaveBeenCalledWith('https://api.linear.app/oauth/token', expect.objectContaining({ method: 'POST' }));
    const [, refreshInit] = fetchMock.mock.calls[0];
    expect((refreshInit as RequestInit).headers).toMatchObject({ 'content-type': 'application/x-www-form-urlencoded' });
    const refreshBody = new URLSearchParams((refreshInit as RequestInit).body as string);
    expect(refreshBody.get('grant_type')).toBe('refresh_token');
    expect(refreshBody.get('refresh_token')).toBe('lin_refresh_5678');
    expect(refreshBody.get('client_id')).toBe('lin_client');
    expect(refreshBody.get('client_secret')).toBe('lin_secret');
    const persist = await db.prepare("SELECT config FROM integrations WHERE owner_id = 'u1' AND kind = 'linear'").first<{ config: string }>();
    expect(persist).toBeTruthy();
    const stored = JSON.parse(persist!.config) as { tokenEnc: string; refreshEnc: string; expiresAt: number; tokenLast4: string };
    expect(stored.tokenLast4).toBe('shed');
    expect(stored.tokenEnc).not.toContain('lin_access_refreshed');
    expect(stored.expiresAt).toBeGreaterThan(Date.now());
    const [, graphInit] = fetchMock.mock.calls[1];
    expect((graphInit as RequestInit).headers).toMatchObject({ Authorization: 'Bearer lin_access_refreshed' });
    expect(await submissionState(db)).toEqual({ status: 'raised', raised_ref: 'https://linear.app/acme/issue/TS-9' });
    vi.unstubAllGlobals();
  });

  it('raise refreshes once on a 401 and retries the graphql call', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ errors: [{ message: 'Unauthorized' }] }), { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: 'lin_access_refreshed', refresh_token: 'lin_refresh_refreshed', expires_in: 3600 }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { issueCreate: { success: true, issue: { url: 'https://linear.app/acme/issue/TS-10' } } } }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env, db } = await raiseEnv({ raw: 'the bug', distilled: null }, 'none', 'standard');
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1', kind: 'linear' }) }, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; url: string };
    expect(body.url).toBe('https://linear.app/acme/issue/TS-10');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.linear.app/graphql');
    expect(fetchMock.mock.calls[1][0]).toBe('https://api.linear.app/oauth/token');
    expect(fetchMock.mock.calls[2][0]).toBe('https://api.linear.app/graphql');
    const [, retryInit] = fetchMock.mock.calls[2];
    expect((retryInit as RequestInit).headers).toMatchObject({ Authorization: 'Bearer lin_access_refreshed' });
    expect(await submissionState(db)).toEqual({ status: 'raised', raised_ref: 'https://linear.app/acme/issue/TS-10' });
    vi.unstubAllGlobals();
  });

  it('raise surfaces a refresh failure and leaves status unchanged', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'The refresh token is invalid' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env, calls } = baseEnv({ 'SELECT submissions.raw': { raw: 'the bug', context: '{}', distilled: null, project: 'Demo' } }, 'none', { expiresAt: Date.now() - 1000 });
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1', kind: 'linear' }) }, env);
    expect(res.status).toBe(502);
    expect((await res.json()) as { error: string }).toMatchObject({ error: 'Linear needs to be reconnected.' });
    expect(calls.some((c) => c.sql.includes('UPDATE submissions'))).toBe(false);
    vi.unstubAllGlobals();
  });

  it('raise surfaces a refresh throw and leaves status unchanged', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('boom'));
    vi.stubGlobal('fetch', fetchMock);
    const { env, calls } = baseEnv({ 'SELECT submissions.raw': { raw: 'the bug', context: '{}', distilled: null, project: 'Demo' } }, 'none', { expiresAt: Date.now() - 1000 });
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1', kind: 'linear' }) }, env);
    expect(res.status).toBe(502);
    expect((await res.json()) as { error: string }).toMatchObject({ error: 'linear token refresh failed' });
    expect(calls.some((c) => c.sql.includes('UPDATE submissions'))).toBe(false);
    vi.unstubAllGlobals();
  });

  it('raise falls back to the raw snippet for the title when distilled is null', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { issueCreate: { success: true, issue: { url: 'https://linear.app/acme/issue/TS-3' } } } }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const raw = 'b'.repeat(120);
    const { env } = await raiseEnv({ raw, distilled: null }, 'none', 'standard');
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1', kind: 'linear' }) }, env);
    expect(res.status).toBe(200);
    const [, init] = fetchMock.mock.calls[0];
    const payload = JSON.parse((init as RequestInit).body as string) as { variables: { input: { title: string } } };
    expect(payload.variables.input.title).toBe(`${raw.slice(0, 71)}\u2026`);
    vi.unstubAllGlobals();
  });

  it('raise returns 400 when the distilled JSON is corrupt', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env, calls } = baseEnv({ 'SELECT submissions.raw': { raw: 'the bug', context: '{}', distilled: '{not json', project: 'Demo' } }, 'none', 'standard');
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1', kind: 'linear' }) }, env);
    expect(res.status).toBe(400);
    expect((await res.json()) as { error: string }).toMatchObject({ error: 'invalid submission data' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(calls.some((c) => c.sql.includes('UPDATE submissions'))).toBe(false);
    vi.unstubAllGlobals();
  });

  it('raise returns the existing issue URL when the submission is already raised', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { issueCreate: { success: true, issue: { id: 'i10', url: 'https://linear.app/acme/issue/TS-10' } } } }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env, db } = await raiseEnv({ raw: 'the bug', distilled: null, status: 'raised', raised_ref: 'https://linear.app/acme/issue/TS-9' }, 'none', 'standard');
    try {
      const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1', kind: 'linear' }) }, env);
      expect(res.status).toBe(200);
      expect((await res.json()) as { ok: boolean; url: string; status: string }).toEqual({ ok: true, url: 'https://linear.app/acme/issue/TS-9', status: 'raised' });
      expect(fetchMock).not.toHaveBeenCalled();
      expect(await submissionState(db)).toEqual({ status: 'raised', raised_ref: 'https://linear.app/acme/issue/TS-9' });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('raise returns 409 while issue creation for the same team is still in progress', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env, db } = await raiseEnv({ raw: 'the bug', distilled: null }, 'none', 'standard');
    await seedPendingLink(db, 'linear', 'lin_team_1');
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1', kind: 'linear' }) }, env);
    expect(res.status).toBe(409);
    expect((await res.json()) as { error: string }).toMatchObject({ error: 'Issue creation is already in progress. If the request was interrupted, check the tracker before retrying.' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await submissionState(db)).toEqual({ status: 'new', raised_ref: null });
    vi.unstubAllGlobals();
  });

  it('raise does not call the token endpoint when the access token is still valid', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { issueCreate: { success: true, issue: { url: 'https://linear.app/acme/issue/TS-4' } } } }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env } = await raiseEnv({ raw: 'the bug', distilled: null }, 'none', 'standard');
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1', kind: 'linear' }) }, env);
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.linear.app/graphql');
    vi.unstubAllGlobals();
  });

  it('raise retries the graphql call only once when the refreshed token is still rejected', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ errors: [{ message: 'Unauthorized' }] }), { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: 'lin_access_refreshed', refresh_token: 'lin_refresh_refreshed', expires_in: 3600 }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ errors: [{ message: 'Unauthorized' }] }), { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env, db } = await raiseEnv({ raw: 'the bug', distilled: null }, 'none', 'standard');
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1', kind: 'linear' }) }, env);
    expect(res.status).toBe(502);
    expect((await res.json()) as { error: string }).toMatchObject({ error: 'Unauthorized' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(await submissionState(db)).toEqual({ status: 'new', raised_ref: null });
    vi.unstubAllGlobals();
  });

  it('raise surfaces the refresh error when a 401 retry cannot refresh the token', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ errors: [{ message: 'Unauthorized' }] }), { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'The refresh token is revoked' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env, db } = await raiseEnv({ raw: 'the bug', distilled: null }, 'none', 'standard');
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1', kind: 'linear' }) }, env);
    expect(res.status).toBe(502);
    expect((await res.json()) as { error: string }).toMatchObject({ error: 'Linear needs to be reconnected.' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(await submissionState(db)).toEqual({ status: 'new', raised_ref: null });
    vi.unstubAllGlobals();
  });

  it('raise returns 502 when the graphql response is not json', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('<html>bad gateway</html>', { status: 502 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env, db } = await raiseEnv({ raw: 'the bug', distilled: null }, 'none', 'standard');
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1', kind: 'linear' }) }, env);
    expect(res.status).toBe(502);
    expect((await res.json()) as { error: string }).toMatchObject({ error: 'linear issue creation failed' });
    expect(await submissionState(db)).toEqual({ status: 'new', raised_ref: null });
    vi.unstubAllGlobals();
  });
});

describe('raise submissions', () => {
  it('raise returns 400 when the body omits submissionId', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env, calls } = baseEnv();
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({}) }, env);
    expect(res.status).toBe(400);
    expect((await res.json()) as { error: string }).toMatchObject({ error: 'submissionId required' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(calls.some((c) => c.sql.includes('FROM submissions'))).toBe(false);
    vi.unstubAllGlobals();
  });

  it('raise returns 404 when the submission does not exist', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env, calls } = baseEnv();
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 'missing' }) }, env);
    expect(res.status).toBe(404);
    expect((await res.json()) as { error: string }).toMatchObject({ error: 'not found' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(calls.some((c) => c.sql.includes('UPDATE submissions'))).toBe(false);
    vi.unstubAllGlobals();
  });

  it('raise returns 400 when the github config is corrupt', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env, calls } = baseEnv({ 'SELECT submissions.raw': { raw: 'the bug', context: '{}', distilled: null, project: 'Demo', github_repo: 'a/b' } }, 'corrupt', 'none');
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1', kind: 'github' }) }, env);
    expect(res.status).toBe(400);
    expect((await res.json()) as { error: string }).toMatchObject({ error: 'invalid config' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(calls.some((c) => c.sql.includes('UPDATE submissions'))).toBe(false);
    vi.unstubAllGlobals();
  });

  it('raise returns 400 when the linear config is corrupt', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env, calls } = baseEnv({ 'SELECT submissions.raw': { raw: 'the bug', context: '{}', distilled: null, project: 'Demo' } }, 'none', 'corrupt');
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1', kind: 'linear' }) }, env);
    expect(res.status).toBe(400);
    expect((await res.json()) as { error: string }).toMatchObject({ error: 'invalid config' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(calls.some((c) => c.sql.includes('UPDATE submissions'))).toBe(false);
    vi.unstubAllGlobals();
  });

  it('raise defaults to the github kind when the body omits it', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ html_url: 'https://github.com/a/b/issues/1' }), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env, db } = await raiseEnv({ raw: 'the bug', distilled: null, github_repo: 'a/b' }, 'standard', 'standard');
    const res = await integrationsRouter(auth as never).request('/integrations/raise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submissionId: 's1' }) }, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; url: string };
    expect(body.url).toBe('https://github.com/a/b/issues/1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.github.com/repos/a/b/issues');
    expect(await submissionState(db)).toEqual({ status: 'raised', raised_ref: 'https://github.com/a/b/issues/1' });
    vi.unstubAllGlobals();
  });
});

describe('linear teams', () => {
  it('GET /integrations/linear/teams returns the workspace teams', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: { teams: { nodes: [{ id: 't1', name: 'Mobile' }, { id: 't2', name: 'Web' }] } } }), { status: 200 })
    );
    vi.stubGlobal('fetch', fetchMock);
    const { env } = baseEnv({}, 'none', 'standard');
    const res = await integrationsRouter(auth as never).request('/integrations/linear/teams', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { teams: Array<{ id: string; name: string }> };
    expect(body.teams).toEqual([{ id: 't1', name: 'Mobile' }, { id: 't2', name: 'Web' }]);
    expect(fetchMock).toHaveBeenCalledWith('https://api.linear.app/graphql', expect.objectContaining({ method: 'POST' }));
    const [, init] = fetchMock.mock.calls[0];
    const requestInit = init as RequestInit;
    expect(requestInit.headers).toMatchObject({ Authorization: 'Bearer lin_access_1234' });
    expect(JSON.parse(requestInit.body as string)).toMatchObject({ query: expect.stringContaining('teams { nodes { id name } }') });
    vi.unstubAllGlobals();
  });

  it('GET /integrations/linear/teams returns 400 when linear is not configured', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env } = baseEnv({}, 'none', 'none');
    const res = await integrationsRouter(auth as never).request('/integrations/linear/teams', {}, env);
    expect(res.status).toBe(400);
    expect((await res.json()) as { error: string }).toMatchObject({ error: 'linear not configured' });
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('GET /integrations/linear/teams returns 502 with the linear message on failure', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ errors: [{ message: 'Something went wrong' }] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env } = baseEnv({}, 'none', 'standard');
    const res = await integrationsRouter(auth as never).request('/integrations/linear/teams', {}, env);
    expect(res.status).toBe(502);
    expect((await res.json()) as { error: string }).toMatchObject({ error: 'Something went wrong' });
    vi.unstubAllGlobals();
  });

  it('GET /integrations/linear/teams refreshes an expired token before fetching', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: 'lin_access_refreshed', refresh_token: 'lin_refresh_refreshed', expires_in: 3600 }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { teams: { nodes: [{ id: 't1', name: 'Mobile' }] } } }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env } = baseEnv({}, 'none', { expiresAt: Date.now() - 1000 });
    const res = await integrationsRouter(auth as never).request('/integrations/linear/teams', {}, env);
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledWith('https://api.linear.app/oauth/token', expect.objectContaining({ method: 'POST' }));
    const [, graphInit] = fetchMock.mock.calls[1];
    expect((graphInit as RequestInit).headers).toMatchObject({ Authorization: 'Bearer lin_access_refreshed' });
    vi.unstubAllGlobals();
  });

  it('GET /integrations/linear/teams returns 502 when the linear fetch throws', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('boom'));
    vi.stubGlobal('fetch', fetchMock);
    const { env } = baseEnv({}, 'none', 'standard');
    const res = await integrationsRouter(auth as never).request('/integrations/linear/teams', {}, env);
    expect(res.status).toBe(502);
    expect((await res.json()) as { error: string }).toMatchObject({ error: 'linear teams fetch failed' });
    vi.unstubAllGlobals();
  });

  it('GET /integrations/linear/teams returns 502 when the token refresh fails for another reason', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'invalid_client', error_description: 'Client authentication failed' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env } = baseEnv({}, 'none', { expiresAt: Date.now() - 1000 });
    const res = await integrationsRouter(auth as never).request('/integrations/linear/teams', {}, env);
    expect(res.status).toBe(502);
    expect((await res.json()) as { error: string }).toMatchObject({ error: 'Client authentication failed' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.linear.app/oauth/token');
    vi.unstubAllGlobals();
  });

  it('answers 409 linear_reconnect when the refresh token is rejected', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'The refresh token is invalid' }), { status: 400 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env } = baseEnv({}, 'none', { expiresAt: Date.now() - 1000 });
    const res = await integrationsRouter(auth as never).request('/integrations/linear/teams', {}, env);
    expect(res.status).toBe(409);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: 'Linear needs to be reconnected.', code: 'linear_reconnect' });
    expect(text).not.toContain('The refresh token is invalid');
    expect(text).not.toContain('tokenEnc');
    expect(text).not.toContain('refreshEnc');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.linear.app/oauth/token');
    vi.unstubAllGlobals();
  });

  it('answers 409 linear_reconnect when an expired token has no refresh token stored', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env } = baseEnv({}, 'none', { expiresAt: Date.now() - 1000 });
    const original = env as unknown as { DB: { prepare: (sql: string) => unknown } };
    const config = JSON.parse(await linearConfigJson({ expiresAt: Date.now() - 1000 })) as Record<string, unknown>;
    config.refreshEnc = '';
    const db = {
      prepare: () => ({ bind: () => ({ first: async () => ({ config: JSON.stringify(config) }), run: async () => ({ meta: { changes: 1 } }) }) })
    };
    const res = await integrationsRouter(auth as never).request('/integrations/linear/teams', {}, { ...(original as object), DB: db } as never);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'Linear needs to be reconnected.', code: 'linear_reconnect' });
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('answers 409 linear_reconnect when Linear rejects the access token with 401', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: 'token revoked', error_description: 'raw linear text' }), { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env } = baseEnv({}, 'none', 'standard');
    const res = await integrationsRouter(auth as never).request('/integrations/linear/teams', {}, env);
    expect(res.status).toBe(409);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: 'Linear needs to be reconnected.', code: 'linear_reconnect' });
    expect(text).not.toContain('raw linear text');
    vi.unstubAllGlobals();
  });

  it.each([200, 400])('answers 409 linear_reconnect when Linear answers %i with an AUTHENTICATION_ERROR', async (status) => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ errors: [{ message: 'Authentication required', extensions: { code: 'AUTHENTICATION_ERROR' } }] }), { status }));
    vi.stubGlobal('fetch', fetchMock);
    const { env } = baseEnv({}, 'none', 'standard');
    const res = await integrationsRouter(auth as never).request('/integrations/linear/teams', {}, env);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'Linear needs to be reconnected.', code: 'linear_reconnect' });
    vi.unstubAllGlobals();
  });

  it('keeps 502 for a network failure or a Linear 5xx', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: 'upstream down' }), { status: 503 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env } = baseEnv({}, 'none', 'standard');
    const res = await integrationsRouter(auth as never).request('/integrations/linear/teams', {}, env);
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ error: 'upstream down' });
    const refreshDown = vi.fn().mockRejectedValue(new Error('boom'));
    vi.stubGlobal('fetch', refreshDown);
    const { env: expiredEnv } = baseEnv({}, 'none', { expiresAt: Date.now() - 1000 });
    const refreshRes = await integrationsRouter(auth as never).request('/integrations/linear/teams', {}, expiredEnv);
    expect(refreshRes.status).toBe(502);
    vi.unstubAllGlobals();
  });
});
