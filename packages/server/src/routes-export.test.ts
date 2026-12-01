// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import { mountExportRoutes } from './routes-export';
import type { Env, SessionVars } from './types';

const session = { user: { id: 'u1', email: 'a@x.test' }, session: { id: 's1', expiresAt: new Date() } };

function makeEnv(rows: Array<Record<string, unknown>> = []) {
  const calls: Array<{ sql: string; args: unknown[] }> = [];
  const db = {
    prepare(sql: string) {
      return {
        bind(...args: unknown[]) {
          return {
            async run() {
              calls.push({ sql, args });
              return { meta: { changes: 1 } };
            },
            async all() {
              calls.push({ sql, args });
              return { results: rows };
            }
          };
        }
      };
    }
  };
  return { env: { DB: db } as unknown as Env, calls };
}

function buildApp(): Hono<{ Bindings: Env; Variables: SessionVars }> {
  const app = new Hono<{ Bindings: Env; Variables: SessionVars }>();
  app.use('*', async (c, next) => {
    c.set('session', session as never);
    c.set('workspaceId', session.user.id);
    c.set('workspaceRole', 'owner');
    await next();
  });
  mountExportRoutes(app);
  return app;
}

describe('GET /api/export', () => {
  it('streams ndjson with the attachment header', async () => {
    const { env } = makeEnv([
      { id: 's1', project: 'p1', project_name: 'Atlas', raw: 'r', context: '{}', distilled: null, distill_state: 'pending', status: 'new', created_at: '2026-09-01T10:00:00.000Z' }
    ]);
    const res = await buildApp().request('/export', {}, env);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/x-ndjson');
    const text = await res.text();
    const lines = text.split('\n').filter((l) => l.trim().length > 0);
    expect(lines.length).toBe(1);
    expect(JSON.parse(lines[0]).project).toBe('Atlas');
  });

  it('applies the same filters as the submissions list', async () => {
    const { env, calls } = makeEnv([]);
    const res = await buildApp().request('/export?project=p1&severity=high&category=bug&status=new&q=checkout&from=2026-09-01&to=2026-09-04', {}, env);
    expect(res.status).toBe(200);
    const sql = calls[0]?.sql ?? '';
    expect(sql).toContain("submissions.project = ?");
    expect(sql).toContain("json_extract(distilled, '$.severity') = ?");
    expect(sql).toContain("json_extract(distilled, '$.category') = ?");
    expect(sql).toContain("status = ?");
    expect(sql).toContain('instr(lower(submissions.raw),lower(?)) > 0');
    expect(sql).toContain('created_at >=');
    expect(sql).toContain('created_at <=');
    const args = calls[0]?.args ?? [];
    expect(args).toContain('high');
    expect(args).toContain('bug');
    expect(args).toContain('new');
    expect(args).toContain('checkout');
  });

  it('scopes to the session owner', async () => {
    const { env, calls } = makeEnv([]);
    await buildApp().request('/export', {}, env);
    expect(calls[0]?.args[0]).toBe('u1');
  });
});
