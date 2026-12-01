import type { D1Database, D1PreparedStatement, D1Result } from '@cloudflare/workers-types';
import type { ContextSnapshot, DistilledReport } from '@testosaurus/shared';
import {
  acquireProjectIssueLease,
  failAnalysisWithoutLease,
  getIssueGroup,
  listIssueOccurrences,
  mergeIssueGroups,
  releaseProjectIssueLease,
  splitIssueGroup
} from './db/issue-groups';
import { latestFixStates, notClosedProposal } from './db/issue-fixes';
import { latestFixMerges } from './db/fix-merge-checks';
import type { FixMergeState } from './fix-merge-types';
import { IssueGroupError, findIssueBlocker, requireIssueMutation, runIssueMutation } from './db/issue-group-internals';
import { logError, logFailure } from './log';
import { applyStatusTransition } from './submission-status';
import { buildFilters, ISSUE_SORT_COLUMNS } from './submission-filters';
import type { Filters } from './submission-filters';
import type { IssueAnalysisState, IssueGroup, IssueLink, IssueOccurrenceCursor } from './issue-group-types';
import type { SubmissionStatus } from './submission-status';
import type { Env } from './types';

export interface PublicIssue {
  id: string;
  projectId: string;
  representativeSubmissionId: string | null;
  distilled: DistilledReport | null;
  distillState: IssueAnalysisState;
  distillError: string | null;
  status: SubmissionStatus;
  revision: number;
  evidenceRevision: number;
  analyzedEvidenceRevision: number;
  analysisOutdated: boolean;
  createdAt: string;
  lastSeenAt: string;
  reportCount: number;
}

export interface PublicIssueOccurrence {
  id: string;
  raw: string;
  context: ContextSnapshot;
  createdAt: string;
  groupingReason: string | null;
  groupingLocked: boolean;
  possibleIssueId: string | null;
  raisedRef: string | null;
}

export interface IssueDetail {
  issue: PublicIssue;
  occurrences: PublicIssueOccurrence[];
  nextCursor: string | null;
  links: IssueLink[];
  fix_merge: FixMergeState | null;
}

const ANALYSIS_QUEUED_MESSAGE = 'Analysis is already queued for this issue.';
const UNQUEUED_REFRESH_ERROR = 'Could not queue analysis. Use Re-analyze.';

type IssueInboxRow = Record<string, unknown>;

export interface IssueInbox {
  items: IssueInboxRow[];
  total: number;
  reportTotal: number;
  page: number;
  perPage: number;
  stats: {
    total: number;
    byCategory: Record<string, number>;
    bySeverity: Record<string, number>;
    byProject: Record<string, number>;
    byStatus: Record<string, number>;
  };
  ids: string[];
}

export type IssueChange = { refresh: true } | { status: string; ref?: unknown; alongside?: D1PreparedStatement[]; requireRow?: string };

export interface IssueChangeResult {
  issue: PublicIssue;
  queued?: boolean;
}

export interface IssueSplitOutcome {
  source: PublicIssue;
  created: PublicIssue;
  sourceQueued: boolean;
  createdQueued: boolean;
  queued: boolean;
}

export function publicIssue(issue: IssueGroup): PublicIssue {
  return {
    id: issue.id,
    projectId: issue.project_id,
    representativeSubmissionId: issue.representative_submission_id,
    distilled: issue.distilled ? JSON.parse(issue.distilled) : null,
    distillState: issue.distill_state,
    distillError: issue.distill_error,
    status: issue.status,
    revision: issue.revision,
    evidenceRevision: issue.evidence_revision,
    analyzedEvidenceRevision: issue.analyzed_evidence_revision,
    analysisOutdated: issue.distill_state === 'done' && issue.distilled !== null && issue.analyzed_evidence_revision < issue.evidence_revision,
    createdAt: issue.created_at,
    lastSeenAt: issue.last_seen_at,
    reportCount: issue.report_count
  };
}

function decodeIssueCursor(value: string | undefined): IssueOccurrenceCursor | null {
  if (!value) return null;
  try {
    const cursor: { createdAt?: unknown; id?: unknown } = JSON.parse(atob(value));
    if (typeof cursor.createdAt !== 'string' || typeof cursor.id !== 'string' || !cursor.createdAt || !cursor.id) throw new Error();
    return { createdAt: cursor.createdAt, id: cursor.id };
  } catch {
    throw new IssueGroupError('Invalid occurrence cursor.', 400);
  }
}

export async function issueDetail(db: D1Database, ownerId: string, issueId: string, limit = 25, cursor?: string): Promise<IssueDetail> {
  const issue = await getIssueGroup(db, issueId, ownerId);
  if (!issue) throw new IssueGroupError('Issue not found.', 404);
  const pageSize = Math.max(1, Math.min(99, Math.floor(limit) || 25));
  const rows = await listIssueOccurrences(db, issue.id, ownerId, { limit: pageSize + 1, cursor: decodeIssueCursor(cursor) });
  const visible = rows.slice(0, pageSize);
  const last = visible.at(-1);
  const links = await db.prepare(`SELECT issue_links.issue_id AS issueId,provider,destination,state,url,error FROM issue_links
    WHERE issue_id IN (SELECT id FROM issue_groups WHERE id = ? OR merged_into_id = ?)
    ORDER BY created_at DESC`).bind(issue.id, issue.id).all<IssueLink>();
  const fixMerge = (await latestFixMerges(db, ownerId, [issue.id])).get(issue.id) ?? null;
  return {
    issue: publicIssue(issue),
    occurrences: visible.map((row) => ({
      id: row.id,
      raw: row.raw,
      context: JSON.parse(row.context),
      createdAt: row.created_at,
      groupingReason: row.grouping_reason,
      groupingLocked: Boolean(row.grouping_locked),
      possibleIssueId: row.possible_issue_id,
      raisedRef: row.raised_ref
    })),
    nextCursor: rows.length > pageSize && last ? btoa(JSON.stringify({ createdAt: last.created_at, id: last.id })) : null,
    links: links.results,
    fix_merge: fixMerge
  };
}

const inboxCte = `WITH submissions AS (
  SELECT s.id,s.project,s.raw,s.context,g.distilled,g.distill_state,g.status,s.raised_ref,g.last_seen_at AS created_at,g.created_at AS first_seen,
    g.id AS issue_id,g.revision AS issue_revision,(SELECT COUNT(*) FROM main.submissions occurrence WHERE occurrence.issue_id = g.id) AS report_count,
    (g.distill_state = 'done' AND g.distilled IS NOT NULL AND g.analyzed_evidence_revision < g.evidence_revision) AS analysis_outdated
  FROM issue_groups g JOIN main.submissions s ON s.id = g.representative_submission_id AND s.issue_id = g.id
  WHERE g.merged_into_id IS NULL
  UNION ALL
  SELECT s.id,s.project,s.raw,s.context,s.distilled,s.distill_state,s.status,s.raised_ref,s.created_at,s.created_at AS first_seen,
    NULL AS issue_id,NULL AS issue_revision,1 AS report_count,0 AS analysis_outdated FROM main.submissions s WHERE s.issue_id IS NULL
)`;

const FIX_STATES = ['proposed', 'shipped'];

function inboxFilters(q: URLSearchParams, ownerId: string): Filters {
  const filters = buildFilters(q, ownerId);
  const term = q.get('q');
  if (term) {
    const index = filters.clauses.findIndex((clause) => clause.includes('instr(lower(submissions.raw)'));
    filters.clauses[index] = `(EXISTS (SELECT 1 FROM main.submissions evidence WHERE
      (evidence.issue_id = submissions.issue_id OR (submissions.issue_id IS NULL AND evidence.id = submissions.id)) AND instr(lower(evidence.raw),lower(?)) > 0)
      OR instr(lower(json_extract(distilled,'$.title')),lower(?)) > 0 OR instr(lower(json_extract(distilled,'$.summary')),lower(?)) > 0)`;
  }
  if (q.get('url')) {
    const index = filters.clauses.findIndex((clause) => clause === "json_extract(submissions.context, '$.url') = ?");
    filters.clauses[index] = `EXISTS (SELECT 1 FROM main.submissions evidence WHERE
      (evidence.issue_id = submissions.issue_id OR (submissions.issue_id IS NULL AND evidence.id = submissions.id)) AND json_extract(evidence.context,'$.url') = ?)`;
  }
  const fix = q.get('fix');
  if (fix && FIX_STATES.includes(fix)) {
    filters.clauses.push(`(SELECT f.state FROM issue_fixes f WHERE f.owner_id = ? AND ${notClosedProposal('f')}
      AND f.issue_id IN (SELECT id FROM issue_groups WHERE id = submissions.issue_id OR merged_into_id = submissions.issue_id)
      ORDER BY f.created_at DESC, f.rowid DESC LIMIT 1) = ?`);
    filters.args.push(ownerId, fix);
  }
  return filters;
}

export async function countInboxIssues(db: D1Database, ownerId: string, q: URLSearchParams): Promise<number> {
  const filters = inboxFilters(q, ownerId);
  const row = await db.prepare(`${inboxCte} SELECT COUNT(*) AS total FROM submissions JOIN projects ON projects.id = submissions.project WHERE ${filters.clauses.join(' AND ')}`)
    .bind(...filters.args)
    .first<{ total: number }>();
  return Number(row?.total ?? 0);
}

export async function issueInbox(db: D1Database, ownerId: string, q: URLSearchParams): Promise<IssueInbox> {
  const filters = inboxFilters(q, ownerId);
  const where = `WHERE ${filters.clauses.join(' AND ')}`;
  const source = `FROM submissions JOIN projects ON projects.id = submissions.project ${where}`;
  const page = Math.max(1, Math.floor(Number(q.get('page'))) || 1);
  const perPage = Math.max(1, Math.min(100, Math.floor(Number(q.get('perPage'))) || 25));
  const requestedSort = q.get('sort') ?? 'created';
  const sortColumns = Object.hasOwn(ISSUE_SORT_COLUMNS, requestedSort) ? ISSUE_SORT_COLUMNS[requestedSort] : ISSUE_SORT_COLUMNS.created;
  const direction = q.get('dir') === 'asc' ? 'ASC' : 'DESC';
  const order = `ORDER BY ${sortColumns.map((column) => `${column} ${direction}`).join(', ')}, submissions.created_at DESC, submissions.id DESC`;
  const prepared = (sql: string, extra: unknown[] = []) => db.prepare(`${inboxCte} ${sql}`).bind(...filters.args, ...extra);
  const [rows, totals, categories, severities, projects, statuses, ids] = await db.batch<IssueInboxRow>([
    prepared(`SELECT submissions.id,projects.name AS project,submissions.created_at,status,distill_state,raised_ref,issue_id,issue_revision,report_count,analysis_outdated,
      substr(raw,1,240) AS raw_preview,json_extract(context,'$.url') AS url,
      COALESCE(json_extract(context,'$.screenshotRef'),'') <> '' AS has_screenshot,
      COALESCE(json_extract(context,'$.replayRef'),'') <> '' AS has_replay,
      EXISTS (SELECT 1 FROM json_each(context,'$.console') entry WHERE json_extract(entry.value,'$.level') IN ('error','warn')) AS console_issue,
      json_extract(distilled,'$.title') AS title,json_extract(distilled,'$.category') AS category,json_extract(distilled,'$.severity') AS severity
      ${source} ${order} LIMIT ? OFFSET ?`, [perPage, (page - 1) * perPage]),
    prepared(`SELECT COUNT(*) AS total,COALESCE(SUM(report_count),0) AS reportTotal ${source}`),
    prepared(`SELECT COALESCE(json_extract(distilled,'$.category'),'undistilled') AS key,COUNT(*) AS count ${source} GROUP BY key`),
    prepared(`SELECT COALESCE(json_extract(distilled,'$.severity'),'undistilled') AS key,COUNT(*) AS count ${source} GROUP BY key`),
    prepared(`SELECT projects.id AS key,COUNT(*) AS count ${source} GROUP BY projects.id`),
    prepared(`SELECT status AS key,COUNT(*) AS count ${source} GROUP BY status`),
    prepared(`SELECT submissions.id ${source} ${order}`)
  ]);
  const total = Number(totals.results[0]?.total ?? 0);
  const pageIssueIds = rows.results.flatMap((row) => (typeof row.issue_id === 'string' ? [row.issue_id] : []));
  const [fixStates, fixMerges] = await Promise.all([latestFixStates(db, ownerId, pageIssueIds), latestFixMerges(db, ownerId, pageIssueIds)]);
  const counts = (result: D1Result<IssueInboxRow>) => Object.fromEntries(result.results.map((row) => [String(row.key), Number(row.count)]));
  return {
    items: rows.results.map((row) => ({ ...row, fix_state: typeof row.issue_id === 'string' ? fixStates.get(row.issue_id) ?? null : null, fix_merge: typeof row.issue_id === 'string' ? fixMerges.get(row.issue_id) ?? null : null, analysis_outdated: Boolean(row.analysis_outdated), has_screenshot: Boolean(row.has_screenshot), has_replay: Boolean(row.has_replay), console_issue: Boolean(row.console_issue) })),
    total,
    reportTotal: Number(totals.results[0]?.reportTotal ?? 0),
    page,
    perPage,
    stats: { total, byCategory: counts(categories), bySeverity: counts(severities), byProject: counts(projects), byStatus: counts(statuses) },
    ids: ids.results.map((row) => String(row.id))
  };
}

async function failUnqueuedRefresh(env: Env, issue: IssueGroup): Promise<void> {
  try {
    await failAnalysisWithoutLease(env.DB, { issueId: issue.id, expectedEvidenceRevision: issue.evidence_revision, error: UNQUEUED_REFRESH_ERROR, states: ['pending'] });
  } catch (error) {
    logError('issue.refresh_unqueued_unrecorded', error, { issueId: issue.id });
  }
}

function analysisOutstanding(issue: Pick<IssueGroup, 'distill_state' | 'evidence_revision' | 'queued_evidence_revision'>): boolean {
  return issue.distill_state === 'processing' || (issue.distill_state === 'pending' && issue.queued_evidence_revision === issue.evidence_revision);
}

async function markRefreshQueued(env: Env, issue: IssueGroup): Promise<void> {
  if (issue.queued_evidence_revision === issue.evidence_revision) return;
  await env.DB.prepare("UPDATE issue_groups SET queued_evidence_revision = evidence_revision WHERE id = ? AND evidence_revision = ? AND distill_state = 'pending'").bind(issue.id, issue.evidence_revision).run();
}

async function queueIssueRefresh(env: Env, issue: IssueGroup): Promise<boolean> {
  try {
    const row = issue.representative_submission_id
      ? await env.DB.prepare('SELECT id,raw,context FROM submissions WHERE id = ? AND issue_id = ?').bind(issue.representative_submission_id, issue.id).first<{ id: string; raw: string; context: string }>()
      : null;
    if (!row) {
      logFailure('issue.refresh_unqueued', { issueId: issue.id, reason: 'representative_missing' });
      await failUnqueuedRefresh(env, issue);
      return false;
    }
    await markRefreshQueued(env, issue);
    await env.DISTILL_QUEUE.send({ id: row.id, raw: row.raw, context: JSON.parse(row.context), reason: 'refresh' });
    return true;
  } catch (error) {
    logError('issue.refresh_unqueued', error, { issueId: issue.id });
    await failUnqueuedRefresh(env, issue);
    return false;
  }
}

async function changeIssueStatus(env: Env, ownerId: string, issue: IssueGroup, expectedRevision: number, change: { status: string; ref?: unknown; alongside?: D1PreparedStatement[]; requireRow?: string }, soleReport: boolean): Promise<void> {
  const representative = await env.DB.prepare('SELECT raised_ref FROM submissions WHERE id = ?').bind(issue.representative_submission_id).first<{ raised_ref: string | null }>();
  const previousRef = representative?.raised_ref ?? null;
  const next = applyStatusTransition(previousRef, change.status, change.ref);
  const applied = `EXISTS (SELECT 1 FROM issue_groups WHERE id = ? AND status = ? AND revision = ?)`;
  const alongside = change.alongside ?? [];
  const results = await env.DB.batch([
    ...alongside,
    env.DB.prepare(`UPDATE issue_groups SET status = ?,revision = revision + 1
      WHERE id = ? AND revision = ? AND merged_into_id IS NULL AND project_id IN (SELECT id FROM projects WHERE owner_id = ?)${soleReport ? ' AND (SELECT COUNT(*) FROM submissions WHERE issue_id = issue_groups.id) = 1' : ''}${change.requireRow ? ' AND EXISTS (SELECT 1 FROM issue_fixes WHERE id = ?)' : ''}`).bind(next.status, issue.id, expectedRevision, ownerId, ...(change.requireRow ? [change.requireRow] : [])),
    env.DB.prepare(`UPDATE submissions SET status = ? WHERE issue_id = ? AND ${applied}`).bind(next.status, issue.id, issue.id, next.status, expectedRevision + 1),
    env.DB.prepare(`UPDATE submissions SET raised_ref = ?
      WHERE id = (SELECT representative_submission_id FROM issue_groups WHERE id = ?) AND issue_id = ? AND ${applied}`).bind(next.raisedRef, issue.id, issue.id, issue.id, next.status, expectedRevision + 1),
    env.DB.prepare(`UPDATE submissions SET raised_ref = ?
      WHERE issue_id = ? AND id IS NOT (SELECT representative_submission_id FROM issue_groups WHERE id = ?)
        AND (raised_ref = ? OR (raised_ref IS NULL AND ? IS NOT NULL)) AND ${applied}`).bind(next.raisedRef, issue.id, issue.id, previousRef, next.raisedRef, issue.id, next.status, expectedRevision + 1)
  ]);
  requireIssueMutation((results[alongside.length].meta.changes ?? 0) > 0);
}

async function refreshIssueAnalysis(env: Env, ownerId: string, issue: IssueGroup, expectedRevision: number): Promise<void> {
  if (analysisOutstanding(issue)) throw new IssueGroupError(ANALYSIS_QUEUED_MESSAGE);
  const lease = await acquireProjectIssueLease(env.DB, issue.project_id);
  if (!lease) throw new IssueGroupError('This app is being analyzed or changed. Retry shortly.');
  try {
    const condition = `EXISTS (SELECT 1 FROM issue_groups g JOIN projects p ON p.id = g.project_id
      WHERE g.id = ? AND g.revision = ? AND g.merged_into_id IS NULL AND g.distill_state != 'processing' AND NOT (g.distill_state = 'pending' AND g.queued_evidence_revision = g.evidence_revision) AND p.owner_id = ?)`;
    const outdated = `EXISTS (SELECT 1 FROM issue_groups WHERE id = ? AND distill_state = 'done' AND analyzed_evidence_revision < evidence_revision)`;
    requireIssueMutation(await runIssueMutation(env.DB, lease, condition, [issue.id, expectedRevision, ownerId], (fence) => [
      env.DB.prepare(`UPDATE submissions SET distilled = NULL WHERE issue_id = ? AND ${outdated} AND ${fence.sql}`).bind(issue.id, issue.id, ...fence.values),
      env.DB.prepare(`UPDATE issue_groups SET revision = revision + 1,evidence_revision = evidence_revision + 1,queued_evidence_revision = evidence_revision + 1,
        distilled = CASE WHEN distill_state = 'done' AND analyzed_evidence_revision < evidence_revision THEN NULL ELSE distilled END,distill_state = 'pending',distill_error = NULL WHERE id = ? AND ${fence.sql}`).bind(issue.id, ...fence.values),
      env.DB.prepare(`UPDATE submissions SET distill_state = 'pending',distill_error = NULL WHERE issue_id = ? AND ${fence.sql}`).bind(issue.id, ...fence.values)
    ]));
  } finally {
    await releaseProjectIssueLease(env.DB, lease);
  }
}

export async function changeIssue(env: Env, ownerId: string, issueId: string, expectedRevision: number, change: IssueChange, soleReport = false): Promise<IssueChangeResult> {
  const issue = await getIssueGroup(env.DB, issueId, ownerId);
  if (!issue) throw new IssueGroupError('Issue not found.', 404);
  if (issue.id !== issueId) throw new IssueGroupError('This issue was merged. Refresh and retry.');
  if ('refresh' in change) await refreshIssueAnalysis(env, ownerId, issue, expectedRevision);
  else await changeIssueStatus(env, ownerId, issue, expectedRevision, change, soleReport);
  const updated = (await getIssueGroup(env.DB, issue.id, ownerId))!;
  return { issue: publicIssue(updated), ...('refresh' in change ? { queued: await queueIssueRefresh(env, updated) } : {}) };
}

async function explainStructureConflict<T>(db: D1Database, ownerId: string, issueIds: string[], change: () => Promise<T>): Promise<T> {
  try {
    return await change();
  } catch (error) {
    if (!(error instanceof IssueGroupError) || error.status !== 409) throw error;
    const issue = await getIssueGroup(db, issueIds[0], ownerId);
    const blocker = issue ? await findIssueBlocker(db, { projectId: issue.project_id, issueIds }, ['run', 'link', 'analysis']) : null;
    throw blocker ? new IssueGroupError(blocker) : error;
  }
}

export async function mergeIssues(
  env: Env,
  ownerId: string,
  sourceIssueId: string,
  targetIssueId: string,
  expectedSourceRevision: number,
  expectedTargetRevision: number
): Promise<IssueChangeResult & { queued: boolean }> {
  const issue = await explainStructureConflict(env.DB, ownerId, [sourceIssueId, targetIssueId], () => mergeIssueGroups(env.DB, { ownerId, sourceIssueId, targetIssueId, expectedSourceRevision, expectedTargetRevision }));
  return { issue: publicIssue(issue), queued: await queueIssueRefresh(env, issue) };
}

export async function splitIssue(env: Env, ownerId: string, issueId: string, expectedRevision: number, submissionIds: string[]): Promise<IssueSplitOutcome> {
  const result = await explainStructureConflict(env.DB, ownerId, [issueId], () => splitIssueGroup(env.DB, { ownerId, issueId, expectedRevision, submissionIds }));
  const sourceQueued = await queueIssueRefresh(env, result.source);
  const createdQueued = await queueIssueRefresh(env, result.created);
  return { source: publicIssue(result.source), created: publicIssue(result.created), sourceQueued, createdQueued, queued: sourceQueued && createdQueued };
}
