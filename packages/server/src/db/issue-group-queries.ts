import type { D1Database } from '@cloudflare/workers-types';
import type { IssueGroup, IssueOccurrence, IssueOccurrenceCursor } from '../issue-group-types';
import { issueColumns, openIssueSql, pageLimit } from './issue-group-internals';

export interface IssueOccurrencePage {
  limit?: number;
  cursor?: IssueOccurrenceCursor | null;
}

export async function getIssueGroup(db: D1Database, issueId: string, ownerId?: string): Promise<IssueGroup | null> {
  const args = [issueId];
  const owner = ownerId === undefined ? '' : ' AND p.owner_id = ?';
  if (ownerId !== undefined) args.push(ownerId);
  return db.prepare(`SELECT ${issueColumns} FROM issue_groups origin
    JOIN issue_groups g ON g.id = COALESCE(origin.merged_into_id, origin.id)
    JOIN projects p ON p.id = g.project_id
    WHERE origin.id = ? AND origin.project_id = g.project_id${owner}`).bind(...args).first<IssueGroup>();
}

export async function getIssueForSubmission(db: D1Database, submissionId: string, ownerId?: string): Promise<IssueGroup | null> {
  const occurrence = await db.prepare('SELECT issue_id FROM submissions WHERE id = ?').bind(submissionId).first<Pick<IssueOccurrence, 'issue_id'>>();
  return occurrence?.issue_id ? getIssueGroup(db, occurrence.issue_id, ownerId) : null;
}

export async function isReportClosed(db: D1Database, submissionId: string): Promise<boolean> {
  return !!(await db.prepare("SELECT 1 FROM submissions WHERE id = ? AND status IN ('resolved','dismissed','closed')").bind(submissionId).first());
}

export async function getIssueOccurrence(db: D1Database, submissionId: string): Promise<IssueOccurrence | null> {
  return db.prepare(`SELECT id, project, issue_id, raw, context, created_at, grouping_locked, grouping_reason,
    grouping_fingerprint, possible_issue_id, raised_ref FROM submissions WHERE id = ?`).bind(submissionId).first<IssueOccurrence>();
}

export async function listIssueOccurrences(db: D1Database, issueId: string, ownerId: string, options: IssueOccurrencePage = {}): Promise<IssueOccurrence[]> {
  const issue = await getIssueGroup(db, issueId, ownerId);
  if (!issue) return [];
  const args: string[] = [issue.id];
  let cursor = '';
  if (options.cursor) {
    cursor = ' AND (created_at < ? OR (created_at = ? AND id < ?))';
    args.push(options.cursor.createdAt, options.cursor.createdAt, options.cursor.id);
  }
  const rows = await db.prepare(`SELECT id, project, issue_id, raw, context, created_at, grouping_locked, grouping_reason,
    grouping_fingerprint, possible_issue_id, raised_ref FROM submissions WHERE issue_id = ?${cursor}
    ORDER BY created_at DESC, id DESC LIMIT ?`).bind(...args, pageLimit(options.limit)).all<IssueOccurrence>();
  return rows.results;
}

export async function listRecentIssueCandidates(db: D1Database, projectId: string, limit = 20): Promise<IssueGroup[]> {
  const rows = await db.prepare(`SELECT ${issueColumns} FROM issue_groups g WHERE project_id = ? AND ${openIssueSql}
    AND EXISTS (SELECT 1 FROM submissions WHERE issue_id = g.id)
    ORDER BY last_seen_at DESC, id DESC LIMIT ?`).bind(projectId, Math.min(30, pageLimit(limit))).all<IssueGroup>();
  return rows.results;
}

export async function findIssueByFingerprint(db: D1Database, projectId: string, fingerprint: string): Promise<IssueGroup | null> {
  const rows = await db.prepare(`SELECT ${issueColumns} FROM issue_fingerprints f JOIN issue_groups g ON g.id = f.issue_id
    WHERE f.project_id = ? AND f.fingerprint = ? AND g.project_id = f.project_id AND g.${openIssueSql}
    AND EXISTS (SELECT 1 FROM submissions WHERE issue_id = g.id)
    AND NOT EXISTS (SELECT 1 FROM submissions occurrence JOIN issue_groups other ON other.id = occurrence.issue_id
      WHERE occurrence.project = f.project_id AND occurrence.grouping_fingerprint = f.fingerprint
      AND other.id != g.id AND other.merged_into_id IS NULL AND other.status NOT IN ('resolved','dismissed','closed'))
    LIMIT 2`).bind(projectId, fingerprint).all<IssueGroup>();
  return rows.results.length === 1 ? rows.results[0] : null;
}
