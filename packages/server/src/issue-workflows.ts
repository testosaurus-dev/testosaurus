import { contextSnapshotSchema, revealInvisibleCharacters } from '@testosaurus/shared';
import type { ConsoleEntry, ContextSnapshot, DistilledReport } from '@testosaurus/shared';
import { CodingError } from './coding-common';
import type { CodingRunRow } from './coding-common';
import {
  IssueGroupError,
  acquireProjectIssueLease,
  assertProjectIssueLease,
  attachSubmissionToIssue,
  createIssueForSubmission,
  findIssueByFingerprint,
  getIssueForSubmission,
  getIssueGroup,
  isReportClosed,
  releaseProjectIssueLease,
  storeIssueAnalysis
} from './db/issue-groups';
import type { IssueGroup, IssueLease } from './db/issue-groups';
import { buildIssueFingerprint } from './issue-grouping';
import type { Env } from './types';

export interface IssueEvidenceContext {
  url: string | undefined;
  title: string | undefined;
  userAgent: string | undefined;
  viewport: ContextSnapshot['viewport'] | undefined;
  language: string | undefined;
  console: ConsoleEntry[];
  screenshotRef: string | undefined;
  replayRef: string | undefined;
}

export interface IssueEvidenceOccurrence {
  submissionId: string;
  raw: string;
  context: IssueEvidenceContext;
  createdAt: string;
}

export interface CodingIssueEvidence {
  raw: string;
  distilled: DistilledReport;
  context: IssueEvidenceContext;
  issueId: string;
  reportCount: number;
  submissionId: string;
  occurrences: IssueEvidenceOccurrence[];
}

interface WorkflowSubmission {
  project: string;
  raw: string;
  context: string;
  distilled: string | null;
  grouping_locked: number;
}

interface EvidenceRow {
  id: string;
  raw: string;
  context: string;
  created_at: string;
}

export const issueFamilySql = 'SELECT id FROM issue_groups WHERE project_id = ? AND (id = ? OR merged_into_id = ?)';

export class IssueWorkflowBusyError extends CodingError {
  constructor() {
    super('This app is being analyzed or changed. Retry shortly.', 409);
    this.name = 'IssueWorkflowBusyError';
  }
}

export async function withSubmissionIssue<T>(
  env: Env,
  ownerId: string,
  submissionId: string,
  action: (issue: IssueGroup, lease: IssueLease) => Promise<T>
): Promise<T> {
  const submission = await env.DB.prepare('SELECT s.project,s.raw,s.context,s.distilled,s.grouping_locked FROM submissions s JOIN projects p ON p.id = s.project WHERE s.id = ? AND p.owner_id = ?').bind(submissionId, ownerId).first<WorkflowSubmission>();
  if (!submission) throw new CodingError('Report not found', 404);
  const lease = await acquireProjectIssueLease(env.DB, submission.project, 30_000);
  if (!lease) throw new IssueWorkflowBusyError();
  try {
    let issue = await getIssueForSubmission(env.DB, submissionId, ownerId);
    if (!issue) {
      let context: ContextSnapshot;
      try {
        context = contextSnapshotSchema.parse(JSON.parse(submission.context));
      } catch {
        throw new CodingError('Invalid report context');
      }
      const fingerprint = await buildIssueFingerprint(submission.raw, context);
      const candidate = submission.grouping_locked || (await isReportClosed(env.DB, submissionId)) ? null : await findIssueByFingerprint(env.DB, submission.project, fingerprint);
      if (candidate) issue = await attachSubmissionToIssue(env.DB, { lease, submissionId, issueId: candidate.id, fingerprint, reason: 'Identical feedback and page/error context', evidenceChanged: false });
      else {
        issue = await createIssueForSubmission(env.DB, { lease, submissionId, fingerprint, reason: 'Created for this report workflow' });
        if (submission.distilled) {
          await storeIssueAnalysis(env.DB, { lease, issueId: issue.id, expectedEvidenceRevision: issue.evidence_revision, distilled: JSON.parse(submission.distilled) });
          issue = (await getIssueGroup(env.DB, issue.id, ownerId))!;
        }
      }
    }
    return await action(issue, lease);
  } catch (error) {
    if ((error instanceof CodingError || error instanceof IssueGroupError) && !(await assertProjectIssueLease(env.DB, lease))) throw new IssueWorkflowBusyError();
    if (error instanceof IssueGroupError) throw new CodingError(error.message, error.status === 400 ? 400 : error.status === 404 ? 404 : 409);
    throw error;
  } finally {
    await releaseProjectIssueLease(env.DB, lease);
  }
}

export async function findIssueCodingRun(env: Env, ownerId: string, submissionId: string, roleSlug: string): Promise<CodingRunRow | null> {
  const owned = await env.DB.prepare('SELECT s.project FROM submissions s JOIN projects p ON p.id = s.project WHERE s.id = ? AND p.owner_id = ?').bind(submissionId, ownerId).first<{ project: string }>();
  if (!owned) return null;
  const issue = await getIssueForSubmission(env.DB, submissionId, ownerId);
  return env.DB.prepare(`SELECT * FROM coding_runs WHERE owner_id = ? AND project_id = ? AND role_slug = ? AND (issue_id IN (${issueFamilySql}) OR submission_id IN (SELECT id FROM submissions WHERE issue_id = ?) OR submission_id = ?) ORDER BY created_at,id LIMIT 1`).bind(ownerId, owned.project, roleSlug, owned.project, issue?.id ?? null, issue?.id ?? null, issue?.id ?? null, submissionId).first<CodingRunRow>();
}

export async function listSubmissionCodingRuns(env: Env, ownerId: string, submissionId: string, limit = 20): Promise<CodingRunRow[]> {
  const owned = await env.DB.prepare('SELECT s.project FROM submissions s JOIN projects p ON p.id = s.project WHERE s.id = ? AND p.owner_id = ?').bind(submissionId, ownerId).first<{ project: string }>();
  if (!owned) throw new CodingError('Report not found', 404);
  const issue = await getIssueForSubmission(env.DB, submissionId, ownerId);
  const rows = await env.DB.prepare(`SELECT * FROM coding_runs WHERE owner_id = ? AND project_id = ? AND (issue_id IN (${issueFamilySql}) OR submission_id IN (SELECT id FROM submissions WHERE issue_id = ?) OR submission_id = ?) ORDER BY created_at DESC,id DESC LIMIT ?`).bind(ownerId, owned.project, owned.project, issue?.id ?? null, issue?.id ?? null, issue?.id ?? null, submissionId, Math.max(1, Math.min(100, limit))).all<CodingRunRow>();
  return rows.results;
}

function storedContext(serialized: string): ContextSnapshot {
  try {
    return contextSnapshotSchema.parse(JSON.parse(serialized));
  } catch {
    throw new CodingError('Invalid report context');
  }
}

function evidenceContext(serialized: string): IssueEvidenceContext {
  const context = storedContext(serialized);
  return {
    url: context.url,
    title: context.title,
    userAgent: context.userAgent,
    viewport: context.viewport,
    language: context.language,
    console: context.console.slice(-10).map((entry) => ({ level: entry.level, text: entry.text.slice(0, 1000), time: entry.time })),
    screenshotRef: context.screenshotRef,
    replayRef: context.replayRef
  };
}

export async function codingIssueEvidence(env: Env, run: CodingRunRow): Promise<CodingIssueEvidence> {
  const issue = run.issue_id ? await getIssueGroup(env.DB, run.issue_id, run.owner_id) : null;
  if (!issue || issue.project_id !== run.project_id || !issue.distilled) throw new CodingError('Shared issue analysis no longer exists', 409);
  const submission = await env.DB.prepare('SELECT raw,context,created_at FROM submissions WHERE id = ? AND project = ?').bind(run.submission_id, run.project_id).first<Omit<EvidenceRow, 'id'>>();
  if (!submission) throw new CodingError('Report no longer exists', 404);
  const occurrences = await env.DB.prepare('SELECT id,raw,context,created_at FROM submissions WHERE issue_id = ? AND id != ? ORDER BY created_at DESC,id DESC LIMIT 4').bind(issue.id, run.submission_id).all<EvidenceRow>();
  return {
    raw: revealInvisibleCharacters(submission.raw).slice(0, 2000),
    distilled: JSON.parse(issue.distilled),
    context: evidenceContext(submission.context),
    issueId: issue.id,
    reportCount: issue.report_count,
    submissionId: run.submission_id,
    occurrences: occurrences.results.map((row) => ({ submissionId: row.id, raw: revealInvisibleCharacters(row.raw).slice(0, 2000), context: evidenceContext(row.context), createdAt: row.created_at }))
  };
}
