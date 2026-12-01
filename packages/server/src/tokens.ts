import { randomBytes } from 'node:crypto';
import type { MiddlewareHandler } from 'hono';
import type { Env } from './types';
import { resolveTokenProject as dbResolveTokenProject, type TokenInfo as DbTokenInfo } from './db/tokens';
import { resolveAccountAccess } from './account-access';

export function generateToken(): string {
  return 'pk_' + randomBytes(24).toString('hex');
}

type TokenMode = 'passive' | 'active';

type TokenAccountAccess = Awaited<ReturnType<typeof resolveAccountAccess>>;

export type TokenInfo = {
  projectId: string;
  mode: TokenMode;
  id: string;
  ownerId: string | null;
  plan: string | null;
  access?: TokenAccountAccess;
  balanceMicros: number;
  submissions: number;
};

export function tokenAuth(): MiddlewareHandler<{ Bindings: Env; Variables: { tokenInfo: TokenInfo } }> {
  return async (c, next) => {
    const apiKey = c.req.header('x-api-key') ?? '';
    const tokenInfo = await resolveTokenProject(c.env, apiKey);
    if (!tokenInfo) return c.json({ error: 'unauthorized' }, 401);
    c.set('tokenInfo', tokenInfo);
    await next();
  };
}

export async function resolveTokenProject(env: Env, raw: string): Promise<TokenInfo | null> {
  const result = await dbResolveTokenProject(env.DB, raw);
  if (!result) return null;
  const access = result.ownerId ? await resolveAccountAccess(env.DB, result.ownerId) : undefined;
  return {
    id: result.id,
    projectId: result.projectId,
    mode: result.mode,
    ownerId: result.ownerId,
    plan: access?.effectivePlan ?? result.plan,
    access,
    balanceMicros: result.balanceMicros,
    submissions: result.submissions
  };
}

export function isProjectRef(prefix: 'shots' | 'replays', projectId: string, ref: string): boolean {
  const prefixPath = `${prefix}/${projectId}/`;
  return ref.startsWith(prefixPath) && ref.length > prefixPath.length;
}
