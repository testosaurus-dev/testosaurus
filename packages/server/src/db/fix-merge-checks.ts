import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import { FIX_MERGE_AUDIT_ACTION, fixMergeShippedSummary } from '../fix-merge-types';
import type { FixMergeOutcome, FixMergeState } from '../fix-merge-types';

export const FIX_MERGE_RECONNECT_ACTION = 'system.github.reconnect_for_merges';

export interface DueFixMergeCheck {
  fix_id: string;
  issue_id: string;
  owner_id: string;
  project_id: string;
  repo: string;
  repo_id: number | null;
  pr_number: number;
  coding_run_id: string | null;
  checks: number;
  not_found: number;
  etag: string | null;
  created_at: string;
  pr_url: string;
  fix_created_at: string;
  root_id: string;
  run_id: string | null;
  run_base_branch: string | null;
}

export interface FixMergeSettlement {
  outcome: FixMergeOutcome;
  repoId: number | null;
  baseRef: string | null;
  mergedAt: string | null;
  mergeCommitSha: string | null;
  etag: string | null;
  lastError: string | null;
  notFound: number;
}

const PR_DIGITS = "substr(f.pr_url, 26 + length(p.github_repo))";
const NEWER_THAN_PROPOSAL = '(%a.created_at > f.created_at OR (%a.created_at = f.created_at AND %a.rowid > f.rowid))';

function family(root: string): string {
  return `SELECT id FROM issue_groups WHERE id = ${root} OR merged_into_id = ${root}`;
}

function newer(alias: string): string {
  return NEWER_THAN_PROPOSAL.replaceAll('%a', alias);
}

const ENROL_CANDIDATE = `FROM issue_fixes f
    JOIN projects p ON p.id = f.project AND p.owner_id = f.owner_id
    JOIN issue_groups g ON g.id = f.issue_id
    LEFT JOIN coding_runs r ON r.id = f.coding_run_id
    WHERE f.state = 'proposed'
      AND p.merge_detection = 1 AND COALESCE(p.archived, 0) = 0
      AND p.github_repo IS NOT NULL AND instr(p.github_repo, '/') > 1 AND instr(p.github_repo, '/') < length(p.github_repo) AND instr(substr(p.github_repo, instr(p.github_repo, '/') + 1), '/') = 0
      AND substr(f.pr_url, 1, 19) = 'https://github.com/'
      AND lower(substr(f.pr_url, 20, length(p.github_repo))) = lower(p.github_repo)
      AND substr(f.pr_url, 20 + length(p.github_repo), 6) = '/pull/'
      AND ${PR_DIGITS} <> '' AND ${PR_DIGITS} NOT GLOB '*[^0-9]*'
      AND (length(${PR_DIGITS}) < 16 OR (length(${PR_DIGITS}) = 16 AND ${PR_DIGITS} <= '9007199254740991'))
      AND EXISTS (SELECT 1 FROM integrations i WHERE i.owner_id = f.owner_id AND i.kind = 'github')
      AND (f.source IS NOT 'coding_run' OR (r.id IS NOT NULL AND lower(r.repo) = lower(p.github_repo)))
      AND NOT EXISTS (SELECT 1 FROM fix_merge_checks c WHERE c.fix_id = f.id)
      AND NOT EXISTS (SELECT 1 FROM issue_fixes n WHERE n.owner_id = f.owner_id AND n.state = 'proposed' AND n.issue_id IN (${family('COALESCE(g.merged_into_id, g.id)')}) AND ${newer('n')})`;

export async function enrolFixMergeChecks(db: D1Database, now: string, limit: number): Promise<number> {
  const [inserted] = await db.batch([
    db.prepare(`INSERT OR IGNORE INTO fix_merge_checks (fix_id, issue_id, owner_id, project_id, repo, pr_number, coding_run_id, next_check_at, created_at)
      SELECT f.id, f.issue_id, f.owner_id, p.id, p.github_repo, CAST(${PR_DIGITS} AS INTEGER), f.coding_run_id, ?, ?
      ${ENROL_CANDIDATE}
        AND NOT EXISTS (SELECT 1 FROM fix_merge_checks c WHERE c.issue_id = f.issue_id AND c.repo = p.github_repo AND c.pr_number = CAST(${PR_DIGITS} AS INTEGER))
      ORDER BY f.created_at, f.rowid
      LIMIT ?`).bind(now, now, limit),
    db.prepare(`UPDATE fix_merge_checks SET
        fix_id = f.id,
        coding_run_id = f.coding_run_id,
        outcome = CASE WHEN fix_merge_checks.outcome IN ('closed','gone','unlinked','stopped') THEN 'open' ELSE fix_merge_checks.outcome END,
        base_ref = CASE WHEN fix_merge_checks.outcome IN ('closed','gone','unlinked','stopped') THEN NULL ELSE fix_merge_checks.base_ref END,
        not_found = CASE WHEN fix_merge_checks.outcome IN ('closed','gone','unlinked','stopped') THEN 0 ELSE fix_merge_checks.not_found END,
        etag = CASE WHEN fix_merge_checks.outcome IN ('closed','gone','unlinked','stopped') THEN NULL ELSE fix_merge_checks.etag END,
        last_error = CASE WHEN fix_merge_checks.outcome IN ('closed','gone','unlinked','stopped') THEN NULL ELSE fix_merge_checks.last_error END,
        next_check_at = CASE WHEN fix_merge_checks.outcome IN ('closed','gone','unlinked','stopped') THEN ? ELSE fix_merge_checks.next_check_at END,
        created_at = CASE WHEN fix_merge_checks.outcome IN ('closed','gone','unlinked','stopped') THEN ? ELSE fix_merge_checks.created_at END
      ${ENROL_CANDIDATE}
        AND fix_merge_checks.issue_id = f.issue_id AND fix_merge_checks.repo = p.github_repo AND fix_merge_checks.pr_number = CAST(${PR_DIGITS} AS INTEGER)`).bind(now, now)
  ]);
  return inserted.meta.changes ?? 0;
}

export async function dueFixMergeChecks(db: D1Database, now: string, limit: number): Promise<DueFixMergeCheck[]> {
  const rows = await db.prepare(`SELECT c.fix_id, c.issue_id, c.owner_id, c.project_id, c.repo, c.repo_id, c.pr_number, c.coding_run_id, c.checks, c.not_found, c.etag, c.created_at,
      f.pr_url, f.created_at AS fix_created_at, COALESCE(g.merged_into_id, g.id) AS root_id, r.id AS run_id, json_extract(r.role_json, '$.coding.baseBranch') AS run_base_branch
    FROM fix_merge_checks c
    JOIN projects p ON p.id = c.project_id AND p.owner_id = c.owner_id AND p.merge_detection = 1 AND COALESCE(p.archived, 0) = 0
    JOIN issue_fixes f ON f.id = c.fix_id
    JOIN issue_groups g ON g.id = c.issue_id
    LEFT JOIN coding_runs r ON r.id = c.coding_run_id
    WHERE c.outcome = 'open' AND c.next_check_at <= ?
    ORDER BY c.next_check_at, c.fix_id
    LIMIT ?`).bind(now, limit).all<DueFixMergeCheck>();
  return rows.results;
}

export async function reportsInFamily(db: D1Database, rootId: string, reportIds: string[]): Promise<boolean> {
  if (!reportIds.length) return false;
  const row = await db.prepare(`SELECT 1 AS found FROM submissions WHERE id IN (SELECT value FROM json_each(?)) AND issue_id IN (${family('?')}) LIMIT 1`)
    .bind(JSON.stringify(reportIds), rootId, rootId).first();
  return row !== null;
}

export function progressStatement(db: D1Database, row: DueFixMergeCheck, update: { nextCheckAt: string; lastError: string | null; notFound: number; etag: string | null; repoId: number | null; now: string }): D1PreparedStatement {
  return db.prepare("UPDATE fix_merge_checks SET checks = checks + 1, not_found = ?, etag = ?, last_error = ?, next_check_at = ?, last_checked_at = ?, repo_id = COALESCE(repo_id, ?) WHERE fix_id = ? AND outcome = 'open' AND checks = ?")
    .bind(update.notFound, update.etag, update.lastError, update.nextCheckAt, update.now, update.repoId, row.fix_id, row.checks);
}

export function rescheduleStatement(db: D1Database, row: DueFixMergeCheck, update: { nextCheckAt: string; lastError: string; now: string }): D1PreparedStatement {
  return db.prepare("UPDATE fix_merge_checks SET last_error = ?, next_check_at = ?, last_checked_at = ? WHERE fix_id = ? AND outcome = 'open' AND checks = ?")
    .bind(update.lastError, update.nextCheckAt, update.now, row.fix_id, row.checks);
}

export function stopStatement(db: D1Database, row: DueFixMergeCheck, lastError: string, now: string): D1PreparedStatement {
  return db.prepare("UPDATE fix_merge_checks SET outcome = 'stopped', last_error = ?, last_checked_at = ? WHERE fix_id = ? AND outcome = 'open' AND checks = ?")
    .bind(lastError, now, row.fix_id, row.checks);
}

export function settleStatement(db: D1Database, row: DueFixMergeCheck, settlement: FixMergeSettlement, now: string): D1PreparedStatement {
  return db.prepare("UPDATE fix_merge_checks SET outcome = ?, repo_id = COALESCE(repo_id, ?), base_ref = ?, merged_at = ?, merge_commit_sha = ?, checks = checks + 1, not_found = ?, etag = ?, last_error = ?, last_checked_at = ? WHERE fix_id = ? AND outcome = 'open' AND checks = ?")
    .bind(settlement.outcome, settlement.repoId, settlement.baseRef, settlement.mergedAt, settlement.mergeCommitSha, settlement.notFound, settlement.etag, settlement.lastError, now, row.fix_id, row.checks);
}

export function rateLimitStatement(db: D1Database, ownerId: string, until: string): D1PreparedStatement {
  return db.prepare("UPDATE fix_merge_checks SET next_check_at = ?, last_error = 'github rate limit' WHERE owner_id = ? AND outcome = 'open' AND next_check_at < ?")
    .bind(until, ownerId, until);
}

export function reconnectNoticeStatement(db: D1Database, ownerId: string, now: string, since: string): D1PreparedStatement {
  return db.prepare(`INSERT INTO management_audit (id, key_id, action, target, payload_json, created_at)
    SELECT ?, NULL, ?, ?, '{}', ? WHERE NOT EXISTS (SELECT 1 FROM management_audit WHERE action = ? AND target = ? AND created_at > ?)`)
    .bind(crypto.randomUUID(), FIX_MERGE_RECONNECT_ACTION, ownerId, now, FIX_MERGE_RECONNECT_ACTION, ownerId, since);
}

export function shippedOnMergeStatements(db: D1Database, row: DueFixMergeCheck, base: string, now: string): D1PreparedStatement[] {
  const shippedId = crypto.randomUUID();
  const root = 'COALESCE(g.merged_into_id, g.id)';
  const insert = db.prepare(`INSERT OR IGNORE INTO issue_fixes (id, issue_id, owner_id, project, key_id, user_id, state, summary, pr_url, commit_sha, tests_json, created_at, source, coding_run_id, merged_at, merge_commit_sha)
    SELECT ?, ${root}, c.owner_id, c.project_id, NULL, NULL, 'shipped', ?, f.pr_url, NULL, '[]', ?, 'merge', f.coding_run_id, c.merged_at, c.merge_commit_sha
    FROM fix_merge_checks c
    JOIN issue_fixes f ON f.id = c.fix_id
    JOIN issue_groups g ON g.id = f.issue_id
    JOIN projects p ON p.id = c.project_id
    WHERE c.fix_id = ? AND c.outcome = 'merged' AND c.checks = ? AND c.last_checked_at = ?
      AND p.merge_detection = 1 AND p.mark_shipped_on_merge = 1
      AND NOT EXISTS (SELECT 1 FROM issue_fixes s WHERE s.owner_id = f.owner_id AND s.state = 'shipped' AND s.issue_id IN (${family(root)}) AND ${newer('s')})
      AND NOT EXISTS (SELECT 1 FROM issue_fixes n WHERE n.owner_id = f.owner_id AND n.state = 'proposed' AND n.issue_id IN (${family(root)}) AND ${newer('n')})`)
    .bind(shippedId, fixMergeShippedSummary(base), now, row.fix_id, row.checks + 1, now);
  const audit = db.prepare('INSERT INTO management_audit (id, key_id, action, target, payload_json, created_at) SELECT ?, NULL, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM issue_fixes WHERE id = ?)')
    .bind(crypto.randomUUID(), FIX_MERGE_AUDIT_ACTION, row.root_id, JSON.stringify({ fixId: shippedId, proposalFixId: row.fix_id, prUrl: row.pr_url, base }), now, shippedId);
  return [insert, audit];
}

export async function latestFixMerges(db: D1Database, ownerId: string, issueIds: string[]): Promise<Map<string, FixMergeState>> {
  const states = new Map<string, FixMergeState>();
  if (!issueIds.length) return states;
  const rows = await db.prepare(`SELECT g.id AS issue_id, c.outcome AS state, c.merged_at AS merged_at, c.base_ref AS base
    FROM issue_groups g
    JOIN issue_fixes f ON f.rowid = (SELECT l.rowid FROM issue_fixes l
      WHERE l.owner_id = ? AND l.state = 'proposed' AND l.issue_id IN (${family('g.id')})
      ORDER BY l.created_at DESC, l.rowid DESC LIMIT 1)
    JOIN fix_merge_checks c ON c.fix_id = f.id
    WHERE g.id IN (SELECT value FROM json_each(?))`)
    .bind(ownerId, JSON.stringify(issueIds))
    .all<{ issue_id: string; state: FixMergeOutcome; merged_at: string | null; base: string | null }>();
  for (const row of rows.results) states.set(row.issue_id, { state: row.state, mergedAt: row.merged_at, base: row.base });
  return states;
}

export interface FailingMergeCheck {
  repo: string;
  error: string;
  fixes: number;
  lastCheckedAt: string | null;
}

export async function failingMergeCheck(db: D1Database, ownerId: string, projectId: string): Promise<FailingMergeCheck | null> {
  const row = await db.prepare(`SELECT repo, last_error AS error, COUNT(*) AS fixes, MAX(last_checked_at) AS last_checked_at
    FROM fix_merge_checks
    WHERE owner_id = ? AND project_id = ? AND outcome = 'open' AND last_error IN ('github 403', 'github 404')
    GROUP BY repo, last_error
    ORDER BY last_checked_at DESC
    LIMIT 1`)
    .bind(ownerId, projectId)
    .first<{ repo: string; error: string; fixes: number; last_checked_at: string | null }>();
  return row ? { repo: row.repo, error: row.error, fixes: row.fixes, lastCheckedAt: row.last_checked_at } : null;
}
