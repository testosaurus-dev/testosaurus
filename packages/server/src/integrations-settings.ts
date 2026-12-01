import type { Context, Hono } from 'hono';
import type { Env } from './types';
import type { SessionVars } from './dashboard';
import { safeParse } from './integrations-shared';
import type { GithubConfig, LinearConfig } from './integrations-shared';
import { getLinearAccessToken, LINEAR_TEAMS_QUERY, LinearReconnectError, updateLinearConfig } from './integrations-shared';
import type { LinearTeamsResponse } from './integrations-shared';
import { upsertIntegration, findIntegrationConfig } from './db/integrations';

export const upsertGithub = async (env: Env, ownerId: string, config: GithubConfig): Promise<void> => {
  await upsertIntegration(env.DB, ownerId, 'github', JSON.stringify(config));
};

export const upsertLinear = async (env: Env, ownerId: string, config: LinearConfig): Promise<void> => {
  await upsertIntegration(env.DB, ownerId, 'linear', JSON.stringify(config));
};

export function mountSettingsRoutes(r: Hono<{ Bindings: Env; Variables: SessionVars }>): void {
  r.put('/integrations/linear/team', handleLinearTeamPut);
  r.get('/integrations/linear/teams', handleLinearTeamsGet);
}

async function handleLinearTeamPut(c: Context<{ Bindings: Env; Variables: SessionVars }>): Promise<Response> {
  const ownerId = c.get('workspaceId');
  let body: { teamId?: unknown } | null = null;
  try { body = (await c.req.json()) as { teamId?: unknown } | null; } catch { body = null; }
  const teamId = typeof body?.teamId === 'string' && body.teamId.trim() ? body.teamId.trim() : '';
  if (!teamId) return c.json({ error: 'teamId required' }, 400);
  const row = await findIntegrationConfig(c.env.DB, ownerId, 'linear');
  if (!row) return c.json({ error: 'linear not configured' }, 400);
  const cfg = safeParse<LinearConfig>(row.config);
  if (!cfg) return c.json({ error: 'invalid config' }, 400);
  cfg.teamId = teamId;
  await updateLinearConfig(c.env, ownerId, cfg);
  return c.json({ ok: true });
}

async function handleLinearTeamsGet(c: Context<{ Bindings: Env; Variables: SessionVars }>): Promise<Response> {
  const ownerId = c.get('workspaceId');
  const row = await findIntegrationConfig(c.env.DB, ownerId, 'linear');
  if (!row) return c.json({ error: 'linear not configured' }, 400);
  const cfg = safeParse<LinearConfig>(row.config);
  if (!cfg) return c.json({ error: 'invalid config' }, 400);
  let token: string;
  try {
    token = await getLinearAccessToken(c.env, ownerId, cfg);
  } catch (err) {
    if (err instanceof LinearReconnectError) return c.json({ error: err.message, code: 'linear_reconnect' }, 409);
    return c.json({ error: err instanceof Error ? err.message : 'linear token refresh failed' }, 502);
  }
  let gql: LinearTeamsResponse | null = null;
  try {
    const res = await fetch('https://api.linear.app/graphql', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ query: LINEAR_TEAMS_QUERY }),
      signal: AbortSignal.timeout(10000)
    });
    try { gql = (await res.json()) as LinearTeamsResponse | null; } catch { gql = null; }
    if (res.status === 401 || gql?.errors?.some((e) => e.extensions?.code === 'AUTHENTICATION_ERROR')) {
      return c.json({ error: 'Linear needs to be reconnected.', code: 'linear_reconnect' }, 409);
    }
  } catch {
    return c.json({ error: 'linear teams fetch failed' }, 502);
  }
  const nodes = gql?.data?.teams?.nodes;
  if (!nodes) return c.json({ error: gql?.errors?.[0]?.message ?? gql?.message ?? 'linear teams fetch failed' }, 502);
  return c.json({ teams: nodes.map((n) => ({ id: n.id, name: n.name })) });
}
