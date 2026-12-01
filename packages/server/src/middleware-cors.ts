import type { Context, MiddlewareHandler } from 'hono';
import type { D1Database } from '@cloudflare/workers-types';
import type { Env } from './types';
import { originMatchesDomains, parseConfig, parseDomains } from './config';
import { resolveTokenProject } from './tokens';
import { listAllOrigins } from './db/origins';
import { recordTokenRejection } from './db/projects';

export async function resolveAllowedOrigins(env: Env, db: D1Database): Promise<string[]> {
  const fromEnv = parseConfig(env).allowedOrigins;
  let fromDb: string[] = [];
  try {
    fromDb = await listAllOrigins(db);
  } catch {
    fromDb = [];
  }
  return Array.from(new Set([...fromEnv, ...fromDb]));
}

async function resolveProjectOriginAllowed(c: Context<{ Bindings: Env }>, apiKey: string, origin: string): Promise<boolean> {
  if (!apiKey) return false;
  const tokenInfo = await resolveTokenProject(c.env, apiKey);
  if (!tokenInfo) return false;
  const projectRow = (await c.env.DB.prepare('SELECT domains FROM projects WHERE id = ?')
    .bind(tokenInfo.projectId)
    .first()) as { domains?: string | null } | null;
  if (originMatchesDomains(origin, parseDomains(projectRow?.domains))) return true;
  try {
    await recordTokenRejection(c.env.DB, tokenInfo.id, 'cors_origin', origin);
  } catch {
  }
  return false;
}

export const corsMiddleware: MiddlewareHandler<{ Bindings: Env }> = async (c, next) => {
  const allowedOrigins = await resolveAllowedOrigins(c.env, c.env.DB);
  const origin = c.req.header('Origin') ?? '';
  const allowAll = allowedOrigins.includes('*');
  let allowed = allowAll || (origin !== '' && allowedOrigins.includes(origin));
  if (!allowed && origin !== '') {
    const apiKey = c.req.query('apiKey') ?? c.req.header('x-api-key') ?? '';
    if (await resolveProjectOriginAllowed(c, apiKey, origin)) allowed = true;
  }
  if (!allowAll && origin !== '') c.header('Vary', 'Origin', { append: true });
  if (allowed) {
    c.header('Access-Control-Allow-Origin', allowAll ? '*' : origin);
    c.header('Access-Control-Allow-Methods', 'POST, PUT, PATCH, DELETE, OPTIONS');
    c.header('Access-Control-Allow-Headers', 'Content-Type, x-api-key');
    c.header('Access-Control-Max-Age', '86400');
  }
  if (c.req.method === 'OPTIONS') return c.body(null, 204);
  await next();
};
