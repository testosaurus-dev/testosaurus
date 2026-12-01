import type { D1Database } from '@cloudflare/workers-types';
import { acquireProjectIssueLease, releaseProjectIssueLease } from './issue-group-leases';
import { IssueGroupError, requireIssueMutation, runIssueMutation } from './issue-group-internals';

interface ProjectDeletionCondition {
  reason: string;
  sql: string;
}

const projectDeletionConditions: ProjectDeletionCondition[] = [
  { reason: 'a coding run is not settled yet', sql: 'EXISTS (SELECT 1 FROM coding_runs WHERE project_id = ? AND refunded = 0)' }
];

export async function projectDeletionBlockers(db: D1Database, projectId: string): Promise<string[]> {
  const row = await db.prepare(`SELECT ${projectDeletionConditions.map((condition, index) => `${condition.sql} AS blocker_${index}`).join(', ')}`)
    .bind(...projectDeletionConditions.map(() => projectId))
    .first<Record<string, number>>();
  return projectDeletionConditions.filter((_, index) => Number(row?.[`blocker_${index}`] ?? 0) === 1).map((condition) => condition.reason);
}

async function projectDeletionBlockMessage(db: D1Database, projectId: string): Promise<string | null> {
  const reasons = await projectDeletionBlockers(db, projectId);
  return reasons.length ? `This app cannot be deleted yet: ${reasons.join('; ')}. Retry once that is settled.` : null;
}

export async function deleteProjectData(db: D1Database, projectId: string, ownerId: string): Promise<boolean> {
  const owned = await db.prepare('SELECT id FROM projects WHERE id = ? AND owner_id = ?').bind(projectId, ownerId).first();
  if (!owned) return false;
  const lease = await acquireProjectIssueLease(db, projectId);
  if (!lease) throw new IssueGroupError('This app is being analyzed or changed. Retry shortly.');
  try {
    const applied = await runIssueMutation(
      db,
      lease,
      `EXISTS (SELECT 1 FROM projects WHERE id = ? AND owner_id = ?)
       ${projectDeletionConditions.map((condition) => `AND NOT ${condition.sql}`).join('\n       ')}`,
      [projectId, ownerId, ...projectDeletionConditions.map(() => projectId)],
      (fence) => [
        db.prepare(`INSERT OR IGNORE INTO issue_object_deletions(ref,project_id,created_at)
          SELECT ref,?,? FROM uploads WHERE project = ? AND ${fence.sql}`).bind(projectId, new Date().toISOString(), projectId, ...fence.values),
        db.prepare(`INSERT OR IGNORE INTO issue_object_deletions(ref,project_id,created_at)
          SELECT evidence.value,?,? FROM submissions,
            json_each(CASE WHEN json_valid(context) THEN context ELSE '{}' END) AS evidence
          WHERE project = ? AND evidence.type = 'text'
            AND ((evidence.key = 'screenshotRef' AND substr(evidence.value,1,length(?)) = ?)
              OR (evidence.key = 'replayRef' AND substr(evidence.value,1,length(?)) = ?))
            AND NOT EXISTS (SELECT 1 FROM uploads WHERE uploads.ref = evidence.value AND uploads.project != ?)
            AND ${fence.sql}`).bind(projectId, new Date().toISOString(), projectId, `shots/${projectId}/`, `shots/${projectId}/`, `replays/${projectId}/`, `replays/${projectId}/`, projectId, ...fence.values),
        db.prepare(`DELETE FROM coding_runs WHERE project_id = ? AND ${fence.sql}`).bind(projectId, ...fence.values),
        db.prepare(`DELETE FROM uploads WHERE project = ? AND ${fence.sql}`).bind(projectId, ...fence.values),
        db.prepare(`DELETE FROM submissions WHERE project = ? AND ${fence.sql}`).bind(projectId, ...fence.values),
        db.prepare(`DELETE FROM app_tokens WHERE project_id = ? AND ${fence.sql}`).bind(projectId, ...fence.values),
        db.prepare(`DELETE FROM projects WHERE id = ? AND owner_id = ? AND ${fence.sql}`).bind(projectId, ownerId, ...fence.values)
      ]
    );
    requireIssueMutation(applied, applied ? null : await projectDeletionBlockMessage(db, projectId));
    return true;
  } finally {
    await releaseProjectIssueLease(db, lease);
  }
}
