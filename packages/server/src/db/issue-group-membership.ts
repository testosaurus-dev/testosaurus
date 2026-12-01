import type { D1Database } from '@cloudflare/workers-types';
import type { IssueGroup, IssueLease } from '../issue-group-types';
import { IssueGroupError, openIssueSql, runIssueMutation } from './issue-group-internals';
import { getIssueForSubmission, getIssueGroup } from './issue-group-queries';

export interface IssueGrouping {
  lease: IssueLease;
  submissionId: string;
  fingerprint: string;
  reason: string;
}

export interface NewIssueGrouping extends IssueGrouping {
  possibleIssueId?: string | null;
}

export interface IssueAttachment extends IssueGrouping {
  issueId: string;
  evidenceChanged: boolean;
}

function validateGrouping(input: IssueGrouping): void {
  if (!input.fingerprint || input.fingerprint.length > 256 || !input.reason || input.reason.length > 500) {
    throw new IssueGroupError('A bounded fingerprint and grouping reason are required.', 400);
  }
}

export async function createIssueForSubmission(db: D1Database, input: NewIssueGrouping): Promise<IssueGroup> {
  validateGrouping(input);
  const id = crypto.randomUUID();
  const { lease } = input;
  const applied = await runIssueMutation(
    db,
    lease,
    `EXISTS (SELECT 1 FROM submissions WHERE id = ? AND project = ? AND issue_id IS NULL)
      AND (? IS NULL OR EXISTS (SELECT 1 FROM issue_groups WHERE id = ? AND project_id = ? AND merged_into_id IS NULL))`,
    [input.submissionId, lease.projectId, input.possibleIssueId ?? null, input.possibleIssueId ?? null, lease.projectId],
    (fence) => [
      db.prepare(`INSERT INTO issue_groups (id, project_id, representative_submission_id, status, created_at, last_seen_at)
        SELECT ?, project, id, status, created_at, created_at FROM submissions WHERE id = ? AND ${fence.sql}`).bind(id, input.submissionId, ...fence.values),
      db.prepare(`UPDATE submissions SET issue_id = ?, grouping_fingerprint = ?, grouping_reason = ?, possible_issue_id = ?
        WHERE id = ? AND ${fence.sql}`).bind(id, input.fingerprint, input.reason, input.possibleIssueId ?? null, input.submissionId, ...fence.values),
      db.prepare(`INSERT INTO issue_fingerprints (project_id, fingerprint, issue_id, created_at)
        SELECT ?, ?, ?, ? WHERE ${fence.sql}`).bind(lease.projectId, input.fingerprint, id, new Date().toISOString(), ...fence.values)
    ]
  );
  const issue = await getIssueForSubmission(db, input.submissionId);
  if (issue && issue.project_id === lease.projectId && (applied || (await validReplayLease(db, lease)))) return issue;
  throw new IssueGroupError('The report changed or the app’s lease expired. Retry grouping.');
}

async function validReplayLease(db: D1Database, lease: IssueLease): Promise<boolean> {
  return !!(await db.prepare("SELECT 1 FROM issue_group_leases WHERE project_id = ? AND token = ? AND expires_at > unixepoch('now') * 1000").bind(lease.projectId, lease.token).first());
}

export async function attachSubmissionToIssue(db: D1Database, input: IssueAttachment): Promise<IssueGroup> {
  validateGrouping(input);
  const { lease } = input;
  const changed = input.evidenceChanged ? 1 : 0;
  const applied = await runIssueMutation(
    db,
    lease,
    `EXISTS (SELECT 1 FROM submissions WHERE id = ? AND project = ? AND issue_id IS NULL AND grouping_locked = 0 AND status NOT IN ('resolved','dismissed','closed'))
      AND EXISTS (SELECT 1 FROM issue_groups WHERE id = ? AND project_id = ? AND ${openIssueSql})`,
    [input.submissionId, lease.projectId, input.issueId, lease.projectId],
    (fence) => [
      db.prepare(`UPDATE issue_groups SET revision = revision + ?, evidence_revision = evidence_revision + ?,
        distill_state = CASE WHEN ? = 1 THEN 'pending' ELSE distill_state END,
        distill_error = CASE WHEN ? = 1 THEN NULL ELSE distill_error END,
        last_seen_at = MAX(last_seen_at, (SELECT created_at FROM submissions WHERE id = ?))
        WHERE id = ? AND ${fence.sql}`).bind(changed, changed, changed, changed, input.submissionId, input.issueId, ...fence.values),
      db.prepare(`UPDATE submissions SET issue_id = ?, grouping_fingerprint = ?, grouping_reason = ?, possible_issue_id = NULL,
        status = (SELECT status FROM issue_groups WHERE id = ?),
        distilled = (SELECT distilled FROM issue_groups WHERE id = ?),
        distill_state = (SELECT distill_state FROM issue_groups WHERE id = ?),
        distill_error = (SELECT distill_error FROM issue_groups WHERE id = ?),
        raised_ref = COALESCE(raised_ref, (SELECT representative.raised_ref FROM submissions representative JOIN issue_groups g ON g.representative_submission_id = representative.id WHERE g.id = ?))
        WHERE id = ? AND ${fence.sql}`).bind(input.issueId, input.fingerprint, input.reason, input.issueId, input.issueId, input.issueId, input.issueId, input.issueId, input.submissionId, ...fence.values),
      db.prepare(`UPDATE submissions SET distill_state = 'pending', distill_error = NULL
        WHERE issue_id = ? AND ? = 1 AND ${fence.sql}`).bind(input.issueId, changed, ...fence.values),
      db.prepare(`INSERT OR IGNORE INTO issue_fingerprints (project_id, fingerprint, issue_id, created_at)
        SELECT ?, ?, ?, ? WHERE ${fence.sql}`).bind(lease.projectId, input.fingerprint, input.issueId, new Date().toISOString(), ...fence.values)
    ]
  );
  const issue = await getIssueForSubmission(db, input.submissionId);
  if (issue?.id === input.issueId && issue.project_id === lease.projectId && (applied || (await validReplayLease(db, lease)))) return issue;
  throw new IssueGroupError('The report or issue changed, or the app’s lease expired. Retry grouping.');
}

export async function requireIssueGroup(db: D1Database, issueId: string): Promise<IssueGroup> {
  const issue = await getIssueGroup(db, issueId);
  if (!issue) throw new IssueGroupError('Issue not found.', 404);
  return issue;
}
