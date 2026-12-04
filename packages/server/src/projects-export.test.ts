import { describe, expect, it, vi } from 'vitest';
import { projectsRouter } from './projects';
import type { Env } from './types';

const session = { user: { id: 'u1', email: 'a@x.test' }, session: { id: 's1', expiresAt: new Date() } };
const auth = { api: { getSession: vi.fn().mockResolvedValue(session) } } as never;

const projectRow = {
  id: 'p1',
  name: 'Atlas',
  created_at: '2026-08-01T00:00:00.000Z',
  domains: 'app.example.com',
  archived: 0,
  ai_settings: '{"default":"openai/gpt-4o-mini"}',
  distill_enabled: 1,
  show_branding: 1,
  widget_theme: null,
  webhook_url: 'https://hook.example.com/in',
  notify_new: 1,
  notify_high_severity: 0,
  notify_failed_distill: 1,
  turnstile_sitekey: 'sk-1',
  turnstile_source: 'auto',
  turnstile_mode: 'invisible',
  github_repo: 'owner/repo',
  github_labels: 'bug,ui',
  linear_team_id: 'lin_1',
  merge_detection: 0,
  mark_shipped_on_merge: 0
};

const submissionRow = {
  id: 's1',
  client_key: 'tok_a',
  raw: 'checkout broken',
  context: '{"url":"https://app.example.com/cart","screenshotRef":"shots/p1/a.png"}',
  distilled: '{"title":"Checkout fails","category":"bug","severity":"high"}',
  distill_state: 'done',
  distill_error: null,
  status: 'new',
  raised_ref: null,
  created_at: '2026-09-01T10:00:00.000Z'
};

const uploadRows = [
  { ref: 'shots/p1/a.png', kind: 'shots', size: 1234, submission_id: 's1', created_at: '2026-09-01T10:00:01.000Z' },
  { ref: 'replays/p1/a.json', kind: 'replays', size: 4321, submission_id: 's1', created_at: '2026-09-01T10:00:02.000Z' }
];

function makeEnv(
  overrides: Partial<Env> = {},
  rows: Record<string, Record<string, unknown> | Array<Record<string, unknown>> | null> = {}
) {
  const calls: Array<{ sql: string; args: unknown[] }> = [];
  const db = {
    prepare(sql: string) {
      return {
        bind(...args: unknown[]) {
          return {
            async run() {
              calls.push({ sql, args });
              return { meta: { changes: 0 } };
            },
            async first() {
              calls.push({ sql, args });
              const hit = Object.entries(rows).find(([key]) => sql.includes(key));
              const val = hit?.[1];
              return (Array.isArray(val) ? null : (val ?? null)) as Record<string, unknown> | null;
            },
            async all() {
              calls.push({ sql, args });
              const hit = Object.entries(rows).find(([key]) => sql.includes(key));
              const val = hit?.[1];
              if (Array.isArray(val)) return { results: val as Array<Record<string, unknown>> };
              return { results: [] };
            }
          };
        }
      };
    }
  };
  const screenshots = {
    async head(ref: string) {
      return { key: ref, size: 1234, httpMetadata: { contentType: ref.endsWith('.json') ? 'application/json' : 'image/png' } };
    },
    ...(overrides.SCREENSHOTS as object | undefined)
  };
  return {
    env: { DB: db, SCREENSHOTS: screenshots, ...overrides, calls } as unknown as Env & { calls: Array<{ sql: string; args: unknown[] }> },
    calls
  };
}

interface ExportBody {
  version: number;
  exportedAt: string;
  project: {
    id: string;
    name: string;
    createdAt: string;
    domains: string[];
    archived: boolean;
    notifications: { notifyNew: boolean; notifyHighSeverity: boolean; notifyFailedDistill: boolean; notifyEveryReport: boolean };
    settings: Record<string, unknown>;
  };
  submissions: Array<{
    id: string;
    raw: string;
    context: Record<string, unknown>;
    distillation: Record<string, unknown> | null;
    distillState: string;
    status: string;
    createdAt: string;
  }>;
  media: Array<{
    key: string;
    kind: string;
    size: number;
    contentType: string;
    createdAt: string;
    submissionId: string | null;
    fetchPath: string | null;
    available: boolean;
  }>;
}

describe('GET /api/projects/:id/export', () => {
  it('returns the full project dump for the owner', async () => {
    const { env } = makeEnv({}, {
      'FROM projects': projectRow,
      'FROM submissions': [submissionRow],
      'FROM uploads': uploadRows
    });
    const res = await projectsRouter(auth as never).request('/projects/p1/export', {}, env);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(res.headers.get('content-disposition')).toContain('attachment');
    const body = (await res.json()) as ExportBody;
    expect(body.version).toBe(1);
    expect(body.project.id).toBe('p1');
    expect(body.project.name).toBe('Atlas');
    expect(body.project.domains).toEqual(['app.example.com']);
    expect(body.project.archived).toBe(false);
    expect(body.project.notifications).toEqual({ notifyNew: true, notifyHighSeverity: false, notifyFailedDistill: true, notifyEveryReport: true });
    expect(body.project.settings.webhookUrl).toBe('https://hook.example.com/in');
    expect(body.project.settings.aiSettings).toEqual({ default: 'openai/gpt-4o-mini' });
    expect(body.project.settings.fixMerges).toEqual({ detect: false, markShipped: false });
    expect(body.submissions).toHaveLength(1);
    expect(body.submissions[0].raw).toBe('checkout broken');
    expect(body.submissions[0].context.url).toBe('https://app.example.com/cart');
    expect(body.submissions[0].distillation?.title).toBe('Checkout fails');
    expect(body.submissions[0].distillState).toBe('done');
    expect(body.media).toHaveLength(2);
    const shot = body.media.find((m) => m.kind === 'shots')!;
    expect(shot.key).toBe('shots/p1/a.png');
    expect(shot.contentType).toBe('image/png');
    expect(shot.size).toBe(1234);
    expect(shot.available).toBe(true);
    expect(shot.fetchPath).toBe('/api/screenshot/s1');
    const replay = body.media.find((m) => m.kind === 'replays')!;
    expect(replay.fetchPath).toBe('/api/replay/s1');
  });

  it('scopes every query to the session owner and project', async () => {
    const { env, calls } = makeEnv({}, {
      'FROM projects': projectRow,
      'FROM submissions': [],
      'FROM uploads': []
    });
    await projectsRouter(auth as never).request('/projects/p1/export', {}, env);
    const projectQuery = calls.find((c) => c.sql.includes('FROM projects'))!;
    expect(projectQuery.args).toEqual(['p1', 'u1']);
    const submissionsQuery = calls.find((c) => c.sql.includes('FROM submissions'))!;
    expect(submissionsQuery.args).toEqual(['p1']);
  });

  it('returns 404 when the project is unknown or not owned', async () => {
    const { env } = makeEnv({}, { 'FROM projects': null });
    const res = await projectsRouter(auth as never).request('/projects/nope/export', {}, env);
    expect(res.status).toBe(404);
    expect((await res.json()) as { error: string }).toEqual({ error: 'not found' });
  });

  it('exports cleanly for a project with no submissions or uploads', async () => {
    const { env } = makeEnv({}, { 'FROM projects': projectRow, 'FROM submissions': [], 'FROM uploads': [] });
    const res = await projectsRouter(auth as never).request('/projects/p1/export', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as ExportBody;
    expect(body.submissions).toEqual([]);
    expect(body.media).toEqual([]);
    expect(body.project.id).toBe('p1');
  });

  it('marks media unavailable when R2 head fails but still exports text data', async () => {
    const { env } = makeEnv(
      { SCREENSHOTS: { async head() { throw new Error('r2 down'); } } as unknown as Env['SCREENSHOTS'] },
      { 'FROM projects': projectRow, 'FROM submissions': [submissionRow], 'FROM uploads': uploadRows }
    );
    const res = await projectsRouter(auth as never).request('/projects/p1/export', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as ExportBody;
    expect(body.submissions).toHaveLength(1);
    expect(body.media).toHaveLength(2);
    for (const m of body.media) {
      expect(m.available).toBe(false);
      expect(m.key).toBeTruthy();
      expect(m.size).toBeGreaterThan(0);
      expect(m.fetchPath).toBeTruthy();
    }
  });

  it('processes media in bounded batches and degrades per-entry on R2 head failures', async () => {
    const manyUploads = Array.from({ length: 120 }, (_, i) => ({
      ref: `shots/p1/u${i}.png`,
      kind: 'shots',
      size: 100 + i,
      submission_id: 's1',
      created_at: '2026-09-01T10:00:01.000Z'
    }));
    let active = 0;
    let maxActive = 0;
    const screenshots = {
      async head(ref: string) {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await new Promise((resolve) => setTimeout(resolve, 1));
        active -= 1;
        if (ref.endsWith('u7.png')) throw new Error('r2 down');
        return { key: ref, size: 2000, httpMetadata: { contentType: 'image/png' } };
      }
    };
    const { env } = makeEnv(
      { SCREENSHOTS: screenshots as unknown as Env['SCREENSHOTS'] },
      { 'FROM projects': projectRow, 'FROM submissions': [], 'FROM uploads': manyUploads }
    );
    const res = await projectsRouter(auth as never).request('/projects/p1/export', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as ExportBody;
    expect(body.media).toHaveLength(120);
    expect(maxActive).toBeGreaterThan(1);
    expect(maxActive).toBeLessThanOrEqual(50);
    const failed = body.media.find((m) => m.key === 'shots/p1/u7.png')!;
    expect(failed.available).toBe(false);
    expect(body.media.filter((m) => m.available)).toHaveLength(119);
  });

  it('marks media unavailable when the R2 object is gone', async () => {
    const { env } = makeEnv(
      { SCREENSHOTS: { async head() { return null; } } as unknown as Env['SCREENSHOTS'] },
      { 'FROM projects': projectRow, 'FROM submissions': [], 'FROM uploads': uploadRows }
    );
    const res = await projectsRouter(auth as never).request('/projects/p1/export', {}, env);
    const body = (await res.json()) as ExportBody;
    expect(body.media.every((m) => m.available === false)).toBe(true);
  });

  it('tolerates malformed context and distilled JSON', async () => {
    const { env } = makeEnv({}, {
      'FROM projects': projectRow,
      'FROM submissions': [{ ...submissionRow, context: '{nope', distilled: 'not json' }],
      'FROM uploads': []
    });
    const res = await projectsRouter(auth as never).request('/projects/p1/export', {}, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as ExportBody;
    expect(body.submissions[0].context).toEqual({});
    expect(body.submissions[0].distillation).toBeNull();
  });
});
