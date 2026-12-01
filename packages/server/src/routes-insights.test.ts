import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { Hono } from 'hono';
import type { Insights } from './dashboard-app/api';
import { mountInsightsRoutes } from './routes-insights';
import { createTestD1 } from './test-env';
import type { Env, SessionVars } from './types';

describe('recurring issues in insights', () => {
  let db: D1Database;
  let app: Hono<{ Bindings: Env; Variables: SessionVars }>;

  beforeAll(async () => {
    db = await createTestD1();
    const now = new Date().toISOString();
    for (const id of ['workspace', 'other-workspace']) {
      await db.prepare('INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)')
        .bind(id, id, `${id}@example.com`, now, now).run();
    }
    for (const [id, owner, name] of [['p1', 'workspace', 'Web app'], ['p2', 'workspace', 'Mobile app'], ['foreign', 'other-workspace', 'Foreign app']]) {
      await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind(id, owner, name, now).run();
    }
    app = new Hono<{ Bindings: Env; Variables: SessionVars }>();
    app.use('*', async (c, next) => {
      c.set('workspaceId', 'workspace');
      c.set('workspaceRole', 'owner');
      await next();
    });
    mountInsightsRoutes(app);
  });

  beforeEach(async () => {
    await db.prepare('DELETE FROM submissions').run();
    await db.prepare('DELETE FROM issue_groups').run();
  });

  async function addIssue(id: string, options: { project?: string; title?: string | null; representative?: string | null; mergedInto?: string | null } = {}): Promise<void> {
    const now = new Date().toISOString();
    await db.prepare('INSERT INTO issue_groups (id, project_id, representative_submission_id, distilled, distill_state, created_at, last_seen_at, merged_into_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, options.project ?? 'p1', options.representative ?? null, options.title === null ? null : JSON.stringify({ title: options.title ?? id, category: 'bug', severity: 'high', summary: 'x', steps: [] }), 'done', now, now, options.mergedInto ?? null).run();
  }

  async function addReport(id: string, issue: string | null, options: { project?: string; title?: string; createdAt?: string } = {}): Promise<void> {
    await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, distilled, distill_state, status, created_at, issue_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, options.project ?? 'p1', 'app-token', 'raw text', JSON.stringify({ console: [] }), options.title ? JSON.stringify({ title: options.title }) : null, 'done', 'new', options.createdAt ?? new Date().toISOString(), issue).run();
  }

  async function recurring(query = ''): Promise<Insights['recurring']> {
    const response = await app.request(`/insights${query}`, {}, { DB: db } as Env);
    expect(response.status).toBe(200);
    return ((await response.json()) as Insights).recurring;
  }

  it('shows one issue for the SAVE10 bug with its stored title and casing, however each report was titled', async () => {
    await addIssue('issue-save10', { title: 'SAVE10 code rejected at checkout', representative: 'r1' });
    await addReport('r1', 'issue-save10', { title: 'save10 code rejected', createdAt: '2026-09-01T10:00:00.000Z' });
    await addReport('r2', 'issue-save10', { title: 'SAVE10 Code Rejected', createdAt: '2026-09-02T10:00:00.000Z' });
    await addReport('r3', 'issue-save10', { title: 'Save10 discount fails', createdAt: '2026-09-03T10:00:00.000Z' });
    expect(await recurring()).toEqual([
      { id: 'r1', issue_id: 'issue-save10', title: 'SAVE10 code rejected at checkout', count: 3, latest_at: '2026-09-03T10:00:00.000Z' }
    ]);
  });

  it('ranks issues by report count and leaves out single-report, merged, untitled and foreign issues', async () => {
    await addIssue('big', { title: 'Checkout Freezes', representative: 'b1' });
    await addIssue('small', { title: 'Login is slow', representative: 's1' });
    await addIssue('single', { title: 'One-off', representative: 'o1' });
    await addIssue('merged', { title: 'Merged away', representative: 'm1', mergedInto: 'big' });
    await addIssue('untitled', { title: null, representative: 'u1' });
    await addIssue('foreign-issue', { project: 'foreign', title: 'Foreign', representative: 'f1' });
    await addReport('b1', 'big', { createdAt: '2026-09-01T00:00:00.000Z' });
    await addReport('b2', 'big', { createdAt: '2026-09-02T00:00:00.000Z' });
    await addReport('b3', 'big', { createdAt: '2026-09-03T00:00:00.000Z' });
    await addReport('s1', 'small', { createdAt: '2026-09-05T00:00:00.000Z' });
    await addReport('s2', 'small', { createdAt: '2026-09-06T00:00:00.000Z' });
    await addReport('o1', 'single');
    await addReport('m1', 'merged');
    await addReport('m2', 'merged');
    await addReport('u1', 'untitled');
    await addReport('u2', 'untitled');
    await addReport('f1', 'foreign-issue', { project: 'foreign' });
    await addReport('f2', 'foreign-issue', { project: 'foreign' });
    await addReport('loose', null);
    const rows = await recurring();
    expect(rows.map((row) => [row.issue_id, row.title, row.count])).toEqual([['big', 'Checkout Freezes', 3], ['small', 'Login is slow', 2]]);
  });

  it('limits the list to the selected project and to eight issues', async () => {
    for (let index = 0; index < 10; index += 1) {
      await addIssue(`many-${index}`, { title: `Issue ${index}`, representative: `many-${index}-a` });
      await addReport(`many-${index}-a`, `many-${index}`);
      await addReport(`many-${index}-b`, `many-${index}`);
    }
    await addIssue('mobile', { project: 'p2', title: 'Mobile crash', representative: 'mobile-a' });
    await addReport('mobile-a', 'mobile', { project: 'p2' });
    await addReport('mobile-b', 'mobile', { project: 'p2' });
    expect(await recurring()).toHaveLength(8);
    expect((await recurring('?project=p2')).map((row) => row.title)).toEqual(['Mobile crash']);
  });

  it('opens the oldest report when the issue has no stored representative', async () => {
    await addIssue('headless', { title: 'No representative', representative: null });
    await addReport('h2', 'headless', { createdAt: '2026-09-02T00:00:00.000Z' });
    await addReport('h1', 'headless', { createdAt: '2026-09-01T00:00:00.000Z' });
    expect((await recurring()).map((row) => row.id)).toEqual(['h1']);
  });
});
