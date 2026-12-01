import { Hono } from 'hono';
import type { Env } from './types';
import type { Auth } from './auth';
import { requireOwner, sessionGuard } from './dashboard';
import type { SessionVars } from './dashboard';
import { mountOAuthRoutes } from './integrations-oauth';
import { mountRaiseRoute } from './integrations-raise';
import { mountSettingsRoutes } from './integrations-settings';

import { maskToken, safeParse, type GithubConfig, type LinearConfig } from './integrations-shared';
export { encryptSecret, decryptSecret, maskToken, safeParse } from './integrations-shared';
export type { GithubConfig } from './integrations-shared';

export function integrationsRouter(auth?: Auth): Hono<{ Bindings: Env; Variables: SessionVars }> {
  const r = new Hono<{ Bindings: Env; Variables: SessionVars }>();
  const guard = sessionGuard(auth);
  r.use('/integrations/*', guard);
  r.get('/integrations/github/connect', requireOwner);
  r.get('/integrations/github/callback', requireOwner);
  r.delete('/integrations/github', requireOwner);
  r.get('/integrations/linear/connect', requireOwner);
  r.get('/integrations/linear/callback', requireOwner);
  r.delete('/integrations/linear', requireOwner);
  r.put('/integrations/linear/team', requireOwner);

  mountOAuthRoutes(r);
  mountRaiseRoute(r);
  mountSettingsRoutes(r);

  r.get('/integrations', async (c) => {
    const ownerId = c.get('workspaceId');
    const [ghRow, linRow] = await Promise.all([
      c.env.DB.prepare("SELECT config FROM integrations WHERE owner_id = ? AND kind = 'github'").bind(ownerId).first(),
      c.env.DB.prepare("SELECT config FROM integrations WHERE owner_id = ? AND kind = 'linear'").bind(ownerId).first()
    ]);
    const ghCfg = (ghRow as { config?: string } | null)?.config;
    const linCfg = (linRow as { config?: string } | null)?.config;
    const ghCfgParsed = safeParse<GithubConfig>(ghCfg);
    const linCfgParsed = safeParse<LinearConfig>(linCfg);
    const github = ghCfgParsed ? { maskedToken: maskToken(ghCfgParsed.tokenLast4, 'gh'), scopes: ghCfgParsed.scopes ?? [] } : null;
    const linear = linCfgParsed ? { maskedToken: maskToken(linCfgParsed.tokenLast4, 'lin'), teamId: linCfgParsed.teamId ?? '' } : null;
    return c.json({ configured: github ? 'github' : linear ? 'linear' : null, github, linear });
  });

  return r;
}

export { buildIssueBody } from './integrations-raise';
export { buildAuthorizeUrl, exchangeCode } from './integrations-oauth';
