import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import type { IssueLease, IssueSqlCondition } from '../issue-group-types';

export interface IssueCallRecord {
  lease: IssueLease;
  scopeKey: string;
  submissionId: string;
  stage: string;
  result: unknown;
  issueId?: string | null;
  sourceIssueIds?: string[];
  model?: string | null;
  usage?: unknown;
}

export class IssueLeaseLostError extends Error {
  constructor() {
    super('Issue analysis lease expired; retry grouping');
  }
}

export async function readIssueCall<T = unknown>(db: D1Database, projectId: string, scopeKey: string): Promise<T | null> {
  const row = await db.prepare('SELECT result_json FROM issue_group_calls WHERE project_id = ? AND scope_key = ?').bind(projectId, scopeKey).first<{ result_json: string }>();
  return row ? (JSON.parse(row.result_json) as T) : null;
}

export async function storeIssueCall(db: D1Database, input: IssueCallRecord): Promise<void> {
  const sources = [...new Set([...(input.issueId ? [input.issueId] : []), ...(input.sourceIssueIds ?? [])])];
  const result = await db.prepare(`INSERT OR IGNORE INTO issue_group_calls(scope_key,project_id,issue_id,submission_id,stage,result_json,source_issue_ids_json,model,usage_json,created_at)
    SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM issue_group_leases WHERE project_id = ? AND token = ? AND expires_at > unixepoch('now') * 1000)`).bind(input.scopeKey, input.lease.projectId, input.issueId ?? null, input.submissionId, input.stage, JSON.stringify(input.result), JSON.stringify(sources), input.model ?? null, input.usage ? JSON.stringify(input.usage) : null, new Date().toISOString(), input.lease.projectId, input.lease.token).run();
  if (result.meta.changes !== 1) {
    const valid = await db.prepare("SELECT 1 AS valid FROM issue_group_leases WHERE project_id = ? AND token = ? AND expires_at > unixepoch('now') * 1000").bind(input.lease.projectId, input.lease.token).first();
    if (!valid) throw new IssueLeaseLostError();
    if (!(await readIssueCall(db, input.lease.projectId, input.scopeKey))) throw new Error('Issue analysis receipt was not stored');
  }
}

export function invalidateIssueCalls(db: D1Database, projectId: string, issueIds: string[], submissionIds: string[], fence: IssueSqlCondition): D1PreparedStatement {
  const groups = JSON.stringify(issueIds);
  return db.prepare(`DELETE FROM issue_group_calls WHERE project_id = ? AND
    (issue_id IN (SELECT value FROM json_each(?)) OR submission_id IN (SELECT value FROM json_each(?))
      OR EXISTS (SELECT 1 FROM json_each(source_issue_ids_json) source WHERE source.value IN (SELECT value FROM json_each(?)))) AND ${fence.sql}`).bind(projectId, groups, JSON.stringify(submissionIds), groups, ...fence.values);
}

export function invalidateIssueMatchReasons(db: D1Database, projectId: string, issueIds: string[], fence: IssueSqlCondition): D1PreparedStatement {
  const groups = JSON.stringify(issueIds);
  return db.prepare(`UPDATE submissions SET grouping_reason = 'Related issue evidence changed; review this grouping if needed.',possible_issue_id = NULL
    WHERE project = ? AND grouping_locked = 0 AND
      (possible_issue_id IN (SELECT value FROM json_each(?)) OR id IN
        (SELECT submission_id FROM issue_group_calls WHERE project_id = ? AND stage IN ('matching','matching-failed')
          AND EXISTS (SELECT 1 FROM json_each(source_issue_ids_json) source WHERE source.value IN (SELECT value FROM json_each(?))))) AND ${fence.sql}`).bind(projectId, groups, projectId, groups, ...fence.values);
}
