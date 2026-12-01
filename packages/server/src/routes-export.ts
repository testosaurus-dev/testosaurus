import { Hono } from 'hono';
import type { Env } from './types';
import type { SessionVars } from './types';
import { buildFilters } from './submission-filters';

export function mountExportRoutes(r: Hono<{ Bindings: Env; Variables: SessionVars }>) {
  r.get('/export', async (c) => {
    const ownerId = c.get('workspaceId');
    const q = new URL(c.req.url).searchParams;
    const { clauses, args } = buildFilters(q, ownerId);
    const rows = (await c.env.DB.prepare(
      [
        'SELECT submissions.id, submissions.project AS project, projects.name AS project_name,',
        'submissions.raw, submissions.context, submissions.distilled, submissions.distill_state, submissions.status, submissions.created_at',
        'FROM submissions JOIN projects ON projects.id = submissions.project',
        'WHERE ' + clauses.join(' AND '),
        'ORDER BY submissions.created_at ASC'
      ].join(' ')
    )
      .bind(...args)
      .all()) as { results: Array<Record<string, unknown>> };
    const encoder = new TextEncoder();
    const body = new ReadableStream({
      start(controller) {
        for (const row of rows.results) {
          const record = {
            id: row.id,
            project: row.project_name ?? row.project,
            raw: row.raw,
            context: JSON.parse(row.context as string),
            distilled: row.distilled ? JSON.parse(row.distilled as string) : null,
            distill_state: row.distill_state ?? null,
            status: row.status,
            created_at: row.created_at
          };
          controller.enqueue(encoder.encode(JSON.stringify(record) + '\n'));
        }
        controller.close();
      }
    });
    return new Response(body, {
      headers: {
        'content-type': 'application/x-ndjson',
        'content-disposition': 'attachment; filename="testosaurus-export.ndjson"'
      }
    });
  });
}
