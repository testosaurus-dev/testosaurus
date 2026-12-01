import { afterEach, describe, expect, it, vi } from 'vitest';
import { encryptSecret } from './integrations';
import { projectsRouter } from './projects';
import { createTestD1 } from './test-env';
import type { Env } from './types';

const AUTH_SECRET = 'test-secret';
const session = { user: { id: 'u1', email: 'a@x.test' }, session: { id: 's1', expiresAt: new Date() } };
const auth = { api: { getSession: vi.fn().mockResolvedValue(session) } } as never;

const readableRepository = { full_name: 'owner/repo', private: true, has_issues: true, archived: false, permissions: { admin: false, maintain: false, push: true, triage: true, pull: true } };

function githubAnswer(body: unknown, status = 200): void {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status })));
}

async function setup() {
  const db = await createTestD1();
  const now = new Date().toISOString();
  await db.prepare('INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)').bind('u1', 'Owner', 'a@x.test', now, now).run();
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('p1', 'u1', 'Demo', now).run();
  const env = { DB: db, AUTH_SECRET } as unknown as Env;
  await db.prepare('INSERT INTO integrations (owner_id, kind, config, created_at) VALUES (?, ?, ?, ?)')
    .bind('u1', 'github', JSON.stringify({ tokenEnc: await encryptSecret('gho_secret', env), tokenLast4: 'cret', scopes: ['repo'] }), now)
    .run();
  return { db, env };
}

async function save(env: Env, repo = 'owner/repo', labels: string[] = ['bug'], confirmPublic?: boolean): Promise<Response> {
  return projectsRouter(auth).request('/projects/p1/github', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ repo, labels, ...(confirmPublic === undefined ? {} : { confirmPublic }) }) }, env);
}

async function storedRepository(db: Awaited<ReturnType<typeof setup>>['db']): Promise<string | null> {
  return (await db.prepare('SELECT github_repo FROM projects WHERE id = ?').bind('p1').first<{ github_repo: string | null }>())?.github_repo ?? null;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('PUT /projects/:id/github', () => {
  it('stores a private repository you can push to without a warning', async () => {
    const { db, env } = await setup();
    githubAnswer(readableRepository);
    const res = await save(env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(await storedRepository(db)).toBe('owner/repo');
  });

  it('stores the canonical full_name GitHub returns instead of the typed casing', async () => {
    const { db, env } = await setup();
    githubAnswer({ ...readableRepository, full_name: 'Owner/Repo' });
    const res = await save(env, 'owner/repo');
    expect(res.status).toBe(200);
    expect(await storedRepository(db)).toBe('Owner/Repo');
    const read = await projectsRouter(auth).request('/projects/p1/github', {}, env);
    expect(await read.json()).toEqual({ repo: 'Owner/Repo', labels: ['bug'], mergeCheck: null });
  });

  it('rejects a repository with issues disabled and stores nothing', async () => {
    const { db, env } = await setup();
    githubAnswer({ ...readableRepository, has_issues: false });
    const res = await save(env);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toContain('Issues are disabled on owner/repo');
    expect(await storedRepository(db)).toBeNull();
  });

  it('rejects an archived repository', async () => {
    const { db, env } = await setup();
    githubAnswer({ ...readableRepository, archived: true });
    const res = await save(env);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toContain('archived');
    expect(await storedRepository(db)).toBeNull();
  });

  it('rejects a repository where the connected account can only pull', async () => {
    const { db, env } = await setup();
    githubAnswer({ ...readableRepository, permissions: { admin: false, maintain: false, push: false, triage: false, pull: true } });
    const res = await save(env);
    expect(res.status).toBe(400);
    const error = ((await res.json()) as { error: string }).error;
    expect(error).toContain('read access');
    expect(error).toMatch(/label issues/);
    expect(error).toMatch(/open pull requests/);
    expect(await storedRepository(db)).toBeNull();
  });

  it.each(['push', 'triage', 'maintain', 'admin'])('accepts a repository where the account has %s permission', async (permission) => {
    const { db, env } = await setup();
    githubAnswer({ ...readableRepository, permissions: { admin: false, maintain: false, push: false, triage: false, pull: true, [permission]: true } });
    expect((await save(env)).status).toBe(200);
    expect(await storedRepository(db)).toBe('owner/repo');
  });

  it('warns about a public repository and stores nothing until the owner confirms it', async () => {
    const { db, env } = await setup();
    for (const confirmPublic of [undefined, false]) {
      githubAnswer({ ...readableRepository, private: false });
      const res = await save(env, 'owner/repo', ['bug'], confirmPublic);
      expect(res.status).toBe(200);
      const body = (await res.json()) as { ok: boolean; warning: string };
      expect(body.ok).toBe(false);
      expect(body.warning).toContain('owner/repo');
      expect(body.warning).toContain('public');
      expect(await storedRepository(db)).toBeNull();
    }
  });

  it('keeps the current repository when a public one is not confirmed', async () => {
    const { db, env } = await setup();
    await db.prepare("UPDATE projects SET github_repo = 'old/one', github_labels = 'bug' WHERE id = 'p1'").run();
    githubAnswer({ ...readableRepository, private: false });
    expect(((await (await save(env)).json()) as { ok: boolean }).ok).toBe(false);
    expect(await storedRepository(db)).toBe('old/one');
  });

  it('stores a public repository once the owner confirms it', async () => {
    const { db, env } = await setup();
    githubAnswer({ ...readableRepository, private: false });
    const res = await save(env, 'owner/repo', ['bug'], true);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(await storedRepository(db)).toBe('owner/repo');
  });

  it('still refuses an unusable public repository even when confirmed', async () => {
    const { db, env } = await setup();
    githubAnswer({ ...readableRepository, private: false, has_issues: false });
    const res = await save(env, 'owner/repo', ['bug'], true);
    expect(res.status).toBe(400);
    expect(await storedRepository(db)).toBeNull();
  });

  it('passes a 403 message from GitHub through with the organization approval hint', async () => {
    const { db, env } = await setup();
    githubAnswer({ message: 'Although you appear to have the correct authorization credentials, the `Acme` organization has enabled OAuth App access restrictions, meaning that data access to third-parties is limited.' }, 403);
    const res = await save(env);
    expect(res.status).toBe(400);
    const error = ((await res.json()) as { error: string }).error;
    expect(error).toContain('OAuth App access restrictions');
    expect(error).toContain('ask an org owner to approve the Testosaurus OAuth app');
    expect(await storedRepository(db)).toBeNull();
  });

  it('passes a 404 message from GitHub through with a spelling hint and no org hint', async () => {
    const { env } = await setup();
    githubAnswer({ message: 'Not Found' }, 404);
    const res = await save(env);
    expect(res.status).toBe(400);
    const error = ((await res.json()) as { error: string }).error;
    expect(error).toContain('Not Found');
    expect(error).toMatch(/spelling/);
    expect(error).not.toContain('org owner');
  });

  it('falls back to a plain message when GitHub answers without one', async () => {
    const { env } = await setup();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>bad gateway</html>', { status: 502 })));
    const res = await save(env);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toContain('cannot access');
  });

  it('keeps rejecting a malformed repository name without calling GitHub', async () => {
    const { env } = await setup();
    githubAnswer(readableRepository);
    const res = await save(env, 'not-a-repo');
    expect(res.status).toBe(400);
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });
});

interface CheckSeed {
  id: string;
  ownerId?: string;
  projectId?: string;
  repo?: string;
  outcome?: string;
  lastError?: string | null;
  lastCheckedAt?: string | null;
}

async function seedCheck(db: Awaited<ReturnType<typeof setup>>['db'], seed: CheckSeed): Promise<void> {
  const now = new Date().toISOString();
  const ownerId = seed.ownerId ?? 'u1';
  const projectId = seed.projectId ?? 'p1';
  const issueId = `issue-${seed.id}`;
  await db.prepare("INSERT INTO issue_groups (id, project_id, representative_submission_id, distilled, distill_state, status, merged_into_id, evidence_revision, analyzed_evidence_revision, created_at, last_seen_at) VALUES (?, ?, NULL, '{}', 'done', 'new', NULL, 1, 1, ?, ?)")
    .bind(issueId, projectId, now, now).run();
  await db.prepare("INSERT INTO issue_fixes (id, issue_id, owner_id, project, key_id, user_id, state, summary, pr_url, commit_sha, tests_json, created_at, source, coding_run_id) VALUES (?, ?, ?, ?, NULL, NULL, 'proposed', 'A fix', ?, NULL, '[]', ?, NULL, NULL)")
    .bind(seed.id, issueId, ownerId, projectId, `https://github.com/${seed.repo ?? 'acme/app'}/pull/1`, now).run();
  await db.prepare('INSERT INTO fix_merge_checks (fix_id, issue_id, owner_id, project_id, repo, pr_number, outcome, last_error, last_checked_at, next_check_at, created_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)')
    .bind(seed.id, issueId, ownerId, projectId, seed.repo ?? 'acme/app', seed.outcome ?? 'open', seed.lastError ?? null, seed.lastCheckedAt ?? null, now, now).run();
}

async function readGithub(env: Env): Promise<{ text: string; body: { repo: string; labels: string[]; mergeCheck: unknown } }> {
  const res = await projectsRouter(auth).request('/projects/p1/github', {}, env);
  const text = await res.text();
  return { text, body: JSON.parse(text) };
}

describe('GET /projects/:id/github merge checks', () => {
  it.each(['github 403', 'github 404'])('reports open merge checks GitHub refused with %s', async (error) => {
    const { db, env } = await setup();
    await seedCheck(db, { id: 'f1', lastError: error, lastCheckedAt: '2026-11-20T10:00:00.000Z' });
    const { text, body } = await readGithub(env);
    expect(body).toEqual({ repo: '', labels: [], mergeCheck: { repo: 'acme/app', error, fixes: 1, lastCheckedAt: '2026-11-20T10:00:00.000Z' } });
    expect(text).not.toContain('gho_secret');
    expect(text).not.toContain('tokenEnc');
  });

  it('counts two failing rows on one repo', async () => {
    const { db, env } = await setup();
    await seedCheck(db, { id: 'f1', lastError: 'github 403', lastCheckedAt: '2026-11-20T10:00:00.000Z' });
    await seedCheck(db, { id: 'f2', lastError: 'github 403', lastCheckedAt: '2026-11-21T10:00:00.000Z' });
    const { body } = await readGithub(env);
    expect(body.mergeCheck).toEqual({ repo: 'acme/app', error: 'github 403', fixes: 2, lastCheckedAt: '2026-11-21T10:00:00.000Z' });
  });

  it('lets the most recently checked repo and error win', async () => {
    const { db, env } = await setup();
    await seedCheck(db, { id: 'f1', repo: 'acme/old', lastError: 'github 403', lastCheckedAt: '2026-11-20T10:00:00.000Z' });
    await seedCheck(db, { id: 'f2', repo: 'acme/new', lastError: 'github 404', lastCheckedAt: '2026-11-22T10:00:00.000Z' });
    const { body } = await readGithub(env);
    expect(body.mergeCheck).toEqual({ repo: 'acme/new', error: 'github 404', fixes: 1, lastCheckedAt: '2026-11-22T10:00:00.000Z' });
  });

  it.each([
    ['no error', { lastError: null }],
    ['a rate limit', { lastError: 'github rate limit' }],
    ['an unreachable GitHub', { lastError: 'github unreachable' }],
    ['a lost connection', { lastError: 'reconnect GitHub' }],
    ['a GitHub 500', { lastError: 'github 500' }],
    ['a gone check', { lastError: 'github 404', outcome: 'gone' }],
    ['a merged check', { lastError: 'github 403', outcome: 'merged' }],
    ['a stopped check', { lastError: 'github 403', outcome: 'stopped' }]
  ])('reports nothing for %s', async (_name, seed) => {
    const { db, env } = await setup();
    await seedCheck(db, { id: 'f1', lastCheckedAt: '2026-11-20T10:00:00.000Z', ...seed });
    const { body } = await readGithub(env);
    expect(body.mergeCheck).toBeNull();
  });

  it('reports nothing for another project or another owner', async () => {
    const { db, env } = await setup();
    const now = new Date().toISOString();
    await db.prepare('INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)').bind('u2', 'Other', 'b@x.test', now, now).run();
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('p2', 'u1', 'Second', now).run();
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('p3', 'u2', 'Theirs', now).run();
    await seedCheck(db, { id: 'f1', projectId: 'p2', lastError: 'github 403' });
    await seedCheck(db, { id: 'f2', projectId: 'p3', ownerId: 'u2', lastError: 'github 403' });
    await seedCheck(db, { id: 'f3', projectId: 'p1', ownerId: 'u2', lastError: 'github 403' });
    const { body } = await readGithub(env);
    expect(body.mergeCheck).toBeNull();
  });
});
