import { beforeAll, describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { Hono } from 'hono';
import { mountInsightsRoutes } from './routes-insights';
import { createTestD1 } from './test-env';
import type { Env, SessionVars } from './types';

interface TrendBody {
  trend: { days: number; series: Array<{ date: string; count: number }> };
  total: number;
}

const DAY = 86_400_000;

describe('insights range', () => {
  let db: D1Database;
  let app: Hono<{ Bindings: Env; Variables: SessionVars }>;
  let today: Date;

  function daysAgo(days: number): string {
    return new Date(today.getTime() - days * DAY + 3_600_000).toISOString();
  }

  beforeAll(async () => {
    db = await createTestD1();
    today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const now = new Date().toISOString();
    await db.prepare('INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)').bind('workspace', 'workspace', 'workspace@example.com', now, now).run();
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('p1', 'workspace', 'Web app', now).run();
    for (const [index, age] of [0, 5, 20, 40, 85, 100].entries()) {
      await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, distill_state, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(`r${index}`, 'p1', 'key', 'raw', JSON.stringify({ console: [] }), 'done', 'new', daysAgo(age)).run();
    }
    app = new Hono<{ Bindings: Env; Variables: SessionVars }>();
    app.use('*', async (c, next) => {
      c.set('workspaceId', 'workspace');
      c.set('workspaceRole', 'owner');
      await next();
    });
    mountInsightsRoutes(app);
  });

  async function insights(query: string): Promise<TrendBody> {
    const response = await app.request(`/insights${query}`, {}, { DB: db } as Env);
    expect(response.status).toBe(200);
    return (await response.json()) as TrendBody;
  }

  const counted = (body: TrendBody) => body.trend.series.reduce((sum, point) => sum + point.count, 0);

  it('returns 90 daily points for days=90, ending today', async () => {
    const body = await insights('?days=90');
    expect(body.trend.days).toBe(90);
    expect(body.trend.series).toHaveLength(90);
    expect(body.trend.series[89].date).toBe(today.toISOString().slice(0, 10));
    expect(body.trend.series[0].date).toBe(new Date(today.getTime() - 89 * DAY).toISOString().slice(0, 10));
    expect(counted(body)).toBe(5);
  });

  it('keeps 7 and 30 days exactly as they were', async () => {
    const week = await insights('?days=7');
    expect(week.trend.days).toBe(7);
    expect(week.trend.series).toHaveLength(7);
    expect(counted(week)).toBe(2);
    const month = await insights('?days=30');
    expect(month.trend.days).toBe(30);
    expect(month.trend.series).toHaveLength(30);
    expect(counted(month)).toBe(3);
    const fallback = await insights('');
    expect(fallback.trend).toEqual(month.trend);
  });

  it('clamps outside 7 to 90', async () => {
    expect((await insights('?days=500')).trend.series).toHaveLength(90);
    expect((await insights('?days=91')).trend.series).toHaveLength(90);
    expect((await insights('?days=3')).trend.series).toHaveLength(7);
    expect((await insights('?days=45')).trend.series).toHaveLength(45);
    expect((await insights('?days=abc')).trend.series).toHaveLength(30);
  });
});
