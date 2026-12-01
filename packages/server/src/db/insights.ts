import type { D1Database } from '@cloudflare/workers-types';

export async function loadTrendSeries(db: D1Database, ownerId: string, project: string | null, days: number, startIso: string): Promise<Array<{ date: string; count: number }>> {
  const projectClause = project ? ' AND submissions.project = ?' : '';
  const args = project ? [ownerId, project, startIso] : [ownerId, startIso];
  const trendRes = (await db.prepare(
    `SELECT substr(submissions.created_at, 1, 10) AS date, COUNT(1) AS count FROM submissions JOIN projects ON projects.id = submissions.project
       WHERE projects.owner_id = ?${projectClause} AND submissions.created_at >= ? GROUP BY date ORDER BY date ASC`
  )
    .bind(...args)
    .all()) as { results: Array<{ date: string; count: number }> };
  return trendRes.results;
}

export async function loadTopUrls(db: D1Database, ownerId: string, project: string | null): Promise<Array<{ url: string; count: number }>> {
  const projectClause = project ? ' AND submissions.project = ?' : '';
  const args = project ? [ownerId, project] : [ownerId];
  const urlRes = (await db.prepare(
    `SELECT json_extract(context, '$.url') AS url, COUNT(1) AS c FROM submissions JOIN projects ON projects.id = submissions.project
       WHERE projects.owner_id = ?${projectClause} AND json_extract(context, '$.url') IS NOT NULL GROUP BY url ORDER BY c DESC LIMIT 8`
  )
    .bind(...args)
    .all()) as { results: Array<{ url: string; c: number }> };
  return urlRes.results.map((r) => ({ url: r.url, count: Number(r.c) }));
}

export async function loadConsoleIssueCount(db: D1Database, ownerId: string, project: string | null): Promise<number> {
  const projectClause = project ? ' AND submissions.project = ?' : '';
  const args = project ? [ownerId, project] : [ownerId];
  const consoleRes = (await db.prepare(
    `SELECT COUNT(DISTINCT submissions.id) AS c FROM submissions, json_each(json_extract(context, '$.console')) je JOIN projects ON projects.id = submissions.project
       WHERE projects.owner_id = ?${projectClause} AND je.value ->> '$.level' IN ('error', 'warn')`
  )
    .bind(...args)
    .first()) as { c?: number } | null;
  return Number(consoleRes?.c ?? 0);
}

export async function loadDistillationCounts(db: D1Database, ownerId: string, project: string | null): Promise<{ undistilled: number; total: number }> {
  const projectClause = project ? ' AND submissions.project = ?' : '';
  const args = project ? [ownerId, project] : [ownerId];
  const undRes = (await db.prepare(
    `SELECT COUNT(*) AS c FROM submissions JOIN projects ON projects.id = submissions.project WHERE projects.owner_id = ?${projectClause} AND distilled IS NULL`
  )
    .bind(...args)
    .first()) as { c?: number } | null;
  const totalRes = (await db.prepare(
    `SELECT COUNT(*) AS c FROM submissions JOIN projects ON projects.id = submissions.project WHERE projects.owner_id = ?${projectClause}`
  )
    .bind(...args)
    .first()) as { c?: number } | null;
  return { undistilled: Number(undRes?.c ?? 0), total: Number(totalRes?.c ?? 0) };
}

export async function loadRecentFailures(db: D1Database, ownerId: string, project: string | null): Promise<Array<{ id: string; project: string; error: string | null; created_at: string }>> {
  const projectClause = project ? ' AND submissions.project = ?' : '';
  const args = project ? [ownerId, project] : [ownerId];
  const failRes = (await db.prepare(
    `SELECT submissions.id, projects.name AS project, distill_error AS error, submissions.created_at AS created_at
       FROM submissions JOIN projects ON projects.id = submissions.project
       WHERE projects.owner_id = ?${projectClause} AND distill_state = 'failed'
       ORDER BY submissions.created_at DESC LIMIT 10`
  )
    .bind(...args)
    .all()) as { results: Array<{ id: string; project: string; error: string | null; created_at: string }> };
  return failRes.results.map((r) => ({ id: r.id, project: r.project, error: r.error ?? null, created_at: r.created_at }));
}

export async function loadProjectHealth(db: D1Database, ownerId: string, project: string | null, healthStart: string): Promise<Array<{ id: string; name: string; total: number; open: number; last7: Array<{ date: string; count: number }>; categories: Record<string, number> }>> {
  const projectClause = project ? ' AND submissions.project = ?' : '';
  const args = project ? [ownerId, project] : [ownerId];
  const projRes = (await db.prepare(
    `SELECT projects.id AS id, projects.name AS name, COUNT(submissions.id) AS total,
         SUM(CASE WHEN submissions.status = 'new' THEN 1 ELSE 0 END) AS open
       FROM submissions JOIN projects ON projects.id = submissions.project
       WHERE projects.owner_id = ?${projectClause}
       GROUP BY projects.id, projects.name`
  )
    .bind(...args)
    .all()) as { results: Array<{ id: string; name: string; total: number; open: number | null }> };
  const projTrendRes = (await db.prepare(
    `SELECT projects.id AS project, substr(submissions.created_at, 1, 10) AS date, COUNT(1) AS c
       FROM submissions JOIN projects ON projects.id = submissions.project
       WHERE projects.owner_id = ?${projectClause} AND submissions.created_at >= ?
       GROUP BY projects.id, date ORDER BY date ASC`
  )
    .bind(...args, healthStart)
    .all()) as { results: Array<{ project: string; date: string; c: number }> };
  const projCatRes = (await db.prepare(
    `SELECT projects.id AS project, COALESCE(json_extract(submissions.distilled, '$.category'), 'undistilled') AS category, COUNT(1) AS c
       FROM submissions JOIN projects ON projects.id = submissions.project
       WHERE projects.owner_id = ?${projectClause}
       GROUP BY projects.id, category`
  )
    .bind(...args)
    .all()) as { results: Array<{ project: string; category: string; c: number }> };
  return { projects: projRes.results, trends: projTrendRes.results, categories: projCatRes.results } as unknown as Array<{ id: string; name: string; total: number; open: number; last7: Array<{ date: string; count: number }>; categories: Record<string, number> }>;
}

export async function loadRecurringIssues(db: D1Database, ownerId: string, project: string | null): Promise<Array<{ title: string; count: number; latest_at: string }>> {
  const projectClause = project ? ' AND submissions.project = ?' : '';
  const args = project ? [ownerId, project] : [ownerId];
  const recRes = (await db.prepare(
    `SELECT lower(trim(json_extract(submissions.distilled, '$.title'))) AS title,
         COUNT(1) AS c, MAX(submissions.created_at) AS latest
       FROM submissions JOIN projects ON projects.id = submissions.project
       WHERE projects.owner_id = ?${projectClause}
         AND json_extract(submissions.distilled, '$.title') IS NOT NULL
       GROUP BY title HAVING COUNT(1) >= 2 ORDER BY c DESC LIMIT 8`
  )
    .bind(...args)
    .all()) as { results: Array<{ title: string; c: number; latest: string }> };
  return recRes.results.map((r) => ({ title: String(r.title), count: Number(r.c), latest_at: String(r.latest) }));
}
