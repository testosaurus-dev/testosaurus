import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import type { IssueLease, IssueSqlCondition } from '../issue-group-types';

export class IssueGroupError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 403 | 404 | 409 = 409
  ) {
    super(message);
    this.name = 'IssueGroupError';
  }
}

export const openIssueSql = "merged_into_id IS NULL AND status NOT IN ('resolved','dismissed','closed')";
export const issueColumns = 'g.*, (SELECT COUNT(*) FROM submissions occurrence WHERE occurrence.issue_id = g.id) AS report_count';

export async function runIssueMutation(
  db: D1Database,
  lease: IssueLease,
  condition: string,
  values: unknown[],
  operations: (fence: IssueSqlCondition) => D1PreparedStatement[]
): Promise<boolean> {
  const marker = crypto.randomUUID();
  const fence: IssueSqlCondition = {
    sql: 'EXISTS (SELECT 1 FROM issue_group_leases WHERE project_id = ? AND token = ? AND mutation_token = ?)',
    values: [lease.projectId, lease.token, marker]
  };
  const results = await db.batch([
    db.prepare(`UPDATE issue_group_leases SET mutation_token = ? WHERE project_id = ? AND token = ? AND expires_at > unixepoch('now') * 1000 AND (${condition})`).bind(marker, lease.projectId, lease.token, ...values),
    ...operations(fence),
    db.prepare('UPDATE issue_group_leases SET mutation_token = NULL WHERE project_id = ? AND token = ? AND mutation_token = ?').bind(...fence.values)
  ]);
  return (results[0].meta.changes ?? 0) > 0;
}

const GENERIC_BLOCKER = 'Issue changed or work on the app is in progress. Refresh and retry.';

export type IssueBlockerKind = 'run' | 'link' | 'analysis';

const ISSUE_BLOCKERS: Record<IssueBlockerKind, { reason: string; remedy: string }> = {
  run: { reason: 'a coding run is still running on this issue', remedy: 'Wait for the run to finish or cancel it' },
  link: { reason: 'an unconfirmed GitHub/Linear issue link', remedy: 'Verify the existing issue or mark it as not created' },
  analysis: { reason: 'analysis is in progress', remedy: 'Wait for the analysis to finish' }
};

const ISSUE_FAMILY = 'SELECT id FROM issue_groups WHERE project_id = ? AND (id IN (SELECT value FROM json_each(?)) OR merged_into_id IN (SELECT value FROM json_each(?)))';

export async function findIssueBlocker(
  db: D1Database,
  scope: { projectId: string; issueIds: string[]; submissionIds?: string[] },
  kinds: IssueBlockerKind[]
): Promise<string | null> {
  const issues = JSON.stringify(scope.issueIds);
  const family = [scope.projectId, issues, issues];
  const row = await db.prepare(`SELECT
    EXISTS (SELECT 1 FROM coding_runs WHERE project_id = ? AND refunded = 0 AND (issue_id IN (${ISSUE_FAMILY})
      OR submission_id IN (SELECT id FROM submissions WHERE issue_id IN (${ISSUE_FAMILY})) OR submission_id IN (SELECT value FROM json_each(?)))) AS run,
    EXISTS (SELECT 1 FROM issue_links WHERE issue_id IN (${ISSUE_FAMILY}) AND state IN ('creating','uncertain')) AS link,
    EXISTS (SELECT 1 FROM issue_groups WHERE project_id = ? AND id IN (SELECT value FROM json_each(?)) AND distill_state = 'processing') AS analysis`)
    .bind(scope.projectId, ...family, ...family, JSON.stringify(scope.submissionIds ?? []), ...family, scope.projectId, issues)
    .first<Record<IssueBlockerKind, number>>();
  const found = kinds.filter((kind) => Number(row?.[kind] ?? 0) === 1);
  if (!found.length) return null;
  return `Not possible yet: ${found.map((kind) => ISSUE_BLOCKERS[kind].reason).join('; ')}. ${found.map((kind) => ISSUE_BLOCKERS[kind].remedy).join('. ')}.`;
}

export function requireIssueMutation(applied: boolean, blocker?: string | null): void {
  if (!applied) throw new IssueGroupError(blocker ?? GENERIC_BLOCKER);
}

export function pageLimit(limit = 50): number {
  return Math.max(1, Math.min(100, Number.isFinite(limit) ? Math.floor(limit) : 50));
}
