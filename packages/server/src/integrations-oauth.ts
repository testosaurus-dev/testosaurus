import type { Context, Hono } from 'hono';
import type { Env } from './types';
import type { SessionVars } from './dashboard';
import { encryptSecret, safeParse, revokeIntegrationTokens } from './integrations-shared';
import type { GithubConfig, LinearConfig } from './integrations-shared';
import { upsertGithub, upsertLinear } from './integrations-settings';
import { deleteIntegration, findIntegrationConfig } from './db/integrations';

const STATE_COOKIE = 'ts_gh_state';
const LINEAR_STATE_COOKIE = 'ts_lin_state';

function randomState(): string {
  const buf = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

function readCookie(header: string, name: string): string {
  const hit = header
    .split(';')
    .map((p) => p.trim())
    .find((p) => p.startsWith(`${name}=`));
  return hit ? hit.slice(name.length + 1) : '';
}

const GITHUB_SCOPES = 'repo';
const GITHUB_CODING_SCOPES = 'repo workflow';

export function buildAuthorizeUrl(env: Env, state: string, redirectUri: string, scopes = GITHUB_SCOPES): string {
  const q = new URLSearchParams({ client_id: env.GH_CLIENT_ID ?? '', redirect_uri: redirectUri, scope: scopes, state });
  return `https://github.com/login/oauth/authorize?${q.toString()}`;
}

export async function exchangeCode(
  env: Env,
  code: string,
  redirectUri: string
): Promise<{ access_token?: string; scope?: string; error?: string; error_description?: string }> {
  const res = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { 'content-type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ client_id: env.GH_CLIENT_ID, client_secret: env.GH_CLIENT_SECRET, code, redirect_uri: redirectUri }),
    signal: AbortSignal.timeout(10000)
  });
  try {
    return (await res.json()) as { access_token?: string; scope?: string; error?: string; error_description?: string };
  } catch {
    return {};
  }
}

export function buildLinearAuthorizeUrl(env: Env, state: string, redirectUri: string): string {
  const q = new URLSearchParams({ client_id: env.LIN_CLIENT_ID ?? '', redirect_uri: redirectUri, response_type: 'code', scope: 'read,issues:create', state });
  return `https://linear.app/oauth/authorize?${q.toString()}`;
}

export async function exchangeLinearCode(
  env: Env,
  code: string,
  redirectUri: string
): Promise<{ access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string }> {
  const res = await fetch('https://api.linear.app/oauth/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: env.LIN_CLIENT_ID ?? '', client_secret: env.LIN_CLIENT_SECRET ?? '' }),
    signal: AbortSignal.timeout(10000)
  });
  try {
    return (await res.json()) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string };
  } catch {
    return {};
  }
}

async function githubConnect(c: Context<{ Bindings: Env; Variables: SessionVars }>): Promise<Response> {
  if (!c.env.GH_CLIENT_ID || !c.env.GH_CLIENT_SECRET) return c.json({ error: 'GitHub OAuth is not configured' }, 503);
  if (!c.env.APP_BASE_URL) return c.json({ error: 'APP_BASE_URL is not configured' }, 503);
  const state = randomState();
  const secure = new URL(c.req.url).protocol === 'https:';
  c.header('Set-Cookie', `${STATE_COOKIE}=${state}; Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}; Max-Age=600`);
  const scopes = c.req.query('coding') === '1' ? GITHUB_CODING_SCOPES : GITHUB_SCOPES;
  return c.redirect(buildAuthorizeUrl(c.env, state, `${c.env.APP_BASE_URL ?? ''}/api/integrations/github/callback`, scopes));
}

async function githubCallback(c: Context<{ Bindings: Env; Variables: SessionVars }>): Promise<Response> {
  const redirectBase = c.env.APP_BASE_URL ?? '';
  const code = c.req.query('code') ?? '';
  const state = c.req.query('state') ?? '';
  const cookieState = readCookie(c.req.header('cookie') ?? '', STATE_COOKIE);
  c.header('Set-Cookie', `${STATE_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
  if (c.req.query('error')) {
    return c.redirect(`${redirectBase}/dashboard/?gh_error=${encodeURIComponent(c.req.query('error') ?? 'denied')}`);
  }
  if (!state || !cookieState || state !== cookieState) return c.json({ error: 'invalid state' }, 400);
  let gh: Awaited<ReturnType<typeof exchangeCode>>;
  try {
    gh = await exchangeCode(c.env, code, `${redirectBase}/api/integrations/github/callback`);
  } catch {
    return c.redirect(`${redirectBase}/dashboard/?gh_error=${encodeURIComponent('github authorization failed')}`);
  }
  if (!gh.access_token) {
    return c.redirect(`${redirectBase}/dashboard/?gh_error=${encodeURIComponent(gh.error_description ?? gh.error ?? 'github authorization failed')}`);
  }
  const token = gh.access_token;
  const scopes = (gh.scope ?? '').split(/[\s,]+/).filter(Boolean);
  const config: GithubConfig = { tokenEnc: await encryptSecret(token, c.env), tokenLast4: token.slice(-4), scopes };
  await upsertGithub(c.env, c.get('workspaceId'), config);
  return c.redirect(`${redirectBase}/dashboard/?gh_connected=1`);
}

async function disconnectIntegration(c: Context<{ Bindings: Env; Variables: SessionVars }>, kind: 'github' | 'linear'): Promise<Response> {
  const ownerId = c.get('workspaceId');
  const row = await findIntegrationConfig(c.env.DB, ownerId, kind);
  await deleteIntegration(c.env.DB, ownerId, kind);
  if (row) {
    const revoke = revokeIntegrationTokens(c.env, [{ kind, config: row.config }]);
    try {
      c.executionCtx.waitUntil(revoke);
    } catch {
      await revoke;
    }
  }
  return c.json({ ok: true });
}

async function githubDelete(c: Context<{ Bindings: Env; Variables: SessionVars }>): Promise<Response> {
  return disconnectIntegration(c, 'github');
}

async function linearConnect(c: Context<{ Bindings: Env; Variables: SessionVars }>): Promise<Response> {
  if (!c.env.LIN_CLIENT_ID || !c.env.LIN_CLIENT_SECRET) return c.json({ error: 'Linear OAuth is not configured' }, 503);
  if (!c.env.APP_BASE_URL) return c.json({ error: 'APP_BASE_URL is not configured' }, 503);
  const state = randomState();
  const secure = new URL(c.req.url).protocol === 'https:';
  c.header('Set-Cookie', `${LINEAR_STATE_COOKIE}=${state}; Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}; Max-Age=600`);
  return c.redirect(buildLinearAuthorizeUrl(c.env, state, `${c.env.APP_BASE_URL ?? ''}/api/integrations/linear/callback`));
}

async function buildLinearConfig(env: Env, accessToken: string, refreshToken: string | undefined, expiresIn: number | undefined): Promise<LinearConfig> {
  return {
    tokenEnc: await encryptSecret(accessToken, env),
    refreshEnc: await encryptSecret(refreshToken ?? '', env),
    expiresAt: Date.now() + (expiresIn ?? 86400) * 1000,
    tokenLast4: accessToken.slice(-4)
  };
}

async function linearCallback(c: Context<{ Bindings: Env; Variables: SessionVars }>): Promise<Response> {
  const redirectBase = c.env.APP_BASE_URL ?? '';
  const code = c.req.query('code') ?? '';
  const state = c.req.query('state') ?? '';
  const cookieState = readCookie(c.req.header('cookie') ?? '', LINEAR_STATE_COOKIE);
  c.header('Set-Cookie', `${LINEAR_STATE_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
  if (c.req.query('error')) {
    return c.redirect(`${redirectBase}/dashboard/?lin_error=${encodeURIComponent(c.req.query('error') ?? 'denied')}`);
  }
  if (!state || !cookieState || state !== cookieState) return c.json({ error: 'invalid state' }, 400);
  let lin: Awaited<ReturnType<typeof exchangeLinearCode>>;
  try {
    lin = await exchangeLinearCode(c.env, code, `${redirectBase}/api/integrations/linear/callback`);
  } catch {
    return c.redirect(`${redirectBase}/dashboard/?lin_error=${encodeURIComponent('linear authorization failed')}`);
  }
  if (!lin.access_token) {
    return c.redirect(`${redirectBase}/dashboard/?lin_error=${encodeURIComponent(lin.error_description ?? lin.error ?? 'linear authorization failed')}`);
  }
  const config = await buildLinearConfig(c.env, lin.access_token, lin.refresh_token, lin.expires_in);
  const ownerId = c.get('workspaceId');
  const existing = safeParse<LinearConfig>((await findIntegrationConfig(c.env.DB, ownerId, 'linear'))?.config);
  if (existing?.teamId) config.teamId = existing.teamId;
  await upsertLinear(c.env, ownerId, config);
  return c.redirect(`${redirectBase}/dashboard/?lin_connected=1`);
}

async function linearDelete(c: Context<{ Bindings: Env; Variables: SessionVars }>): Promise<Response> {
  return disconnectIntegration(c, 'linear');
}

export function mountOAuthRoutes(r: Hono<{ Bindings: Env; Variables: SessionVars }>): void {
  r.get('/integrations/github/connect', githubConnect);
  r.get('/integrations/github/callback', githubCallback);
  r.delete('/integrations/github', githubDelete);
  r.get('/integrations/linear/connect', linearConnect);
  r.get('/integrations/linear/callback', linearCallback);
  r.delete('/integrations/linear', linearDelete);
}
