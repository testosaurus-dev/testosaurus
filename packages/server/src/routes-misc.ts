import type { Hono } from 'hono';
import type { Env } from './types';
import type { SessionVars } from './types';
import { listRecentRateLimits, countProjectsForOnboarding } from './db/misc';
import { collectMetrics } from './db/metrics';

export function mountMiscRoutes(r: Hono<{ Bindings: Env; Variables: SessionVars }>) {
  r.get('/ops/rate-limits', async (c) => {
    const events = await listRecentRateLimits(c.env.DB);
    return c.json({ events });
  });

  r.get('/ops/metrics', async (c) => {
    const metrics = await collectMetrics(c.env.DB);
    return c.json(metrics);
  });

  r.get('/onboarding', async (c) => {
    const count = await countProjectsForOnboarding(c.env.DB, c.get('workspaceId'));
    return c.json({ hasProjects: count > 0 });
  });
}
