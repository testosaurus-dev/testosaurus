import { Hono } from 'hono';
import { authorizeCodingRun, claimCodingRun } from './coding-auth';
import { CodingError, loadCodingRun, publicCodingRun, readBoundedJson } from './coding-common';
import { runCodingGatewayCall } from './coding-gateway';
import { completeCodingRun } from './coding-publish';
import { codingRouteError } from './coding-runs';
import type { Env } from './types';

export function codingRunnerRoutes(): Hono<{ Bindings: Env }> {
  const r = new Hono<{ Bindings: Env }>();
  r.post('/:id/:action', async (c) => {
    try {
      const bearer = /^Bearer (.+)$/.exec(c.req.header('authorization') ?? '')?.[1] ?? '';
      const action = c.req.param('action');
      const id = c.req.param('id');
      if (action === 'claim') {
        const body = await readBoundedJson<Record<string, unknown>>(new Response(c.req.raw.body), 4096);
        if (typeof body.githubRunId !== 'string') throw new CodingError('githubRunId is required');
        return c.json(await claimCodingRun(c.env, id, bearer, body.githubRunId));
      }
      await authorizeCodingRun(c.env, id, bearer);
      const body = await readBoundedJson<Record<string, unknown>>(new Response(c.req.raw.body), action === 'complete' ? 524_288 : 147_456);
      if (action === 'gateway') return c.json(await runCodingGatewayCall(c.env, id, body));
      if (action === 'complete') return c.json({ run: publicCodingRun(await completeCodingRun(c.env, id, body)) });
      if (action === 'progress') {
        if (!['investigating', 'editing', 'testing'].includes(String(body.status))) throw new CodingError('Invalid progress status');
        await c.env.DB.prepare("UPDATE coding_runs SET status = ?, updated_at = ? WHERE id = ? AND refunded = 0 AND status IN ('investigating','editing','testing')").bind(body.status, new Date().toISOString(), id).run();
        return c.json({ run: publicCodingRun(await loadCodingRun(c.env, id)) });
      }
      throw new CodingError('Runner action not found', 404);
    } catch (error) {
      return codingRouteError(c, error);
    }
  });
  return r;
}
