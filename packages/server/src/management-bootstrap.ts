import { Hono } from 'hono';
import type { Env } from './types';
import type { Auth } from './auth';
import { requireOwner, sessionGuard } from './dashboard';
import type { SessionVars } from './dashboard';
import { cleanupExpiredBootstrapTokens, consumeBootstrapToken, createBootstrapToken, resolveLiveBootstrapOwner } from './db/management-bootstrap';
import { createManagementKey } from './db/management-keys';
import { mintRateLimit } from './management-keys';
import { recordAudit } from './db/management-audit';
import { parseDomains } from './config';

const ST_BEARER_RE = /^Bearer (st_[0-9a-f]{48})$/;
const INTENT_MAX = 500;

export function bootstrapRoutes(auth?: Auth): Hono<{ Bindings: Env; Variables: SessionVars }> {
  const r = new Hono<{ Bindings: Env; Variables: SessionVars }>();
  const guard = sessionGuard(auth);

  r.post('/management/bootstrap', guard, requireOwner, mintRateLimit, async (c) => {
    let body: unknown = null;
    try {
      body = await c.req.json();
    } catch {
      body = null;
    }
    const rawIntent = (body as { intent?: unknown } | null)?.intent;
    const intent = typeof rawIntent === 'string' && rawIntent.trim() !== '' ? rawIntent.trim().slice(0, INTENT_MAX) : null;
    const minted = await createBootstrapToken(c.env.DB, c.get('session').user.id, intent);
    return c.json({ token: minted.key, expiresAt: minted.expiresAt }, 201);
  });

  r.post('/v1/bootstrap', async (c) => {
    const header = c.req.header('authorization') ?? '';
    const match = ST_BEARER_RE.exec(header.trim());
    if (!match) return c.json({ error: 'unauthorized' }, 401);
    const ownerId = await resolveLiveBootstrapOwner(c.env.DB, match[1]);
    if (!ownerId) return c.json({ error: 'unauthorized' }, 401);
    const { success } = await c.env.BOOTSTRAP_LIMITER.limit({ key: ownerId });
    if (!success) return c.json({ error: 'rate limited' }, 429);
    const consumed = await consumeBootstrapToken(c.env.DB, match[1]);
    if (!consumed) return c.json({ error: 'unauthorized' }, 401);
    const triage = consumed.intent === null;
    const date = new Date().toISOString().slice(0, 10);
    const minted = triage
      ? await createManagementKey(c.env.DB, consumed.ownerId, `agent triage ${date}`, true, true)
      : await createManagementKey(c.env.DB, consumed.ownerId, `agent setup ${date}`);
    const cleanup = cleanupExpiredBootstrapTokens(c.env.DB);
    try {
      c.executionCtx.waitUntil(cleanup);
    } catch {
      void cleanup;
    }
    await recordAudit(c.env.DB, null, 'bootstrap.consumed', consumed.id, {});
    await recordAudit(c.env.DB, minted.id, 'key.minted', minted.id, { name: minted.name, readonly: minted.readonly, scope: minted.scope });
    const projects = (await c.env.DB.prepare('SELECT id, name, domains FROM projects WHERE owner_id = ? ORDER BY name')
      .bind(consumed.ownerId)
      .all()) as { results: Array<{ id: string; name: string; domains: string | null }> };
    return c.json({
      key: minted.key,
      readonly: minted.readonly,
      scope: minted.scope,
      account: { projects: projects.results.map((project) => ({ id: project.id, name: project.name, domains: parseDomains(project.domains) })) }
    });
  });

  return r;
}
