import { Hono } from 'hono';
import type { MiddlewareHandler } from 'hono';
import type { Env } from './types';
import type { Auth } from './auth';
import { requireOwner, sessionGuard } from './dashboard';
import type { SessionVars } from './dashboard';
import {
  createManagementKey,
  listManagementKeys,
  resolveManagementKey,
  revokeManagementKey,
  updateManagementKeyLastUsed
} from './db/management-keys';
import type { ManagementKeyInfo, ManagementKeyRow, ManagementKeyScope } from './db/management-keys';
import { recordAudit } from './db/management-audit';
import { recordActivationEvent } from './db/activation';
export type { ManagementKeyInfo };

const BEARER_RE = /^Bearer (sk_[0-9a-f]{48})$/;
const KEY_SCOPES: readonly string[] = ['full', 'readonly', 'triage'];

function requestedScope(body: { scope?: unknown; readonly?: unknown } | null): ManagementKeyScope | null {
  if (body?.scope === undefined) return body?.readonly === true ? 'readonly' : 'full';
  if (typeof body.scope !== 'string' || !KEY_SCOPES.includes(body.scope)) return null;
  if (body.scope === 'full' && body.readonly === true) return null;
  return body.scope as ManagementKeyScope;
}

export function bearerGuard(): MiddlewareHandler<{ Bindings: Env; Variables: { keyInfo: ManagementKeyInfo } }> {
  return async (c, next) => {
    const header = c.req.header('authorization') ?? '';
    const match = BEARER_RE.exec(header.trim());
    if (!match) return c.json({ error: 'unauthorized' }, 401);
    const info = await resolveManagementKey(c.env.DB, match[1]);
    if (!info) return c.json({ error: 'unauthorized' }, 401);
    c.set('keyInfo', info);
    const p = updateManagementKeyLastUsed(c.env.DB, info.id);
    try {
      c.executionCtx.waitUntil(p);
    } catch {
      void p;
    }
    await next();
  };
}

export function managementKeyItem(k: ManagementKeyRow) {
  return {
    id: k.id,
    name: k.name,
    prefix: k.prefix,
    readonly: k.readonly,
    scope: k.scope,
    client: k.client,
    createdAt: k.createdAt,
    lastUsedAt: k.lastUsedAt,
    revokedAt: k.revokedAt
  };
}

export const mintRateLimit: MiddlewareHandler<{ Bindings: Env; Variables: SessionVars }> = async (c, next) => {
  const { success } = await c.env.MINT_LIMITER.limit({ key: c.get('session').user.id });
  if (!success) return c.json({ error: 'rate limited' }, 429);
  await next();
};

export function managementKeysRoutes(auth?: Auth): Hono<{ Bindings: Env; Variables: SessionVars }> {
  const r = new Hono<{ Bindings: Env; Variables: SessionVars }>();
  const guard = sessionGuard(auth);
  r.use('/management/keys/*', guard);

  r.get('/management/keys', requireOwner, async (c) => {
    const ownerId = c.get('workspaceId');
    const keys = await listManagementKeys(c.env.DB, ownerId);
    return c.json({ items: keys.map(managementKeyItem) });
  });

  r.post('/management/keys', requireOwner, mintRateLimit, async (c) => {
    let body: unknown = null;
    try {
      body = await c.req.json();
    } catch {
      body = null;
    }
    const name = (body as { name?: unknown } | null)?.name;
    if (typeof name !== 'string' || name.trim() === '') return c.json({ error: 'name required' }, 400);
    const scope = requestedScope(body as { scope?: unknown; readonly?: unknown } | null);
    if (!scope) return c.json({ error: 'invalid scope' }, 400);
    const ownerId = c.get('workspaceId');
    const minted = await createManagementKey(c.env.DB, ownerId, name.trim(), scope !== 'full', scope === 'triage');
    await recordAudit(c.env.DB, minted.id, 'key.minted', minted.id, { name: minted.name, readonly: minted.readonly, ...(scope === 'triage' ? { scope } : {}) });
    try {
      await recordActivationEvent(c.env.DB, { userId: c.get('session').user.id, event: 'mcp_key_created' });
    } catch {
    }
    return c.json(
      { id: minted.id, name: minted.name, key: minted.key, prefix: minted.prefix, readonly: minted.readonly, scope: minted.scope, createdAt: minted.createdAt },
      201
    );
  });

  r.delete('/management/keys/:id', requireOwner, async (c) => {
    const ownerId = c.get('workspaceId');
    const id = c.req.param('id') ?? '';
    const ok = await revokeManagementKey(c.env.DB, ownerId, id);
    if (!ok) return c.json({ error: 'not found' }, 404);
    await recordAudit(c.env.DB, id, 'key.revoked', id, {});
    return c.json({ ok: true });
  });

  return r;
}
