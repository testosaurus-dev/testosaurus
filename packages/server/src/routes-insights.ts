import type { Hono } from 'hono';
import type { Context } from 'hono';
import type { Env } from './types';
import type { SessionVars } from './types';

type InsightQuery = {
  ownerId: string;
  project: string | null;
  days: number;
  dayStart: Date;
};

function projectClause(project: string | null): string {
  return project ? ' AND submissions.project = ?' : '';
}

function projectArgs(ownerId: string, project: string | null): string[] {
  return project ? [ownerId, project] : [ownerId];
}

async function loadTrendSeries(c: Context<{ Bindings: Env; Variables: SessionVars }>, q: InsightQuery): Promise<Array<{ date: string; count: number }>> {
  const startIso = new Date(q.dayStart.getTime() - (q.days - 1) * 86400000).toISOString();
  const trendRes = (await c.env.DB.prepare(
    `SELECT substr(submissions.created_at, 1, 10) AS date, COUNT(1) AS count FROM submissions JOIN projects ON projects.id = submissions.project
       WHERE projects.owner_id = ?${projectClause(q.project)} AND submissions.created_at >= ? GROUP BY date ORDER BY date ASC`
  )
    .bind(...projectArgs(q.ownerId, q.project), startIso)
    .all()) as { results: Array<{ date: string; count: number }> };
  const byDate = new Map(trendRes.results.map((r) => [r.date, Number(r.count)]));
  const series: Array<{ date: string; count: number }> = [];
  for (let i = q.days - 1; i >= 0; i--) {
    const d = new Date(q.dayStart.getTime() - i * 86400000);
    const key = d.toISOString().slice(0, 10);
    series.push({ date: key, count: byDate.get(key) ?? 0 });
  }
  return series;
}

async function loadTopUrls(c: Context<{ Bindings: Env; Variables: SessionVars }>, q: InsightQuery): Promise<Array<{ url: string; count: number }>> {
  const urlRes = (await c.env.DB.prepare(
    `SELECT json_extract(context, '$.url') AS url, COUNT(1) AS c FROM submissions JOIN projects ON projects.id = submissions.project
       WHERE projects.owner_id = ?${projectClause(q.project)} AND json_extract(context, '$.url') IS NOT NULL GROUP BY url ORDER BY c DESC LIMIT 8`
  )
    .bind(...projectArgs(q.ownerId, q.project))
    .all()) as { results: Array<{ url: string; c: number }> };
  return urlRes.results.map((r) => ({ url: r.url, count: Number(r.c) }));
}

async function loadConsoleIssueCount(c: Context<{ Bindings: Env; Variables: SessionVars }>, q: InsightQuery): Promise<number> {
  const consoleRes = (await c.env.DB.prepare(
    `SELECT COUNT(DISTINCT submissions.id) AS c FROM submissions, json_each(json_extract(context, '$.console')) je JOIN projects ON projects.id = submissions.project
       WHERE projects.owner_id = ?${projectClause(q.project)} AND je.value ->> '$.level' IN ('error', 'warn')`
  )
    .bind(...projectArgs(q.ownerId, q.project))
    .first()) as { c?: number } | null;
  return Number(consoleRes?.c ?? 0);
}

async function loadDistillationCounts(c: Context<{ Bindings: Env; Variables: SessionVars }>, q: InsightQuery): Promise<{ undistilled: number; total: number }> {
  const undRes = (await c.env.DB.prepare(
    `SELECT COUNT(*) AS c FROM submissions JOIN projects ON projects.id = submissions.project WHERE projects.owner_id = ?${projectClause(q.project)} AND distilled IS NULL`
  )
    .bind(...projectArgs(q.ownerId, q.project))
    .first()) as { c?: number } | null;
  const totalRes = (await c.env.DB.prepare(
    `SELECT COUNT(*) AS c FROM submissions JOIN projects ON projects.id = submissions.project WHERE projects.owner_id = ?${projectClause(q.project)}`
  )
    .bind(...projectArgs(q.ownerId, q.project))
    .first()) as { c?: number } | null;
  return { undistilled: Number(undRes?.c ?? 0), total: Number(totalRes?.c ?? 0) };
}

async function loadRecentFailures(c: Context<{ Bindings: Env; Variables: SessionVars }>, q: InsightQuery): Promise<Array<{ id: string; project: string; error: string | null; created_at: string }>> {
  const failRes = (await c.env.DB.prepare(
    `SELECT submissions.id, projects.name AS project, distill_error AS error, submissions.created_at AS created_at
       FROM submissions JOIN projects ON projects.id = submissions.project
       WHERE projects.owner_id = ?${projectClause(q.project)} AND distill_state = 'failed'
       ORDER BY submissions.created_at DESC LIMIT 10`
  )
    .bind(...projectArgs(q.ownerId, q.project))
    .all()) as { results: Array<{ id: string; project: string; error: string | null; created_at: string }> };
  return failRes.results.map((r) => ({ id: r.id, project: r.project, error: r.error ?? null, created_at: r.created_at }));
}

async function loadProjectHealth(c: Context<{ Bindings: Env; Variables: SessionVars }>, q: InsightQuery): Promise<Array<{
  id: string;
  name: string;
  total: number;
  open: number;
  last7: Array<{ date: string; count: number }>;
  categories: Record<string, number>;
}>> {
  const healthStart = new Date(q.dayStart.getTime() - 6 * 86400000).toISOString();
  const projRes = (await c.env.DB.prepare(
    `SELECT projects.id AS id, projects.name AS name, COUNT(submissions.id) AS total,
         SUM(CASE WHEN submissions.status = 'new' THEN 1 ELSE 0 END) AS open
       FROM submissions JOIN projects ON projects.id = submissions.project
       WHERE projects.owner_id = ?${projectClause(q.project)}
       GROUP BY projects.id, projects.name`
  )
    .bind(...projectArgs(q.ownerId, q.project))
    .all()) as { results: Array<{ id: string; name: string; total: number; open: number | null }> };
  const projTrendRes = (await c.env.DB.prepare(
    `SELECT projects.id AS project, substr(submissions.created_at, 1, 10) AS date, COUNT(1) AS c
       FROM submissions JOIN projects ON projects.id = submissions.project
       WHERE projects.owner_id = ?${projectClause(q.project)} AND submissions.created_at >= ?
       GROUP BY projects.id, date ORDER BY date ASC`
  )
    .bind(...projectArgs(q.ownerId, q.project), healthStart)
    .all()) as { results: Array<{ project: string; date: string; c: number }> };
  const projCatRes = (await c.env.DB.prepare(
    `SELECT projects.id AS project, COALESCE(json_extract(submissions.distilled, '$.category'), 'undistilled') AS category, COUNT(1) AS c
       FROM submissions JOIN projects ON projects.id = submissions.project
       WHERE projects.owner_id = ?${projectClause(q.project)}
       GROUP BY projects.id, category`
  )
    .bind(...projectArgs(q.ownerId, q.project))
    .all()) as { results: Array<{ project: string; category: string; c: number }> };
  const healthDates: string[] = [];
  for (let i = 6; i >= 0; i--) healthDates.push(new Date(q.dayStart.getTime() - i * 86400000).toISOString().slice(0, 10));
  const trendByProject = new Map<string, Map<string, number>>();
  for (const r of projTrendRes.results) {
    let m = trendByProject.get(r.project);
    if (!m) { m = new Map(); trendByProject.set(r.project, m); }
    m.set(r.date, Number(r.c));
  }
  const catByProject = new Map<string, Record<string, number>>();
  for (const r of projCatRes.results) {
    const rec = catByProject.get(r.project) ?? {};
    rec[r.category] = Number(r.c);
    catByProject.set(r.project, rec);
  }
  return (projRes.results as Array<{ id: string; name: string; total: number; open: number | null }>).map((p) => ({
    id: p.id,
    name: p.name,
    total: Number(p.total),
    open: Number(p.open ?? 0),
    last7: healthDates.map((d) => ({ date: d, count: trendByProject.get(p.id)?.get(d) ?? 0 })),
    categories: catByProject.get(p.id) ?? {}
  }));
}

type RecurringIssue = { id: string; issue_id: string; title: string; count: number; latest_at: string };

async function loadRecurringIssues(c: Context<{ Bindings: Env; Variables: SessionVars }>, q: InsightQuery): Promise<RecurringIssue[]> {
  const recRes = (await c.env.DB.prepare(
    `SELECT g.id AS issue_id,
         COALESCE(g.representative_submission_id, (SELECT oldest.id FROM submissions oldest WHERE oldest.issue_id = g.id ORDER BY oldest.created_at ASC, oldest.id ASC LIMIT 1)) AS submission_id,
         json_extract(g.distilled, '$.title') AS title,
         COUNT(1) AS c, MAX(occurrence.created_at) AS latest
       FROM issue_groups g
       JOIN projects ON projects.id = g.project_id
       JOIN submissions occurrence ON occurrence.issue_id = g.id AND occurrence.project = g.project_id
       WHERE projects.owner_id = ?${q.project ? ' AND g.project_id = ?' : ''}
         AND g.merged_into_id IS NULL
         AND json_extract(g.distilled, '$.title') IS NOT NULL
       GROUP BY g.id HAVING COUNT(1) >= 2 ORDER BY c DESC, latest DESC, g.id ASC LIMIT 8`
  )
    .bind(...projectArgs(q.ownerId, q.project))
    .all()) as { results: Array<{ issue_id: string; submission_id: string; title: string; c: number; latest: string }> };
  return recRes.results.map((r) => ({ id: String(r.submission_id), issue_id: String(r.issue_id), title: String(r.title), count: Number(r.c), latest_at: String(r.latest) }));
}

async function loadBreakdowns(c: Context<{ Bindings: Env; Variables: SessionVars }>, q: InsightQuery): Promise<{
  categories: Record<string, number>;
  severities: Record<string, number>;
  statuses: Record<string, number>;
}> {
  const startIso = new Date(q.dayStart.getTime() - (q.days - 1) * 86400000).toISOString();
  const catRes = (await c.env.DB.prepare(
    `SELECT COALESCE(json_extract(submissions.distilled, '$.category'), 'undistilled') AS category, COUNT(1) AS c
       FROM submissions JOIN projects ON projects.id = submissions.project
       WHERE projects.owner_id = ?${projectClause(q.project)} AND submissions.created_at >= ?
       GROUP BY category`
  )
    .bind(...projectArgs(q.ownerId, q.project), startIso)
    .all()) as { results: Array<{ category: string; c: number }> };
  const sevRes = (await c.env.DB.prepare(
    `SELECT COALESCE(json_extract(submissions.distilled, '$.severity'), 'undistilled') AS severity, COUNT(1) AS c
       FROM submissions JOIN projects ON projects.id = submissions.project
       WHERE projects.owner_id = ?${projectClause(q.project)} AND submissions.created_at >= ?
       GROUP BY severity`
  )
    .bind(...projectArgs(q.ownerId, q.project), startIso)
    .all()) as { results: Array<{ severity: string; c: number }> };
  const statusRes = (await c.env.DB.prepare(
    `SELECT submissions.status AS status, COUNT(1) AS c
       FROM submissions JOIN projects ON projects.id = submissions.project
       WHERE projects.owner_id = ?${projectClause(q.project)} AND submissions.created_at >= ?
       GROUP BY status`
  )
    .bind(...projectArgs(q.ownerId, q.project), startIso)
    .all()) as { results: Array<{ status: string; c: number }> };
  const toRecord = (rows: Array<{ c: number }>, keys: string[], label: string): Record<string, number> => {
    const record: Record<string, number> = {};
    for (const key of keys) record[key] = 0;
    for (const row of rows as Array<Record<string, unknown>>) record[String(row[label])] = Number(row.c);
    return record;
  };
  return {
    categories: toRecord(catRes.results, ['bug', 'confusing', 'idea', 'other', 'undistilled'], 'category'),
    severities: toRecord(sevRes.results, ['low', 'medium', 'high', 'critical', 'undistilled'], 'severity'),
    statuses: toRecord(statusRes.results, ['new', 'pending', 'failed', 'raised', 'resolved', 'dismissed'], 'status')
  };
}

async function handleInsights(c: Context<{ Bindings: Env; Variables: SessionVars }>): Promise<Response> {
  const q = new URL(c.req.url).searchParams;
  const ownerId = c.get('workspaceId');
  const project = q.get('project');
  const days = Math.min(90, Math.max(7, Math.round(Number(q.get('days')) || 30)));
  const dayStart = new Date();
  dayStart.setUTCHours(0, 0, 0, 0);
  const query: InsightQuery = { ownerId, project, days, dayStart };
  const [trend, urls, consoleIssues, counts, failures, projects, recurring, breakdowns] = await Promise.all([
    loadTrendSeries(c, query),
    loadTopUrls(c, query),
    loadConsoleIssueCount(c, query),
    loadDistillationCounts(c, query),
    loadRecentFailures(c, query),
    loadProjectHealth(c, query),
    loadRecurringIssues(c, query),
    loadBreakdowns(c, query)
  ]);
  return c.json({
    trend: { days, series: trend },
    urls,
    consoleIssues,
    undistilled: counts.undistilled,
    total: counts.total,
    failures,
    projects,
    recurring,
    byCategory: breakdowns.categories,
    bySeverity: breakdowns.severities,
    byStatus: breakdowns.statuses
  });
}

export function mountInsightsRoutes(r: Hono<{ Bindings: Env; Variables: SessionVars }>) {
  r.get('/insights', handleInsights);
}
