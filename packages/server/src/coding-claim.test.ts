import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createTestD1, seedUser } from './test-env';
import { encryptSecret } from './integrations-shared';
import { claimCodingRun } from './coding-auth';
import { expireCodingRuns } from './coding-common';
import type { CodingRole } from './coding-common';
import type { Env } from './types';

const BASE_SHA = 'b'.repeat(40);
const OIDC_ISSUER = 'https://token.actions.githubusercontent.com';
const GITHUB_RUN_ID = '999';

const role = {
  slug: 'fixer',
  label: 'Fixer',
  model: 'alibaba/qwen-3-14b',
  kind: 'coding',
  coding: { baseBranch: 'main', allowedPaths: ['src'], testCommands: ['npm test'], maxRunMicros: 1_000_000, maxMonthlyMicros: 10_000_000 }
} as CodingRole;

let signingKey: CryptoKey;
let publicJwk: JsonWebKey;
let strangerKey: CryptoKey;
let db: D1Database;
let env: Env;
let workflowRun: Record<string, unknown>;
let githubCalls: string[];

function base64Url(value: string | Uint8Array): string {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function generateKey(): Promise<CryptoKeyPair> {
  return (await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
}

async function identityToken(claims: Record<string, unknown> = {}, key: CryptoKey = signingKey): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const body = {
    iss: OIDC_ISSUER,
    aud: 'https://testosaurus.dev',
    exp: now + 300,
    nbf: now - 10,
    run_id: GITHUB_RUN_ID,
    repository: 'Owner/Repo',
    repository_id: '42',
    sha: BASE_SHA,
    event_name: 'workflow_dispatch',
    ref: 'refs/heads/main',
    workflow_ref: 'Owner/Repo/.github/workflows/testosaurus-fix.yml@refs/heads/main',
    ...claims
  };
  const signingInput = `${base64Url(JSON.stringify({ alg: 'RS256', kid: 'key-1' }))}.${base64Url(JSON.stringify(body))}`;
  const signature = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(signingInput)));
  return `${signingInput}.${base64Url(signature)}`;
}

async function runRow(): Promise<{ status: string; error: string | null; token_hash: string | null }> {
  return (await db.prepare("SELECT status, error, token_hash FROM coding_runs WHERE id = 'run-1'").first<{ status: string; error: string | null; token_hash: string | null }>())!;
}

beforeAll(async () => {
  const pair = await generateKey();
  signingKey = pair.privateKey;
  publicJwk = (await crypto.subtle.exportKey('jwk', pair.publicKey)) as JsonWebKey;
  strangerKey = (await generateKey()).privateKey;
});

beforeEach(async () => {
  db = await createTestD1();
  env = { DB: db, AUTH_SECRET: 'test-secret-test-secret-test-secret', APP_BASE_URL: 'https://testosaurus.dev' } as unknown as Env;
  const ownerId = await seedUser(db, 'owner@example.com', 'password-12345', 'Owner');
  const now = new Date().toISOString();
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, github_repo) VALUES (?, ?, ?, ?, ?)').bind('project-1', ownerId, 'Project', now, 'owner/repo').run();
  await db.prepare('INSERT INTO integrations (owner_id, kind, config, created_at) VALUES (?, ?, ?, ?)').bind(ownerId, 'github', JSON.stringify({ tokenEnc: await encryptSecret('gh-token', env) }), now).run();
  const context = JSON.stringify({ url: 'https://shop.example.com', title: 'Shop', userAgent: 'UA', viewport: { width: 1, height: 1 }, language: 'en', console: [] });
  await db.prepare("INSERT INTO submissions (id, project, client_key, raw, context, created_at, issue_id) VALUES ('submission-1', 'project-1', 'key', 'Pay is broken', ?, ?, 'issue-1')").bind(context, now).run();
  await db.prepare("INSERT INTO issue_groups (id, project_id, representative_submission_id, distilled, distill_state, created_at, last_seen_at) VALUES ('issue-1', 'project-1', 'submission-1', ?, 'done', ?, ?)")
    .bind(JSON.stringify({ title: 'Pay is broken', category: 'bug', severity: 'high', summary: 'Pay fails.', steps: [] }), now, now).run();
  await db.prepare("INSERT INTO coding_runs (id, owner_id, project_id, submission_id, issue_id, role_slug, role_json, repo, base_sha, period, status, max_run_micros, created_at, updated_at, expires_at) VALUES ('run-1', ?, 'project-1', 'submission-1', 'issue-1', 'fixer', ?, 'owner/repo', ?, ?, 'queued', 1000000, ?, ?, ?)")
    .bind(ownerId, JSON.stringify(role), BASE_SHA, now.slice(0, 7), now, now, new Date(Date.now() + 600_000).toISOString()).run();
  workflowRun = { display_title: 'Testosaurus fix run-1', head_sha: BASE_SHA, event: 'workflow_dispatch', repository: { id: 42, full_name: 'Owner/Repo' } };
  githubCalls = [];
  vi.stubGlobal('fetch', vi.fn(async (input: string) => {
    const url = new URL(input);
    githubCalls.push(url.href);
    if (url.hostname === 'token.actions.githubusercontent.com') return new Response(JSON.stringify({ keys: [{ ...publicJwk, kid: 'key-1', alg: 'RS256', use: 'sig' }] }), { status: 200 });
    if (url.pathname === `/repos/owner/repo/actions/runs/${GITHUB_RUN_ID}`) return new Response(JSON.stringify(workflowRun), { status: 200 });
    throw new Error(`unexpected fetch ${url.href}`);
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('claimCodingRun', () => {
  it('claims a run stored as owner/repo when GitHub reports Owner/Repo', async () => {
    const claim = await claimCodingRun(env, 'run-1', await identityToken(), GITHUB_RUN_ID);
    expect(claim.token).toBeTruthy();
    expect(claim.run.repo).toBe('owner/repo');
    const row = await runRow();
    expect(row.status).toBe('investigating');
    expect(row.error).toBeNull();
    expect(row.token_hash).toBeTruthy();
  });

  it('writes the rejection reason onto the run when the commit does not match', async () => {
    await expect(claimCodingRun(env, 'run-1', await identityToken({ sha: 'c'.repeat(40) }), GITHUB_RUN_ID)).rejects.toMatchObject({ status: 403 });
    const row = await runRow();
    expect(row.status).toBe('queued');
    expect(row.token_hash).toBeNull();
    expect(row.error).toMatch(/commit/i);
  });

  it('records a rejection when the workflow run reported by GitHub does not match', async () => {
    workflowRun = { ...workflowRun, display_title: 'Testosaurus fix another-run' };
    await expect(claimCodingRun(env, 'run-1', await identityToken(), GITHUB_RUN_ID)).rejects.toMatchObject({ status: 403 });
    expect((await runRow()).error).toMatch(/workflow run/i);
  });

  it('records a rejection when the workflow file ref does not match the execution branch', async () => {
    await expect(claimCodingRun(env, 'run-1', await identityToken({ workflow_ref: 'Owner/Repo/.github/workflows/other.yml@refs/heads/main' }), GITHUB_RUN_ID)).rejects.toMatchObject({ status: 403 });
    expect((await runRow()).error).toMatch(/workflow/i);
  });

  it('writes nothing for a claim from another repository', async () => {
    await expect(claimCodingRun(env, 'run-1', await identityToken({ repository: 'attacker/repo', workflow_ref: 'attacker/repo/.github/workflows/testosaurus-fix.yml@refs/heads/main' }), GITHUB_RUN_ID)).rejects.toMatchObject({ status: 403 });
    const row = await runRow();
    expect(row.error).toBeNull();
    expect(row.status).toBe('queued');
  });

  it('writes nothing when the identity token signature does not verify', async () => {
    await expect(claimCodingRun(env, 'run-1', await identityToken({}, strangerKey), GITHUB_RUN_ID)).rejects.toMatchObject({ status: 401 });
    expect((await runRow()).error).toBeNull();
  });

  it('still requires the repository id to match', async () => {
    workflowRun = { ...workflowRun, repository: { id: 7, full_name: 'Owner/Repo' } };
    await expect(claimCodingRun(env, 'run-1', await identityToken(), GITHUB_RUN_ID)).rejects.toMatchObject({ status: 403 });
    expect((await runRow()).status).toBe('queued');
  });

  it('keeps the rejection reason when the rejected run expires unclaimed', async () => {
    await expect(claimCodingRun(env, 'run-1', await identityToken({ sha: 'c'.repeat(40) }), GITHUB_RUN_ID)).rejects.toMatchObject({ status: 403 });
    await db.prepare("UPDATE coding_runs SET expires_at = ? WHERE id = 'run-1'").bind(new Date(Date.now() - 60_000).toISOString()).run();
    await expireCodingRuns(env);
    const row = await runRow();
    expect(row.status).toBe('failed');
    expect(row.error).toMatch(/^The GitHub runner was rejected: the workflow ran on a different commit/);
    expect(row.error).toMatch(/GitHub did not start the runner within 15 minutes; unverified requests were not charged$/);
  });

  it('uses the plain expiry message when a queued run expires without a rejection', async () => {
    await db.prepare("UPDATE coding_runs SET expires_at = ? WHERE id = 'run-1'").bind(new Date(Date.now() - 60_000).toISOString()).run();
    await expireCodingRuns(env);
    expect(await runRow()).toMatchObject({ status: 'failed', error: 'GitHub did not start the runner within 15 minutes; unverified requests were not charged' });
  });

  it('clears an earlier rejection once a valid claim succeeds', async () => {
    await expect(claimCodingRun(env, 'run-1', await identityToken({ sha: 'c'.repeat(40) }), GITHUB_RUN_ID)).rejects.toMatchObject({ status: 403 });
    expect((await runRow()).error).not.toBeNull();
    await claimCodingRun(env, 'run-1', await identityToken(), GITHUB_RUN_ID);
    expect((await runRow()).error).toBeNull();
  });
});

describe('the expiry of a claimed run', () => {
  const CLAIMED_ERROR = 'The coding run ran out of time 18 minutes after the runner started; unverified requests were not charged';

  afterEach(() => {
    vi.useRealTimers();
  });

  it('X3 sets expires_at to the claim time plus 18 minutes and keeps the 15-minute creation expiry', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const created = Date.now();
    await db.prepare("UPDATE coding_runs SET expires_at = ? WHERE id = 'run-1'").bind(new Date(created + 15 * 60_000).toISOString()).run();
    vi.setSystemTime(created + 14 * 60_000);
    const claimedAt = Date.now();
    await claimCodingRun(env, 'run-1', await identityToken(), GITHUB_RUN_ID);
    const row = await db.prepare("SELECT expires_at FROM coding_runs WHERE id = 'run-1'").first<{ expires_at: string }>();
    expect(row?.expires_at).toBe(new Date(claimedAt + 18 * 60_000).toISOString());
  });

  it('X1 keeps a claimed run alive past 16 minutes from creation and expires it 18 minutes after the claim', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const created = Date.now();
    await db.prepare("UPDATE coding_runs SET created_at = ?, expires_at = ? WHERE id = 'run-1'").bind(new Date(created).toISOString(), new Date(created + 15 * 60_000).toISOString()).run();
    vi.setSystemTime(created + 11 * 60_000);
    const claimedAt = Date.now();
    await claimCodingRun(env, 'run-1', await identityToken(), GITHUB_RUN_ID);
    vi.setSystemTime(created + 16 * 60_000);
    await expireCodingRuns(env);
    expect(await runRow()).toMatchObject({ status: 'investigating', error: null });
    vi.setSystemTime(claimedAt + 18 * 60_000 - 1000);
    await expireCodingRuns(env);
    expect((await runRow()).status).toBe('investigating');
    vi.setSystemTime(claimedAt + 18 * 60_000 + 1000);
    await expireCodingRuns(env);
    expect(await runRow()).toMatchObject({ status: 'failed', error: CLAIMED_ERROR });
  });

  it('X2 expires an unclaimed run 15 minutes after creation with the unclaimed message', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const created = Date.now();
    await db.prepare("UPDATE coding_runs SET created_at = ?, expires_at = ? WHERE id = 'run-1'").bind(new Date(created).toISOString(), new Date(created + 15 * 60_000).toISOString()).run();
    vi.setSystemTime(created + 15 * 60_000 - 1000);
    await expireCodingRuns(env);
    expect((await runRow()).status).toBe('queued');
    vi.setSystemTime(created + 15 * 60_000 + 1000);
    await expireCodingRuns(env);
    expect(await runRow()).toMatchObject({ status: 'failed', error: 'GitHub did not start the runner within 15 minutes; unverified requests were not charged' });
  });
});
