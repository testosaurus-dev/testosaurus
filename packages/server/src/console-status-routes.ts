import { Hono } from 'hono';
import type { Auth } from './auth';
import { sessionGuard } from './dashboard';
import { resolveAccountAccess } from './account-access';
import { currentPeriod, getPeriodUsage } from './db/usage';
import { listManagementKeys } from './db/management-keys';
import { checkOwnership } from './db/projects';
import { countInboxIssues } from './issue-surface';
import { managementKeyItem } from './management-keys';
import { logError } from './log';
import { countVisitNews, recordVisit } from './user-visits';
import type { VisitSummary } from './user-visits';
import { enforcedProjectLimit, monthlySubmissions, planForAccess } from './plans';
import type { Env, SessionVars } from './types';

async function visitFor(db: Env['DB'], userId: string, projectId: string | null): Promise<VisitSummary> {
  try {
    const since = await recordVisit(db, userId);
    if (!since || !projectId) return { since, newReports: 0, newIssues: 0 };
    return { since, ...(await countVisitNews(db, projectId, since)) };
  } catch (error) {
    logError('console.visit_unrecorded', error, { userId });
    return { since: null, newReports: 0, newIssues: 0 };
  }
}

export function consoleStatusRoutes(auth?: Auth): Hono<{ Bindings: Env; Variables: SessionVars }> {
  const r = new Hono<{ Bindings: Env; Variables: SessionVars }>();
  r.use('/console/*', sessionGuard(auth));

  r.get('/console/status', async (c) => {
    const db = c.env.DB;
    const ownerId = c.get('workspaceId');
    const secrets = c.env as unknown as Record<string, string | undefined>;
    const period = currentPeriod();
    const project = c.req.query('project') || null;
    const isOwner = c.get('workspaceRole') === 'owner';
    const access = await resolveAccountAccess(db, ownerId);
    const plan = planForAccess(access);
    const ownedProject = project && (await checkOwnership(db, project, ownerId)) ? project : null;
    const [periodUsage, keys, openIssues, visit] = await Promise.all([
      getPeriodUsage(db, ownerId, period),
      isOwner ? listManagementKeys(db, ownerId) : Promise.resolve(null),
      ownedProject ? countInboxIssues(db, ownerId, new URLSearchParams({ project: ownedProject, status: 'open' })) : Promise.resolve(null),
      visitFor(db, c.get('session').user.id, ownedProject)
    ]);
    return c.json({
      usage: { period, plan: plan.id, allowance: monthlySubmissions(secrets, plan), submissions: periodUsage?.submissions ?? 0, access },
      keys: keys ? keys.map(managementKeyItem) : null,
      openIssues,
      apps: { limit: enforcedProjectLimit(secrets, plan) },
      visit
    });
  });

  return r;
}
