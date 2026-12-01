import { beforeEach, describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { createTestD1, seedUser } from './test-env';
import { changeIssue } from './issue-surface';
import {
  IssueGroupError,
  acquireProjectIssueLease,
  attachSubmissionToIssue,
  createIssueForSubmission,
  failIssueAnalysis,
  getIssueGroup,
  markIssueAnalyzing,
  mergeIssueGroups,
  releaseProjectIssueLease,
  storeIssueAnalysis
} from './db/issue-groups';
import type { IssueGroup, IssueLease } from './issue-group-types';
import type { Env } from './types';

const report = { title: 'Checkout broken', category: 'bug' as const, severity: 'high' as const, summary: 'Payment fails', steps: ['Click pay'] };

describe('issue triage without project work conflicts', () => {
  let db: D1Database;
  let ownerId: string;
  let env: Env;

  beforeEach(async () => {
    db = await createTestD1();
    ownerId = await seedUser(db, `owner-${crypto.randomUUID()}@x.test`, 'password123', 'Owner');
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('p1', ownerId, 'Web app', new Date().toISOString()).run();
    for (const id of ['s1', 's2', 's3']) {
      await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, distill_state, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(id, 'p1', 'token', `Feedback ${id}`, JSON.stringify({ url: 'https://app.example.com/', console: [] }), 'pending', new Date().toISOString())
        .run();
    }
    env = { DB: db, DISTILL_QUEUE: { send: async () => undefined } } as unknown as Env;
  });

  async function withLease<T>(work: (lease: IssueLease) => Promise<T>): Promise<T> {
    const lease = await acquireProjectIssueLease(db, 'p1');
    if (!lease) throw new Error('lease busy');
    try {
      return await work(lease);
    } finally {
      await releaseProjectIssueLease(db, lease);
    }
  }

  function issueFor(submissionId: string): Promise<IssueGroup> {
    return withLease((lease) => createIssueForSubmission(db, { lease, submissionId, fingerprint: `fp-${submissionId}`, reason: 'No confident match to an open issue' }));
  }

  async function current(issueId: string): Promise<IssueGroup> {
    return (await getIssueGroup(db, issueId))!;
  }

  async function submissionStatus(id: string): Promise<string | undefined> {
    return (await db.prepare('SELECT status FROM submissions WHERE id = ?').bind(id).first<{ status: string }>())?.status;
  }

  async function conflict(work: Promise<unknown>): Promise<IssueGroupError> {
    const error = await work.then(() => null, (caught: unknown) => caught);
    expect(error).toBeInstanceOf(IssueGroupError);
    expect((error as IssueGroupError).status).toBe(409);
    return error as IssueGroupError;
  }

  it('resolves while another worker holds the project lease', async () => {
    const issue = await issueFor('s1');
    const worker = await acquireProjectIssueLease(db, 'p1');
    expect(worker).not.toBeNull();
    const result = await changeIssue(env, ownerId, issue.id, issue.revision, { status: 'resolved' });
    expect(result.issue).toMatchObject({ status: 'resolved', revision: issue.revision + 1 });
    expect(await submissionStatus('s1')).toBe('resolved');
  });

  it('resolves while the analysis is processing', async () => {
    const issue = await issueFor('s1');
    await withLease((lease) => markIssueAnalyzing(db, { lease, issueId: issue.id, expectedEvidenceRevision: issue.evidence_revision }));
    expect((await current(issue.id)).distill_state).toBe('processing');
    const result = await changeIssue(env, ownerId, issue.id, issue.revision, { status: 'dismissed' });
    expect(result.issue.status).toBe('dismissed');
  });

  it('resolves with the revision captured before the analysis was stored', async () => {
    const issue = await issueFor('s1');
    await withLease(async (lease) => {
      expect(await markIssueAnalyzing(db, { lease, issueId: issue.id, expectedEvidenceRevision: issue.evidence_revision })).toBe(true);
      expect(await storeIssueAnalysis(db, { lease, issueId: issue.id, expectedEvidenceRevision: issue.evidence_revision, distilled: report })).toBe(true);
    });
    const analysed = await current(issue.id);
    expect(analysed).toMatchObject({ distill_state: 'done', revision: issue.revision });
    const result = await changeIssue(env, ownerId, issue.id, issue.revision, { status: 'resolved' });
    expect(result.issue).toMatchObject({ status: 'resolved', revision: issue.revision + 1, distilled: report });
  });

  it('resolves with the revision captured before the analysis failed', async () => {
    const issue = await issueFor('s1');
    await withLease(async (lease) => {
      await markIssueAnalyzing(db, { lease, issueId: issue.id, expectedEvidenceRevision: issue.evidence_revision });
      expect(await failIssueAnalysis(db, { lease, issueId: issue.id, expectedEvidenceRevision: issue.evidence_revision, error: 'ai_daily_cap', state: 'skipped' })).toBe(true);
    });
    expect((await current(issue.id)).revision).toBe(issue.revision);
    expect((await changeIssue(env, ownerId, issue.id, issue.revision, { status: 'resolved' })).issue.status).toBe('resolved');
  });

  it('bumps the revision on attach only when the evidence changed', async () => {
    const issue = await issueFor('s1');
    const unchanged = await withLease((lease) => attachSubmissionToIssue(db, { lease, submissionId: 's2', issueId: issue.id, fingerprint: 'fp-s2', reason: 'Same feedback, page and error evidence', evidenceChanged: false }));
    expect(unchanged).toMatchObject({ revision: issue.revision, evidence_revision: issue.evidence_revision, report_count: 2 });
    const changed = await withLease((lease) => attachSubmissionToIssue(db, { lease, submissionId: 's3', issueId: issue.id, fingerprint: 'fp-s3', reason: 'New reproduction steps', evidenceChanged: true }));
    expect(changed).toMatchObject({ revision: issue.revision + 1, evidence_revision: issue.evidence_revision + 1, report_count: 3 });
  });

  it('copies the issue status to every report in one fenced change', async () => {
    const issue = await issueFor('s1');
    await withLease((lease) => attachSubmissionToIssue(db, { lease, submissionId: 's2', issueId: issue.id, fingerprint: 'fp-s2', reason: 'Same feedback, page and error evidence', evidenceChanged: false }));
    await changeIssue(env, ownerId, issue.id, issue.revision, { status: 'raised', ref: 'https://github.com/acme/app/issues/7' });
    expect(await submissionStatus('s1')).toBe('raised');
    expect(await submissionStatus('s2')).toBe('raised');
    expect(await submissionStatus('s3')).toBe('new');
  });

  it('refuses a status change with a stale revision without touching the reports', async () => {
    const issue = await issueFor('s1');
    await changeIssue(env, ownerId, issue.id, issue.revision, { status: 'resolved' });
    await conflict(changeIssue(env, ownerId, issue.id, issue.revision, { status: 'dismissed' }));
    expect((await current(issue.id)).status).toBe('resolved');
    expect(await submissionStatus('s1')).toBe('resolved');
  });

  it('refuses a status change on a merged issue', async () => {
    const source = await issueFor('s1');
    const target = await issueFor('s2');
    await mergeIssueGroups(db, { ownerId, sourceIssueId: source.id, targetIssueId: target.id, expectedSourceRevision: source.revision, expectedTargetRevision: target.revision });
    const merged = await db.prepare('SELECT revision FROM issue_groups WHERE id = ?').bind(source.id).first<{ revision: number }>();
    await conflict(changeIssue(env, ownerId, source.id, merged!.revision, { status: 'resolved' }));
    expect((await current(target.id)).status).toBe('new');
  });

  it('keeps a merge with the revision from before a status change from applying', async () => {
    const source = await issueFor('s1');
    const target = await issueFor('s2');
    await changeIssue(env, ownerId, source.id, source.revision, { status: 'resolved' });
    await conflict(mergeIssueGroups(db, { ownerId, sourceIssueId: source.id, targetIssueId: target.id, expectedSourceRevision: source.revision, expectedTargetRevision: target.revision }));
    expect((await current(source.id)).merged_into_id).toBeNull();
  });

  it('keeps the project lease for an analysis refresh', async () => {
    const issue = await issueFor('s1');
    await withLease(async (lease) => {
      await markIssueAnalyzing(db, { lease, issueId: issue.id, expectedEvidenceRevision: issue.evidence_revision });
      await storeIssueAnalysis(db, { lease, issueId: issue.id, expectedEvidenceRevision: issue.evidence_revision, distilled: report });
    });
    const worker = await acquireProjectIssueLease(db, 'p1');
    expect(worker).not.toBeNull();
    const error = await conflict(changeIssue(env, ownerId, issue.id, issue.revision, { refresh: true }));
    expect(error.message).toBe('This app is being analyzed or changed. Retry shortly.');
    await releaseProjectIssueLease(db, worker!);
    const result = await changeIssue(env, ownerId, issue.id, issue.revision, { refresh: true });
    expect(result).toMatchObject({ queued: true, issue: { distillState: 'pending', revision: issue.revision + 1 } });
  });
});
