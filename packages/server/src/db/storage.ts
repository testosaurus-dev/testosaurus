import type { D1Database, R2Bucket } from '@cloudflare/workers-types';
import { deleteIssueEvidence, retryIssueObjectDeletes } from './issue-group-lifecycle';
import { IssueGroupError } from './issue-group-internals';

export const ORPHAN_UPLOAD_HOURS = 48;

const HOUR_MS = 60 * 60 * 1000;

export function orphanUploadCutoff(now: number = Date.now()): string {
  return new Date(now - ORPHAN_UPLOAD_HOURS * HOUR_MS).toISOString();
}

export interface TopUpload {
  ref: string;
  project: string;
  projectName: string;
  kind: string;
  size: number;
  submission_id: string | null;
  title: string | null;
  created_at: string;
}

export async function findOrphanedUploads(db: D1Database, ownerId: string, cutoff: string): Promise<Array<{ ref: string }>> {
  const orphans = (await db.prepare(
    `SELECT u.ref FROM uploads u JOIN projects p ON p.id = u.project
     WHERE p.owner_id = ? AND ((u.submission_id IS NULL AND u.created_at < ?)
       OR (u.submission_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.id = u.submission_id)))`
  )
    .bind(ownerId, cutoff)
    .all()) as { results: Array<{ ref: string }> };
  return orphans.results;
}

export async function findTopUploads(db: D1Database, ownerId: string, project?: string): Promise<TopUpload[]> {
  const where = project ? 'p.owner_id = ? AND u.project = ?' : 'p.owner_id = ?';
  const args = project ? [ownerId, project] : [ownerId];
  const res = await db.prepare(
    `SELECT u.ref, u.project, p.name AS projectName, u.kind, u.size, s.id AS submission_id,
       CASE WHEN s.id IS NULL THEN NULL ELSE COALESCE(NULLIF(CASE WHEN json_valid(s.distilled) THEN json_extract(s.distilled, '$.title') END, ''), substr(s.raw, 1, 80)) END AS title, u.created_at
     FROM uploads u JOIN projects p ON p.id = u.project LEFT JOIN submissions s ON s.id = u.submission_id
     WHERE ${where}
     ORDER BY u.size DESC LIMIT 10`
  )
    .bind(...args)
    .all();
  return res.results as unknown as TopUpload[];
}

export async function getStorageUsage(db: D1Database, ownerId: string, project?: string): Promise<{ used: number; objects: number }> {
  const where = project
    ? 'WHERE project = ? AND project IN (SELECT id FROM projects WHERE owner_id = ?)'
    : 'WHERE project IN (SELECT id FROM projects WHERE owner_id = ?)';
  const args = project ? [project, ownerId] : [ownerId];
  const agg = (await db.prepare(`SELECT COALESCE(SUM(size), 0) AS used, COUNT(1) AS objects FROM uploads ${where}`)
    .bind(...args)
    .first()) as { used?: number; objects?: number } | null;
  return { used: Number(agg?.used ?? 0), objects: Number(agg?.objects ?? 0) };
}

export async function getProjectUploadUsage(db: D1Database, project: string): Promise<{ bytes: number; count: number }> {
  const usage = (await db.prepare('SELECT COALESCE(SUM(size), 0) AS bytes, COUNT(*) AS count FROM uploads WHERE project = ?')
    .bind(project)
    .first()) as { bytes?: unknown; count?: unknown } | null;
  return { bytes: Number(usage?.bytes ?? 0), count: Number(usage?.count ?? 0) };
}

export async function insertUpload(db: D1Database, ref: string, project: string, kind: string, size: number, visitorKey: string | null = null, clientSubmissionId: string | null = null): Promise<boolean> {
  const result = await db.prepare('INSERT INTO uploads (ref, project, kind, size, submission_id, created_at, visitor_key, client_submission_id) SELECT ?, ?, ?, ?, NULL, ?, ?, ? WHERE EXISTS (SELECT 1 FROM projects WHERE id = ?) ON CONFLICT(ref) DO NOTHING')
    .bind(ref, project, kind, size, new Date().toISOString(), visitorKey, clientSubmissionId, project)
    .run();
  return (result.meta.changes ?? 0) > 0;
}

export async function uploadRefExists(db: D1Database, ref: string): Promise<boolean> {
  const row = await db.prepare('SELECT 1 AS found FROM uploads WHERE ref = ?').bind(ref).first();
  return row !== null;
}

export async function releaseUploadClaim(db: D1Database, ref: string): Promise<void> {
  await db.prepare('DELETE FROM uploads WHERE ref = ? AND submission_id IS NULL').bind(ref).run();
}

export async function findOwnedUpload(db: D1Database, ownerId: string, ref: string): Promise<{ ref: string; project: string; submission_id: string | null; created_at: string } | null> {
  return (await db.prepare(
    'SELECT u.ref, u.project, u.submission_id, u.created_at FROM uploads u JOIN projects p ON p.id = u.project WHERE u.ref = ? AND p.owner_id = ?'
  )
    .bind(ref, ownerId)
    .first()) as { ref: string; project: string; submission_id: string | null; created_at: string } | null;
}

export interface OwnerObject {
  ref: string;
  project: string;
  projectName: string;
  kind: string;
  size: number;
  submissionId: string | null;
  createdAt: string;
}

export async function listOwnerObjects(db: D1Database, ownerId: string, limit: number): Promise<OwnerObject[]> {
  const res = await db.prepare(
    `SELECT u.ref, u.project, p.name AS projectName, u.kind, u.size, u.submission_id AS submissionId, u.created_at AS createdAt
     FROM uploads u JOIN projects p ON p.id = u.project
     WHERE p.owner_id = ?
     ORDER BY u.size DESC LIMIT ?`
  )
    .bind(ownerId, limit)
    .all();
  return res.results as unknown as OwnerObject[];
}

export async function deleteOwnedObject(db: D1Database, r2: R2Bucket, ownerId: string, ref: string, orphanOnly = false): Promise<boolean> {
  const owned = await findOwnedUpload(db, ownerId, ref);
  if (!owned) return false;
  if (!orphanOnly && owned.submission_id === null && owned.created_at >= orphanUploadCutoff()) {
    throw new IssueGroupError(`This file is not attached to a report yet and may belong to one that is still being sent. It is removed automatically once it is ${ORPHAN_UPLOAD_HOURS} hours old.`);
  }
  const result = await deleteIssueEvidence(db, { projectId: owned.project, ownerId, submissionIds: [], uploadRefs: [ref], orphanOnly });
  if (!result.refs.includes(ref)) return false;
  await retryIssueObjectDeletes(db, r2, result.refs);
  return true;
}

export interface ClearedProjectEvidence {
  deletedObjects: number;
  deletedSubmissions: number;
  pendingObjectDeletions?: number;
}

export type ClearProjectStorageResult =
  | ({ status: 'cleared' } & ClearedProjectEvidence)
  | { status: 'not-found' }
  | { status: 'duplicate-name' }
  | { status: 'busy' };

export async function clearProjectStorage(
  db: D1Database,
  r2: R2Bucket,
  ownerId: string,
  projectName: string
): Promise<ClearProjectStorageResult> {
  const matches = (await db.prepare('SELECT id FROM projects WHERE owner_id = ? AND name = ?')
    .bind(ownerId, projectName)
    .all()) as { results: Array<{ id: string }> };
  if (matches.results.length === 0) return { status: 'not-found' };
  if (matches.results.length > 1) return { status: 'duplicate-name' };
  const project = matches.results[0];
  try {
    const result = await clearProjectEvidence(db, r2, ownerId, project.id);
    return { status: 'cleared', ...result };
  } catch (error) {
    if (error instanceof IssueGroupError && error.status === 409) return { status: 'busy' };
    throw error;
  }
}

export async function clearProjectEvidence(db: D1Database, r2: R2Bucket, ownerId: string, projectId: string): Promise<ClearedProjectEvidence> {
  const result = await deleteIssueEvidence(db, { projectId, ownerId, allUploads: true });
  const objects = await retryIssueObjectDeletes(db, r2, result.refs);
  return { deletedObjects: objects.deleted, deletedSubmissions: result.deletedSubmissions, ...(objects.pending ? { pendingObjectDeletions: objects.pending } : {}) };
}
