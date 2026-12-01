import type { D1Database, R2Bucket } from '@cloudflare/workers-types';
import type { ContextSnapshot } from '@testosaurus/shared';
import type { IssueLease } from '../issue-group-types';
import { acquireProjectIssueLease, releaseProjectIssueLease } from './issue-group-leases';
import { IssueGroupError, findIssueBlocker, requireIssueMutation, runIssueMutation } from './issue-group-internals';
import { invalidateIssueCalls, invalidateIssueMatchReasons } from './issue-group-calls';
import { logError } from '../log';

export interface IssueEvidenceDeletion {
  projectId: string;
  ownerId?: string;
  submissionIds?: string[];
  uploadRefs?: string[];
  allUploads?: boolean;
  orphanOnly?: boolean;
  lease?: IssueLease;
}

export interface DeletedIssueEvidence {
  deletedSubmissions: number;
  refs: string[];
}

export interface IssueObjectDeleteResult {
  deleted: number;
  pending: number;
}

interface PendingObjectDeletion {
  ref: string;
  created_at: string;
}

export async function deleteIssueEvidence(db: D1Database, input: IssueEvidenceDeletion): Promise<DeletedIssueEvidence> {
  const lease = input.lease ?? (await acquireProjectIssueLease(db, input.projectId));
  if (!lease || lease.projectId !== input.projectId) throw new IssueGroupError('This app is being analyzed or changed. Retry shortly.');
  try {
    const project = await db.prepare('SELECT owner_id FROM projects WHERE id = ?').bind(input.projectId).first<{ owner_id: string }>();
    if (!project || (input.ownerId && input.ownerId !== project.owner_id)) throw new IssueGroupError('App not found.', 404);
    const filter = input.submissionIds ? ' AND id IN (SELECT value FROM json_each(?))' : '';
    const args = input.submissionIds ? [JSON.stringify(input.submissionIds)] : [];
    const rows = await db.prepare(`SELECT id,issue_id,context FROM submissions WHERE project = ?${filter}`).bind(input.projectId, ...args).all<{ id: string; issue_id: string | null; context: string }>();
    const ids = rows.results.map((row) => row.id);
    const selectedIds = JSON.stringify(ids);
    const uploads = await db.prepare(`SELECT ref,submission_id FROM uploads WHERE project = ? AND
      (? = 1 OR submission_id IN (SELECT value FROM json_each(?)) OR ref IN (SELECT value FROM json_each(?)))
      AND (? = 0 OR submission_id IS NULL OR NOT EXISTS (SELECT 1 FROM submissions WHERE id = uploads.submission_id))`).bind(input.projectId, input.allUploads ? 1 : 0, selectedIds, JSON.stringify(input.uploadRefs ?? []), input.orphanOnly ? 1 : 0).all<{ ref: string; submission_id: string | null }>();
    const refs = new Set(uploads.results.map((row) => row.ref));
    for (const row of rows.results) {
      try {
        const context = JSON.parse(row.context) as Pick<ContextSnapshot, 'screenshotRef' | 'replayRef'>;
        for (const ref of [context.screenshotRef, context.replayRef]) if (typeof ref === 'string') refs.add(ref);
      } catch {
      }
    }
    const refsJson = JSON.stringify([...refs]);
    const directIds = [...new Set([...ids, ...uploads.results.flatMap((row) => (row.submission_id ? [row.submission_id] : []))])];
    const affected = await db.prepare(`SELECT id,issue_id FROM submissions WHERE project = ? AND
      (id IN (SELECT value FROM json_each(?)) OR json_extract(context,'$.screenshotRef') IN (SELECT value FROM json_each(?))
        OR json_extract(context,'$.replayRef') IN (SELECT value FROM json_each(?)))`).bind(input.projectId, JSON.stringify(directIds), refsJson, refsJson).all<{ id: string; issue_id: string | null }>();
    const affectedIds = [...new Set([...directIds, ...affected.results.map((row) => row.id)])];
    const canonicalIds = JSON.stringify([...new Set(affected.results.flatMap((row) => (row.issue_id ? [row.issue_id] : [])))]);
    const familyRows = await db.prepare('SELECT id FROM issue_groups WHERE project_id = ? AND (id IN (SELECT value FROM json_each(?)) OR merged_into_id IN (SELECT value FROM json_each(?)))').bind(input.projectId, canonicalIds, canonicalIds).all<{ id: string }>();
    const groups = familyRows.results.map((row) => row.id);
    const groupsJson = JSON.stringify(groups);
    const family = 'SELECT id FROM issue_groups WHERE project_id = ? AND (id IN (SELECT value FROM json_each(?)) OR merged_into_id IN (SELECT value FROM json_each(?)))';
    const condition = `EXISTS (SELECT 1 FROM projects WHERE id = ? AND owner_id = ?)
      AND NOT EXISTS (SELECT 1 FROM coding_runs WHERE project_id = ? AND refunded = 0
        AND (issue_id IN (${family}) OR submission_id IN (SELECT value FROM json_each(?))))`;
    const settledRuns = `SELECT id FROM coding_runs WHERE project_id = ? AND refunded = 1 AND (
      submission_id IN (SELECT value FROM json_each(?))
      OR issue_id IN (SELECT lost.id FROM issue_groups lost WHERE lost.project_id = ? AND NOT EXISTS
        (SELECT 1 FROM submissions kept WHERE kept.issue_id = COALESCE(lost.merged_into_id,lost.id) AND kept.id NOT IN (SELECT value FROM json_each(?)))))`;
    const settledRunValues = [input.projectId, selectedIds, input.projectId, selectedIds];
    const applied = await runIssueMutation(
      db,
      lease,
      condition,
      [input.projectId, project.owner_id, input.projectId, input.projectId, groupsJson, groupsJson, JSON.stringify(affectedIds)],
      (fence) => [
        db.prepare(`INSERT OR IGNORE INTO issue_object_deletions(ref,project_id,created_at)
          SELECT value,?,? FROM json_each(?) WHERE ${fence.sql}`).bind(input.projectId, new Date().toISOString(), refsJson, ...fence.values),
        invalidateIssueMatchReasons(db, input.projectId, groups, fence),
        invalidateIssueCalls(db, input.projectId, groups, affectedIds, fence),
        db.prepare(`UPDATE coding_calls SET response_json = '{}' WHERE run_id IN (${settledRuns}) AND ${fence.sql}`).bind(...settledRunValues, ...fence.values),
        db.prepare(`UPDATE coding_runs SET summary = NULL,tests_json = NULL,guidance_snapshot_json = NULL,revision_json = NULL,error = NULL
          WHERE id IN (${settledRuns}) AND ${fence.sql}`).bind(...settledRunValues, ...fence.values),
        db.prepare(`UPDATE issue_groups SET revision = revision + 1,
          evidence_revision = evidence_revision + CASE WHEN EXISTS (SELECT 1 FROM submissions WHERE issue_id = issue_groups.id AND id IN (SELECT value FROM json_each(?))) THEN 1 ELSE 0 END,
          distilled = CASE WHEN distill_state = 'pending' AND EXISTS (SELECT 1 FROM submissions WHERE issue_id = issue_groups.id AND id IN (SELECT value FROM json_each(?))) THEN NULL ELSE distilled END
          WHERE id IN (SELECT value FROM json_each(?)) AND ${fence.sql}`).bind(selectedIds, selectedIds, groupsJson, ...fence.values),
        db.prepare(`UPDATE submissions SET context = json_remove(context,'$.screenshotRef') WHERE project = ? AND json_extract(context,'$.screenshotRef') IN (SELECT value FROM json_each(?)) AND ${fence.sql}`).bind(input.projectId, refsJson, ...fence.values),
        db.prepare(`UPDATE submissions SET context = json_remove(context,'$.replayRef') WHERE project = ? AND json_extract(context,'$.replayRef') IN (SELECT value FROM json_each(?)) AND ${fence.sql}`).bind(input.projectId, refsJson, ...fence.values),
        db.prepare(`DELETE FROM uploads WHERE project = ? AND ref IN (SELECT value FROM json_each(?)) AND ${fence.sql}`).bind(input.projectId, refsJson, ...fence.values),
        db.prepare(`DELETE FROM submissions WHERE project = ? AND id IN (SELECT value FROM json_each(?)) AND ${fence.sql}`).bind(input.projectId, selectedIds, ...fence.values),
        db.prepare(`UPDATE issue_groups SET representative_submission_id = COALESCE(
          (SELECT id FROM submissions WHERE id = representative_submission_id AND issue_id = issue_groups.id),
          (SELECT id FROM submissions WHERE issue_id = issue_groups.id ORDER BY created_at,id LIMIT 1)),
          last_seen_at = COALESCE((SELECT MAX(created_at) FROM submissions WHERE issue_id = issue_groups.id),last_seen_at)
          WHERE id IN (SELECT value FROM json_each(?)) AND ${fence.sql}`).bind(groupsJson, ...fence.values),
        db.prepare(`DELETE FROM issue_groups WHERE project_id = ? AND NOT EXISTS
          (SELECT 1 FROM submissions WHERE issue_id = COALESCE(issue_groups.merged_into_id,issue_groups.id)) AND ${fence.sql}`).bind(input.projectId, ...fence.values)
      ]
    );
    requireIssueMutation(applied, applied ? null : await findIssueBlocker(db, { projectId: input.projectId, issueIds: groups, submissionIds: affectedIds }, ['run']));
    return { deletedSubmissions: ids.length, refs: [...refs] };
  } finally {
    if (!input.lease) await releaseProjectIssueLease(db, lease);
  }
}

export async function retryIssueObjectDeletes(db: D1Database, r2: R2Bucket, scope?: string[] | { projectId: string }): Promise<IssueObjectDeleteResult> {
  const filter = Array.isArray(scope) ? 'WHERE ref IN (SELECT value FROM json_each(?))' : scope ? 'WHERE project_id = ?' : '';
  const args = Array.isArray(scope) ? [JSON.stringify(scope)] : scope ? [scope.projectId] : [];
  const rows = await db.prepare(`SELECT ref,created_at FROM issue_object_deletions ${filter} ORDER BY created_at,ref LIMIT 100`).bind(...args).all<PendingObjectDeletion>();
  const completed: PendingObjectDeletion[] = [];
  for (const row of rows.results) {
    try {
      await r2.delete(row.ref);
      completed.push(row);
    } catch (error) {
      logError('issue.object_delete_failed', error, { ref: row.ref });
    }
  }
  if (completed.length) await db.batch(completed.map((row) => db.prepare('DELETE FROM issue_object_deletions WHERE ref = ? AND created_at = ?').bind(row.ref, row.created_at)));
  const count = await db.prepare(`SELECT COUNT(*) AS count FROM issue_object_deletions ${filter}`).bind(...args).first<{ count: number }>();
  return { deleted: completed.length, pending: Number(count?.count ?? 0) };
}
