import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import { createTestD1 } from './test-env';
import { encryptSecret } from './integrations-shared';
import { checkFixMerges } from './fix-merge';
import { FIX_MERGE_AUDIT_ACTION, FIX_MERGE_BACKOFF, FIX_MERGE_NOTES, FIX_MERGE_PR_URL, FIX_MERGE_RATE_LIMIT_FALLBACK_MS, FIX_MERGE_STOP_AGE_MS, FIX_MERGE_TICK_BUDGET, fixMergeShippedSummary } from './fix-merge-types';
import { latestFixStates } from './db/issue-fixes';
import { dueFixMergeChecks, latestFixMerges, shippedOnMergeStatements } from './db/fix-merge-checks';
import { issueInbox } from './issue-surface';
import type { Env } from './types';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const REPO = 'Owner/Repo';
const ROOT_ISSUE = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const CHILD_ISSUE = '7f6e5d4c-3b2a-4c1d-9e8f-0a1b2c3d4e5f';
const SHA = 'a'.repeat(40);
const APP = 'https://testosaurus.dev';

interface Owner {
  id: string;
  projectId: string;
  token: string;
  repo: string;
}

interface Reply {
  status?: number;
  body?: unknown;
  headers?: Record<string, string>;
  fail?: boolean;
  raw?: string;
}

interface Call {
  key: string;
  token: string;
  ifNoneMatch: string | null;
}

interface CheckRow {
  fix_id: string;
  repo: string;
  outcome: string;
  repo_id: number | null;
  base_ref: string | null;
  merged_at: string | null;
  merge_commit_sha: string | null;
  checks: number;
  not_found: number;
  etag: string | null;
  last_error: string | null;
  next_check_at: string;
  last_checked_at: string | null;
}

let db: D1Database;
let env: Env;
let calls: Call[];
let replies: Map<string, Reply>;
let fallback: Reply | null;
let inflight: number;
let maxInflight: number;
let maxPerToken: number;
let inflightPerToken: Map<string, number>;
let ownerCount: number;

function key(repo: string, number: number): string {
  return `${repo.toLowerCase()}#${number}`;
}

function pull(options: { number: number; repo?: string; repoId?: number; state?: string; merged?: boolean; mergedAt?: string | null; baseRef?: string; defaultBranch?: string; headRef?: string; headRepoId?: number | null; body?: string | null; sha?: string | null; fullName?: string; htmlUrl?: string }): Record<string, unknown> {
  const repo = options.repo ?? REPO;
  const repoId = options.repoId ?? 1001;
  const merged = options.merged ?? true;
  return {
    number: options.number,
    html_url: options.htmlUrl ?? `https://github.com/${repo}/pull/${options.number}`,
    state: options.state ?? (merged ? 'closed' : 'open'),
    merged,
    merged_at: options.mergedAt === undefined ? (merged ? new Date().toISOString() : null) : options.mergedAt,
    merge_commit_sha: options.sha === undefined ? SHA : options.sha,
    body: options.body === undefined ? '' : options.body,
    head: { ref: options.headRef ?? 'testosaurus/fix-x', sha: 'b'.repeat(40), repo: options.headRepoId === null ? null : { id: options.headRepoId ?? repoId, full_name: options.fullName ?? repo } },
    base: { ref: options.baseRef ?? 'main', repo: { id: repoId, full_name: options.fullName ?? repo, default_branch: options.defaultBranch ?? 'main' } }
  };
}

function reply(repo: string, number: number, value: Reply): void {
  replies.set(key(repo, number), value);
}

beforeEach(async () => {
  db = await createTestD1();
  env = { DB: db, AUTH_SECRET: 'test-secret-test-secret-test-secret', APP_BASE_URL: APP } as unknown as Env;
  calls = [];
  replies = new Map();
  fallback = null;
  inflight = 0;
  maxInflight = 0;
  maxPerToken = 0;
  inflightPerToken = new Map();
  ownerCount = 0;
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    const match = /^\/repos\/([^/]+\/[^/]+)\/pulls\/(\d+)$/.exec(url.pathname);
    if (url.hostname !== 'api.github.com' || !match) throw new Error(`unexpected fetch ${url.href}`);
    const headers = new Headers(init?.headers);
    const token = (headers.get('authorization') ?? '').replace('Bearer ', '');
    const id = key(match[1], Number(match[2]));
    calls.push({ key: id, token, ifNoneMatch: headers.get('if-none-match') });
    inflight += 1;
    maxInflight = Math.max(maxInflight, inflight);
    const mine = (inflightPerToken.get(token) ?? 0) + 1;
    inflightPerToken.set(token, mine);
    maxPerToken = Math.max(maxPerToken, mine);
    await new Promise((resolve) => setTimeout(resolve, 3));
    inflight -= 1;
    inflightPerToken.set(token, mine - 1);
    const answer = replies.get(id) ?? fallback ?? { status: 200, body: pull({ number: Number(match[2]), repo: match[1], merged: false }) };
    if (answer.fail) throw new TypeError('network down');
    const status = answer.status ?? 200;
    if (status === 304) return new Response(null, { status, headers: answer.headers });
    if (answer.raw !== undefined) return new Response(answer.raw, { status, headers: answer.headers });
    return new Response(JSON.stringify(answer.body ?? {}), { status, headers: answer.headers });
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function addOwner(options: { repo?: string; detect?: number; markShipped?: number; archived?: number; integration?: boolean; token?: string } = {}): Promise<Owner> {
  ownerCount += 1;
  const id = `owner-${ownerCount}`;
  const repo = options.repo ?? REPO;
  const token = options.token ?? `gh-token-${ownerCount}`;
  const now = new Date().toISOString();
  await db.prepare('INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)').bind(id, `Owner ${ownerCount}`, `owner${ownerCount}@example.com`, now, now).run();
  const projectId = `project-${ownerCount}`;
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, github_repo, merge_detection, mark_shipped_on_merge, archived) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(projectId, id, `App ${ownerCount}`, now, repo, options.detect ?? 1, options.markShipped ?? 0, options.archived ?? 0).run();
  if (options.integration !== false) await db.prepare('INSERT INTO integrations (owner_id, kind, config, created_at) VALUES (?, ?, ?, ?)').bind(id, 'github', JSON.stringify({ tokenEnc: await encryptSecret(token, env) }), now).run();
  return { id, projectId, token, repo };
}

async function addIssue(owner: Owner, id: string, options: { mergedInto?: string; status?: string; reports?: string[] } = {}): Promise<void> {
  const now = new Date().toISOString();
  const reports = options.reports ?? [`${id}-r1`];
  for (const report of reports) {
    await db.prepare("INSERT INTO submissions (id, project, client_key, raw, context, distilled, distill_state, created_at, issue_id) VALUES (?, ?, 'key', 'Report', '{}', ?, 'done', ?, ?)")
      .bind(report, owner.projectId, JSON.stringify({ title: 'T', category: 'bug', severity: 'medium', summary: 'S', steps: [] }), now, id).run();
  }
  await db.prepare("INSERT INTO issue_groups (id, project_id, representative_submission_id, distilled, distill_state, status, merged_into_id, evidence_revision, analyzed_evidence_revision, created_at, last_seen_at) VALUES (?, ?, ?, ?, 'done', ?, ?, 1, 1, ?, ?)")
    .bind(id, owner.projectId, options.mergedInto ? null : reports[0], JSON.stringify({ title: 'T', category: 'bug', severity: 'medium', summary: 'S', steps: [] }), options.status ?? 'new', options.mergedInto ?? null, now, now).run();
}

async function addRun(owner: Owner, id: string, options: { issueId: string; repo?: string; baseBranch?: string }): Promise<void> {
  const now = new Date().toISOString();
  const role = { slug: 'fixer', label: 'Fixer', model: 'm', kind: 'coding', coding: { baseBranch: options.baseBranch ?? 'main', allowedPaths: ['src'], testCommands: [], maxRunMicros: 1, maxMonthlyMicros: 1 } };
  await db.prepare("INSERT INTO coding_runs (id, owner_id, project_id, submission_id, issue_id, role_slug, role_json, repo, base_sha, period, status, max_run_micros, refunded, created_at, updated_at, expires_at) VALUES (?, ?, ?, ?, ?, 'fixer', ?, ?, ?, ?, 'completed', 1, 1, ?, ?, ?)")
    .bind(id, owner.id, owner.projectId, `${options.issueId}-r1`, options.issueId, JSON.stringify(role), options.repo ?? owner.repo, 'c'.repeat(40), now.slice(0, 7), now, now, now).run();
}

interface Proposal {
  id: string;
  prNumber: number;
  prUrl: string;
}

async function addProposal(owner: Owner, issueId: string, options: { id?: string; prNumber?: number; prUrl?: string; runId?: string; createdAt?: string; state?: 'proposed' | 'shipped'; userId?: string | null } = {}): Promise<Proposal> {
  const id = options.id ?? crypto.randomUUID();
  const prNumber = options.prNumber ?? 12;
  const prUrl = options.prUrl ?? `https://github.com/${owner.repo}/pull/${prNumber}`;
  await db.prepare("INSERT INTO issue_fixes (id, issue_id, owner_id, project, key_id, user_id, state, summary, pr_url, commit_sha, tests_json, created_at, source, coding_run_id) VALUES (?, ?, ?, ?, NULL, ?, ?, 'A fix', ?, NULL, '[]', ?, ?, ?)")
    .bind(id, issueId, owner.id, owner.projectId, options.userId ?? null, options.state ?? 'proposed', prUrl, options.createdAt ?? new Date(Date.now() - HOUR).toISOString(), options.runId ? 'coding_run' : null, options.runId ?? null).run();
  return { id, prNumber, prUrl };
}

async function addCheck(owner: Owner, issueId: string, proposal: Proposal, options: { ageMs?: number; runId?: string; etag?: string; notFound?: number; repoId?: number; dueMsAgo?: number; nextAt?: string } = {}): Promise<void> {
  const created = new Date(Date.now() - (options.ageMs ?? 10 * MINUTE)).toISOString();
  await db.prepare('INSERT INTO fix_merge_checks (fix_id, issue_id, owner_id, project_id, repo, repo_id, pr_number, coding_run_id, etag, not_found, next_check_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(proposal.id, issueId, owner.id, owner.projectId, owner.repo, options.repoId ?? null, proposal.prNumber, options.runId ?? null, options.etag ?? null, options.notFound ?? 0, options.nextAt ?? new Date(Date.now() - (options.dueMsAgo ?? MINUTE)).toISOString(), created).run();
}

async function check(fixId: string): Promise<CheckRow> {
  return (await db.prepare('SELECT * FROM fix_merge_checks WHERE fix_id = ?').bind(fixId).first<CheckRow>())!;
}

async function checkIds(): Promise<string[]> {
  return (await db.prepare('SELECT fix_id FROM fix_merge_checks ORDER BY fix_id').all<{ fix_id: string }>()).results.map((row) => row.fix_id);
}

async function fixRows(source?: string): Promise<Array<Record<string, unknown>>> {
  const query = source ? "SELECT * FROM issue_fixes WHERE source = ? ORDER BY created_at" : 'SELECT * FROM issue_fixes ORDER BY created_at';
  const statement = db.prepare(query);
  return (await (source ? statement.bind(source) : statement).all<Record<string, unknown>>()).results;
}

async function auditRows(action: string): Promise<Array<{ target: string; payload_json: string; key_id: string | null }>> {
  return (await db.prepare('SELECT target, payload_json, key_id FROM management_audit WHERE action = ? ORDER BY created_at').bind(action).all<{ target: string; payload_json: string; key_id: string | null }>()).results;
}

async function tick(): Promise<{ before: number; after: number }> {
  const before = Date.now();
  await checkFixMerges(env);
  return { before, after: Date.now() };
}

function expectBetween(iso: string, from: number, to: number): void {
  const value = Date.parse(iso);
  expect(value).toBeGreaterThanOrEqual(from);
  expect(value).toBeLessThanOrEqual(to);
}

async function pathBWorld(options: { markShipped?: number; runBase?: string } = {}): Promise<{ owner: Owner; proposal: Proposal; runId: string }> {
  const owner = await addOwner({ markShipped: options.markShipped });
  await addIssue(owner, ROOT_ISSUE);
  const runId = 'run-b-1';
  await addRun(owner, runId, { issueId: ROOT_ISSUE, baseBranch: options.runBase });
  const proposal = await addProposal(owner, ROOT_ISSUE, { runId });
  await addCheck(owner, ROOT_ISSUE, proposal, { runId });
  return { owner, proposal, runId };
}

async function pathAWorld(options: { markShipped?: number; createdAt?: string } = {}): Promise<{ owner: Owner; proposal: Proposal }> {
  const owner = await addOwner({ markShipped: options.markShipped });
  await addIssue(owner, ROOT_ISSUE, { reports: ['report-root-1'] });
  const proposal = await addProposal(owner, ROOT_ISSUE, { createdAt: options.createdAt });
  await addCheck(owner, ROOT_ISSUE, proposal);
  return { owner, proposal };
}

function referenceMatch(url: string, repo: string): boolean {
  const match = FIX_MERGE_PR_URL.exec(url);
  return match !== null && `${match[1]}/${match[2]}`.toLowerCase() === repo.toLowerCase() && Number.isSafeInteger(Number(match[3]));
}

describe('E1 enrolment', () => {
  it('enrols the same-repository proposal and refuses every other candidate', async () => {
    const ok = await addOwner({ markShipped: 0 });
    const alsoOk = await addOwner({ markShipped: 1 });
    const off = await addOwner({ detect: 0 });
    const archived = await addOwner({ archived: 1 });
    const bare = await addOwner({ integration: false });
    const mixed = await addOwner();
    const cases: Array<[Owner, string]> = [[ok, 'i-ok'], [alsoOk, 'i-also'], [off, 'i-off'], [archived, 'i-arch'], [bare, 'i-bare'], [mixed, 'i-other'], [mixed, 'i-old'], [mixed, 'i-run'], [mixed, 'i-shipped']];
    for (const [owner, issue] of cases) await addIssue(owner, issue);
    const enrolled = [await addProposal(ok, 'i-ok'), await addProposal(alsoOk, 'i-also')];
    for (const [owner, issue] of [[off, 'i-off'], [archived, 'i-arch'], [bare, 'i-bare']] as Array<[Owner, string]>) await addProposal(owner, issue);
    await addProposal(mixed, 'i-other', { prUrl: 'https://github.com/someone/else/pull/3' });
    await addProposal(mixed, 'i-old', { prNumber: 5, createdAt: new Date(Date.now() - 2 * HOUR).toISOString() });
    const newest = await addProposal(mixed, 'i-old', { prNumber: 6 });
    await addRun(mixed, 'run-elsewhere', { issueId: 'i-run', repo: 'other/repo' });
    await addProposal(mixed, 'i-run', { runId: 'run-elsewhere' });
    await addProposal(mixed, 'i-shipped', { state: 'shipped' });
    await tick();
    expect(await checkIds()).toEqual([enrolled[0].id, enrolled[1].id, newest.id].sort());
    const row = await check(enrolled[0].id);
    expect(row).toMatchObject({ outcome: 'open', checks: 1 });
    const stored = await db.prepare('SELECT owner_id, project_id, repo, pr_number, coding_run_id, issue_id FROM fix_merge_checks WHERE fix_id = ?').bind(enrolled[0].id).first();
    expect(stored).toEqual({ owner_id: ok.id, project_id: ok.projectId, repo: REPO, pr_number: 12, coding_run_id: null, issue_id: 'i-ok' });
    const before = await checkIds();
    await tick();
    expect(await checkIds()).toEqual(before);
    expect(calls).toHaveLength(3);
  });

  it('enrols a Path B proposal whose run is in the same repository, case-insensitively', async () => {
    const owner = await addOwner();
    await addIssue(owner, 'i-run');
    await addRun(owner, 'run-same', { issueId: 'i-run', repo: 'owner/repo' });
    const proposal = await addProposal(owner, 'i-run', { runId: 'run-same' });
    await tick();
    expect(await checkIds()).toEqual([proposal.id]);
    expect((await check(proposal.id)).repo).toBe(REPO);
    const stored = await db.prepare('SELECT coding_run_id FROM fix_merge_checks WHERE fix_id = ?').bind(proposal.id).first<{ coding_run_id: string }>();
    expect(stored?.coding_run_id).toBe('run-same');
  });

  it('counts the newest proposal across merged issues as the family’s only candidate', async () => {
    const owner = await addOwner();
    await addIssue(owner, ROOT_ISSUE);
    await addIssue(owner, CHILD_ISSUE, { mergedInto: ROOT_ISSUE });
    await addProposal(owner, CHILD_ISSUE, { prNumber: 5, createdAt: new Date(Date.now() - 3 * HOUR).toISOString() });
    const newest = await addProposal(owner, ROOT_ISSUE, { prNumber: 6 });
    await tick();
    expect(await checkIds()).toEqual([newest.id]);
  });

  it('points the check at a newer proposal for the same pull request', async () => {
    const { owner, proposal } = await pathAWorld();
    await tick();
    expect(await checkIds()).toEqual([proposal.id]);
    const newer = await addProposal(owner, ROOT_ISSUE, { createdAt: new Date(Date.now() - MINUTE).toISOString() });
    await tick();
    expect(await checkIds()).toEqual([newer.id]);
    expect((await latestFixMerges(db, owner.id, [ROOT_ISSUE])).get(ROOT_ISSUE)).toMatchObject({ state: 'open' });
  });

  it('opens a closed check again when the pull request is proposed again', async () => {
    const { owner, proposal } = await pathAWorld();
    reply(REPO, 12, { body: pull({ number: 12, merged: false, state: 'closed' }) });
    await tick();
    expect((await check(proposal.id)).outcome).toBe('closed');
    const again = await addProposal(owner, ROOT_ISSUE, { createdAt: new Date(Date.now() - MINUTE).toISOString() });
    reply(REPO, 12, { body: pull({ number: 12, merged: true, headRef: `testosaurus/${ROOT_ISSUE.slice(0, 8)}-fix` }) });
    await tick();
    expect(await checkIds()).toEqual([again.id]);
    expect(await check(again.id)).toMatchObject({ outcome: 'merged', not_found: 0, last_error: null });
  });

  it('keeps a settled merge when the same pull request is proposed again', async () => {
    const { owner, proposal } = await pathAWorld();
    reply(REPO, 12, { body: pull({ number: 12, merged: true, headRef: `testosaurus/${ROOT_ISSUE.slice(0, 8)}-fix` }) });
    await tick();
    expect((await check(proposal.id)).outcome).toBe('merged');
    const callsBefore = calls.length;
    const again = await addProposal(owner, ROOT_ISSUE, { createdAt: new Date(Date.now() - MINUTE).toISOString() });
    await tick();
    expect(calls.length).toBe(callsBefore);
    expect(await check(again.id)).toMatchObject({ outcome: 'merged' });
    expect((await latestFixMerges(db, owner.id, [ROOT_ISSUE])).get(ROOT_ISSUE)).toMatchObject({ state: 'merged' });
  });

  it('enrols at most 100 rows in one tick', async () => {
    const owner = await addOwner();
    for (let index = 0; index < FIX_MERGE_TICK_BUDGET.enrolRows + 5; index++) {
      await addIssue(owner, `bulk-${index}`);
      await addProposal(owner, `bulk-${index}`, { prNumber: index + 1 });
    }
    await tick();
    expect((await checkIds()).length).toBe(FIX_MERGE_TICK_BUDGET.enrolRows);
    await tick();
    expect((await checkIds()).length).toBe(FIX_MERGE_TICK_BUDGET.enrolRows + 5);
  });
});

describe('E2 the pull request URL match', () => {
  const urls = [
    'https://github.com/Owner/Repo/pull/12',
    'https://github.com/owner/repo/pull/12',
    'https://github.com/OWNER/REPO/pull/12',
    'https://github.com/Owner/Repo/pull/12/',
    'https://github.com/Owner/Repo/pull/12/files',
    'https://github.com/Owner/Repo/pull/12?x=1',
    'https://github.com/Owner/Repo/pull/12#diff',
    'http://github.com/Owner/Repo/pull/12',
    'https://gitlab.com/Owner/Repo/pull/12',
    'https://GitHub.com/Owner/Repo/pull/12',
    'https://github.com/Owner/Repo/pulls/12',
    'https://github.com/Owner/Repo/pull/',
    'https://github.com/Owner/Repo/pull/12a',
    'https://github.com/Owner/Repo/pull/-12',
    'https://github.com/Owner/Repo/pull/12\n',
    'https://github.com/Owner/Repo/pull/ 12',
    'https://github.com/Owner/Repo/extra/pull/12',
    'https://github.com//Repo/pull/12',
    'https://github.com/Owner/Repo2/pull/12',
    'https://github.com/Owner2/Repo/pull/12',
    'https://github.com/Owner/Repo/pull/007',
    'https://github.com/Owner/Repo/pull/9007199254740991',
    'https://github.com/Owner/Repo/pull/9007199254740992',
    'https://github.com/Owner/Repo/pull/99999999999999999999'
  ];

  it('accepts and refuses exactly what FIX_MERGE_PR_URL does with the repository compared case-insensitively', async () => {
    const owner = await addOwner();
    const expected: string[] = [];
    for (const [index, url] of urls.entries()) {
      await addIssue(owner, `u-${index}`);
      const proposal = await addProposal(owner, `u-${index}`, { prUrl: url, prNumber: index + 1 });
      if (referenceMatch(url, REPO)) expected.push(proposal.id);
    }
    expect(expected.length).toBeGreaterThan(4);
    expect(expected.length).toBeLessThan(urls.length - 8);
    await tick();
    expect(await checkIds()).toEqual(expected.sort());
  });

  it('stores the pull request number from the URL', async () => {
    const owner = await addOwner();
    await addIssue(owner, 'u-1');
    const proposal = await addProposal(owner, 'u-1', { prUrl: 'https://github.com/owner/repo/pull/1234', prNumber: 1 });
    await tick();
    const row = await db.prepare('SELECT pr_number, repo FROM fix_merge_checks WHERE fix_id = ?').bind(proposal.id).first();
    expect(row).toEqual({ pr_number: 1234, repo: REPO });
    expect(calls.map((call) => call.key)).toEqual(['owner/repo#1234']);
  });
});

describe('E3 backoff', () => {
  it.each([
    [HOUR, 5 * MINUTE],
    [3 * HOUR, 30 * MINUTE],
    [2 * DAY, 6 * HOUR],
    [20 * DAY, DAY]
  ])('reschedules a row aged %i ms by %i ms', async (age, every) => {
    const { owner, proposal, runId } = await pathBWorld();
    await db.prepare('UPDATE fix_merge_checks SET created_at = ? WHERE fix_id = ?').bind(new Date(Date.now() - age).toISOString(), proposal.id).run();
    reply(REPO, 12, { body: pull({ number: 12, merged: false, headRef: `testosaurus/fix-${runId}` }) });
    const { before, after } = await tick();
    const row = await check(proposal.id);
    expect(row.outcome).toBe('open');
    expectBetween(row.next_check_at, before + every, after + every);
    expect(owner.id).toBeTruthy();
  });

  it('keeps FIX_MERGE_BACKOFF as the schedule', () => {
    expect(FIX_MERGE_BACKOFF.map((step) => [step.untilAgeMs, step.everyMs])).toEqual([[2 * HOUR, 5 * MINUTE], [DAY, 30 * MINUTE], [14 * DAY, 6 * HOUR], [30 * DAY, DAY]]);
  });

  it('stops a row at 30 days with the stopped note and makes no request', async () => {
    const { proposal } = await pathBWorld();
    await db.prepare('UPDATE fix_merge_checks SET created_at = ? WHERE fix_id = ?').bind(new Date(Date.now() - FIX_MERGE_STOP_AGE_MS - MINUTE).toISOString(), proposal.id).run();
    await tick();
    expect(await check(proposal.id)).toMatchObject({ outcome: 'stopped', last_error: FIX_MERGE_NOTES.stopped });
    expect(calls).toHaveLength(0);
    expect(await fixRows('merge')).toHaveLength(0);
  });

  it('stops an aged row even when the owner’s token is unusable', async () => {
    const { owner, proposal } = await pathBWorld();
    await db.prepare("UPDATE integrations SET config = '{}' WHERE owner_id = ?").bind(owner.id).run();
    await db.prepare('UPDATE fix_merge_checks SET created_at = ? WHERE fix_id = ?').bind(new Date(Date.now() - FIX_MERGE_STOP_AGE_MS - MINUTE).toISOString(), proposal.id).run();
    await tick();
    expect((await check(proposal.id)).outcome).toBe('stopped');
    expect(await auditRows('system.github.reconnect_for_merges')).toHaveLength(0);
  });

  it('does not poll a row that is not yet due', async () => {
    const { proposal } = await pathBWorld();
    await db.prepare('UPDATE fix_merge_checks SET next_check_at = ? WHERE fix_id = ?').bind(new Date(Date.now() + HOUR).toISOString(), proposal.id).run();
    await tick();
    expect(calls).toHaveLength(0);
    expect((await check(proposal.id)).checks).toBe(0);
  });

  it('does not poll a row whose app turned detection off, and leaves it open', async () => {
    const { owner, proposal } = await pathBWorld();
    await db.prepare('UPDATE projects SET merge_detection = 0 WHERE id = ?').bind(owner.projectId).run();
    await tick();
    expect(calls).toHaveLength(0);
    expect(await check(proposal.id)).toMatchObject({ outcome: 'open', checks: 0 });
  });
});

describe('E4 ETag', () => {
  it('sends the stored etag and changes nothing but the schedule on a 304', async () => {
    const { proposal } = await pathBWorld();
    await db.prepare('UPDATE fix_merge_checks SET etag = ?, repo_id = 1001 WHERE fix_id = ?').bind('W/"abc"', proposal.id).run();
    reply(REPO, 12, { status: 304 });
    const { before, after } = await tick();
    expect(calls).toHaveLength(1);
    expect(calls[0].ifNoneMatch).toBe('W/"abc"');
    const row = await check(proposal.id);
    expect(row).toMatchObject({ outcome: 'open', etag: 'W/"abc"', checks: 1, not_found: 0, repo_id: 1001, base_ref: null, merged_at: null, last_error: null });
    expectBetween(row.next_check_at, before + 5 * MINUTE, after + 5 * MINUTE);
    expect(await fixRows('merge')).toHaveLength(0);
  });

  it('sends no If-None-Match without a stored etag and stores the response etag', async () => {
    const { proposal, runId } = await pathBWorld();
    reply(REPO, 12, { body: pull({ number: 12, merged: false, headRef: `testosaurus/fix-${runId}` }), headers: { etag: 'W/"fresh"' } });
    await tick();
    expect(calls[0].ifNoneMatch).toBeNull();
    expect((await check(proposal.id)).etag).toBe('W/"fresh"');
  });
});

describe('E5 first-check binding', () => {
  it('stores base.repo.id at the first 200 and refuses a later change', async () => {
    const { proposal, runId } = await pathBWorld();
    reply(REPO, 12, { body: pull({ number: 12, merged: false, headRef: `testosaurus/fix-${runId}`, repoId: 1001 }) });
    await tick();
    expect(await check(proposal.id)).toMatchObject({ outcome: 'open', repo_id: 1001 });
    await db.prepare('UPDATE fix_merge_checks SET next_check_at = ? WHERE fix_id = ?').bind(new Date(Date.now() - MINUTE).toISOString(), proposal.id).run();
    reply(REPO, 12, { body: pull({ number: 12, merged: true, headRef: `testosaurus/fix-${runId}`, repoId: 2002 }) });
    await tick();
    expect(await check(proposal.id)).toMatchObject({ outcome: 'unlinked', last_error: FIX_MERGE_NOTES.renamed, repo_id: 1001 });
    expect(await fixRows('merge')).toHaveLength(0);
  });

  it('refuses a first 200 whose base repository name differs', async () => {
    const { proposal, runId } = await pathBWorld({ markShipped: 1 });
    reply(REPO, 12, { body: pull({ number: 12, merged: true, headRef: `testosaurus/fix-${runId}`, fullName: 'Other/Name', htmlUrl: `https://github.com/${REPO}/pull/12` }) });
    await tick();
    expect(await check(proposal.id)).toMatchObject({ outcome: 'unlinked', last_error: FIX_MERGE_NOTES.renamed, repo_id: null });
    expect(await fixRows('merge')).toHaveLength(0);
  });

  it('accepts a case difference in the repository name', async () => {
    const { proposal, runId } = await pathBWorld();
    reply(REPO, 12, { body: pull({ number: 12, merged: true, headRef: `testosaurus/fix-${runId}`, fullName: 'owner/repo', htmlUrl: `https://github.com/owner/repo/pull/12` }) });
    await tick();
    expect((await check(proposal.id)).outcome).toBe('merged');
  });

  it('refuses a body whose number or html_url is not the fix’s pull request', async () => {
    const { proposal, runId } = await pathBWorld();
    reply(REPO, 12, { body: pull({ number: 13, merged: true, headRef: `testosaurus/fix-${runId}` }) });
    await tick();
    expect((await check(proposal.id)).outcome).toBe('unlinked');
    const second = await pathBWorldAgain();
    reply(REPO, 12, { body: pull({ number: 12, merged: true, headRef: `testosaurus/fix-${second.runId}`, htmlUrl: `https://github.com/${REPO}/pull/99` }) });
    await tick();
    expect((await check(second.proposal.id)).outcome).toBe('unlinked');
  });
});

async function pathBWorldAgain(): Promise<{ owner: Owner; proposal: Proposal; runId: string }> {
  const owner = await addOwner();
  const issue = `again-${ownerCount}`;
  await addIssue(owner, issue);
  const runId = `run-again-${ownerCount}`;
  await addRun(owner, runId, { issueId: issue });
  const proposal = await addProposal(owner, issue, { runId });
  await addCheck(owner, issue, proposal, { runId });
  return { owner, proposal, runId };
}

describe('E5b renamed repository', () => {
  it.each([301, 307, 308])('marks the pull request unlinked with the renamed note on a %i and never follows it', async (status) => {
    const { proposal } = await pathBWorld();
    reply(REPO, 12, { status, headers: { location: 'https://api.github.com/repositories/1001/pulls/12' }, body: {} });
    await tick();
    expect(await check(proposal.id)).toMatchObject({ outcome: 'unlinked', last_error: FIX_MERGE_NOTES.renamed });
    expect(calls).toHaveLength(1);
    const init = vi.mocked(fetch).mock.calls[0][1] as RequestInit;
    expect(init.redirect).toBe('manual');
  });
});

describe('E6 forks', () => {
  it.each([
    ['a head repository with another id', 2002],
    ['a deleted head repository', null]
  ])('marks Path B unlinked for %s', async (_name, headRepoId) => {
    const { proposal, runId } = await pathBWorld({ markShipped: 1 });
    reply(REPO, 12, { body: pull({ number: 12, merged: true, headRef: `testosaurus/fix-${runId}`, headRepoId }) });
    await tick();
    expect((await check(proposal.id)).outcome).toBe('unlinked');
    expect(await fixRows('merge')).toHaveLength(0);
  });

  it.each([
    ['a head repository with another id', 2002],
    ['a deleted head repository', null]
  ])('marks Path A unlinked for %s', async (_name, headRepoId) => {
    const { proposal } = await pathAWorld({ markShipped: 1 });
    reply(REPO, 12, { body: pull({ number: 12, merged: true, headRef: `testosaurus/${ROOT_ISSUE.slice(0, 8)}-fix`, headRepoId }) });
    await tick();
    expect((await check(proposal.id)).outcome).toBe('unlinked');
    expect(await fixRows('merge')).toHaveLength(0);
  });
});

describe('E7 merged with the switch off', () => {
  it('records the outcome only and leaves the fix proposed', async () => {
    const { proposal, runId } = await pathBWorld({ markShipped: 0 });
    const mergedAt = '2026-10-22T10:11:12Z';
    reply(REPO, 12, { body: pull({ number: 12, merged: true, mergedAt, headRef: `testosaurus/fix-${runId}` }) });
    const before = (await fixRows()).length;
    await tick();
    expect(await check(proposal.id)).toMatchObject({ outcome: 'merged', merged_at: '2026-10-22T10:11:12.000Z', merge_commit_sha: SHA, base_ref: 'main', repo_id: 1001, checks: 1, last_error: null });
    expect((await fixRows()).length).toBe(before);
    expect(await auditRows(FIX_MERGE_AUDIT_ACTION)).toHaveLength(0);
    expect((await latestFixStates(db, 'owner-1', [ROOT_ISSUE])).get(ROOT_ISSUE)).toBe('proposed');
  });

  it('stores a null commit when GitHub sends no 40-character sha', async () => {
    const { proposal, runId } = await pathBWorld();
    reply(REPO, 12, { body: pull({ number: 12, merged: true, headRef: `testosaurus/fix-${runId}`, sha: 'abc123' }) });
    await tick();
    expect(await check(proposal.id)).toMatchObject({ outcome: 'merged', merge_commit_sha: null });
  });

  it('keeps a pull request open when merged is true without merged_at', async () => {
    const { proposal, runId } = await pathBWorld();
    reply(REPO, 12, { body: pull({ number: 12, merged: true, mergedAt: null, headRef: `testosaurus/fix-${runId}` }) });
    await tick();
    expect(await check(proposal.id)).toMatchObject({ outcome: 'open', merged_at: null });
  });

  it('keeps a pull request open when it is not merged and still open', async () => {
    const { proposal, runId } = await pathBWorld();
    reply(REPO, 12, { body: pull({ number: 12, merged: false, state: 'open', headRef: `testosaurus/fix-${runId}` }) });
    await tick();
    expect(await check(proposal.id)).toMatchObject({ outcome: 'open', base_ref: null });
  });

  it('never stores a title or a body', async () => {
    const { proposal, runId } = await pathBWorld({ markShipped: 1 });
    const body = { ...pull({ number: 12, merged: true, headRef: `testosaurus/fix-${runId}`, body: 'SECRET BODY' }), title: 'SECRET TITLE' };
    reply(REPO, 12, { body });
    await tick();
    const dump = JSON.stringify([await check(proposal.id), await fixRows(), await db.prepare('SELECT * FROM management_audit').all()]);
    expect(dump).not.toContain('SECRET');
  });
});

describe('E8 merged with the switch on', () => {
  it('appends one shipped row and one audit row for a Path B merge, filed under the family root', async () => {
    const owner = await addOwner({ markShipped: 1 });
    await addIssue(owner, ROOT_ISSUE);
    await addIssue(owner, CHILD_ISSUE, { mergedInto: ROOT_ISSUE });
    await addRun(owner, 'run-b-1', { issueId: CHILD_ISSUE });
    const proposal = await addProposal(owner, CHILD_ISSUE, { runId: 'run-b-1' });
    await addCheck(owner, CHILD_ISSUE, proposal, { runId: 'run-b-1' });
    reply(REPO, 12, { body: pull({ number: 12, merged: true, mergedAt: '2026-10-22T10:11:12Z', headRef: 'testosaurus/fix-run-b-1' }) });
    await tick();
    const merges = await fixRows('merge');
    expect(merges).toHaveLength(1);
    expect(merges[0]).toMatchObject({
      issue_id: ROOT_ISSUE,
      owner_id: owner.id,
      project: owner.projectId,
      key_id: null,
      user_id: null,
      state: 'shipped',
      summary: fixMergeShippedSummary('main'),
      pr_url: proposal.prUrl,
      commit_sha: null,
      tests_json: '[]',
      source: 'merge',
      coding_run_id: 'run-b-1',
      merged_at: '2026-10-22T10:11:12.000Z',
      merge_commit_sha: SHA
    });
    const audits = await auditRows(FIX_MERGE_AUDIT_ACTION);
    expect(audits).toHaveLength(1);
    expect(audits[0].target).toBe(ROOT_ISSUE);
    expect(audits[0].key_id).toBeNull();
    expect(JSON.parse(audits[0].payload_json)).toEqual({ fixId: merges[0].id, proposalFixId: proposal.id, prUrl: proposal.prUrl, base: 'main' });
    await db.prepare('UPDATE fix_merge_checks SET next_check_at = ?, outcome = ? WHERE fix_id = ?').bind(new Date(Date.now() - MINUTE).toISOString(), 'open', proposal.id).run();
    await tick();
    expect(await fixRows('merge')).toHaveLength(1);
    expect(await auditRows(FIX_MERGE_AUDIT_ACTION)).toHaveLength(1);
  });

  it('appends the shipped row for a Path A merge without a run id', async () => {
    const { proposal } = await pathAWorld({ markShipped: 1 });
    reply(REPO, 12, { body: pull({ number: 12, merged: true, headRef: `testosaurus/${ROOT_ISSUE.slice(0, 8)}-fix` }) });
    await tick();
    const merges = await fixRows('merge');
    expect(merges).toHaveLength(1);
    expect(merges[0]).toMatchObject({ coding_run_id: null, key_id: null, user_id: null, pr_url: proposal.prUrl, issue_id: ROOT_ISSUE });
    expect((await latestFixStates(db, 'owner-1', [ROOT_ISSUE])).get(ROOT_ISSUE)).toBe('shipped');
  });

  it('reads the switch at write time', async () => {
    const { owner, proposal, runId } = await pathBWorld({ markShipped: 1 });
    reply(REPO, 12, { body: pull({ number: 12, merged: true, headRef: `testosaurus/fix-${runId}` }) });
    await db.prepare('UPDATE projects SET mark_shipped_on_merge = 0 WHERE id = ?').bind(owner.projectId).run();
    await tick();
    expect((await check(proposal.id)).outcome).toBe('merged');
    expect(await fixRows('merge')).toHaveLength(0);
  });

  it('writes the shipped row only for the tick that settled the check', async () => {
    const { proposal } = await pathBWorld({ markShipped: 1 });
    const [row] = await dueFixMergeChecks(db, new Date().toISOString(), 10);
    const settledAt = new Date(Date.now() - 2 * MINUTE).toISOString();
    await db.prepare("UPDATE fix_merge_checks SET outcome = 'merged', checks = 1, base_ref = 'main', merged_at = ?, merge_commit_sha = ?, last_checked_at = ? WHERE fix_id = ?").bind(settledAt, SHA, settledAt, proposal.id).run();
    await db.batch(shippedOnMergeStatements(db, row, 'main', new Date().toISOString()));
    expect(await fixRows('merge')).toHaveLength(0);
    expect(await auditRows(FIX_MERGE_AUDIT_ACTION)).toHaveLength(0);
    await db.batch(shippedOnMergeStatements(db, row, 'main', settledAt));
    expect(await fixRows('merge')).toHaveLength(1);
    expect(await auditRows(FIX_MERGE_AUDIT_ACTION)).toHaveLength(1);
  });

  it('writes no shipped row when a newer proposal means the issue moved on', async () => {
    const { owner, proposal, runId } = await pathBWorld({ markShipped: 1 });
    await addProposal(owner, ROOT_ISSUE, { prNumber: 99 });
    reply(REPO, 12, { body: pull({ number: 12, merged: true, headRef: `testosaurus/fix-${runId}` }) });
    await tick();
    expect((await check(proposal.id)).outcome).toBe('merged');
    expect(await fixRows('merge')).toHaveLength(0);
  });
});

describe('E9 closed without a merge', () => {
  it('records closed and takes the proposal out of the fix state and the proposed filter', async () => {
    const { owner, proposal, runId } = await pathBWorld({ markShipped: 1 });
    reply(REPO, 12, { body: pull({ number: 12, merged: false, state: 'closed', headRef: `testosaurus/fix-${runId}` }) });
    expect((await latestFixStates(db, owner.id, [ROOT_ISSUE])).get(ROOT_ISSUE)).toBe('proposed');
    expect((await issueInbox(db, owner.id, new URLSearchParams({ fix: 'proposed' }))).total).toBe(1);
    await tick();
    expect(await check(proposal.id)).toMatchObject({ outcome: 'closed', base_ref: 'main', merged_at: null });
    expect((await latestFixStates(db, owner.id, [ROOT_ISSUE])).get(ROOT_ISSUE)).toBeUndefined();
    const inbox = await issueInbox(db, owner.id, new URLSearchParams({ fix: 'proposed' }));
    expect(inbox.total).toBe(0);
    expect(inbox.items).toEqual([]);
    expect(await fixRows('merge')).toHaveLength(0);
  });

  it('falls back to an earlier record of the family', async () => {
    const { owner, proposal, runId } = await pathBWorld();
    await addProposal(owner, ROOT_ISSUE, { state: 'shipped', userId: null, prUrl: 'https://github.com/Owner/Repo/pull/3', createdAt: new Date(Date.now() - 5 * HOUR).toISOString() });
    reply(REPO, 12, { body: pull({ number: 12, merged: false, state: 'closed', headRef: `testosaurus/fix-${runId}` }) });
    await tick();
    expect((await check(proposal.id)).outcome).toBe('closed');
    expect((await latestFixStates(db, owner.id, [ROOT_ISSUE])).get(ROOT_ISSUE)).toBe('shipped');
  });
});

describe('E10 wrong base', () => {
  it('marks Path B wrong_base when the base is not the run’s base branch', async () => {
    const { proposal, runId } = await pathBWorld({ markShipped: 1, runBase: 'release' });
    reply(REPO, 12, { body: pull({ number: 12, merged: true, baseRef: 'main', defaultBranch: 'main', headRef: `testosaurus/fix-${runId}` }) });
    await tick();
    expect(await check(proposal.id)).toMatchObject({ outcome: 'wrong_base', base_ref: 'main' });
    expect(await fixRows('merge')).toHaveLength(0);
  });

  it('marks Path A wrong_base when the base is not the default branch', async () => {
    const { proposal } = await pathAWorld({ markShipped: 1 });
    reply(REPO, 12, { body: pull({ number: 12, merged: true, baseRef: 'develop', defaultBranch: 'main', headRef: `testosaurus/${ROOT_ISSUE.slice(0, 8)}-fix` }) });
    await tick();
    expect(await check(proposal.id)).toMatchObject({ outcome: 'wrong_base', base_ref: 'develop' });
    expect(await fixRows('merge')).toHaveLength(0);
  });
});

describe('E11 head and link checks', () => {
  it('accepts a Path A branch named after the first 8 characters of the issue id', async () => {
    const { proposal } = await pathAWorld();
    reply(REPO, 12, { body: pull({ number: 12, headRef: `testosaurus/${ROOT_ISSUE.slice(0, 8).toUpperCase()}-checkout` }) });
    await tick();
    expect((await check(proposal.id)).outcome).toBe('merged');
  });

  it('accepts a Path A branch named after the family root of a merged issue', async () => {
    const owner = await addOwner();
    await addIssue(owner, ROOT_ISSUE);
    await addIssue(owner, CHILD_ISSUE, { mergedInto: ROOT_ISSUE });
    const proposal = await addProposal(owner, CHILD_ISSUE);
    await addCheck(owner, CHILD_ISSUE, proposal);
    reply(REPO, 12, { body: pull({ number: 12, headRef: `testosaurus/${ROOT_ISSUE.slice(0, 8)}-checkout` }) });
    await tick();
    expect((await check(proposal.id)).outcome).toBe('merged');
  });

  it('accepts a Path A body that names the issue id', async () => {
    const { proposal } = await pathAWorld();
    reply(REPO, 12, { body: pull({ number: 12, headRef: 'feature/checkout', body: `Fixes ${ROOT_ISSUE} for the shop` }) });
    await tick();
    expect((await check(proposal.id)).outcome).toBe('merged');
  });

  it('accepts a Path A body with a dashboard link to a report of the family', async () => {
    const { proposal } = await pathAWorld();
    reply(REPO, 12, { body: pull({ number: 12, headRef: 'feature/checkout', body: `See ${APP}/dashboard/?id=report-root-1 for the report.` }) });
    await tick();
    expect((await check(proposal.id)).outcome).toBe('merged');
  });

  it('refuses a dashboard link to a report of another issue or on another origin', async () => {
    const { owner, proposal } = await pathAWorld();
    await addIssue(owner, 'elsewhere');
    reply(REPO, 12, { body: pull({ number: 12, headRef: 'feature/checkout', body: `${APP}/dashboard/?id=elsewhere-r1 and https://evil.example/dashboard/?id=report-root-1` }) });
    await tick();
    expect((await check(proposal.id)).outcome).toBe('unlinked');
  });

  it('marks a Path A pull request with neither a branch nor a body link unlinked', async () => {
    const { proposal } = await pathAWorld({ markShipped: 1 });
    reply(REPO, 12, { body: pull({ number: 12, headRef: 'feature/checkout', body: 'No reference at all' }) });
    await tick();
    expect((await check(proposal.id)).outcome).toBe('unlinked');
    expect(await fixRows('merge')).toHaveLength(0);
  });

  it('marks a Path B pull request unlinked when the head is not testosaurus/fix-<run id>', async () => {
    const { proposal } = await pathBWorld({ markShipped: 1 });
    reply(REPO, 12, { body: pull({ number: 12, headRef: 'testosaurus/fix-another-run' }) });
    await tick();
    expect((await check(proposal.id)).outcome).toBe('unlinked');
    expect(await fixRows('merge')).toHaveLength(0);
  });
});

describe('E11b a Path B check whose run is gone', () => {
  it('still records a closed pull request', async () => {
    const owner = await addOwner();
    await addIssue(owner, ROOT_ISSUE);
    const proposal = await addProposal(owner, ROOT_ISSUE);
    await addCheck(owner, ROOT_ISSUE, proposal, { runId: 'run-deleted' });
    reply(REPO, 12, { body: pull({ number: 12, merged: false, state: 'closed' }) });
    await tick();
    expect((await check(proposal.id)).outcome).toBe('closed');
  });

  it('marks a merged pull request unlinked', async () => {
    const owner = await addOwner();
    await addIssue(owner, ROOT_ISSUE);
    const proposal = await addProposal(owner, ROOT_ISSUE);
    await addCheck(owner, ROOT_ISSUE, proposal, { runId: 'run-deleted' });
    reply(REPO, 12, { body: pull({ number: 12, merged: true, headRef: 'testosaurus/fix-run-deleted' }) });
    await tick();
    expect((await check(proposal.id)).outcome).toBe('unlinked');
  });
});

describe('E12 merged before the record', () => {
  it('marks a Path A merge that predates the proposal and writes no fix row', async () => {
    const { proposal } = await pathAWorld({ markShipped: 1, createdAt: new Date(Date.now() - HOUR).toISOString() });
    reply(REPO, 12, { body: pull({ number: 12, mergedAt: new Date(Date.now() - 3 * HOUR).toISOString(), headRef: `testosaurus/${ROOT_ISSUE.slice(0, 8)}-fix` }) });
    await tick();
    expect((await check(proposal.id)).outcome).toBe('merged_before_record');
    expect(await fixRows('merge')).toHaveLength(0);
    expect(await auditRows(FIX_MERGE_AUDIT_ACTION)).toHaveLength(0);
  });
});

describe('E13 reconnect GitHub', () => {
  async function ownerWithRows(count: number): Promise<{ owner: Owner; proposals: Proposal[] }> {
    const owner = await addOwner();
    const proposals: Proposal[] = [];
    for (let index = 0; index < count; index++) {
      const issue = `rc-${ownerCount}-${index}`;
      await addIssue(owner, issue);
      const proposal = await addProposal(owner, issue, { prNumber: 20 + index });
      await addCheck(owner, issue, proposal);
      proposals.push(proposal);
    }
    return { owner, proposals };
  }

  it('stops calling GitHub for the owner after a 401 and notes the reconnect once a day', async () => {
    const { owner, proposals } = await ownerWithRows(3);
    fallback = { status: 401, body: { message: 'Bad credentials' } };
    const { before, after } = await tick();
    expect(calls).toHaveLength(1);
    for (const proposal of proposals) {
      const row = await check(proposal.id);
      expect(row).toMatchObject({ outcome: 'open', last_error: 'reconnect GitHub' });
      expectBetween(row.next_check_at, before + 5 * MINUTE, after + 5 * MINUTE);
    }
    expect(await auditRows('system.github.reconnect_for_merges')).toEqual([expect.objectContaining({ target: owner.id, payload_json: '{}', key_id: null })]);
    await db.prepare('UPDATE fix_merge_checks SET next_check_at = ?').bind(new Date(Date.now() - MINUTE).toISOString()).run();
    await tick();
    expect(calls).toHaveLength(2);
    expect(await auditRows('system.github.reconnect_for_merges')).toHaveLength(1);
    await db.prepare('UPDATE management_audit SET created_at = ? WHERE action = ?').bind(new Date(Date.now() - 25 * HOUR).toISOString(), 'system.github.reconnect_for_merges').run();
    await db.prepare('UPDATE fix_merge_checks SET next_check_at = ?').bind(new Date(Date.now() - MINUTE).toISOString()).run();
    await tick();
    expect(await auditRows('system.github.reconnect_for_merges')).toHaveLength(2);
  });

  it('treats an undecryptable token like a 401 without any request', async () => {
    const { owner, proposals } = await ownerWithRows(2);
    await db.prepare('UPDATE integrations SET config = ? WHERE owner_id = ?').bind(JSON.stringify({ tokenEnc: 'garbage' }), owner.id).run();
    await tick();
    expect(calls).toHaveLength(0);
    for (const proposal of proposals) expect(await check(proposal.id)).toMatchObject({ outcome: 'open', last_error: 'reconnect GitHub' });
    expect(await auditRows('system.github.reconnect_for_merges')).toHaveLength(1);
  });

  it('leaves another owner’s rows to be polled normally', async () => {
    const first = await ownerWithRows(2);
    const second = await ownerWithRows(1);
    await db.prepare('UPDATE integrations SET config = ? WHERE owner_id = ?').bind(JSON.stringify({ tokenEnc: 'garbage' }), first.owner.id).run();
    fallback = { status: 200, body: pull({ number: 20, merged: false }) };
    await tick();
    expect(calls.map((call) => call.token)).toEqual([second.owner.token]);
    expect((await check(second.proposals[0].id)).last_error).not.toBe('reconnect GitHub');
  });
});

describe('E14 rate limits', () => {
  async function addRow(owner: Owner, index: number, nextAt?: string): Promise<Proposal> {
    const issue = `rl-${owner.id}-${index}`;
    await addIssue(owner, issue);
    const proposal = await addProposal(owner, issue, { prNumber: 40 + index });
    await addCheck(owner, issue, proposal, { nextAt });
    return proposal;
  }

  async function ownerWithRows(count: number): Promise<{ owner: Owner; proposals: Proposal[] }> {
    const owner = await addOwner();
    const proposals: Proposal[] = [];
    for (let index = 0; index < count; index++) proposals.push(await addRow(owner, index));
    return { owner, proposals };
  }

  it('moves every open row of the owner to x-ratelimit-reset on a 403 with no remaining quota', async () => {
    const { owner, proposals } = await ownerWithRows(2);
    const soon = await addRow(owner, 5, new Date(Date.now() + 10 * MINUTE).toISOString());
    const farFuture = new Date(Date.now() + 10 * DAY).toISOString();
    const far = await addRow(owner, 6, farFuture);
    const strangerOwner = await addOwner();
    const stranger = { owner: strangerOwner, proposals: [await addRow(strangerOwner, 3)] };
    const reset = Math.floor((Date.now() + 40 * MINUTE) / 1000);
    reply(REPO, 40, { status: 403, body: { message: 'API rate limit exceeded' }, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) } });
    await tick();
    for (const proposal of [...proposals, soon]) expect(Date.parse((await check(proposal.id)).next_check_at)).toBe(reset * 1000);
    expect((await check(far.id)).next_check_at).toBe(farFuture);
    expect(calls.filter((call) => call.token === owner.token)).toHaveLength(1);
    expect(calls.filter((call) => call.token === stranger.owner.token)).toHaveLength(1);
    expect((await check(stranger.proposals[0].id)).next_check_at).not.toBe(new Date(reset * 1000).toISOString());
  });

  it('moves rows by retry-after seconds on a 429', async () => {
    const { proposals } = await ownerWithRows(2);
    reply(REPO, 40, { status: 429, body: {}, headers: { 'retry-after': '120' } });
    const { before, after } = await tick();
    for (const proposal of proposals) expectBetween((await check(proposal.id)).next_check_at, before + 120_000, after + 120_000);
    expect(calls).toHaveLength(1);
  });

  it('moves rows by the one-minute fallback when a 429 carries neither header', async () => {
    const { proposals } = await ownerWithRows(2);
    reply(REPO, 40, { status: 429, body: {} });
    const { before, after } = await tick();
    for (const proposal of proposals) expectBetween((await check(proposal.id)).next_check_at, before + FIX_MERGE_RATE_LIMIT_FALLBACK_MS, after + FIX_MERGE_RATE_LIMIT_FALLBACK_MS);
  });

  it('treats a 403 with retry-after as a rate limit', async () => {
    const { proposals } = await ownerWithRows(2);
    reply(REPO, 40, { status: 403, body: {}, headers: { 'retry-after': '90' } });
    const { before, after } = await tick();
    for (const proposal of proposals) expectBetween((await check(proposal.id)).next_check_at, before + 90_000, after + 90_000);
    expect(calls).toHaveLength(1);
  });

  it('never moves a row earlier than its current schedule', async () => {
    const owner = await addOwner();
    await addIssue(owner, 'rl-a');
    await addIssue(owner, 'rl-b');
    const due = await addProposal(owner, 'rl-a', { prNumber: 40 });
    const later = await addProposal(owner, 'rl-b', { prNumber: 41 });
    const far = new Date(Date.now() + 3 * DAY).toISOString();
    await addCheck(owner, 'rl-a', due);
    await addCheck(owner, 'rl-b', later, { nextAt: far });
    reply(REPO, 40, { status: 429, body: {}, headers: { 'retry-after': '60' } });
    await tick();
    expect((await check(later.id)).next_check_at).toBe(far);
  });

  it('backs off only that row on a plain 403', async () => {
    const { proposals } = await ownerWithRows(2);
    reply(REPO, 40, { status: 403, body: { message: 'Resource not accessible' } });
    reply(REPO, 41, { status: 200, body: pull({ number: 41, merged: false }) });
    const { before, after } = await tick();
    expect(calls).toHaveLength(2);
    const first = await check(proposals[0].id);
    expect(first).toMatchObject({ outcome: 'open', last_error: 'github 403' });
    expectBetween(first.next_check_at, before + 5 * MINUTE, after + 5 * MINUTE);
    expect((await check(proposals[1].id)).checks).toBe(1);
  });
});

describe('E15 not found', () => {
  it('turns a pull request that is gone three times in a row into gone', async () => {
    const { proposal } = await pathBWorld();
    reply(REPO, 12, { status: 404, body: { message: 'Not Found' } });
    for (let round = 1; round <= 2; round++) {
      await tick();
      expect(await check(proposal.id)).toMatchObject({ outcome: 'open', not_found: round, last_error: 'github 404' });
      await db.prepare('UPDATE fix_merge_checks SET next_check_at = ?').bind(new Date(Date.now() - MINUTE).toISOString()).run();
    }
    await tick();
    expect(await check(proposal.id)).toMatchObject({ outcome: 'gone', not_found: 3 });
    expect(await fixRows('merge')).toHaveLength(0);
  });

  it('resets the count on a 200', async () => {
    const { proposal, runId } = await pathBWorld();
    reply(REPO, 12, { status: 404, body: {} });
    await tick();
    await tick();
    await db.prepare('UPDATE fix_merge_checks SET next_check_at = ?, not_found = 2').bind(new Date(Date.now() - MINUTE).toISOString()).run();
    reply(REPO, 12, { body: pull({ number: 12, merged: false, headRef: `testosaurus/fix-${runId}` }) });
    await tick();
    expect(await check(proposal.id)).toMatchObject({ outcome: 'open', not_found: 0, last_error: null });
  });

  it('reschedules and logs after a 5xx without changing the outcome', async () => {
    const { proposal } = await pathBWorld();
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    reply(REPO, 12, { status: 502, body: {} });
    await tick();
    expect(await check(proposal.id)).toMatchObject({ outcome: 'open', last_error: 'github 502', not_found: 0 });
    expect(spy.mock.calls.some((call) => String(call[0]).includes('fix_merge.request'))).toBe(true);
    spy.mockRestore();
  });
});

describe('E16 budget', () => {
  it('makes at most 20 requests, 4 at a time and one at a time per owner', async () => {
    const owners: Owner[] = [];
    for (let index = 0; index < 6; index++) {
      const owner = await addOwner();
      owners.push(owner);
      for (let row = 0; row < 5; row++) {
        const issue = `bg-${index}-${row}`;
        await addIssue(owner, issue);
        const proposal = await addProposal(owner, issue, { prNumber: row + 1 });
        await addCheck(owner, issue, proposal);
      }
    }
    fallback = { status: 200, body: pull({ number: 1, merged: false }) };
    await tick();
    expect(calls.length).toBeLessThanOrEqual(FIX_MERGE_TICK_BUDGET.githubCalls);
    expect(calls.length).toBe(FIX_MERGE_TICK_BUDGET.githubCalls);
    expect(maxInflight).toBeLessThanOrEqual(FIX_MERGE_TICK_BUDGET.githubConcurrency);
    expect(maxInflight).toBeGreaterThan(1);
    expect(maxPerToken).toBe(1);
    const polled = await db.prepare('SELECT COUNT(*) AS total FROM fix_merge_checks WHERE checks > 0').first<{ total: number }>();
    expect(polled?.total).toBe(FIX_MERGE_TICK_BUDGET.githubCalls);
  });

  it('uses at most 100 D1 statements with 100 enrolment candidates and 20 due merged rows', async () => {
    const dueOwners: Owner[] = [];
    for (let index = 0; index < 20; index++) {
      const owner = await addOwner({ markShipped: 1 });
      dueOwners.push(owner);
      const issue = `busy-issue-${index}`;
      await addIssue(owner, issue);
      const proposal = await addProposal(owner, issue, { prNumber: index + 1 });
      await addCheck(owner, issue, proposal, { dueMsAgo: HOUR });
      reply(owner.repo, index + 1, { body: pull({ number: index + 1, headRef: `testosaurus/${issue.slice(0, 8)}-fix` }) });
    }
    const bulk = await addOwner();
    for (let index = 0; index < 100; index++) {
      await addIssue(bulk, `bulk-${index}`);
      await addProposal(bulk, `bulk-${index}`, { prNumber: 500 + index });
    }
    let statements = 0;
    const counted = new Proxy(db, {
      get(target, property) {
        if (property === 'prepare') {
          return (sql: string) => countStatement(target.prepare(sql), () => {
            statements += 1;
          });
        }
        if (property === 'batch') {
          return (list: Array<{ inner: D1PreparedStatement }>) => {
            statements += list.length;
            return target.batch(list.map((statement) => statement.inner));
          };
        }
        const value = Reflect.get(target, property) as unknown;
        return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
      }
    });
    const run = checkFixMerges({ ...env, DB: counted } as Env);
    await run;
    expect(statements).toBeLessThanOrEqual(FIX_MERGE_TICK_BUDGET.d1Statements);
    expect(calls.length).toBe(FIX_MERGE_TICK_BUDGET.githubCalls);
    const merged = await db.prepare("SELECT COUNT(*) AS total FROM fix_merge_checks WHERE outcome = 'merged'").first<{ total: number }>();
    expect(merged?.total).toBe(20);
    expect((await checkIds()).length).toBe(120);
    console.info(`fix-merge busiest tick: ${statements} D1 statements, ${calls.length} requests, max ${maxInflight} in flight`);
  });
});

describe('E16b budget refusals are logged', () => {
  it('logs fix_merge.budget when a write is refused after the request was made', async () => {
    for (let index = 0; index < FIX_MERGE_TICK_BUDGET.githubCalls; index++) {
      const owner = await addOwner({ markShipped: 1 });
      const issue = `linked-${index}`;
      await addIssue(owner, issue, { reports: [`rpt-${index}`] });
      const proposal = await addProposal(owner, issue, { prNumber: index + 1 });
      await addCheck(owner, issue, proposal, { dueMsAgo: HOUR });
      reply(owner.repo, index + 1, { body: pull({ number: index + 1, body: `${APP}/dashboard/?id=rpt-${index}` }) });
    }
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await tick();
    const logged = spy.mock.calls.map((call) => String(call[0])).filter((line) => line.includes('fix_merge.budget'));
    spy.mockRestore();
    expect(calls).toHaveLength(FIX_MERGE_TICK_BUDGET.githubCalls);
    expect(logged.length).toBeGreaterThan(0);
    expect(JSON.parse(logged[0])).toMatchObject({ event: 'fix_merge.budget', fixId: expect.any(String) });
  });
});

function countStatement(inner: D1PreparedStatement, bump: () => void): unknown {
  return {
    inner,
    bind: (...values: unknown[]) => countStatement(inner.bind(...values), bump),
    run: () => {
      bump();
      return inner.run();
    },
    first: (column?: string) => {
      bump();
      return column === undefined ? inner.first() : inner.first(column);
    },
    all: () => {
      bump();
      return inner.all();
    },
    raw: () => {
      bump();
      return inner.raw();
    }
  };
}

describe('E17 after a person', () => {
  it('records the merge outcome but writes no merge row after a person’s shipped row', async () => {
    const { owner, proposal, runId } = await pathBWorld({ markShipped: 1 });
    await addProposal(owner, ROOT_ISSUE, { state: 'shipped', userId: owner.id, prUrl: proposal.prUrl, createdAt: new Date(Date.now() - 10 * MINUTE).toISOString() });
    reply(REPO, 12, { body: pull({ number: 12, headRef: `testosaurus/fix-${runId}` }) });
    await tick();
    expect((await check(proposal.id)).outcome).toBe('merged');
    expect(await fixRows('merge')).toHaveLength(0);
    expect(await auditRows(FIX_MERGE_AUDIT_ACTION)).toHaveLength(0);
  });
});

describe('E18 resolved issue', () => {
  it('records the merge on a resolved issue and leaves its status alone', async () => {
    const owner = await addOwner({ markShipped: 1 });
    await addIssue(owner, ROOT_ISSUE, { status: 'resolved' });
    const proposal = await addProposal(owner, ROOT_ISSUE);
    await addCheck(owner, ROOT_ISSUE, proposal);
    reply(REPO, 12, { body: pull({ number: 12, headRef: `testosaurus/${ROOT_ISSUE.slice(0, 8)}-fix` }) });
    await tick();
    expect((await check(proposal.id)).outcome).toBe('merged');
    expect(await fixRows('merge')).toHaveLength(1);
    const issue = await db.prepare('SELECT status, revision FROM issue_groups WHERE id = ?').bind(ROOT_ISSUE).first();
    expect(issue).toEqual({ status: 'resolved', revision: 1 });
  });
});

describe('E19 one bad row', () => {
  it('keeps going when one request throws and never rejects', async () => {
    const owner = await addOwner();
    const proposals: Proposal[] = [];
    for (let index = 0; index < 3; index++) {
      await addIssue(owner, `bad-${index}`);
      const proposal = await addProposal(owner, `bad-${index}`, { prNumber: 60 + index });
      await addCheck(owner, `bad-${index}`, proposal);
      proposals.push(proposal);
    }
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    reply(REPO, 60, { fail: true });
    reply(REPO, 61, { body: pull({ number: 61, merged: false }) });
    reply(REPO, 62, { body: pull({ number: 62, merged: false }) });
    await expect(checkFixMerges(env)).resolves.toBeUndefined();
    expect(calls).toHaveLength(3);
    expect(await check(proposals[0].id)).toMatchObject({ outcome: 'open', last_error: 'github unreachable' });
    expect((await check(proposals[1].id)).checks).toBe(1);
    expect((await check(proposals[2].id)).checks).toBe(1);
    spy.mockRestore();
  });

  it('treats an unreadable answer as unreachable and keeps going', async () => {
    const { owner, proposal } = await pathAWorld();
    await addIssue(owner, 'good');
    const second = await addProposal(owner, 'good', { prNumber: 70 });
    await addCheck(owner, 'good', second);
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    reply(REPO, 12, { raw: '{not json' });
    reply(REPO, 70, { body: pull({ number: 70, merged: false }) });
    await expect(checkFixMerges(env)).resolves.toBeUndefined();
    expect(await check(proposal.id)).toMatchObject({ outcome: 'open', last_error: 'github unreachable' });
    expect((await check(second.id)).checks).toBe(1);
    spy.mockRestore();
  });
});

describe('E20 overlapping ticks', () => {
  it('writes one outcome and at most one shipped row', async () => {
    const { proposal, runId } = await pathBWorld({ markShipped: 1 });
    reply(REPO, 12, { body: pull({ number: 12, headRef: `testosaurus/fix-${runId}` }) });
    await Promise.all([checkFixMerges(env), checkFixMerges(env)]);
    expect((await check(proposal.id)).outcome).toBe('merged');
    expect(await fixRows('merge')).toHaveLength(1);
    expect(await auditRows(FIX_MERGE_AUDIT_ACTION)).toHaveLength(1);
  });

  it('does not count a check twice', async () => {
    const { proposal, runId } = await pathBWorld();
    reply(REPO, 12, { body: pull({ number: 12, merged: false, headRef: `testosaurus/fix-${runId}` }) });
    await Promise.all([checkFixMerges(env), checkFixMerges(env)]);
    expect((await check(proposal.id)).checks).toBe(1);
  });
});
