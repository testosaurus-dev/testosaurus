import type { D1Database } from '@cloudflare/workers-types';

export const VISIT_GAP_MS = 30 * 60 * 1000;
export const VISIT_TOUCH_MS = 5 * 60 * 1000;

export interface VisitSummary {
  since: string | null;
  newReports: number;
  newIssues: number;
}

const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

export function parseNewSince(value: string | null | undefined): string | null {
  if (!value || !ISO_TIMESTAMP.test(value)) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

export async function recordVisit(db: D1Database, userId: string, now = new Date()): Promise<string | null> {
  const gapCut = new Date(now.getTime() - VISIT_GAP_MS).toISOString();
  const touchCut = new Date(now.getTime() - VISIT_TOUCH_MS).toISOString();
  const row = await db.prepare(
    `INSERT INTO user_visits (user_id, previous_at, last_at) VALUES (?1, NULL, ?2)
     ON CONFLICT (user_id) DO UPDATE SET
       previous_at = CASE WHEN user_visits.last_at < ?3 THEN user_visits.last_at ELSE user_visits.previous_at END,
       last_at = ?2
     WHERE user_visits.last_at < ?4
     RETURNING previous_at`
  )
    .bind(userId, now.toISOString(), gapCut, touchCut)
    .first<{ previous_at: string | null }>();
  if (row) return row.previous_at ?? null;
  const current = await db.prepare('SELECT previous_at FROM user_visits WHERE user_id = ?')
    .bind(userId)
    .first<{ previous_at: string | null }>();
  return current?.previous_at ?? null;
}

export async function countVisitNews(db: D1Database, projectId: string, since: string): Promise<{ newReports: number; newIssues: number }> {
  const row = await db.prepare(
    `SELECT COUNT(CASE WHEN COALESCE(g.status, s.status) IN ('new','raised') THEN 1 END) AS reports,
       COUNT(DISTINCT CASE WHEN COALESCE(g.status, s.status) IN ('new','raised') THEN COALESCE(g.id, s.id) END) AS issues
     FROM submissions s LEFT JOIN issue_groups g ON g.id = s.issue_id AND g.project_id = s.project
     WHERE s.project = ? AND s.created_at > ?`
  )
    .bind(projectId, since)
    .first<{ reports: number; issues: number }>();
  return { newReports: Number(row?.reports ?? 0), newIssues: Number(row?.issues ?? 0) };
}

export async function newReportCounts(db: D1Database, issueIds: string[], since: string): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (!issueIds.length) return counts;
  const rows = await db.prepare('SELECT issue_id, COUNT(*) AS c FROM submissions WHERE issue_id IN (SELECT value FROM json_each(?)) AND created_at > ? GROUP BY issue_id')
    .bind(JSON.stringify(issueIds), since)
    .all<{ issue_id: string; c: number }>();
  for (const row of rows.results) counts.set(row.issue_id, Number(row.c));
  return counts;
}
