import type { Hono } from 'hono';
import type { Context } from 'hono';
import type { Env } from './types';
import type { SessionVars } from './types';
import { buildFilters, SORT_COLUMNS } from './submission-filters';
import type { Filters } from './submission-filters';
import { applyStatusTransition, InvalidRaisedRefError, InvalidStatusError } from './submission-status';
import type { SubmissionState } from './submission-status';
import { recordActivationOnce } from './db/activation';
import { deleteIssueEvidence, getIssueForSubmission, getIssueGroup, IssueGroupError, retryIssueObjectDeletes } from './db/issue-groups';
import { changeIssue, publicIssue } from './issue-surface';
import type { IssueGroup } from './issue-group-types';
import { latestFixSummaries } from './db/issue-fixes';
import type { IssueFixSummary } from './db/issue-fixes';

interface SubmissionListItem {
  id?: string;
  issue_id?: string | null;
  issue_revision?: number | null;
  report_count?: number | null;
  project?: string;
  created_at?: string;
  status?: string;
  distill_state?: string;
  raised_ref?: string | null;
  console_issue?: number;
  raw_preview?: string;
  url?: string | null;
  has_screenshot?: number;
  has_replay?: number;
  category?: unknown;
  severity?: unknown;
  title?: unknown;
}

interface SubmissionDetail {
  id?: string;
  project?: string;
  project_name?: string;
  client_key?: string;
  raw?: string;
  context?: string;
  distilled?: string | null;
  distill_state?: string;
  distill_error?: string | null;
  status?: string;
  raised_ref?: string | null;
  created_at?: string;
  issue_id?: string | null;
  grouping_reason?: string | null;
  grouping_locked?: number | null;
  possible_issue_id?: string | null;
}

interface SubmissionRedistill {
  id?: string;
  raw?: string;
  context?: string;
}

interface CountRow {
  total?: number;
  c?: number;
}

interface CategoryCount { category?: unknown; c?: unknown }
interface SeverityCount { severity?: unknown; c?: unknown }
interface ProjectCount { project?: unknown; c?: unknown }
interface StatusCount { status?: unknown; c?: unknown }

interface IdRow { id?: string }
interface RaisedRefRow { raised_ref?: string | null; project?: string | null }
interface RefRow { ref?: string | null }
interface DeletableSubmission { id: string; project: string; context: string }

function where(f: Filters): string {
  return f.clauses.length ? 'WHERE ' + f.clauses.join(' AND ') : '';
}

function toListItem(row: SubmissionListItem, fix: IssueFixSummary | null) {
  return {
    id: row.id,
    issue_id: row.issue_id ?? null,
    issue_revision: row.issue_revision ?? null,
    report_count: Number(row.report_count ?? 1),
    fix_state: fix?.state ?? null,
    fix_agent: fix?.agent ?? null,
    fix_client: fix?.client ?? null,
    fix_checks: fix?.checks ?? null,
    project: row.project,
    created_at: row.created_at,
    status: row.status,
    distill_state: row.distill_state,
    category: row.category ?? null,
    severity: row.severity ?? null,
    title: row.title ?? null,
    raised_ref: row.raised_ref ?? null,
    console_issue: Number(row.console_issue ?? 0) === 1,
    raw_preview: row.raw_preview ?? '',
    url: row.url ?? null,
    has_screenshot: Number(row.has_screenshot ?? 0) === 1,
    has_replay: Number(row.has_replay ?? 0) === 1
  };
}

const reportListCte = `WITH submissions AS (
  SELECT s.id,s.project,s.created_at,s.raw,s.context,s.raised_ref,g.id AS issue_id,g.revision AS issue_revision,
    CASE WHEN g.id IS NULL THEN s.distilled ELSE g.distilled END AS distilled,
    CASE WHEN g.id IS NULL THEN s.status ELSE g.status END AS status,
    CASE WHEN g.id IS NULL THEN s.distill_state ELSE g.distill_state END AS distill_state,
    CASE WHEN g.id IS NULL THEN 1 ELSE (SELECT COUNT(*) FROM main.submissions occurrence WHERE occurrence.issue_id = g.id) END AS report_count
  FROM main.submissions s LEFT JOIN issue_groups g ON g.id = s.issue_id AND g.project_id = s.project
) `;

async function handleSubmissionList(c: Context<{ Bindings: Env; Variables: SessionVars }>): Promise<Response> {
  const q = new URL(c.req.url).searchParams;
  const f = buildFilters(q, c.get('workspaceId'));
  const page = Math.max(1, Number(q.get('page')) || 1);
  const perPage = Math.min(100, Math.max(1, Number(q.get('perPage')) || 25));
  const offset = (page - 1) * perPage;
  const sortExpr = SORT_COLUMNS[q.get('sort') ?? 'created'] ?? SORT_COLUMNS.created;
  const dir = q.get('dir') === 'asc' ? 'ASC' : 'DESC';

  const listSql = reportListCte + [
    'SELECT submissions.id, projects.name AS project, submissions.created_at AS created_at, status, distill_state, raised_ref, issue_id, issue_revision, report_count,',
    `EXISTS (SELECT 1 FROM json_each(submissions.context, '$.console') AS console_entry WHERE json_extract(console_entry.value, '$.level') IN ('error', 'warn')) AS console_issue,`,
    'substr(submissions.raw, 1, 240) AS raw_preview,',
    `json_extract(submissions.context, '$.url') AS url,`,
    `COALESCE(json_extract(submissions.context, '$.screenshotRef'), '') <> '' AS has_screenshot,`,
    `COALESCE(json_extract(submissions.context, '$.replayRef'), '') <> '' AS has_replay,`,
    `json_extract(distilled, '$.category') AS category,`,
    `json_extract(distilled, '$.severity') AS severity,`,
    `json_extract(distilled, '$.title') AS title`,
    'FROM submissions',
    'JOIN projects ON projects.id = submissions.project',
    where(f),
    `ORDER BY ${sortExpr} ${dir}, submissions.created_at DESC, submissions.id DESC LIMIT ? OFFSET ?`
  ].join(' ');
  const listRes = await c.env.DB.prepare(listSql).bind(...f.args, perPage, offset).all();
  const rows = listRes.results as SubmissionListItem[];
  const fixes = await latestFixSummaries(c.env.DB, c.get('workspaceId'), rows.flatMap((row) => (row.issue_id ? [row.issue_id] : [])));
  const items = rows.map((row) => toListItem(row, row.issue_id ? fixes.get(row.issue_id) ?? null : null));

  const totalRes = await c.env.DB
    .prepare(reportListCte + `SELECT COUNT(*) AS total FROM submissions JOIN projects ON projects.id = submissions.project ${where(f)}`)
    .bind(...f.args)
    .first();
  const total = Number((totalRes as CountRow | null)?.total ?? 0);

  const byCategory: Record<string, number> = {};
  const catRes = await c.env.DB
    .prepare(reportListCte + `SELECT COALESCE(json_extract(distilled, '$.category'), 'undistilled') AS category, COUNT(1) AS c FROM submissions JOIN projects ON projects.id = submissions.project ${where(f)} GROUP BY category`)
    .bind(...f.args)
    .all();
  for (const row of catRes.results as CategoryCount[]) byCategory[String(row.category)] = Number(row.c);

  const bySeverity: Record<string, number> = {};
  const sevRes = await c.env.DB
    .prepare(reportListCte + `SELECT COALESCE(json_extract(distilled, '$.severity'), 'undistilled') AS severity, COUNT(1) AS c FROM submissions JOIN projects ON projects.id = submissions.project ${where(f)} GROUP BY severity`)
    .bind(...f.args)
    .all();
  for (const row of sevRes.results as SeverityCount[]) bySeverity[String(row.severity)] = Number(row.c);

  const byProject: Record<string, number> = {};
  const projRes = await c.env.DB
    .prepare(reportListCte + `SELECT projects.id AS project, COUNT(1) AS c FROM submissions JOIN projects ON projects.id = submissions.project ${where(f)} GROUP BY projects.id`)
    .bind(...f.args)
    .all();
  for (const row of projRes.results as ProjectCount[]) byProject[String(row.project)] = Number(row.c);

  const byStatus: Record<string, number> = {};
  const statusRes = await c.env.DB
    .prepare(reportListCte + `SELECT submissions.status AS status, COUNT(1) AS c FROM submissions JOIN projects ON projects.id = submissions.project ${where(f)} GROUP BY submissions.status`)
    .bind(...f.args)
    .all();
  for (const row of statusRes.results as StatusCount[]) byStatus[String(row.status)] = Number(row.c);

  const idsRes = await c.env.DB.prepare(
    reportListCte + `SELECT submissions.id FROM submissions JOIN projects ON projects.id = submissions.project ${where(f)} ORDER BY ${sortExpr} ${dir}, submissions.created_at DESC, submissions.id DESC`
  )
    .bind(...f.args)
    .all();
  const ids = (idsRes.results as IdRow[]).map((row) => String(row.id));

  return c.json({
    items,
    total,
    page,
    perPage,
    stats: { total, byCategory, bySeverity, byProject, byStatus },
    ids
  });
}

async function handleSubmissionDetail(c: Context<{ Bindings: Env; Variables: SessionVars }>): Promise<Response> {
  const row = (await c.env.DB
    .prepare('SELECT submissions.*, projects.name AS project_name FROM submissions JOIN projects ON projects.id = submissions.project WHERE submissions.id = ? AND projects.owner_id = ?')
    .bind(c.req.param('id'), c.get('workspaceId'))
    .first()) as SubmissionDetail | null;
  if (!row) return c.json({ error: 'not found' }, 404);
  const issue = row.issue_id ? await getIssueGroup(c.env.DB, row.issue_id, c.get('workspaceId')) : null;
  const distilled = issue ? issue.distilled : row.distilled;
  return c.json({
    id: row.id,
    project: row.project_name ?? row.project,
    projectId: row.project,
    client_key: row.client_key,
    raw: row.raw,
    context: JSON.parse(row.context as string),
    distilled: distilled ? JSON.parse(distilled) : null,
    distill_state: issue?.distill_state ?? row.distill_state,
    distill_error: issue ? issue.distill_error : row.distill_error ?? null,
    status: issue?.status ?? row.status,
    raised_ref: row.raised_ref ?? null,
    created_at: row.created_at,
    issue: issue ? publicIssue(issue) : null,
    groupingReason: row.grouping_reason ?? null,
    groupingLocked: Boolean(row.grouping_locked),
    possibleIssueId: row.possible_issue_id ?? null
  });
}

async function handleSubmissionReDistill(c: Context<{ Bindings: Env; Variables: SessionVars }, '/submissions/:id/re-distill'>): Promise<Response> {
  const issue = await getIssueForSubmission(c.env.DB, c.req.param('id'), c.get('workspaceId'));
  if (issue) {
    let body: { expectedRevision?: unknown } = {};
    try {
      body = await c.req.json();
    } catch {
    }
    if (typeof body.expectedRevision !== 'number' || !Number.isInteger(body.expectedRevision) || body.expectedRevision < 1) return c.json({ error: 'Current issue revision required. Refresh and retry.' }, 400);
    try {
      return c.json(await changeIssue(c.env, c.get('workspaceId'), issue.id, body.expectedRevision, { refresh: true }));
    } catch (error) {
      if (error instanceof IssueGroupError) return c.json({ error: error.message }, error.status);
      throw error;
    }
  }
  const row = (await c.env.DB
    .prepare('SELECT submissions.id, raw, context FROM submissions JOIN projects ON projects.id = submissions.project WHERE submissions.id = ? AND projects.owner_id = ?')
    .bind(c.req.param('id'), c.get('workspaceId'))
    .first()) as SubmissionRedistill | null;
  if (!row) return c.json({ error: 'not found' }, 404);
  const context = JSON.parse(row.context as string);
  const updated = await c.env.DB.prepare("UPDATE submissions SET distill_state = 'pending', distill_error = NULL WHERE id = ? AND issue_id IS NULL")
    .bind(row.id)
    .run();
  if (updated.meta.changes !== 1) return c.json({ error: 'Report changed or was grouped. Refresh and retry.' }, 409);
  await c.env.DISTILL_QUEUE.send({ id: row.id as string, raw: row.raw as string, context });
  return c.json({ ok: true });
}

function revisionOmitted(expectedRevision: unknown): boolean {
  return expectedRevision === undefined || expectedRevision === null;
}

function groupedStatusRevision(issue: IssueGroup, status: unknown, expectedRevision: unknown): number | 'shared' | null {
  if (revisionOmitted(expectedRevision)) {
    if (status !== 'resolved' && status !== 'dismissed') return null;
    return issue.report_count > 1 ? 'shared' : issue.revision;
  }
  return typeof expectedRevision === 'number' && Number.isInteger(expectedRevision) && expectedRevision >= 1 ? expectedRevision : null;
}

async function handleSubmissionStatus(c: Context<{ Bindings: Env; Variables: SessionVars }, '/submissions/:id/status'>): Promise<Response> {
  let body: unknown = null;
  try { body = await c.req.json(); } catch { body = null; }
  const { status, ref, expectedRevision } = (body ?? {}) as { status?: unknown; ref?: unknown; expectedRevision?: unknown };
  const issue = await getIssueForSubmission(c.env.DB, c.req.param('id'), c.get('workspaceId'));
  if (issue) {
    const revision = groupedStatusRevision(issue, status, expectedRevision);
    if (revision === 'shared') return c.json({ error: 'Report was grouped with other reports. Refresh and retry.' }, 409);
    if (revision === null) return c.json({ error: 'Current issue revision required. Refresh and retry.' }, 400);
    try {
      const result = await changeIssue(c.env, c.get('workspaceId'), issue.id, revision, { status: status as string, ref }, revisionOmitted(expectedRevision));
      if (status === 'resolved') {
        try {
          await recordActivationOnce(c.env.DB, { userId: c.get('session').user.id, projectId: issue.project_id, event: 'first_resolve', meta: { projectId: issue.project_id } });
        } catch {
        }
      }
      return c.json(result);
    } catch (error) {
      if (error instanceof IssueGroupError) return c.json({ error: error.message }, error.status);
      if (error instanceof InvalidStatusError || error instanceof InvalidRaisedRefError) return c.json({ error: error.message }, 400);
      throw error;
    }
  }
  let currentRaisedRef: string | null = null;
  let projectId: string | null = null;
  if (status === 'resolved' || status === 'dismissed') {
    const row = (await c.env.DB
      .prepare('SELECT raised_ref, submissions.project AS project FROM submissions JOIN projects ON projects.id = submissions.project WHERE submissions.id = ? AND projects.owner_id = ?')
      .bind(c.req.param('id'), c.get('workspaceId'))
      .first()) as RaisedRefRow | null;
    if (!row) return c.json({ error: 'not found' }, 404);
    currentRaisedRef = (row.raised_ref as string | null) ?? null;
    projectId = row.project ?? null;
  }
  let next: SubmissionState;
  try {
    next = applyStatusTransition(currentRaisedRef, status as string, ref);
  } catch (err) {
    if (err instanceof InvalidStatusError || err instanceof InvalidRaisedRefError) {
      return c.json({ error: err.message }, 400);
    }
    throw err;
  }
  const res = await c.env.DB
    .prepare('UPDATE submissions SET status = ?, raised_ref = ? WHERE id = ? AND issue_id IS NULL AND project IN (SELECT id FROM projects WHERE owner_id = ?)')
    .bind(next.status, next.raisedRef, c.req.param('id'), c.get('workspaceId'))
    .run();
  if (res.meta.changes === 0) {
    if (await getIssueForSubmission(c.env.DB, c.req.param('id'), c.get('workspaceId'))) return c.json({ error: 'Report was grouped. Refresh and retry.' }, 409);
    return c.json({ error: 'not found' }, 404);
  }
  if (next.status === 'resolved') {
    try {
      await recordActivationOnce(c.env.DB, {
        userId: c.get('session').user.id,
        projectId,
        event: 'first_resolve',
        meta: { projectId }
      });
    } catch {
    }
  }
  return c.json({ ok: true });
}

async function handleSubmissionDelete(c: Context<{ Bindings: Env; Variables: SessionVars }>): Promise<Response> {
  const ownerId = c.get('workspaceId');
  const row = (await c.env.DB.prepare(
    'SELECT id, project, context FROM submissions WHERE id = ? AND project IN (SELECT id FROM projects WHERE owner_id = ?)'
  )
    .bind(c.req.param('id'), ownerId)
    .first()) as DeletableSubmission | null;
  if (!row) return c.json({ error: 'not found' }, 404);
  let refs: string[];
  try {
    refs = (await deleteIssueEvidence(c.env.DB, { projectId: row.project, ownerId, submissionIds: [row.id] })).refs;
  } catch (error) {
    if (error instanceof IssueGroupError) return c.json({ error: error.message }, error.status);
    throw error;
  }
  const objects = await retryIssueObjectDeletes(c.env.DB, c.env.SCREENSHOTS, refs);
  return c.json({ ok: true, ...(objects.pending ? { pendingObjectDeletions: objects.pending } : {}) });
}

async function handleScreenshot(c: Context<{ Bindings: Env; Variables: SessionVars }>): Promise<Response> {
  const row = (await c.env.DB
    .prepare(`SELECT json_extract(context, '$.screenshotRef') AS ref FROM submissions JOIN projects ON projects.id = submissions.project WHERE submissions.id = ? AND projects.owner_id = ?`)
    .bind(c.req.param('id'), c.get('workspaceId'))
    .first()) as RefRow | null;
  const ref = row?.ref as string | null;
  if (!ref) return c.json({ error: 'not found' }, 404);
  const obj = await c.env.SCREENSHOTS.get(ref);
  if (!obj) return c.json({ error: 'not found' }, 404);
  return new Response(obj.body as unknown as BodyInit, { headers: { 'content-type': 'image/png' } });
}

async function handleReplay(c: Context<{ Bindings: Env; Variables: SessionVars }>): Promise<Response> {
  const row = (await c.env.DB
    .prepare(`SELECT json_extract(context, '$.replayRef') AS ref FROM submissions JOIN projects ON projects.id = submissions.project WHERE submissions.id = ? AND projects.owner_id = ?`)
    .bind(c.req.param('id'), c.get('workspaceId'))
    .first()) as RefRow | null;
  const ref = row?.ref as string | null;
  if (!ref) return c.json({ error: 'not found' }, 404);
  const obj = await c.env.SCREENSHOTS.get(ref);
  if (!obj) return c.json({ error: 'not found' }, 404);
  return new Response(obj.body as unknown as BodyInit, { headers: { 'content-type': 'application/json' } });
}

export function mountSubmissionRoutes(r: Hono<{ Bindings: Env; Variables: SessionVars }>) {
  r.get('/submissions', handleSubmissionList);
  r.get('/submissions/:id', handleSubmissionDetail);
  r.post('/submissions/:id/re-distill', handleSubmissionReDistill);
  r.patch('/submissions/:id/status', handleSubmissionStatus);
  r.delete('/submissions/:id', handleSubmissionDelete);
  r.get('/screenshot/:id', handleScreenshot);
  r.get('/replay/:id', handleReplay);
}
