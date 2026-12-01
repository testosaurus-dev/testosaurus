import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createTestD1, seedUser } from './test-env';
import { encryptSecret } from './integrations-shared';
import { createApp } from './index';
import { dashboardRoutes } from './dashboard';
import { createManagementKey } from './db/management-keys';
import { createProject } from './db/projects';
import { settleCodingRun } from './coding-common';
import { createCodingRun } from './coding-runs';
import { checkFixMerges } from './fix-merge';
import { FIX_BRIDGE_SUMMARY, FIX_MERGE_AUDIT_ACTION, FIX_MERGE_NOTES, fixMergeShippedSummary } from './fix-merge-types';
import type { Env } from './types';

const allow = { limit: async () => ({ success: true }) };
const MCP_HEADERS = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-03-26' };
const HOUR = 3_600_000;
const SHA = 'a'.repeat(40);
const REPO = 'Owner/Repo';
const APP = 'https://testosaurus.dev';

interface World {
  projectId: string;
  repo: string;
  issueId: string;
  runId: string;
  prNumber: number;
  reportId: string;
}

interface Json {
  [key: string]: unknown;
}

interface Reply {
  status?: number;
  body?: Json;
}

interface PullOptions {
  repo: string;
  number: number;
  merged: boolean;
  mergedAt?: string | null;
  baseRef?: string;
  headRef: string;
  repoId?: number;
  headRepoId?: number | null;
  fullName?: string;
  body?: string;
  state?: string;
}

let db: D1Database;
let env: Env;
let ownerId: string;
let key: string;
let githubCalls: string[];
let pulls: Map<string, Reply>;
let counter: number;
let inflight: number;
let maxInflight: number;
let maxPerToken: number;
let perToken: Map<string, number>;
let delayMs: number;
let duringFetch: (() => Promise<void>) | null;

function authFor(userId: string): never {
  return { api: { getSession: vi.fn().mockResolvedValue({ user: { id: userId, email: `${userId}@x.test`, emailVerified: true }, session: { id: 's1', expiresAt: new Date() } }) } } as never;
}

function pull(options: PullOptions): Json {
  const repoId = options.repoId ?? 7;
  const fullName = options.fullName ?? options.repo;
  return {
    number: options.number,
    html_url: `https://github.com/${options.repo}/pull/${options.number}`,
    state: options.state ?? (options.merged ? 'closed' : 'open'),
    merged: options.merged,
    merged_at: options.mergedAt === undefined ? (options.merged ? new Date().toISOString() : null) : options.mergedAt,
    merge_commit_sha: SHA,
    body: options.body ?? '',
    head: { ref: options.headRef, sha: 'b'.repeat(40), repo: options.headRepoId === null ? null : { id: options.headRepoId ?? repoId, full_name: fullName } },
    base: { ref: options.baseRef ?? 'main', repo: { id: repoId, full_name: fullName, default_branch: 'main' } }
  };
}

async function mcp(name: string, args: Json, bearer = key): Promise<{ isError: boolean; text: string; json: Json }> {
  const response = await createApp().request('/mcp', {
    method: 'POST',
    headers: { ...MCP_HEADERS, authorization: `Bearer ${bearer}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })
  }, env);
  const body = (await response.json()) as { result: { isError?: boolean; content: Array<{ text: string }> } };
  const text = body.result.content[0].text;
  let json: Json = {};
  try {
    json = JSON.parse(text) as Json;
  } catch {
    json = {};
  }
  return { isError: body.result.isError === true, text, json };
}

async function rest(path: string, init: RequestInit = {}): Promise<Response> {
  return Promise.resolve(dashboardRoutes(authFor(ownerId)).request(path, init, env));
}

async function restItems(path: string): Promise<{ items: Json[]; total: number }> {
  const response = await rest(path);
  expect(response.status).toBe(200);
  return (await response.json()) as { items: Json[]; total: number };
}

async function restIssue(issueId: string): Promise<Json> {
  return (await restItems('/issues?perPage=100')).items.find((item) => item.issue_id === issueId)!;
}

async function mcpIssue(issueId: string): Promise<Json> {
  const items = (await mcp('list_issues', { perPage: 100 })).json.items as Json[];
  return items.find((item) => item.issue_id === issueId)!;
}

async function detail(issueId: string): Promise<Json> {
  return (await mcp('get_issue', { issueId })).json;
}

async function personShips(issueId: string): Promise<Response> {
  return rest(`/issues/${issueId}/fixes`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
}

async function newWorld(options: { repo?: string; detect?: boolean; markShipped?: boolean } = {}): Promise<World> {
  counter += 1;
  const repo = options.repo ?? REPO;
  const project = await createProject(db, ownerId, `App ${counter}`);
  await db.prepare('UPDATE projects SET github_repo = ?, merge_detection = ?, mark_shipped_on_merge = ? WHERE id = ?').bind(repo, options.detect === false ? 0 : 1, options.markShipped ? 1 : 0, project.id).run();
  const now = new Date().toISOString();
  const issueId = `0a1b2c3d-0000-4000-8000-${String(counter).padStart(12, '0')}`;
  const distilled = JSON.stringify({ title: `Title ${counter}`, category: 'bug', severity: 'high', summary: 'Summary', steps: ['Click pay'] });
  const context = JSON.stringify({ url: 'https://shop.example.com/pay', title: 'Pay', userAgent: 'UA', viewport: { width: 1, height: 1 }, language: 'en', console: [] });
  await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, distilled, distill_state, created_at, issue_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(`report-${counter}`, project.id, 'key', 'Pay fails', context, distilled, 'done', now, issueId).run();
  await db.prepare("INSERT INTO issue_groups (id, project_id, representative_submission_id, distilled, distill_state, evidence_revision, analyzed_evidence_revision, created_at, last_seen_at) VALUES (?, ?, ?, ?, 'done', 1, 1, ?, ?)")
    .bind(issueId, project.id, `report-${counter}`, distilled, now, now).run();
  return { projectId: project.id, repo, issueId, runId: `run-${counter}`, prNumber: 40 + counter, reportId: `report-${counter}` };
}

async function openRun(world: World, options: { id?: string; revisionOf?: string; noPr?: boolean; status?: string; refunded?: number; baseBranch?: string } = {}): Promise<void> {
  const now = new Date().toISOString();
  const id = options.id ?? world.runId;
  const role = { slug: `fixer-${id}`, label: 'Fixer', model: 'm', kind: 'coding', coding: { baseBranch: options.baseBranch ?? 'main', allowedPaths: ['src'], testCommands: ['npm test'], maxRunMicros: 1, maxMonthlyMicros: 1 } };
  const tests = [{ command: 'npm test', exitCode: 0, output: 'ok' }, { command: 'npm run lint', exitCode: 1, output: 'bad' }];
  const revision = options.revisionOf ? JSON.stringify({ sourceRunId: options.revisionOf, rootRunId: options.revisionOf, pullRequestNumber: world.prNumber, headRef: `testosaurus/fix-${options.revisionOf}`, feedback: 'Please rename the helper.' }) : null;
  await db.prepare("INSERT INTO coding_runs (id, owner_id, project_id, submission_id, issue_id, role_slug, role_json, repo, base_sha, period, status, max_run_micros, spent_micros, created_at, updated_at, expires_at, pull_request_url, tests_json, revision_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1000000, 1, ?, ?, ?, ?, ?, ?)")
    .bind(id, ownerId, world.projectId, world.reportId, world.issueId, role.slug, JSON.stringify(role), world.repo, 'c'.repeat(40), now.slice(0, 7), options.status ?? 'publishing', now, now, new Date(Date.now() + HOUR).toISOString(), options.noPr ? null : `https://github.com/${world.repo}/pull/${world.prNumber}`, JSON.stringify(tests), revision).run();
  if (options.refunded) await db.prepare('UPDATE coding_runs SET refunded = 1 WHERE id = ?').bind(id).run();
}

function pullKey(world: World): string {
  return `${world.repo.toLowerCase()}#${world.prNumber}`;
}

function answer(world: World, merged: boolean, extra: Partial<PullOptions> = {}): void {
  pulls.set(pullKey(world), { body: pull({ repo: world.repo, number: world.prNumber, merged, headRef: `testosaurus/fix-${world.runId}`, ...extra }) });
}

async function rows<T = Json>(sql: string, ...binds: unknown[]): Promise<T[]> {
  return (await db.prepare(sql).bind(...binds).all<T>()).results;
}

async function due(): Promise<void> {
  await db.prepare('UPDATE fix_merge_checks SET next_check_at = ?').bind(new Date(Date.now() - 1000).toISOString()).run();
}

async function tick(): Promise<void> {
  await due();
  await checkFixMerges(env);
}

interface CheckState {
  outcome: string;
  last_error: string | null;
  repo_id: number | null;
  base_ref: string | null;
  checks: number;
}

async function checkOf(world: World): Promise<CheckState> {
  return (await rows<CheckState>('SELECT outcome, last_error, repo_id, base_ref, checks FROM fix_merge_checks WHERE project_id = ?', world.projectId))[0];
}

async function mergeRows(world: World): Promise<Json[]> {
  return rows("SELECT id FROM issue_fixes WHERE source = 'merge' AND project = ?", world.projectId);
}

beforeEach(async () => {
  db = await createTestD1();
  env = {
    DB: db,
    AUTH_SECRET: 'test-secret-0123456789abcdefghijklmnop',
    APP_BASE_URL: APP,
    LLM_GATEWAY_KEY: 'gateway-key',
    SCREENSHOTS: {},
    RATE_LIMITER: allow,
    MINT_LIMITER: allow,
    BOOTSTRAP_LIMITER: allow,
    API_V1_LIMITER: allow,
    MCP_LIMITER: allow,
    DISTILL_QUEUE: { send: async () => undefined },
    PLAN_PROJECT_LIMIT_FREE: '50'
  } as unknown as Env;
  ownerId = await seedUser(db, 'owner@example.com', 'password-12345', 'Owner Olive');
  key = (await createManagementKey(db, ownerId, 'full agent')).key;
  await db.prepare('INSERT INTO integrations (owner_id, kind, config, created_at) VALUES (?, ?, ?, ?)').bind(ownerId, 'github', JSON.stringify({ tokenEnc: await encryptSecret('gh-token', env) }), new Date().toISOString()).run();
  githubCalls = [];
  pulls = new Map();
  counter = 0;
  inflight = 0;
  maxInflight = 0;
  maxPerToken = 0;
  perToken = new Map();
  delayMs = 0;
  duringFetch = null;
  vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href);
    const method = init?.method ?? 'GET';
    if (url.hostname === 'api.github.com' && method === 'GET' && /^\/repos\/[^/]+\/[^/]+\/commits\/main$/.test(url.pathname)) return new Response(JSON.stringify({ sha: 'b'.repeat(40) }), { status: 200 });
    if (url.hostname === 'api.github.com' && method === 'GET' && url.pathname.endsWith('/contents/.github/workflows/testosaurus-fix.yml')) return new Response(JSON.stringify({ type: 'file' }), { status: 200 });
    if (url.hostname === 'api.github.com' && method === 'POST' && url.pathname.endsWith('/actions/workflows/testosaurus-fix.yml/dispatches')) return new Response(null, { status: 204 });
    const match = /^\/repos\/([^/]+\/[^/]+)\/pulls\/(\d+)$/.exec(url.pathname);
    if (url.hostname !== 'api.github.com' || !match) throw new Error(`unexpected fetch ${method} ${href}`);
    const id = `${match[1].toLowerCase()}#${match[2]}`;
    githubCalls.push(id);
    const token = String((init?.headers as Record<string, string> | undefined)?.Authorization ?? '');
    inflight += 1;
    maxInflight = Math.max(maxInflight, inflight);
    const mine = (perToken.get(token) ?? 0) + 1;
    perToken.set(token, mine);
    maxPerToken = Math.max(maxPerToken, mine);
    if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
    if (duringFetch) await duringFetch();
    inflight -= 1;
    perToken.set(token, mine - 1);
    const reply = pulls.get(id);
    if (!reply) return new Response('{}', { status: 404 });
    return new Response(reply.status === 301 ? null : JSON.stringify(reply.body ?? {}), { status: reply.status ?? 200, headers: reply.status === 301 ? { location: `https://api.github.com/repositories/7/pulls/${match[2]}` } : undefined });
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Z1 a coding run through the bridge, the checks, the merge and the shipped row', () => {
  it('follows one pull request from a settled run to a person’s own shipped record', async () => {
    const world = await newWorld();
    const off = await newWorld({ repo: 'Owner/Other' });
    const detectOff = await newWorld({ repo: 'Owner/Third', detect: false });
    for (const each of [world, off, detectOff]) await openRun(each);
    for (const each of [world, off, detectOff]) await settleCodingRun(env, each.runId, 'completed');

    const proposals = await rows<{ id: string; state: string; source: string; coding_run_id: string; summary: string; tests_json: string; key_id: string | null; user_id: string | null }>('SELECT * FROM issue_fixes WHERE issue_id = ?', world.issueId);
    expect(proposals).toHaveLength(1);
    expect(proposals[0]).toMatchObject({ state: 'proposed', source: 'coding_run', coding_run_id: world.runId, summary: FIX_BRIDGE_SUMMARY, key_id: null, user_id: null });
    expect(JSON.parse(proposals[0].tests_json)).toEqual([{ command: 'npm test', passed: true }, { command: 'npm run lint', passed: false }]);
    await settleCodingRun(env, world.runId, 'completed');
    expect(await rows('SELECT id FROM issue_fixes WHERE issue_id = ?', world.issueId)).toHaveLength(1);

    expect(await restIssue(world.issueId)).toMatchObject({ fix_state: 'proposed', fix_agent: 'Testosaurus', fix_merge: null });
    expect(await mcpIssue(world.issueId)).toMatchObject({ fix_state: 'proposed', fix_merge: null });
    expect((await detail(world.issueId)).fixes).toEqual([expect.objectContaining({ state: 'proposed', source: 'coding_run', keyName: 'Testosaurus' })]);

    for (const each of [world, off]) answer(each, false);
    await checkFixMerges(env);
    expect(githubCalls.sort()).toEqual([pullKey(off), pullKey(world)].sort());
    expect(await rows('SELECT fix_id FROM fix_merge_checks WHERE project_id = ?', detectOff.projectId)).toHaveLength(0);
    expect(await restIssue(world.issueId)).toMatchObject({ fix_state: 'proposed', fix_merge: { state: 'open', mergedAt: null, base: null } });
    expect(await mcpIssue(world.issueId)).toMatchObject({ fix_state: 'proposed', fix_merge: { state: 'open', mergedAt: null, base: null } });
    expect((await detail(world.issueId)).fix_merge).toEqual({ state: 'open', mergedAt: null, base: null });

    const config = (await mcp('get_config', {})).json as { document: { projects: Array<{ id: string; fixMerges: Json }> } };
    expect(config.document.projects.find((project) => project.id === world.projectId)!.fixMerges).toEqual({ detect: true, markShipped: false });
    expect(config.document.projects.find((project) => project.id === detectOff.projectId)!.fixMerges).toEqual({ detect: false, markShipped: false });
    for (const project of config.document.projects) if (project.id === world.projectId) project.fixMerges = { detect: true, markShipped: true };
    expect((await mcp('apply_config', { config: config.document })).isError).toBe(false);
    expect(await rows('SELECT id, merge_detection AS d, mark_shipped_on_merge AS m FROM projects ORDER BY id')).toEqual(expect.arrayContaining([{ id: world.projectId, d: 1, m: 1 }, { id: off.projectId, d: 1, m: 0 }, { id: detectOff.projectId, d: 0, m: 0 }]));

    const mergedAt = new Date(Date.now() - 1000).toISOString();
    answer(world, true, { mergedAt });
    answer(off, true, { mergedAt });
    const statusBefore = await rows('SELECT id, status, revision FROM issue_groups ORDER BY id');
    githubCalls = [];
    await tick();
    expect(githubCalls).toHaveLength(2);

    expect(await restIssue(world.issueId)).toMatchObject({ fix_state: 'shipped', fix_agent: 'Testosaurus', fix_merge: { state: 'merged', mergedAt, base: 'main' } });
    expect(await mcpIssue(world.issueId)).toMatchObject({ fix_state: 'shipped', fix_merge: { state: 'merged', mergedAt, base: 'main' } });
    const merged = await detail(world.issueId);
    expect(merged.fix_merge).toEqual({ state: 'merged', mergedAt, base: 'main' });
    const shipped = (merged.fixes as Json[])[0];
    expect(shipped).toMatchObject({ state: 'shipped', source: 'merge', keyName: 'Testosaurus', keyId: null, userId: null, prUrl: `https://github.com/${world.repo}/pull/${world.prNumber}`, summary: fixMergeShippedSummary('main') });
    expect(String(shipped.summary)).toContain('This records the merge, not a deploy.');
    expect(await rows('SELECT id, status, revision FROM issue_groups ORDER BY id')).toEqual(statusBefore);
    const audits = await rows<{ key_id: string | null; target: string; payload_json: string }>('SELECT key_id, target, payload_json FROM management_audit WHERE action = ?', FIX_MERGE_AUDIT_ACTION);
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ key_id: null, target: world.issueId });
    expect(JSON.parse(audits[0].payload_json)).toEqual({ fixId: shipped.id, proposalFixId: proposals[0].id, prUrl: `https://github.com/${world.repo}/pull/${world.prNumber}`, base: 'main' });

    expect(await restIssue(off.issueId)).toMatchObject({ fix_state: 'proposed', fix_merge: { state: 'merged', base: 'main' } });
    expect(await mcpIssue(off.issueId)).toMatchObject({ fix_state: 'proposed', fix_merge: { state: 'merged', base: 'main' } });
    expect(await mergeRows(off)).toHaveLength(0);

    const fixCount = (await rows('SELECT id FROM issue_fixes')).length;
    const auditCount = (await rows('SELECT id FROM management_audit')).length;
    githubCalls = [];
    await tick();
    await tick();
    for (const each of [world, off, detectOff]) await settleCodingRun(env, each.runId, 'completed');
    expect(githubCalls).toEqual([]);
    expect((await rows('SELECT id FROM issue_fixes')).length).toBe(fixCount);
    expect((await rows('SELECT id FROM management_audit')).length).toBe(auditCount);

    expect((await personShips(world.issueId)).status).toBe(200);
    const history = (await detail(world.issueId)).fixes as Json[];
    expect(history.map((fix) => [fix.state, fix.source, fix.userId === null ? fix.keyName : 'person'])).toEqual([['shipped', null, 'person'], ['shipped', 'merge', 'Testosaurus'], ['proposed', 'coding_run', 'Testosaurus']]);
    expect(await restIssue(world.issueId)).toMatchObject({ fix_state: 'shipped', fix_agent: 'Owner Olive' });
  });

  it('keeps a closed pull request out of fix_state, the filter and its count, and in the history', async () => {
    const world = await newWorld();
    await openRun(world);
    await settleCodingRun(env, world.runId, 'completed');
    await checkFixMerges(env);
    pulls.set(pullKey(world), { body: { ...pull({ repo: world.repo, number: world.prNumber, merged: false, headRef: `testosaurus/fix-${world.runId}` }), state: 'closed' } });
    expect((await restItems('/issues?fix=proposed&perPage=100')).total).toBe(1);
    await tick();
    expect((await restItems('/issues?fix=proposed&perPage=100')).total).toBe(0);
    expect(await restIssue(world.issueId)).toMatchObject({ fix_state: null, fix_merge: { state: 'closed' } });
    expect(await mcpIssue(world.issueId)).toMatchObject({ fix_state: null, fix_merge: { state: 'closed' } });
    expect(((await detail(world.issueId)).fixes as Json[]).map((fix) => fix.state)).toEqual(['proposed']);
  });
});

type Path = 'A' | 'B';

interface PathWorld extends World {
  headRef: string;
  mergedAt: string;
}

async function proposedBy(path: Path, options: { markShipped?: boolean; repo?: string } = {}): Promise<PathWorld> {
  const world = await newWorld({ repo: options.repo, markShipped: options.markShipped });
  if (path === 'B') {
    await openRun(world);
    await settleCodingRun(env, world.runId, 'completed');
    return { ...world, headRef: `testosaurus/fix-${world.runId}`, mergedAt: new Date(Date.now() - 1000).toISOString() };
  }
  const recorded = await mcp('record_fix', { issueId: world.issueId, state: 'proposed', summary: 'By a key.', prUrl: `https://github.com/${world.repo}/pull/${world.prNumber}` });
  expect(recorded.isError).toBe(false);
  return { ...world, headRef: `testosaurus/${world.issueId.slice(0, 8)}-fix`, mergedAt: new Date(Date.now() + 2000).toISOString() };
}

describe.each(['B', 'A'] as const)('Z2 the guards of plan 3.4.3 on Path %s', (path) => {
  async function settled(world: PathWorld, extra: Partial<PullOptions> = {}): Promise<CheckState> {
    answer(world, true, { headRef: world.headRef, mergedAt: world.mergedAt, ...extra });
    await tick();
    return checkOf(world);
  }

  it('merges and writes the shipped row when every guard holds', async () => {
    const world = await proposedBy(path, { markShipped: true });
    expect(await settled(world)).toMatchObject({ outcome: 'merged', repo_id: 7, base_ref: 'main' });
    expect(await mergeRows(world)).toHaveLength(1);
  });

  it('T1 refuses a first answer whose repository name differs and notes the move', async () => {
    const world = await proposedBy(path, { markShipped: true });
    expect(await settled(world, { fullName: 'Other/Name' })).toMatchObject({ outcome: 'unlinked', last_error: FIX_MERGE_NOTES.renamed, repo_id: null });
    expect(await mergeRows(world)).toHaveLength(0);
  });

  it('T1 accepts a name that differs only in case and binds the repository id', async () => {
    const world = await proposedBy(path, { markShipped: true });
    expect(await settled(world, { fullName: world.repo.toLowerCase() })).toMatchObject({ outcome: 'merged', repo_id: 7 });
  });

  it('T1 refuses a later answer from another repository id and keeps the bound id', async () => {
    const world = await proposedBy(path, { markShipped: true });
    answer(world, false, { headRef: world.headRef });
    await tick();
    expect(await checkOf(world)).toMatchObject({ outcome: 'open', repo_id: 7 });
    expect(await settled(world, { repoId: 8 })).toMatchObject({ outcome: 'unlinked', last_error: FIX_MERGE_NOTES.renamed, repo_id: 7 });
    expect(await mergeRows(world)).toHaveLength(0);
  });

  it('T2 marks a moved repository unlinked with the note and never follows the redirect', async () => {
    const world = await proposedBy(path, { markShipped: true });
    pulls.set(pullKey(world), { status: 301 });
    await tick();
    expect(await checkOf(world)).toMatchObject({ outcome: 'unlinked', last_error: FIX_MERGE_NOTES.renamed });
    expect(githubCalls).toHaveLength(1);
  });

  it.each([['another id', 9], ['a deleted repository', null]])('T3 marks a pull request from %s unlinked', async (_name, headRepoId) => {
    const world = await proposedBy(path, { markShipped: true });
    expect(await settled(world, { headRepoId })).toMatchObject({ outcome: 'unlinked' });
    expect(await mergeRows(world)).toHaveLength(0);
  });

  it('T4 keeps merged:true without merged_at open and counts the check', async () => {
    const world = await proposedBy(path, { markShipped: true });
    expect(await settled(world, { mergedAt: null })).toMatchObject({ outcome: 'open', checks: 1, last_error: null });
    expect(await mergeRows(world)).toHaveLength(0);
  });

  it('T4 trusts neither a stray merged_at nor a merged flag on an open pull request', async () => {
    const world = await proposedBy(path, { markShipped: true });
    answer(world, false, { headRef: world.headRef, state: 'open', mergedAt: world.mergedAt });
    await tick();
    expect(await checkOf(world)).toMatchObject({ outcome: 'open', checks: 1 });
    answer(world, true, { headRef: world.headRef, state: 'open', mergedAt: world.mergedAt });
    await tick();
    expect(await checkOf(world)).toMatchObject({ outcome: 'open', checks: 2 });
    expect(await mergeRows(world)).toHaveLength(0);
  });

  it('T5 marks another base branch wrong_base and writes nothing', async () => {
    const world = await proposedBy(path, { markShipped: true });
    expect(await settled(world, { baseRef: 'develop' })).toMatchObject({ outcome: 'wrong_base', base_ref: 'develop' });
    expect(await mergeRows(world)).toHaveLength(0);
    expect((await restIssue(world.issueId)).fix_merge).toMatchObject({ state: 'wrong_base', base: 'develop' });
  });

  it('T6 marks a head that does not name the fix unlinked', async () => {
    const world = await proposedBy(path, { markShipped: true });
    expect(await settled(world, { headRef: 'feature/checkout' })).toMatchObject({ outcome: 'unlinked' });
    expect(await mergeRows(world)).toHaveLength(0);
  });

  it('T8 leaves a person’s ship working after a failed check', async () => {
    const world = await proposedBy(path, { markShipped: true });
    await settled(world, { baseRef: 'develop' });
    expect((await personShips(world.issueId)).status).toBe(200);
    expect(await rows("SELECT id FROM issue_fixes WHERE project = ? AND state = 'shipped' AND user_id IS NOT NULL", world.projectId)).toHaveLength(1);
  });

  it('T9 writes no shipped row after a person’s shipped row made after the proposal', async () => {
    const world = await proposedBy(path, { markShipped: true });
    await db.prepare("UPDATE issue_fixes SET created_at = ? WHERE project = ?").bind(new Date(Date.now() - 30_000).toISOString(), world.projectId).run();
    expect((await personShips(world.issueId)).status).toBe(200);
    expect(await settled(world)).toMatchObject({ outcome: 'merged' });
    expect(await mergeRows(world)).toHaveLength(0);
  });

  it('T9 writes no shipped row when a newer proposal means the issue moved on', async () => {
    const world = await proposedBy(path, { markShipped: true });
    answer(world, false, { headRef: world.headRef });
    await tick();
    expect(await checkOf(world)).toMatchObject({ outcome: 'open', checks: 1 });
    const recorded = await mcp('record_fix', { issueId: world.issueId, state: 'proposed', summary: 'Another try.', prUrl: `https://github.com/${world.repo}/pull/999` });
    expect(recorded.isError).toBe(false);
    expect(await settled(world)).toMatchObject({ outcome: 'merged' });
    expect(await mergeRows(world)).toHaveLength(0);
  });

  it.each(['resolved', 'dismissed'])('T10 records the merge and the shipped row on a %s issue and leaves its status', async (status) => {
    const world = await proposedBy(path, { markShipped: true });
    await db.prepare('UPDATE issue_groups SET status = ? WHERE id = ?').bind(status, world.issueId).run();
    expect(await settled(world)).toMatchObject({ outcome: 'merged' });
    expect(await mergeRows(world)).toHaveLength(1);
    expect(await rows<{ status: string }>('SELECT status FROM issue_groups WHERE id = ?', world.issueId)).toEqual([{ status }]);
  });

  it('the switch off records the outcome only', async () => {
    const world = await proposedBy(path, { markShipped: false });
    expect(await settled(world)).toMatchObject({ outcome: 'merged' });
    expect(await mergeRows(world)).toHaveLength(0);
    expect(await mcpIssue(world.issueId)).toMatchObject({ fix_state: 'proposed', fix_merge: { state: 'merged' } });
  });
});

describe('Z2 Path A only', () => {
  it('T6 accepts the issue id in the body and a dashboard link to a report of the issue', async () => {
    const byId = await proposedBy('A', { markShipped: true });
    answer(byId, true, { headRef: 'feature/checkout', mergedAt: byId.mergedAt, body: `Fixes ${byId.issueId}` });
    const byLink = await proposedBy('A', { markShipped: true });
    answer(byLink, true, { headRef: 'feature/checkout', mergedAt: byLink.mergedAt, body: `See ${APP}/dashboard/?id=${byLink.reportId}` });
    const refused = await proposedBy('A', { markShipped: true });
    answer(refused, true, { headRef: 'feature/checkout', mergedAt: refused.mergedAt, body: `See ${APP}/dashboard/?id=${byLink.reportId} and https://evil.example/dashboard/?id=${refused.reportId}` });
    await tick();
    expect((await checkOf(byId)).outcome).toBe('merged');
    expect((await checkOf(byLink)).outcome).toBe('merged');
    expect((await checkOf(refused)).outcome).toBe('unlinked');
  });

  it('T7 marks a merge that predates the record merged_before_record and writes no fix row', async () => {
    const world = await proposedBy('A', { markShipped: true });
    answer(world, true, { headRef: world.headRef, mergedAt: new Date(Date.now() - HOUR).toISOString() });
    await tick();
    expect(await checkOf(world)).toMatchObject({ outcome: 'merged_before_record' });
    expect(await mergeRows(world)).toHaveLength(0);
    expect(await rows('SELECT id FROM management_audit WHERE action = ?', FIX_MERGE_AUDIT_ACTION)).toHaveLength(0);
  });

  it('T12 enrols nothing and makes no request without a GitHub connection', async () => {
    await db.prepare('DELETE FROM integrations WHERE owner_id = ?').bind(ownerId).run();
    const world = await proposedBy('A', { markShipped: true });
    await tick();
    expect(githubCalls).toEqual([]);
    expect(await rows('SELECT fix_id FROM fix_merge_checks WHERE project_id = ?', world.projectId)).toHaveLength(0);
  });
});

describe('Z2 Path B only', () => {
  it('T5 expects the run’s base branch, not the default branch', async () => {
    const right = await newWorld({ markShipped: true });
    const wrong = await newWorld({ markShipped: true });
    for (const world of [right, wrong]) {
      await openRun(world, { baseBranch: 'release' });
      await settleCodingRun(env, world.runId, 'completed');
    }
    const mergedAt = new Date(Date.now() - 1000).toISOString();
    answer(right, true, { baseRef: 'release', mergedAt });
    answer(wrong, true, { baseRef: 'main', mergedAt });
    await tick();
    expect(await checkOf(right)).toMatchObject({ outcome: 'merged', base_ref: 'release' });
    expect(await checkOf(wrong)).toMatchObject({ outcome: 'wrong_base', base_ref: 'main' });
    expect(await mergeRows(right)).toHaveLength(1);
    expect(await mergeRows(wrong)).toHaveLength(0);
  });

  it('T11 follows one pull request for a root run and its revision and writes one bridge row', async () => {
    const world = await newWorld({ markShipped: true });
    await openRun(world);
    await settleCodingRun(env, world.runId, 'completed');
    await openRun(world, { id: 'revision-run', revisionOf: world.runId });
    await settleCodingRun(env, 'revision-run', 'completed');
    expect(await rows("SELECT id FROM issue_fixes WHERE project = ? AND source = 'coding_run'", world.projectId)).toHaveLength(1);
    answer(world, false);
    await tick();
    expect(githubCalls).toEqual([pullKey(world)]);
    expect(await rows('SELECT fix_id FROM fix_merge_checks WHERE project_id = ?', world.projectId)).toHaveLength(1);
    answer(world, true, { mergedAt: new Date(Date.now() - 1000).toISOString() });
    await tick();
    expect(await checkOf(world)).toMatchObject({ outcome: 'merged' });
    expect(await mergeRows(world)).toHaveLength(1);
  });

  it('3.4.1 does not poll a project archived after enrolment and leaves the row open', async () => {
    const world = await proposedBy('B');
    answer(world, false);
    await tick();
    expect(githubCalls).toEqual([pullKey(world)]);
    await db.prepare('UPDATE projects SET archived = 1 WHERE id = ?').bind(world.projectId).run();
    answer(world, true, { mergedAt: new Date(Date.now() - 1000).toISOString() });
    githubCalls.length = 0;
    await tick();
    expect(githubCalls).toEqual([]);
    expect(await checkOf(world)).toMatchObject({ outcome: 'open', checks: 1 });
  });

  it('T1 enrols nothing for a project moved to another repository after the run', async () => {
    const world = await newWorld();
    await openRun(world);
    await settleCodingRun(env, world.runId, 'completed');
    await db.prepare("UPDATE projects SET github_repo = 'Owner/Moved' WHERE id = ?").bind(world.projectId).run();
    await tick();
    expect(githubCalls).toEqual([]);
    expect(await rows('SELECT fix_id FROM fix_merge_checks WHERE project_id = ?', world.projectId)).toHaveLength(0);
  });
});

async function otherOwner(index: number, rowsEach: number): Promise<void> {
  const id = `extra-owner-${index}`;
  const now = new Date().toISOString();
  await db.prepare('INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)').bind(id, `Extra ${index}`, `extra${index}@example.com`, now, now).run();
  const projectId = `extra-project-${index}`;
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, github_repo) VALUES (?, ?, ?, ?, ?)').bind(projectId, id, `Extra ${index}`, now, `Extra${index}/Repo`).run();
  await db.prepare('INSERT INTO integrations (owner_id, kind, config, created_at) VALUES (?, ?, ?, ?)').bind(id, 'github', JSON.stringify({ tokenEnc: await encryptSecret(`gh-token-${index}`, env) }), now).run();
  for (let row = 0; row < rowsEach; row++) {
    const issueId = `extra-issue-${index}-${row}`;
    const fixId = `extra-fix-${index}-${row}`;
    await db.prepare("INSERT INTO issue_groups (id, project_id, distill_state, created_at, last_seen_at) VALUES (?, ?, 'done', ?, ?)").bind(issueId, projectId, now, now).run();
    await db.prepare("INSERT INTO issue_fixes (id, issue_id, owner_id, project, key_id, user_id, state, summary, pr_url, commit_sha, tests_json, created_at) VALUES (?, ?, ?, ?, NULL, NULL, 'proposed', 'Fix', ?, NULL, '[]', ?)").bind(fixId, issueId, id, projectId, `https://github.com/Extra${index}/Repo/pull/${row + 1}`, now).run();
    await db.prepare('INSERT INTO fix_merge_checks (fix_id, issue_id, owner_id, project_id, repo, pr_number, next_check_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(fixId, issueId, id, projectId, `Extra${index}/Repo`, row + 1, new Date(Date.now() - 60_000).toISOString(), now).run();
  }
}

describe('Z2 the tick', () => {
  it('3.4.1 makes at most 20 requests, 4 at a time and one at a time per owner', async () => {
    for (let index = 0; index < 9; index++) await otherOwner(index, 3);
    delayMs = 5;
    await checkFixMerges(env);
    expect(githubCalls).toHaveLength(20);
    expect(maxInflight).toBeGreaterThan(1);
    expect(maxInflight).toBeLessThanOrEqual(4);
    expect(maxPerToken).toBe(1);
  });

  it('3.4.1 keeps going with the owner’s other rows when one row’s write fails', async () => {
    const first = await proposedBy('B');
    const second = await proposedBy('B');
    answer(first, false);
    answer(second, false);
    await tick();
    expect([(await checkOf(first)).checks, (await checkOf(second)).checks]).toEqual([1, 1]);
    let batches = 0;
    const failing = new Proxy(db, {
      get(target, prop) {
        const value = Reflect.get(target, prop, target) as unknown;
        if (prop === 'batch') {
          return async (statements: unknown[]) => {
            batches += 1;
            if (batches === 2) throw new Error('boom');
            return (value as (items: unknown[]) => Promise<unknown>).call(target, statements);
          };
        }
        return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
      }
    });
    env = { ...env, DB: failing } as Env;
    await due();
    await expect(checkFixMerges(env)).resolves.toBeUndefined();
    expect([(await checkOf(first)).checks, (await checkOf(second)).checks].sort()).toEqual([1, 2]);
  });

  it('3.4.1 refuses to enrol a pull request URL of another repository of the same length', async () => {
    const world = await newWorld({ repo: 'Owner/Repo' });
    const recorded = await mcp('record_fix', { issueId: world.issueId, state: 'proposed', summary: 'By a key.', prUrl: `https://github.com/Other/Repo/pull/${world.prNumber}` });
    expect(recorded.isError).toBe(false);
    await tick();
    expect(await rows('SELECT fix_id FROM fix_merge_checks WHERE project_id = ?', world.projectId)).toHaveLength(0);
    expect(githubCalls).toEqual([]);
  });

  it('T9 backs the idempotence with a unique index on the merge row and one on the run state', async () => {
    const world = await proposedBy('B', { markShipped: true });
    const insert = (id: string, state: string, source: string, run: string | null) => db.prepare("INSERT INTO issue_fixes (id, issue_id, owner_id, project, key_id, user_id, state, summary, pr_url, commit_sha, tests_json, created_at, source, coding_run_id) VALUES (?, ?, ?, ?, NULL, NULL, ?, 'S', ?, NULL, '[]', ?, ?, ?)")
      .bind(id, world.issueId, ownerId, world.projectId, state, `https://github.com/${world.repo}/pull/1`, new Date().toISOString(), source, run).run();
    await insert('m1', 'shipped', 'merge', null);
    await expect(insert('m2', 'shipped', 'merge', null)).rejects.toThrow();
    await expect(insert('b2', 'proposed', 'coding_run', world.runId)).rejects.toThrow();
    await db.prepare('DROP INDEX issue_fixes_merge_once').run();
    await db.prepare('DROP INDEX issue_fixes_run_state').run();
    await insert('m2', 'shipped', 'merge', null);
    await insert('b2', 'proposed', 'coding_run', world.runId);
  });

  it('3.4.2 reads detection at write time as well as the shipped switch', async () => {
    const world = await proposedBy('B', { markShipped: true });
    duringFetch = async () => {
      await db.prepare('UPDATE projects SET merge_detection = 0 WHERE id = ?').bind(world.projectId).run();
    };
    answer(world, true, { mergedAt: new Date(Date.now() - 1000).toISOString() });
    await tick();
    expect(await checkOf(world)).toMatchObject({ outcome: 'merged' });
    expect(await mergeRows(world)).toHaveLength(0);
  });

  it('T9 swallows a second merge row for the same pull request instead of failing the settle', async () => {
    const world = await proposedBy('B', { markShipped: true });
    const proposal = (await rows<{ pr_url: string }>("SELECT pr_url FROM issue_fixes WHERE project = ? AND state = 'proposed'", world.projectId))[0];
    await db.prepare("INSERT INTO issue_fixes (id, issue_id, owner_id, project, key_id, user_id, state, summary, pr_url, commit_sha, tests_json, created_at, source, coding_run_id, merged_at, merge_commit_sha) VALUES ('older-merge', ?, ?, ?, NULL, NULL, 'shipped', 'Merged', ?, NULL, '[]', ?, 'merge', NULL, ?, ?)")
      .bind(world.issueId, ownerId, world.projectId, proposal.pr_url, new Date(Date.now() - 5 * HOUR).toISOString(), new Date(Date.now() - 5 * HOUR).toISOString(), SHA).run();
    answer(world, true, { mergedAt: new Date(Date.now() - 1000).toISOString() });
    await tick();
    expect(await checkOf(world)).toMatchObject({ outcome: 'merged', checks: 1 });
    expect(await mergeRows(world)).toHaveLength(1);
    expect(await rows('SELECT id FROM management_audit WHERE action = ?', FIX_MERGE_AUDIT_ACTION)).toHaveLength(0);
  });
});

describe('Z2 the bridge', () => {
  it('3.5 writes no row for a completed run without a pull request', async () => {
    const world = await newWorld();
    await openRun(world, { noPr: true });
    await settleCodingRun(env, world.runId, 'completed');
    expect(await rows('SELECT id FROM issue_fixes WHERE project = ?', world.projectId)).toHaveLength(0);
  });

  it('3.5 leaves a run that already has its proposed row with that one row', async () => {
    const world = await newWorld();
    await openRun(world);
    await db.prepare("INSERT INTO issue_fixes (id, issue_id, owner_id, project, key_id, user_id, state, summary, pr_url, commit_sha, tests_json, created_at, source, coding_run_id) VALUES ('backfilled', ?, ?, ?, NULL, NULL, 'proposed', ?, ?, NULL, '[]', ?, 'coding_run', ?)")
      .bind(world.issueId, ownerId, world.projectId, FIX_BRIDGE_SUMMARY, `https://github.com/${world.repo}/pull/${world.prNumber}`, new Date().toISOString(), world.runId).run();
    await settleCodingRun(env, world.runId, 'completed');
    expect(await rows('SELECT id FROM issue_fixes WHERE project = ?', world.projectId)).toHaveLength(1);
  });

  it('3.5 writes a row only for the call that settled the run', async () => {
    const world = await newWorld();
    await openRun(world, { status: 'completed', refunded: 1 });
    await settleCodingRun(env, world.runId, 'completed');
    expect(await rows('SELECT id FROM issue_fixes WHERE project = ?', world.projectId)).toHaveLength(0);
  });
});

describe('Z2 expiry', () => {
  it('decision 19 creates a run that expires 15 minutes after its creation', async () => {
    const world = await newWorld();
    const role = { slug: 'fixer', label: 'Fixer', model: 'alibaba/qwen-3-14b', kind: 'coding', coding: { baseBranch: 'main', allowedPaths: ['src'], testCommands: ['npm test'], maxRunMicros: 1_000_000, maxMonthlyMicros: 10_000_000 } };
    await db.prepare('UPDATE projects SET ai_settings = ? WHERE id = ?').bind(JSON.stringify({ roles: [role] }), world.projectId).run();
    await db.prepare("INSERT INTO account_access (owner_id, kind, starts_at, created_by, updated_at) VALUES (?, 'internal', ?, 'test', ?)").bind(ownerId, new Date().toISOString(), new Date().toISOString()).run();
    const run = await createCodingRun(env, ownerId, world.reportId, 'fixer');
    expect(Date.parse(run.expires_at) - Date.parse(run.created_at)).toBe(15 * 60_000);
  });
});

describe('Z3 seams', () => {
  it('S1 maps fixMerges.detect to merge_detection for enrolment and polling, with the defaults of 0076', async () => {
    const world = await proposedBy('B');
    const config = (await mcp('get_config', {})).json as { document: { projects: Array<{ id: string; fixMerges: Json }> } };
    config.document.projects.find((project) => project.id === world.projectId)!.fixMerges = { detect: false, markShipped: false };
    expect((await mcp('apply_config', { config: config.document })).isError).toBe(false);
    expect(await rows('SELECT merge_detection AS d, mark_shipped_on_merge AS m FROM projects WHERE id = ?', world.projectId)).toEqual([{ d: 0, m: 0 }]);
    answer(world, false);
    await tick();
    expect(githubCalls).toEqual([]);
    expect(await rows('SELECT fix_id FROM fix_merge_checks WHERE project_id = ?', world.projectId)).toHaveLength(0);
    config.document.projects.find((project) => project.id === world.projectId)!.fixMerges = { detect: true, markShipped: false };
    expect((await mcp('apply_config', { config: config.document })).isError).toBe(false);
    await tick();
    expect(githubCalls).toEqual([pullKey(world)]);
    config.document.projects.find((project) => project.id === world.projectId)!.fixMerges = { detect: true, markShipped: true };
    expect((await mcp('apply_config', { config: config.document })).isError).toBe(false);
    answer(world, true, { mergedAt: new Date(Date.now() - 1000).toISOString() });
    await tick();
    expect(await mergeRows(world)).toHaveLength(1);
  });

  it('S1 starts a project created through the document with detection on', async () => {
    const config = (await mcp('get_config', {})).json as { document: { projects: Array<Json> } };
    config.document.projects.push({ name: 'Created app', create: true, fixMerges: { markShipped: true } });
    expect((await mcp('apply_config', { config: config.document })).isError).toBe(false);
    expect(await rows("SELECT merge_detection AS d, mark_shipped_on_merge AS m FROM projects WHERE name = 'Created app'")).toEqual([{ d: 1, m: 1 }]);
  });

  it('S2 refuses markShipped without detect with the text the tool description promises', async () => {
    const world = await proposedBy('B', { markShipped: true });
    const config = (await mcp('get_config', {})).json as { document: { projects: Array<{ id: string; fixMerges: Json }> } };
    config.document.projects.find((project) => project.id === world.projectId)!.fixMerges = { detect: false, markShipped: true };
    const refused = await mcp('apply_config', { config: config.document });
    expect(refused.isError).toBe(true);
    expect(refused.text).toBe('fixMerges.markShipped needs fixMerges.detect');
    expect(await rows('SELECT merge_detection AS d, mark_shipped_on_merge AS m FROM projects WHERE id = ?', world.projectId)).toEqual([{ d: 1, m: 1 }]);
    const response = await createApp().request('/mcp', { method: 'POST', headers: { ...MCP_HEADERS, authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }) }, env);
    const tools = ((await response.json()) as { result: { tools: Array<{ name: string; description: string }> } }).result.tools;
    for (const name of ['get_config', 'apply_config']) expect(tools.find((tool) => tool.name === name)!.description).toContain('markShipped, which needs detect');
  });

  it('S3 gives the same fix_state through REST and MCP for every case of decision 23, and the filters count the same', async () => {
    interface Case {
      name: string;
      expected: 'proposed' | 'shipped' | null;
      build: (world: World, add: (fix: { id: string; state: 'proposed' | 'shipped'; source: string | null; at: number; issue?: string; prNumber?: number; user?: boolean }, outcome?: string) => Promise<void>) => Promise<void>;
    }
    const cases: Case[] = [
      { name: 'open proposal', expected: 'proposed', build: async (_w, add) => add({ id: 'p', state: 'proposed', source: 'coding_run', at: 1 }, 'open') },
      { name: 'closed proposal', expected: null, build: async (_w, add) => add({ id: 'p', state: 'proposed', source: 'coding_run', at: 1 }, 'closed') },
      { name: 'closed proposal after an earlier shipped', expected: 'shipped', build: async (_w, add) => { await add({ id: 's', state: 'shipped', source: null, at: 1, user: true }); await add({ id: 'p', state: 'proposed', source: 'coding_run', at: 2 }, 'closed'); } },
      { name: 'closed proposal after an earlier key proposal', expected: 'proposed', build: async (_w, add) => { await add({ id: 'k', state: 'proposed', source: null, at: 1 }); await add({ id: 'p', state: 'proposed', source: 'coding_run', at: 2 }, 'closed'); } },
      { name: 'merged with the switch off', expected: 'proposed', build: async (_w, add) => add({ id: 'p', state: 'proposed', source: 'coding_run', at: 1 }, 'merged') },
      { name: 'wrong base', expected: 'proposed', build: async (_w, add) => add({ id: 'p', state: 'proposed', source: null, at: 1 }, 'wrong_base') },
      { name: 'unlinked', expected: 'proposed', build: async (_w, add) => add({ id: 'p', state: 'proposed', source: null, at: 1 }, 'unlinked') },
      { name: 'gone', expected: 'proposed', build: async (_w, add) => add({ id: 'p', state: 'proposed', source: null, at: 1 }, 'gone') },
      { name: 'stopped', expected: 'proposed', build: async (_w, add) => add({ id: 'p', state: 'proposed', source: null, at: 1 }, 'stopped') },
      { name: 'merge shipped row', expected: 'shipped', build: async (_w, add) => { await add({ id: 'p', state: 'proposed', source: 'coding_run', at: 1 }, 'merged'); await add({ id: 'm', state: 'shipped', source: 'merge', at: 2 }); } },
      { name: 'no fix', expected: null, build: async () => undefined }
    ];
    const worlds: Array<{ world: World; item: Case }> = [];
    for (const item of cases) {
      const world = await newWorld();
      await item.build(world, async (fix, outcome) => {
        const id = `${fix.id}-${world.projectId}`;
        const prNumber = fix.prNumber ?? world.prNumber;
        await db.prepare("INSERT INTO issue_fixes (id, issue_id, owner_id, project, key_id, user_id, state, summary, pr_url, commit_sha, tests_json, created_at, source, coding_run_id) VALUES (?, ?, ?, ?, NULL, ?, ?, 'Fix', ?, NULL, '[]', ?, ?, NULL)")
          .bind(id, world.issueId, ownerId, world.projectId, fix.user ? ownerId : null, fix.state, `https://github.com/${world.repo}/pull/${prNumber}`, new Date(Date.now() - 10 * HOUR + fix.at * 1000).toISOString(), fix.source).run();
        if (outcome) await db.prepare('INSERT INTO fix_merge_checks (fix_id, issue_id, owner_id, project_id, repo, pr_number, outcome, next_check_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(id, world.issueId, ownerId, world.projectId, world.repo, prNumber, outcome, new Date().toISOString(), new Date().toISOString()).run();
      });
      worlds.push({ world, item });
    }
    const family = await newWorld();
    const child = await newWorld();
    await db.prepare('UPDATE issue_groups SET merged_into_id = ?, representative_submission_id = NULL WHERE id = ?').bind(family.issueId, child.issueId).run();
    await db.prepare("INSERT INTO issue_fixes (id, issue_id, owner_id, project, key_id, user_id, state, summary, pr_url, commit_sha, tests_json, created_at, source, coding_run_id) VALUES ('fam-s', ?, ?, ?, NULL, ?, 'shipped', 'Fix', NULL, NULL, '[]', ?, NULL, NULL)").bind(family.issueId, ownerId, family.projectId, ownerId, new Date(Date.now() - 20 * HOUR).toISOString()).run();
    await db.prepare("INSERT INTO issue_fixes (id, issue_id, owner_id, project, key_id, user_id, state, summary, pr_url, commit_sha, tests_json, created_at, source, coding_run_id) VALUES ('fam-p', ?, ?, ?, NULL, NULL, 'proposed', 'Fix', ?, NULL, '[]', ?, 'coding_run', NULL)").bind(child.issueId, ownerId, child.projectId, `https://github.com/${child.repo}/pull/1`, new Date(Date.now() - 19 * HOUR).toISOString()).run();
    await db.prepare("INSERT INTO fix_merge_checks (fix_id, issue_id, owner_id, project_id, repo, pr_number, outcome, next_check_at, created_at) VALUES ('fam-p', ?, ?, ?, ?, 1, 'closed', ?, ?)").bind(child.issueId, ownerId, child.projectId, child.repo, new Date().toISOString(), new Date().toISOString()).run();

    const restList = (await restItems('/issues?perPage=100')).items;
    const submissions = (await restItems('/submissions?perPage=100')).items;
    const mcpList = (await mcp('list_issues', { perPage: 100 })).json.items as Json[];
    const stateOf = (items: Json[], issueId: string) => items.find((entry) => entry.issue_id === issueId)?.fix_state ?? null;
    for (const { world, item } of worlds) {
      expect([item.name, stateOf(restList, world.issueId)]).toEqual([item.name, item.expected]);
      expect([item.name, stateOf(mcpList, world.issueId)]).toEqual([item.name, item.expected]);
      expect([item.name, stateOf(submissions, world.issueId)]).toEqual([item.name, item.expected]);
    }
    expect(stateOf(restList, family.issueId)).toBe('shipped');
    expect(stateOf(mcpList, family.issueId)).toBe('shipped');
    expect(stateOf(submissions, family.issueId)).toBe('shipped');
    for (const wanted of ['proposed', 'shipped'] as const) {
      const listed = restList.filter((entry) => entry.fix_state === wanted).length;
      const filtered = await restItems(`/issues?fix=${wanted}&perPage=100`);
      expect(filtered.total).toBe(listed);
      expect(filtered.items.every((entry) => entry.fix_state === wanted)).toBe(true);
      expect(mcpList.filter((entry) => entry.fix_state === wanted).length).toBe(listed);
    }
  });

  it('S6 reads fixes and apps written before H1 without a source, a Testosaurus name or a check', async () => {
    const world = await newWorld();
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('old-project', ownerId, 'Older app', new Date().toISOString()).run();
    const oldKey = (await rows<{ id: string }>("SELECT id FROM management_keys WHERE name = 'full agent'"))[0];
    await db.prepare("INSERT INTO issue_fixes (id, issue_id, owner_id, project, key_id, user_id, state, summary, pr_url, commit_sha, tests_json, created_at) VALUES ('old-fix', ?, ?, ?, ?, NULL, 'proposed', 'Old fix', NULL, NULL, '[]', ?)")
      .bind(world.issueId, ownerId, world.projectId, oldKey.id, new Date().toISOString()).run();
    expect(await restIssue(world.issueId)).toMatchObject({ fix_state: 'proposed', fix_agent: 'full agent', fix_merge: null });
    expect(await mcpIssue(world.issueId)).toMatchObject({ fix_state: 'proposed', fix_merge: null });
    expect((await detail(world.issueId)).fixes).toEqual([expect.objectContaining({ id: 'old-fix', source: null, keyName: 'full agent' })]);
    expect((await detail(world.issueId)).fix_merge).toBeNull();
    const config = (await mcp('get_config', {})).json as { document: { projects: Array<{ id: string; fixMerges: Json }> } };
    expect(config.document.projects.find((project) => project.id === 'old-project')!.fixMerges).toEqual({ detect: true, markShipped: false });
    await checkFixMerges(env);
    expect(githubCalls).toEqual([]);
  });

  it('S7 makes no GitHub request when there is nothing due', async () => {
    await checkFixMerges(env);
    expect(githubCalls).toEqual([]);
    const world = await proposedBy('B');
    answer(world, false);
    await checkFixMerges(env);
    expect(githubCalls).toEqual([pullKey(world)]);
    await checkFixMerges(env);
    expect(githubCalls).toEqual([pullKey(world)]);
  });
});
