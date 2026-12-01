import { Hono } from 'hono';
import type { Context, Next } from 'hono';
import type { Env, SessionVars } from './types';
export type { SessionVars };
import type { Auth } from './auth';
import { findActiveMembership } from './db/members';
import { isPlatformOperator } from './account-access';
import { mountSubmissionRoutes } from './routes-submissions';
import { mountIssueRoutes } from './routes-issues';
import { mountStorageRoutes } from './routes-storage';
import { mountInsightsRoutes } from './routes-insights';
import { mountExportRoutes } from './routes-export';
import { mountMiscRoutes } from './routes-misc';
import { runAfterResponse } from './after-response';
import { recordSessionSeen } from './session-last-seen';
import { requireOperatorStepUp } from './operator-step-up';

type GuardedContext = Context<{ Bindings: Env; Variables: SessionVars }>;

export function sessionAndId(c: GuardedContext): { ownerId: string; id: string } {
  return { ownerId: c.get('workspaceId'), id: c.req.param('id') ?? '' };
}

export async function resolveWorkspace(db: Env['DB'], userId: string): Promise<{ workspaceId: string; workspaceRole: 'owner' | 'member' }> {
  const membership = await findActiveMembership(db, userId);
  if (membership) return { workspaceId: membership.ownerId, workspaceRole: 'member' };
  return { workspaceId: userId, workspaceRole: 'owner' };
}

export function sessionGuard(auth?: Auth) {
  return async function sessionGuard(c: GuardedContext, next: Next) {
    const resolved = auth ?? c.get('auth');
    const session = await resolved.api.getSession({ headers: c.req.raw.headers });
    if (!session || session.user.emailVerified === false) return c.json({ error: 'unauthorized' }, 401);
    c.set('session', session);
    const workspace = await resolveWorkspace(c.env.DB, session.user.id);
    c.set('workspaceId', workspace.workspaceId);
    c.set('workspaceRole', workspace.workspaceRole);
    await runAfterResponse(c, 'session.last_seen_unrecorded', { sessionId: session.session.id }, () => recordSessionSeen(c.env.DB, session.session.id));
    await next();
  };
}

export async function requireOwner(c: GuardedContext, next: Next) {
  if (c.get('workspaceRole') !== 'owner') return c.json({ error: 'owner role required' }, 403);
  await next();
}

export async function requirePlatformOperator(c: GuardedContext, next: Next) {
  c.header('Cache-Control', 'no-store');
  if (!(await isPlatformOperator(c.env.DB, c.env.OPERATOR_USER_IDS, c.get('session').user.id))) {
    return c.json({ error: 'Platform operator access required' }, 403);
  }
  await next();
}




export function dashboardRoutes(auth?: Auth): Hono<{ Bindings: Env; Variables: SessionVars }> {
  const r = new Hono<{ Bindings: Env; Variables: SessionVars }>();

  const guard = sessionGuard(auth);

  r.use('/submissions/*', guard);
  r.use('/issues', guard);
  r.use('/issues/*', guard);
  r.use('/fixes/*', guard);
  r.use('/screenshot/:id', guard);
  r.use('/replay/:id', guard);
  r.use('/export', guard);
  r.use('/storage/cleanup', guard);
  r.use('/storage', guard);
  r.use('/storage/top', guard);
  r.use('/storage/objects/*', guard);
  r.use('/ops/*', guard);
  r.use('/ops/*', requirePlatformOperator);
  r.use('/ops/*', requireOperatorStepUp);
  r.use('/onboarding', guard);
  r.use('/insights', guard);
  r.post('/storage/cleanup', requireOwner);
  r.delete('/storage/objects/*', requireOwner);

  mountSubmissionRoutes(r);
  mountIssueRoutes(r);
  mountStorageRoutes(r);
  mountInsightsRoutes(r);
  mountExportRoutes(r);
  mountMiscRoutes(r);

  return r;
}

