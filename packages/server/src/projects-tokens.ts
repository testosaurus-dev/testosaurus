import type { Hono } from 'hono';
import type { Context } from 'hono';
import type { Env } from './types';
import type { SessionVars } from './dashboard';
import { generateToken } from './tokens';
import { checkOwnership } from './db/projects';
import { createToken, listTokens, findTokenSubmissionStats, updateToken, deleteToken } from './db/tokens';
import { recordActivationEvent } from './db/activation';

function nextTokenName(taken: Set<string>): string {
  let number = 1;
  while (taken.has(`Token ${number}`)) number++;
  return `Token ${number}`;
}

async function handleTokenCreate(c: Context<{ Bindings: Env; Variables: SessionVars }>): Promise<Response> {
  const ownerId = c.get('workspaceId');
  const projectId = c.req.param('id') ?? '';
  if (!await checkOwnership(c.env.DB, projectId, ownerId)) return c.json({ error: 'not found' }, 404);
  let body: unknown = null;
  try { body = await c.req.json(); } catch { body = null; }
  const name = (body as { name?: unknown } | null)?.name;
  const trimmed = typeof name === 'string' ? name.trim() : '';
  const tokenName = trimmed || nextTokenName(new Set((await listTokens(c.env.DB, projectId, ownerId)).map((row) => row.name)));
  const raw = generateToken();
  const token = await createToken(c.env.DB, projectId, raw, tokenName);
  try {
    await recordActivationEvent(c.env.DB, { userId: c.get('session').user.id, projectId, event: 'token_minted' });
  } catch {
  }
  return c.json({ ...token, token: raw }, 201);
}

async function handleTokenList(c: Context<{ Bindings: Env; Variables: SessionVars }>): Promise<Response> {
  const ownerId = c.get('workspaceId');
  const projectId = c.req.param('id') ?? '';
  const items = await listTokens(c.env.DB, projectId, ownerId);
  if (items.length === 0) {
    if (!await checkOwnership(c.env.DB, projectId, ownerId)) return c.json({ error: 'not found' }, 404);
  }
  for (const t of items) {
    const agg = await findTokenSubmissionStats(c.env.DB, t.id);
    (t as { submissionCount?: number; lastUsedAt?: string | null }).submissionCount = agg.count;
    (t as { submissionCount?: number; lastUsedAt?: string | null }).lastUsedAt = agg.last_used;
  }
  return c.json({ items });
}

async function handleTokenPatch(c: Context<{ Bindings: Env; Variables: SessionVars }>): Promise<Response> {
  let body: unknown = null;
  try { body = await c.req.json(); } catch { body = null; }
  const ownerId = c.get('workspaceId');
  const id = c.req.param('id') ?? '';
  const { name, mode } = (body ?? {}) as { name?: unknown; mode?: unknown };
  const trimmed = typeof name === 'string' ? name.trim() : undefined;
  if (trimmed === '') return c.json({ error: 'token name required' }, 400);
  if (mode !== undefined && mode !== 'passive' && mode !== 'active') {
    return c.json({ error: 'invalid mode' }, 400);
  }
  const sets: string[] = [];
  const args: unknown[] = [];
  if (trimmed !== undefined) { sets.push('name = ?'); args.push(trimmed); }
  if (mode !== undefined) { sets.push('mode = ?'); args.push(mode); }
  if (sets.length === 0) return c.json({ error: 'nothing to update' }, 400);
  const updated = await updateToken(c.env.DB, id, ownerId, sets, args);
  if (!updated) return c.json({ error: 'not found' }, 404);
  return c.json({ id, name: trimmed ?? '', mode: mode ?? '' });
}

async function handleTokenDelete(c: Context<{ Bindings: Env; Variables: SessionVars }>): Promise<Response> {
  const ownerId = c.get('workspaceId');
  const id = c.req.param('id') ?? '';
  const deleted = await deleteToken(c.env.DB, id, ownerId);
  if (!deleted) return c.json({ error: 'not found' }, 404);
  return c.json({ ok: true });
}

export function mountTokenRoutes(r: Hono<{ Bindings: Env; Variables: SessionVars }>) {
  r.post('/projects/:id/tokens', handleTokenCreate);
  r.get('/projects/:id/tokens', handleTokenList);
  r.patch('/tokens/:id', handleTokenPatch);
  r.delete('/tokens/:id', handleTokenDelete);
}
