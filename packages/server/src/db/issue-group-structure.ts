import type { D1Database } from '@cloudflare/workers-types';
import type { IssueGroup, IssueSqlCondition } from '../issue-group-types';
import { acquireProjectIssueLease, releaseProjectIssueLease } from './issue-group-leases';
import { IssueGroupError, requireIssueMutation, runIssueMutation } from './issue-group-internals';
import { getIssueGroup } from './issue-group-queries';
import { requireIssueGroup } from './issue-group-membership';
import { invalidateIssueCalls, invalidateIssueMatchReasons } from './issue-group-calls';

export interface IssueMergeRequest {
  ownerId: string;
  sourceIssueId: string;
  targetIssueId: string;
  expectedSourceRevision: number;
  expectedTargetRevision: number;
}

export interface IssueSplitRequest {
  ownerId: string;
  issueId: string;
  expectedRevision: number;
  submissionIds: string[];
}

export interface IssueSplitResult {
  source: IssueGroup;
  created: IssueGroup;
}

function idleIssuesCondition(ids: string[]): IssueSqlCondition {
  const marks = ids.map(() => '?').join(',');
  const family = `SELECT id FROM issue_groups WHERE id IN (${marks}) OR merged_into_id IN (${marks})`;
  return {
    sql: `NOT EXISTS (SELECT 1 FROM issue_groups WHERE id IN (${marks}) AND distill_state = 'processing')
      AND NOT EXISTS (SELECT 1 FROM coding_runs WHERE refunded = 0 AND
        (issue_id IN (${family}) OR submission_id IN (SELECT id FROM submissions WHERE issue_id IN (${marks}))))
      AND NOT EXISTS (SELECT 1 FROM issue_links WHERE issue_id IN (${family}) AND state IN ('creating','uncertain'))`,
    values: [...ids, ...ids, ...ids, ...ids, ...ids, ...ids]
  };
}

async function ownedCanonicalIssue(db: D1Database, id: string, ownerId: string): Promise<IssueGroup> {
  const issue = await getIssueGroup(db, id, ownerId);
  if (!issue) throw new IssueGroupError('Issue not found.', 404);
  if (issue.id !== id) throw new IssueGroupError('This issue was merged. Refresh before changing its membership.');
  return issue;
}

export async function mergeIssueGroups(db: D1Database, input: IssueMergeRequest): Promise<IssueGroup> {
  if (input.sourceIssueId === input.targetIssueId) throw new IssueGroupError('Choose two different issues.', 400);
  const source = await ownedCanonicalIssue(db, input.sourceIssueId, input.ownerId);
  const target = await ownedCanonicalIssue(db, input.targetIssueId, input.ownerId);
  if (source.project_id !== target.project_id) throw new IssueGroupError('Issues must belong to the same app.', 400);
  const lease = await acquireProjectIssueLease(db, source.project_id);
  if (!lease) throw new IssueGroupError('This app is being analyzed or changed. Retry shortly.');
  try {
    const idle = idleIssuesCondition([source.id, target.id]);
    const condition = `EXISTS (SELECT 1 FROM issue_groups g JOIN projects p ON p.id = g.project_id
        WHERE g.id = ? AND g.revision = ? AND g.merged_into_id IS NULL AND p.owner_id = ?)
      AND EXISTS (SELECT 1 FROM issue_groups WHERE id = ? AND revision = ? AND merged_into_id IS NULL AND project_id = ?)
      AND ${idle.sql}`;
    requireIssueMutation(await runIssueMutation(
      db,
      lease,
      condition,
      [source.id, input.expectedSourceRevision, input.ownerId, target.id, input.expectedTargetRevision, source.project_id, ...idle.values],
      (fence) => [
        invalidateIssueMatchReasons(db, source.project_id, [source.id, target.id], fence),
        invalidateIssueCalls(db, source.project_id, [source.id, target.id], [], fence),
        db.prepare(`UPDATE submissions SET issue_id = ?, grouping_locked = 1, grouping_reason = 'Manually merged', possible_issue_id = NULL,
          status = (SELECT status FROM issue_groups WHERE id = ?)
          WHERE issue_id IN (?, ?) AND ${fence.sql}`).bind(target.id, target.id, source.id, target.id, ...fence.values),
        db.prepare(`INSERT OR IGNORE INTO issue_fingerprints (project_id, fingerprint, issue_id, created_at)
          SELECT project_id, fingerprint, ?, created_at FROM issue_fingerprints WHERE issue_id = ? AND ${fence.sql}`).bind(target.id, source.id, ...fence.values),
        db.prepare(`DELETE FROM issue_fingerprints WHERE issue_id = ? AND ${fence.sql}`).bind(source.id, ...fence.values),
        db.prepare(`UPDATE issue_groups SET merged_into_id = ?, representative_submission_id = NULL, revision = revision + 1
          WHERE (id = ? OR merged_into_id = ?) AND ${fence.sql}`).bind(target.id, source.id, source.id, ...fence.values),
        db.prepare(`UPDATE issue_groups SET revision = revision + 1, evidence_revision = evidence_revision + 1,
          distill_state = 'pending', distill_error = NULL,
          last_seen_at = (SELECT MAX(created_at) FROM submissions WHERE issue_id = ?)
          WHERE id = ? AND ${fence.sql}`).bind(target.id, target.id, ...fence.values),
        db.prepare(`UPDATE submissions SET distill_state = 'pending', distill_error = NULL WHERE issue_id = ? AND ${fence.sql}`).bind(target.id, ...fence.values)
      ]
    ));
    return await requireIssueGroup(db, target.id);
  } finally {
    await releaseProjectIssueLease(db, lease);
  }
}

export async function splitIssueGroup(db: D1Database, input: IssueSplitRequest): Promise<IssueSplitResult> {
  const selected = [...new Set(input.submissionIds)];
  if (!selected.length || selected.length !== input.submissionIds.length || selected.length > 100) {
    throw new IssueGroupError('Select between 1 and 100 distinct reports to split.', 400);
  }
  const source = await ownedCanonicalIssue(db, input.issueId, input.ownerId);
  const lease = await acquireProjectIssueLease(db, source.project_id);
  if (!lease) throw new IssueGroupError('This app is being analyzed or changed. Retry shortly.');
  try {
    const id = crypto.randomUUID();
    const selectedJson = JSON.stringify(selected);
    const membership = 'SELECT value FROM json_each(?)';
    const idle = idleIssuesCondition([source.id]);
    const condition = `EXISTS (SELECT 1 FROM issue_groups g JOIN projects p ON p.id = g.project_id
        WHERE g.id = ? AND g.revision = ? AND g.merged_into_id IS NULL AND p.owner_id = ?)
      AND (SELECT COUNT(*) FROM submissions WHERE issue_id = ? AND id IN (${membership})) = ?
      AND (SELECT COUNT(*) FROM submissions WHERE issue_id = ?) > ? AND ${idle.sql}`;
    requireIssueMutation(await runIssueMutation(
      db,
      lease,
      condition,
      [source.id, input.expectedRevision, input.ownerId, source.id, selectedJson, selected.length, source.id, selected.length, ...idle.values],
      (fence) => [
        invalidateIssueMatchReasons(db, source.project_id, [source.id], fence),
        invalidateIssueCalls(db, source.project_id, [source.id], selected, fence),
        db.prepare(`INSERT INTO issue_groups (id, project_id, representative_submission_id, created_at, last_seen_at)
          SELECT ?, ?, ?, MIN(created_at), MAX(created_at) FROM submissions
          WHERE issue_id = ? AND id IN (${membership}) AND ${fence.sql} HAVING COUNT(*) > 0`).bind(id, source.project_id, selected[0], source.id, selectedJson, ...fence.values),
        db.prepare(`DELETE FROM issue_fingerprints WHERE project_id = ? AND fingerprint IN
          (SELECT grouping_fingerprint FROM submissions WHERE issue_id = ? AND id IN (${membership})) AND ${fence.sql}`).bind(source.project_id, source.id, selectedJson, ...fence.values),
        db.prepare(`UPDATE submissions SET issue_id = ?, grouping_locked = 1, grouping_reason = 'Manually split',
          possible_issue_id = NULL, status = 'new', distilled = NULL, distill_state = 'pending', distill_error = NULL
          WHERE issue_id = ? AND id IN (${membership}) AND ${fence.sql}`).bind(id, source.id, selectedJson, ...fence.values),
        db.prepare(`UPDATE issue_groups SET representative_submission_id =
          (SELECT id FROM submissions WHERE issue_id = ? ORDER BY created_at, id LIMIT 1),
          revision = revision + 1, evidence_revision = evidence_revision + 1, distilled = NULL, distill_state = 'pending', distill_error = NULL,
          last_seen_at = (SELECT MAX(created_at) FROM submissions WHERE issue_id = ?)
          WHERE id = ? AND ${fence.sql}`).bind(source.id, source.id, source.id, ...fence.values),
        db.prepare(`UPDATE submissions SET grouping_locked = 1, distilled = NULL, distill_state = 'pending', distill_error = NULL
          WHERE issue_id = ? AND ${fence.sql}`).bind(source.id, ...fence.values)
      ]
    ));
    return { source: await requireIssueGroup(db, source.id), created: await requireIssueGroup(db, id) };
  } finally {
    await releaseProjectIssueLease(db, lease);
  }
}
