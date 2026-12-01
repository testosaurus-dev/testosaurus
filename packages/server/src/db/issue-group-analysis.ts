import type { D1Database } from '@cloudflare/workers-types';
import type { DistilledReport } from '@testosaurus/shared';
import type { IssueLease } from '../issue-group-types';
import { runIssueMutation } from './issue-group-internals';
import { getIssueGroup } from './issue-group-queries';

const DEAD_LETTER_ERROR = 'Analysis could not finish. Use Re-analyze.';

export type DeadLetterOutcome = 'issue_failed' | 'report_failed' | 'untouched' | 'missing';

export interface DeadLetterResult {
  outcome: DeadLetterOutcome;
  issueId: string | null;
}

export interface IssueAnalysisTarget {
  lease: IssueLease;
  issueId: string;
  expectedEvidenceRevision: number;
}

export interface IssueAnalysisResult extends IssueAnalysisTarget {
  distilled?: DistilledReport | null;
}

export interface IssueAnalysisFailure extends IssueAnalysisTarget {
  error: string;
  state?: 'failed' | 'skipped' | 'pending';
}

export interface UnleasedAnalysisFailure {
  issueId: string;
  expectedEvidenceRevision: number;
  error: string;
  states: ReadonlyArray<'pending' | 'processing'>;
}

const analysisCondition = 'EXISTS (SELECT 1 FROM issue_groups WHERE id = ? AND project_id = ? AND merged_into_id IS NULL AND evidence_revision = ? AND analyzed_evidence_revision < evidence_revision)';

export async function markIssueAnalyzing(db: D1Database, input: IssueAnalysisTarget): Promise<boolean> {
  return runIssueMutation(
    db,
    input.lease,
    analysisCondition,
    [input.issueId, input.lease.projectId, input.expectedEvidenceRevision],
    (fence) => [
      db.prepare(`UPDATE issue_groups SET distill_state = 'processing', distill_error = NULL WHERE id = ? AND ${fence.sql}`).bind(input.issueId, ...fence.values),
      db.prepare(`UPDATE submissions SET distill_state = 'processing', distill_error = NULL WHERE issue_id = ? AND ${fence.sql}`).bind(input.issueId, ...fence.values)
    ]
  );
}

export async function storeIssueAnalysis(db: D1Database, input: IssueAnalysisResult): Promise<boolean> {
  const distilled = JSON.stringify(input.distilled ?? null);
  return runIssueMutation(
    db,
    input.lease,
    analysisCondition,
    [input.issueId, input.lease.projectId, input.expectedEvidenceRevision],
    (fence) => [
      db.prepare(`UPDATE issue_groups SET distilled = ?, distill_state = 'done', distill_error = NULL,
        analyzed_evidence_revision = ? WHERE id = ? AND ${fence.sql}`).bind(distilled, input.expectedEvidenceRevision, input.issueId, ...fence.values),
      db.prepare(`UPDATE submissions SET distilled = ?, distill_state = 'done', distill_error = NULL WHERE issue_id = ? AND ${fence.sql}`).bind(distilled, input.issueId, ...fence.values)
    ]
  );
}

export async function failIssueAnalysis(db: D1Database, input: IssueAnalysisFailure): Promise<boolean> {
  return runIssueMutation(
    db,
    input.lease,
    analysisCondition,
    [input.issueId, input.lease.projectId, input.expectedEvidenceRevision],
    (fence) => [
      db.prepare(`UPDATE issue_groups SET distill_state = ?, distill_error = ? WHERE id = ? AND ${fence.sql}`).bind(input.state ?? 'failed', input.error.slice(0, 2000), input.issueId, ...fence.values),
      db.prepare(`UPDATE submissions SET distill_state = ?, distill_error = ? WHERE issue_id = ? AND ${fence.sql}`).bind(input.state ?? 'failed', input.error.slice(0, 2000), input.issueId, ...fence.values)
    ]
  );
}

export async function failAnalysisWithoutLease(db: D1Database, input: UnleasedAnalysisFailure): Promise<boolean> {
  const error = input.error.slice(0, 2000);
  const [failed] = await db.batch([
    db.prepare(`UPDATE issue_groups SET distill_state = 'failed', distill_error = ?
      WHERE id = ? AND merged_into_id IS NULL AND evidence_revision = ? AND analyzed_evidence_revision < evidence_revision
        AND distill_state IN (SELECT value FROM json_each(?))`).bind(error, input.issueId, input.expectedEvidenceRevision, JSON.stringify(input.states)),
    db.prepare(`UPDATE submissions SET distill_state = 'failed', distill_error = ?
      WHERE issue_id = ? AND EXISTS (SELECT 1 FROM issue_groups WHERE id = ? AND evidence_revision = ? AND distill_state = 'failed' AND distill_error = ?)`)
      .bind(error, input.issueId, input.issueId, input.expectedEvidenceRevision, error)
  ]);
  return (failed.meta.changes ?? 0) > 0;
}

export async function failDeadLetteredAnalysis(db: D1Database, submissionId: string, states: UnleasedAnalysisFailure['states'] = ['pending', 'processing']): Promise<DeadLetterResult> {
  const occurrence = await db.prepare('SELECT issue_id FROM submissions WHERE id = ?').bind(submissionId).first<{ issue_id: string | null }>();
  if (!occurrence) return { outcome: 'missing', issueId: null };
  if (!occurrence.issue_id) {
    const failed = await db.prepare("UPDATE submissions SET distill_state = 'failed', distill_error = ? WHERE id = ? AND issue_id IS NULL AND distill_state IN (SELECT value FROM json_each(?))")
      .bind(DEAD_LETTER_ERROR, submissionId, JSON.stringify(states))
      .run();
    return { outcome: failed.meta.changes ? 'report_failed' : 'untouched', issueId: null };
  }
  const issue = await getIssueGroup(db, occurrence.issue_id);
  if (!issue) return { outcome: 'untouched', issueId: occurrence.issue_id };
  const failed = await failAnalysisWithoutLease(db, { issueId: issue.id, expectedEvidenceRevision: issue.evidence_revision, error: DEAD_LETTER_ERROR, states });
  return { outcome: failed ? 'issue_failed' : 'untouched', issueId: issue.id };
}
