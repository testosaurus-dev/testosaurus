import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { D1Database, R2Bucket } from '@cloudflare/workers-types';
import type { ContextSnapshot } from '@testosaurus/shared';
import {
  IssueGroupError,
  acquireProjectIssueLease,
  attachSubmissionToIssue,
  createIssueForSubmission,
  deleteIssueEvidence,
  getIssueGroup,
  markIssueAnalyzing,
  releaseProjectIssueLease,
  retryIssueObjectDeletes,
  storeIssueAnalysis
} from './db/issue-groups';
import { deleteProjectData, projectDeletionBlockers } from './db/project-lifecycle';
import { CodingError, settleCodingRun } from './coding-common';
import { discardIssueLink } from './issue-link-reconciliation';
import { createSharedTrackerIssue } from './issue-links';
import { changeIssue, mergeIssues, splitIssue } from './issue-surface';
import { purgeExpiredData } from './retention';
import { createTestD1, seedUser } from './test-env';
import type { Env } from './types';

const TESTER_WORDS = 'TESTER-SECRET my email is jane@tester.example';
const REPORT = { title: 'Checkout broken', category: 'bug' as const, severity: 'high' as const, summary: 'Could not pay', steps: ['clicked'] };
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

let db: D1Database;
let ownerId: string;
let env: Env;

function contextFor(id: string, extra: Record<string, unknown> = {}): ContextSnapshot {
  return { url: `https://app.example.com/${id}`, title: 't', userAgent: 'ua', viewport: { width: 800, height: 600 }, language: 'en', console: [], ...extra } as ContextSnapshot;
}

async function addReport(id: string, extra: Record<string, unknown> = {}, ageMs = 0, projectId = 'p1'): Promise<void> {
  await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, distill_state, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, projectId, 'token', `${TESTER_WORDS} ${id}`, JSON.stringify(contextFor(id, extra)), 'pending', new Date(Date.now() - ageMs).toISOString())
    .run();
}

async function withLease<T>(work: (lease: NonNullable<Awaited<ReturnType<typeof acquireProjectIssueLease>>>) => Promise<T>, projectId = 'p1'): Promise<T> {
  const lease = await acquireProjectIssueLease(db, projectId);
  try {
    return await work(lease!);
  } finally {
    await releaseProjectIssueLease(db, lease!);
  }
}

async function groupReports(ids: string[], options: { analyze?: boolean; projectId?: string } = {}): Promise<string> {
  const projectId = options.projectId ?? 'p1';
  const issue = await withLease((lease) => createIssueForSubmission(db, { lease, submissionId: ids[0], fingerprint: `fp-${ids[0]}`, reason: 'No confident match to an open issue' }), projectId);
  for (const id of ids.slice(1)) {
    await withLease((lease) => attachSubmissionToIssue(db, { lease, submissionId: id, issueId: issue.id, fingerprint: `fp-${id}`, reason: 'Same feedback', evidenceChanged: false }), projectId);
  }
  if (options.analyze !== false) {
    await withLease(async (lease) => {
      await markIssueAnalyzing(db, { lease, issueId: issue.id, expectedEvidenceRevision: issue.evidence_revision });
      await storeIssueAnalysis(db, { lease, issueId: issue.id, expectedEvidenceRevision: issue.evidence_revision, distilled: REPORT });
    }, projectId);
  }
  return issue.id;
}

async function addLink(issueId: string, state: string, updatedAgoMs = 0, destination = 'acme/shop'): Promise<void> {
  const at = new Date(Date.now() - updatedAgoMs).toISOString();
  await db.prepare('INSERT INTO issue_links (issue_id, provider, destination, state, claim_token, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(issueId, 'github', destination, state, 'claim-1', at, at)
    .run();
}

async function addGuidance(issueId: string): Promise<void> {
  await db.prepare("INSERT INTO issue_guidance_revisions (issue_id, revision, body, actor_kind, actor_id, actor_label, created_at) VALUES (?, 1, ?, 'user', 'u1', 'Owner', ?)")
    .bind(issueId, 'Check the payment form', new Date().toISOString())
    .run();
}

async function addRun(id: string, submissionId: string, issueId: string | null, fields: Record<string, unknown> = {}): Promise<void> {
  const now = new Date().toISOString();
  const row: Record<string, unknown> = {
    id, owner_id: ownerId, project_id: 'p1', submission_id: submissionId, issue_id: issueId, role_slug: 'fixer', role_json: '{}', repo: 'acme/shop', base_sha: 'b'.repeat(40),
    period: now.slice(0, 7), status: 'completed', max_run_micros: 1_000_000, spent_micros: 250_000, refunded: 1, pull_request_url: `https://github.com/acme/shop/pull/${id}`,
    summary: `Fix for ${TESTER_WORDS}`, tests_json: JSON.stringify([{ command: 'npm test', exitCode: 0, output: TESTER_WORDS }]), error: TESTER_WORDS,
    revision_json: JSON.stringify({ feedback: TESTER_WORDS }), guidance_snapshot_json: JSON.stringify({ body: TESTER_WORDS }), created_at: now, updated_at: now, expires_at: now, ...fields
  };
  const columns = Object.keys(row);
  await db.prepare(`INSERT INTO coding_runs (${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`).bind(...columns.map((column) => row[column])).run();
  await db.prepare('INSERT INTO coding_calls (id, run_id, request_id, request_hash, cost_micros, response_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(`call-${id}`, id, 'req-1', 'hash-1', 250_000, JSON.stringify({ choices: [{ message: { content: TESTER_WORDS } }] }), now)
    .run();
}

async function count(sql: string, ...args: unknown[]): Promise<number> {
  const row = await db.prepare(sql).bind(...args).first<{ total: number }>();
  return Number(row?.total ?? 0);
}

async function conflict(work: Promise<unknown>): Promise<IssueGroupError> {
  const error = await work.then(() => null, (caught: unknown) => caught);
  expect(error).toBeInstanceOf(IssueGroupError);
  expect((error as IssueGroupError).status).toBe(409);
  return error as IssueGroupError;
}

async function everyTextColumnHolding(word: string): Promise<string[]> {
  const found: string[] = [];
  const checks: Array<[string, string]> = [
    ['issue_groups', 'distilled'],
    ['issue_guidance_revisions', 'body'],
    ['coding_runs', 'summary'],
    ['coding_runs', 'tests_json'],
    ['coding_runs', 'error'],
    ['coding_runs', 'revision_json'],
    ['coding_runs', 'guidance_snapshot_json'],
    ['coding_calls', 'response_json'],
    ['submissions', 'raw']
  ];
  for (const [table, column] of checks) if ((await count(`SELECT COUNT(*) AS total FROM ${table} WHERE instr(${column}, ?) > 0`, word)) > 0) found.push(`${table}.${column}`);
  return found;
}

beforeEach(async () => {
  db = await createTestD1();
  ownerId = await seedUser(db, `owner-${crypto.randomUUID()}@x.test`, 'password123', 'Owner');
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('p1', ownerId, 'Web app', new Date().toISOString()).run();
  env = { DB: db, DISTILL_QUEUE: { send: vi.fn() } } as unknown as Env;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('deleting reports no longer waits for tracker links or stale analysis', () => {
  it('deletes the only report of an issue with an uncertain link, removing the issue, link, guidance and fingerprints', async () => {
    await addReport('s1');
    const issueId = await groupReports(['s1']);
    await addLink(issueId, 'uncertain');
    await addGuidance(issueId);

    const result = await deleteIssueEvidence(db, { projectId: 'p1', ownerId, submissionIds: ['s1'] });

    expect(result.deletedSubmissions).toBe(1);
    expect(await count('SELECT COUNT(*) AS total FROM issue_groups')).toBe(0);
    expect(await count('SELECT COUNT(*) AS total FROM issue_links')).toBe(0);
    expect(await count('SELECT COUNT(*) AS total FROM issue_guidance_revisions')).toBe(0);
    expect(await count('SELECT COUNT(*) AS total FROM issue_fingerprints')).toBe(0);
    expect(await count('SELECT COUNT(*) AS total FROM submissions')).toBe(0);
  });

  it('scrubs the transcripts and summaries of settled runs while the money columns and pull request stay', async () => {
    await addReport('s1');
    await addReport('s2');
    const issueId = await groupReports(['s1']);
    const otherId = await groupReports(['s2'], { analyze: false });
    await addRun('run-1', 's1', issueId);
    await addRun('run-other', 's2', otherId);

    await deleteIssueEvidence(db, { projectId: 'p1', ownerId, submissionIds: ['s1'] });

    expect(await count('SELECT COUNT(*) AS total FROM issue_groups WHERE id = ?', issueId)).toBe(0);
    const run = await db.prepare('SELECT summary,tests_json,error,revision_json,guidance_snapshot_json,spent_micros,max_run_micros,pull_request_url,refunded,status FROM coding_runs WHERE id = ?').bind('run-1').first<Record<string, unknown>>();
    expect(run).toEqual({ summary: null, tests_json: null, error: null, revision_json: null, guidance_snapshot_json: null, spent_micros: 250_000, max_run_micros: 1_000_000, pull_request_url: 'https://github.com/acme/shop/pull/run-1', refunded: 1, status: 'completed' });
    const call = await db.prepare('SELECT response_json,cost_micros FROM coding_calls WHERE run_id = ?').bind('run-1').first<{ response_json: string; cost_micros: number }>();
    expect(call).toEqual({ response_json: '{}', cost_micros: 250_000 });
    const untouched = await db.prepare('SELECT summary FROM coding_runs WHERE id = ?').bind('run-other').first<{ summary: string }>();
    expect(untouched?.summary).toContain(TESTER_WORDS);
    expect((await db.prepare('SELECT response_json FROM coding_calls WHERE run_id = ?').bind('run-other').first<{ response_json: string }>())?.response_json).toContain(TESTER_WORDS);
  });

  it('leaves no tester words in issues, guidance or transcripts after the last report goes', async () => {
    await addReport('s1');
    const issueId = await groupReports(['s1']);
    await addGuidance(issueId);
    await db.prepare("UPDATE issue_guidance_revisions SET body = ?").bind(TESTER_WORDS).run();
    await db.prepare("UPDATE issue_groups SET distilled = ? WHERE id = ?").bind(JSON.stringify({ ...REPORT, summary: TESTER_WORDS }), issueId).run();
    await addRun('run-1', 's1', issueId);

    await deleteIssueEvidence(db, { projectId: 'p1', ownerId, submissionIds: ['s1'] });

    expect(await everyTextColumnHolding('TESTER-SECRET')).toEqual([]);
  });

  it('scrubs the runs of a deleted report even when the issue keeps other reports', async () => {
    await addReport('s1');
    await addReport('s2');
    const issueId = await groupReports(['s1', 's2']);
    await addRun('run-1', 's1', issueId);

    await deleteIssueEvidence(db, { projectId: 'p1', ownerId, submissionIds: ['s1'] });

    expect(await count('SELECT COUNT(*) AS total FROM issue_groups WHERE id = ?', issueId)).toBe(1);
    expect((await db.prepare('SELECT summary FROM coding_runs WHERE id = ?').bind('run-1').first<{ summary: string | null }>())?.summary).toBeNull();
    expect((await db.prepare('SELECT response_json FROM coding_calls WHERE run_id = ?').bind('run-1').first<{ response_json: string }>())?.response_json).toBe('{}');
  });

  it('deletes an issue stuck in processing when no lease is held', async () => {
    await addReport('s1');
    const issueId = await groupReports(['s1'], { analyze: false });
    const issue = (await getIssueGroup(db, issueId))!;
    await withLease((lease) => markIssueAnalyzing(db, { lease, issueId, expectedEvidenceRevision: issue.evidence_revision }));
    expect((await getIssueGroup(db, issueId))!.distill_state).toBe('processing');

    await deleteIssueEvidence(db, { projectId: 'p1', ownerId, submissionIds: ['s1'] });

    expect(await count('SELECT COUNT(*) AS total FROM issue_groups')).toBe(0);
  });

  it('still refuses merging an issue that has an uncertain tracker link and names the link', async () => {
    await addReport('s1');
    await addReport('s2');
    const first = await groupReports(['s1']);
    const second = await groupReports(['s2']);
    await addLink(first, 'uncertain');
    const source = (await getIssueGroup(db, first))!;
    const target = (await getIssueGroup(db, second))!;

    const error = await conflict(mergeIssues(env, ownerId, first, second, source.revision, target.revision));

    expect(error.message).toContain('unconfirmed GitHub/Linear issue link');
    expect(await count('SELECT COUNT(*) AS total FROM issue_groups WHERE merged_into_id IS NOT NULL')).toBe(0);
  });

  it('still refuses splitting an issue while a coding run is active and names the run', async () => {
    await addReport('s1');
    await addReport('s2');
    const issueId = await groupReports(['s1', 's2']);
    await addRun('run-live', 's1', issueId, { refunded: 0, status: 'editing' });
    const issue = (await getIssueGroup(db, issueId))!;

    const error = await conflict(splitIssue(env, ownerId, issueId, issue.revision, ['s2']));

    expect(error.message).toContain('a coding run is still running on this issue');
    expect(await count('SELECT COUNT(*) AS total FROM issue_groups')).toBe(1);
  });

  it('refuses deleting while a coding run is active and names the run', async () => {
    await addReport('s1');
    const issueId = await groupReports(['s1']);
    await addRun('run-live', 's1', issueId, { refunded: 0, status: 'editing' });

    const error = await conflict(deleteIssueEvidence(db, { projectId: 'p1', ownerId, submissionIds: ['s1'] }));

    expect(error.message).toContain('a coding run is still running on this issue');
    expect(await count('SELECT COUNT(*) AS total FROM submissions')).toBe(1);
    expect(await count('SELECT COUNT(*) AS total FROM issue_groups')).toBe(1);
    expect((await db.prepare('SELECT summary FROM coding_runs WHERE id = ?').bind('run-live').first<{ summary: string | null }>())?.summary).toContain(TESTER_WORDS);
  });

  it('logs object deletions that fail and keeps them pending', async () => {
    await addReport('s1', { screenshotRef: 'shots/p1/a.png' });
    await db.prepare("INSERT INTO uploads (ref, project, kind, size, submission_id, created_at) VALUES ('shots/p1/a.png', 'p1', 'screenshot', 10, 's1', ?)").bind(new Date().toISOString()).run();
    const result = await deleteIssueEvidence(db, { projectId: 'p1', ownerId, submissionIds: ['s1'] });
    const failing = { delete: vi.fn(async () => { throw new Error('r2 unavailable'); }) } as unknown as R2Bucket;
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const outcome = await retryIssueObjectDeletes(db, failing, result.refs);

    expect(outcome).toEqual({ deleted: 0, pending: 1 });
    const lines = logged.mock.calls.map((call) => JSON.parse(String(call[0])) as { event: string; ref?: string; error?: string });
    expect(lines).toEqual([expect.objectContaining({ event: 'issue.object_delete_failed', ref: 'shots/p1/a.png' })]);
  });
});

describe('project deletion ignores tracker links and stale analysis', () => {
  it('reports only an unsettled coding run as a blocker', async () => {
    await addReport('s1');
    const issueId = await groupReports(['s1'], { analyze: false });
    await addLink(issueId, 'uncertain');
    await addLink(issueId, 'creating', 0, 'acme/other');
    await db.prepare("UPDATE issue_groups SET distill_state = 'processing' WHERE id = ?").bind(issueId).run();
    expect(await projectDeletionBlockers(db, 'p1')).toEqual([]);

    await addRun('run-live', 's1', issueId, { refunded: 0, status: 'queued' });
    expect(await projectDeletionBlockers(db, 'p1')).toEqual(['a coding run is not settled yet']);
  });

  it('deletes a project whose issue has an uncertain link and a stuck analysis', async () => {
    await addReport('s1');
    const issueId = await groupReports(['s1'], { analyze: false });
    await addLink(issueId, 'uncertain');
    await db.prepare("UPDATE issue_groups SET distill_state = 'processing' WHERE id = ?").bind(issueId).run();
    await addRun('run-1', 's1', issueId);

    expect(await deleteProjectData(db, 'p1', ownerId)).toBe(true);

    expect(await count('SELECT COUNT(*) AS total FROM projects')).toBe(0);
    expect(await count('SELECT COUNT(*) AS total FROM issue_groups')).toBe(0);
    expect(await count('SELECT COUNT(*) AS total FROM issue_links')).toBe(0);
    expect(await everyTextColumnHolding('TESTER-SECRET')).toEqual([]);
  });

  it('refuses to delete a project with an unsettled coding run and names it', async () => {
    await addReport('s1');
    const issueId = await groupReports(['s1']);
    await addRun('run-live', 's1', issueId, { refunded: 0, status: 'testing' });

    const error = await conflict(deleteProjectData(db, 'p1', ownerId));

    expect(error.message).toContain('a coding run is not settled yet');
    expect(await count('SELECT COUNT(*) AS total FROM projects')).toBe(1);
  });
});

describe('discarding an interrupted tracker request', () => {
  it('moves an uncertain link and a stale creating link to failed and lets the next raise through', async () => {
    await addReport('s1');
    const issueId = await groupReports(['s1']);
    await addLink(issueId, 'uncertain', 0, 'acme/shop');
    await addLink(issueId, 'creating', 5 * MINUTE_MS, 'acme/other');

    await discardIssueLink(env, ownerId, issueId, 'github', 'acme/shop');
    await discardIssueLink(env, ownerId, issueId, 'github', 'acme/other');

    const links = await db.prepare('SELECT destination,state,error FROM issue_links ORDER BY destination').all<{ destination: string; state: string; error: string | null }>();
    expect(links.results).toEqual([
      { destination: 'acme/other', state: 'failed', error: 'Marked as not created by the owner' },
      { destination: 'acme/shop', state: 'failed', error: 'Marked as not created by the owner' }
    ]);
    const raised = await createSharedTrackerIssue(env, ownerId, 's1', 'github', 'acme/shop', async () => ({ ok: true, url: 'https://github.com/acme/shop/issues/7', externalId: '7' }));
    expect(raised).toEqual({ ok: true, url: 'https://github.com/acme/shop/issues/7', externalId: '7', status: 'raised' });
    expect((await db.prepare("SELECT state FROM issue_links WHERE destination = 'acme/shop'").first<{ state: string }>())?.state).toBe('created');
  });

  it('refuses a creating link that was claimed less than two minutes ago', async () => {
    await addReport('s1');
    const issueId = await groupReports(['s1']);
    await addLink(issueId, 'creating', 30_000);

    const error = await discardIssueLink(env, ownerId, issueId, 'github', 'acme/shop').then(() => null, (caught: unknown) => caught);

    expect(error).toBeInstanceOf(CodingError);
    expect((error as CodingError).status).toBe(409);
    expect((await db.prepare('SELECT state FROM issue_links').first<{ state: string }>())?.state).toBe('creating');
  });

  it('refuses a link that is not interrupted and an issue the owner does not have', async () => {
    await addReport('s1');
    const issueId = await groupReports(['s1']);
    await addLink(issueId, 'created');

    const noInterruption = await discardIssueLink(env, ownerId, issueId, 'github', 'acme/shop').then(() => null, (caught: unknown) => caught);
    expect((noInterruption as CodingError).status).toBe(409);
    const stranger = await seedUser(db, `stranger-${crypto.randomUUID()}@x.test`, 'password123', 'Stranger');
    const notOwned = await discardIssueLink(env, stranger, issueId, 'github', 'acme/shop').then(() => null, (caught: unknown) => caught);
    expect((notOwned as CodingError).status).toBe(404);
  });
});

describe('settling a coding run', () => {
  it('blanks the stored model transcript of the run it settles and no other', async () => {
    await addReport('s1');
    await addReport('s2');
    const first = await groupReports(['s1']);
    const second = await groupReports(['s2']);
    await addRun('run-1', 's1', first, { refunded: 0, status: 'testing', summary: null });
    await addRun('run-2', 's2', second, { refunded: 0, status: 'testing', summary: null });

    await settleCodingRun(env, 'run-1', 'completed');

    expect((await db.prepare('SELECT response_json FROM coding_calls WHERE run_id = ?').bind('run-1').first<{ response_json: string }>())?.response_json).toBe('{}');
    expect((await db.prepare('SELECT response_json FROM coding_calls WHERE run_id = ?').bind('run-2').first<{ response_json: string }>())?.response_json).toContain(TESTER_WORDS);
  });

  it('keeps the transcript while a request is still in flight and the run cannot settle', async () => {
    await addReport('s1');
    const issueId = await groupReports(['s1']);
    await addRun('run-1', 's1', issueId, { refunded: 0, status: 'testing', summary: null, inflight_request: 'req-2', inflight_micros: 1000 });

    await settleCodingRun(env, 'run-1', 'completed');

    expect((await db.prepare('SELECT refunded FROM coding_runs WHERE id = ?').bind('run-1').first<{ refunded: number }>())?.refunded).toBe(0);
    expect((await db.prepare('SELECT response_json FROM coding_calls WHERE run_id = ?').bind('run-1').first<{ response_json: string }>())?.response_json).toContain(TESTER_WORDS);
  });
});

describe('deleting evidence keeps the AI summary', () => {
  it('keeps the summary and state of an issue that loses one of three reports and marks it outdated by bumping the revision', async () => {
    await addReport('s1');
    await addReport('s2');
    await addReport('s3');
    const issueId = await groupReports(['s1', 's2', 's3']);
    const before = (await getIssueGroup(db, issueId))!;
    expect(before).toMatchObject({ distill_state: 'done', analyzed_evidence_revision: before.evidence_revision });

    await deleteIssueEvidence(db, { projectId: 'p1', ownerId, submissionIds: ['s2'] });

    const after = (await getIssueGroup(db, issueId))!;
    expect(after.distill_state).toBe('done');
    expect(JSON.parse(after.distilled!)).toEqual(REPORT);
    expect(after.evidence_revision).toBe(before.evidence_revision + 1);
    expect(after.analyzed_evidence_revision).toBe(before.analyzed_evidence_revision);
    expect(after.report_count).toBe(2);
    const members = await db.prepare('SELECT distill_state, distilled FROM submissions WHERE issue_id = ? ORDER BY id').bind(issueId).all<{ distill_state: string; distilled: string | null }>();
    expect(members.results.map((row) => row.distill_state)).toEqual(['done', 'done']);
    expect(members.results.every((row) => row.distilled !== null && JSON.parse(row.distilled).title === REPORT.title)).toBe(true);
  });

  it('drops the summary of an issue whose refresh is queued when one of its reports is deleted, so the queued run cannot reuse the deleted words', async () => {
    await addReport('s1');
    await addReport('s2');
    await addReport('s3');
    const issueId = await groupReports(['s1', 's2', 's3']);
    await db.prepare("UPDATE issue_groups SET distill_state = 'pending' WHERE id = ?").bind(issueId).run();
    const before = (await getIssueGroup(db, issueId))!;

    await deleteIssueEvidence(db, { projectId: 'p1', ownerId, submissionIds: ['s2'] });

    const after = (await getIssueGroup(db, issueId))!;
    expect(after.distill_state).toBe('pending');
    expect(after.distilled).toBeNull();
    expect(after.evidence_revision).toBe(before.evidence_revision + 1);
  });

  it('keeps the revision and the summary when only a screenshot is removed', async () => {
    await addReport('s1', { screenshotRef: 'shots/p1/a.png' });
    await addReport('s2');
    await db.prepare("INSERT INTO uploads (ref, project, kind, size, submission_id, created_at) VALUES ('shots/p1/a.png', 'p1', 'screenshot', 10, 's1', ?)").bind(new Date().toISOString()).run();
    const issueId = await groupReports(['s1', 's2']);
    const before = (await getIssueGroup(db, issueId))!;

    const result = await deleteIssueEvidence(db, { projectId: 'p1', ownerId, submissionIds: [], uploadRefs: ['shots/p1/a.png'] });

    expect(result).toEqual({ deletedSubmissions: 0, refs: ['shots/p1/a.png'] });
    const after = (await getIssueGroup(db, issueId))!;
    expect(after.evidence_revision).toBe(before.evidence_revision);
    expect(after.distill_state).toBe('done');
    expect(JSON.parse(after.distilled!)).toEqual(REPORT);
    expect(after.report_count).toBe(2);
    const context = JSON.parse((await db.prepare('SELECT context FROM submissions WHERE id = ?').bind('s1').first<{ context: string }>())!.context) as ContextSnapshot;
    expect(context.screenshotRef).toBeUndefined();
    expect(await count('SELECT COUNT(*) AS total FROM uploads')).toBe(0);
  });

  it('keeps the summary of an issue when retention purges one of its old reports and queues no analysis', async () => {
    await addReport('s-old', {}, 120 * DAY_MS);
    await addReport('s-new');
    const issueId = await groupReports(['s-old', 's-new']);
    const queue = (env as unknown as { DISTILL_QUEUE: { send: ReturnType<typeof vi.fn> } }).DISTILL_QUEUE.send;
    const bucket = { delete: vi.fn(async () => undefined) } as unknown as R2Bucket;

    const summaries = await purgeExpiredData(db, bucket, env);

    expect(summaries).toEqual([{ ownerId, submissions: 1, objects: 0 }]);
    const issue = (await getIssueGroup(db, issueId))!;
    expect(issue.distill_state).toBe('done');
    expect(JSON.parse(issue.distilled!)).toEqual(REPORT);
    expect(issue.report_count).toBe(1);
    expect(queue).not.toHaveBeenCalled();
  });
});

describe('re-analyzing an outdated summary', () => {
  async function quoteInSummaries(issueId: string): Promise<void> {
    const quoting = JSON.stringify({ ...REPORT, summary: TESTER_WORDS });
    await db.prepare('UPDATE issue_groups SET distilled = ? WHERE id = ?').bind(quoting, issueId).run();
    await db.prepare('UPDATE submissions SET distilled = ? WHERE issue_id = ?').bind(quoting, issueId).run();
  }

  it('drops a summary that quoted a deleted report from the issue and its remaining reports, so the next analysis starts from the remaining reports', async () => {
    await addReport('s1');
    await addReport('s2');
    await addReport('s3');
    const issueId = await groupReports(['s1', 's2', 's3']);
    await quoteInSummaries(issueId);
    await deleteIssueEvidence(db, { projectId: 'p1', ownerId, submissionIds: ['s2'] });
    const outdated = (await getIssueGroup(db, issueId))!;
    expect(outdated.analyzed_evidence_revision).toBeLessThan(outdated.evidence_revision);
    expect(outdated.distilled).toContain('TESTER-SECRET');

    const result = await changeIssue(env, ownerId, issueId, outdated.revision, { refresh: true });

    expect(result.queued).toBe(true);
    const refreshed = (await getIssueGroup(db, issueId))!;
    expect(refreshed.distill_state).toBe('pending');
    expect(refreshed.distilled).toBeNull();
    expect(await count('SELECT COUNT(*) AS total FROM submissions WHERE issue_id = ? AND distilled IS NOT NULL', issueId)).toBe(0);
  });

  it('keeps a current summary as the starting point when it is re-analyzed', async () => {
    await addReport('s1');
    await addReport('s2');
    const issueId = await groupReports(['s1', 's2']);
    const current = (await getIssueGroup(db, issueId))!;
    expect(current.analyzed_evidence_revision).toBe(current.evidence_revision);

    await changeIssue(env, ownerId, issueId, current.revision, { refresh: true });

    const refreshed = (await getIssueGroup(db, issueId))!;
    expect(refreshed.distill_state).toBe('pending');
    expect(JSON.parse(refreshed.distilled!)).toEqual(REPORT);
    expect(await count('SELECT COUNT(*) AS total FROM submissions WHERE issue_id = ? AND distilled IS NOT NULL', issueId)).toBe(2);
  });
});
