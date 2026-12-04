import { Hono } from 'hono';
import type { Context, MiddlewareHandler } from 'hono';
import type { ScheduledController } from '@cloudflare/workers-types';
import { queueHandler } from './queue';
import { closeYesterdayPeriods } from './db/usage';
import { dashboardRoutes } from './dashboard';
import { accountRoutes } from './account';
import { accountAccessRoutes } from './account-access-routes';
import { offerRoutes } from './offers-routes';
import { reconcilePaidReferrals } from './paid-referrals';
import { reconcileReferralQualifications } from './db/referrals';
import { projectsRouter } from './projects';
import { healthCheck } from './db/misc';
import { retryIssueObjectDeletes } from './db/issue-group-lifecycle';
import { invitesRouter } from './invites';
import { originsRouter } from './origins';
import { integrationsRouter } from './integrations';
import { createAuth } from './auth';
import { corsMiddleware } from './middleware-cors';
import { ipRateLimit } from './middleware-ratelimit';
import { submitRoutes } from './routes-submit';
import { modelsRoutes } from './routes-models';
import { bootstrapRoutes } from './management-bootstrap';
import { connectRedirect, connectRoutes } from './connect';
import { cleanupConnectRequests } from './db/connect-requests';
import { managementConfigRoutes } from './management-config';
import { managementKeysRoutes } from './management-keys';
import { mcpRoutes } from './mcp-server';
import { assetRoutes } from './asset-tokens';
import { billingRoutes } from './billing-routes';
import { codingRoutes } from './coding-runs';
import { codingRunnerRoutes } from './coding-runner';
import { expireCodingRuns } from './coding-common';
import { checkFixMerges } from './fix-merge';
import { codingWorkflowRouter } from './coding-workflow';
import { membersRoutes } from './routes-members';
import { usageRoutes } from './usage-routes';
import { consoleStatusRoutes } from './console-status-routes';
import { collectMetrics } from './db/metrics';
import { metricsDigestEmail } from './metrics-digest';
import { deliverEmail, mailboxAddress } from './email-send';
import { sendBetaExpiryNotices, sendBetaGrantDepletedNotices } from './beta-expiry-notices';
import { requeueRolledOverSkippedIssues } from './skipped-requeue';
import { reconcileSubscriptions } from './subscription-sync';
import { settleResourcePeriods } from './settle';
import { sampleAllWorkspaces } from './sampling';
import { purgeExpiredData } from './retention';
import { checkUsageAlerts } from './alerts';
import { checkBalanceAlerts } from './balance-alerts';
import { reporterRoutes } from './reporter-routes';
import { reporterStopRoutes } from './reporter-stop-routes';
import { eraseReporterContacts, sendReporterFixedNotices } from './reporter-lifecycle';
import { cronHealthHandler, runCronSchedule } from './cron-health';
import type { CronSchedule } from './cron-health';
import type { DistillMessage, Env } from './types';
export type { AppContext, DistillMessage, Env };

type AppContext = {
  Bindings: Env;
  Variables: { auth: ReturnType<typeof createAuth> };
};

const setAuth: MiddlewareHandler<AppContext> = async (c, next) => {
  c.set('auth', createAuth(c.env));
  await next();
};

async function handleAuth(c: Context<AppContext>): Promise<Response> {
  const auth = createAuth(c.env);
  c.set('auth', auth);
  return auth.handler(c.req.raw);
}

async function healthHandler(c: Context<{ Bindings: Env }>): Promise<Response> {
  const ok = await healthCheck(c.env.DB);
  return c.json({ ok }, ok ? 200 : 503);
}

function redirectToDashboard(c: Context<{ Bindings: Env }>): Response {
  return c.redirect('/dashboard/');
}

const SECURITY_HEADERS: ReadonlyArray<readonly [string, string]> = [
  ['X-Content-Type-Options', 'nosniff'],
  ['Referrer-Policy', 'strict-origin-when-cross-origin'],
  ['Strict-Transport-Security', 'max-age=63072000; includeSubDomains']
];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);
const CREDENTIAL_HEADERS = ['authorization', 'x-api-key', 'cookie'];

function isMachinePath(path: string): boolean {
  return path === '/api' || path.startsWith('/api/') || path === '/mcp' || path.startsWith('/mcp/');
}

function applyEdgeHeaders(headers: Headers, path: string): void {
  for (const [name, value] of SECURITY_HEADERS) {
    if (!headers.has(name)) headers.set(name, value);
  }
  if (isMachinePath(path) && !headers.has('Cache-Control')) headers.set('Cache-Control', 'private, no-store');
}

function plainHttpResponse(c: Context<AppContext>): Response | null {
  const url = new URL(c.req.url);
  if (url.protocol !== 'http:' || LOCAL_HOSTS.has(url.hostname)) return null;
  const credentialed = CREDENTIAL_HEADERS.some((name) => c.req.header(name) !== undefined);
  if (credentialed || !['GET', 'HEAD'].includes(c.req.method)) return c.json({ error: 'https required' }, 403);
  url.protocol = 'https:';
  return c.redirect(url.toString(), 301);
}

const edgePolicy: MiddlewareHandler<AppContext> = async (c, next) => {
  const refused = plainHttpResponse(c);
  if (refused) {
    applyEdgeHeaders(refused.headers, c.req.path);
    return refused;
  }
  await next();
  applyEdgeHeaders(c.res.headers, c.req.path);
};

async function notFoundHandler(c: Context<AppContext>): Promise<Response> {
  if (isMachinePath(c.req.path)) return c.json({ error: 'not found' }, 404);
  const page = await c.env.ASSETS.fetch(new URL('/404', c.req.url));
  if (!page.ok) return c.text('Not Found', 404);
  return new Response(page.body, { status: 404, headers: { 'Content-Type': page.headers.get('Content-Type') ?? 'text/html; charset=utf-8' } });
}

function mountMiddleware(app: Hono<AppContext>) {
  app.use('/api/submissions/*', setAuth);
  app.use('/api/issues/*', setAuth);
  app.use('/api/fixes/*', setAuth);
  app.use('/api/screenshot/:id', setAuth);
  app.use('/api/replay/:id', setAuth);
  app.use('/api/projects/*', setAuth);
  app.use('/api/tokens/*', setAuth);
  app.use('/api/invites/*', setAuth);
  app.use('/api/origins/*', setAuth);
  app.use('/api/export', setAuth);
  app.use('/api/storage/cleanup', setAuth);
  app.use('/api/insights', setAuth);
  app.use('/api/models', setAuth);
  app.use('/api/storage/*', setAuth);
  app.use('/api/onboarding', setAuth);
  app.use('/api/ops/*', setAuth);
  app.use('/api/account/*', setAuth);
  app.use('/api/operator/*', setAuth);
  app.use('/api/beta/*', setAuth);
  app.use('/api/offers', setAuth);
  app.use('/api/offers/*', setAuth);
  app.use('/api/referrals/*', setAuth);
  app.use('/api/integrations/*', setAuth);
  app.use('/api/management/keys/*', setAuth);
  app.use('/api/management/bootstrap', setAuth);
  app.use('/api/connect/*', setAuth);
  app.use('/api/billing/checkout', setAuth);
  app.use('/api/billing/topup', setAuth);
  app.use('/api/billing/portal', setAuth);
  app.use('/api/billing/state', setAuth);
  app.use('/api/coding-runs/*', setAuth);
  app.use('/api/usage', setAuth);
  app.use('/api/console/*', setAuth);
  app.use('/api/members', setAuth);
  app.use('/api/members/*', setAuth);
  app.use('/api/*', async (c, next) => {
    if (c.req.path.startsWith('/api/v1')) {
      await next();
      return;
    }
    return corsMiddleware(c as unknown as Context<{ Bindings: Env }>, next);
  });
  app.use('/api/submit', ipRateLimit);
  app.use('/api/report-grant', ipRateLimit);
  app.use('/api/replay', ipRateLimit);
  app.use('/api/screenshot', ipRateLimit);
  app.use('/api/members/invite', ipRateLimit);
}

async function sendWeeklyDigest(controller: ScheduledController, env: Env): Promise<void> {
  const to = env.OPERATOR_EMAIL;
  if (!to) return;
  const now = new Date(controller.scheduledTime);
  if (now.getUTCDay() !== 1) return;
  const metrics = await collectMetrics(env.DB, now);
  const digest = metricsDigestEmail(env, metrics);
  await deliverEmail(env, { to, from: { email: mailboxAddress(env, 'alerts'), name: 'Testosaurus' }, subject: digest.subject, html: digest.html, text: digest.text }, 'weekly_digest');
}

const DAILY_CRON: CronSchedule = {
  name: 'daily',
  maxAgeMs: 26 * 3_600_000,
  parallel: false,
  tasks: {
    closeYesterdayPeriods: (env) => closeYesterdayPeriods(env),
    settleResourcePeriods: (env) => settleResourcePeriods(env),
    sampleAllWorkspaces: (env) => sampleAllWorkspaces(env.DB),
    purgeExpiredData: (env) => purgeExpiredData(env.DB, env.SCREENSHOTS, env),
    purgeConnectRequests: (env, controller) => cleanupConnectRequests(env.DB, new Date(controller.scheduledTime)),
    eraseReporterContacts: (env, controller) => eraseReporterContacts(env, new Date(controller.scheduledTime)),
    checkUsageAlerts: (env) => checkUsageAlerts(env.DB, env, env.EMAIL),
    checkBalanceAlerts: (env) => checkBalanceAlerts(env.DB, env, env.EMAIL),
    sendBetaExpiryNotices: (env, controller) => sendBetaExpiryNotices(env, new Date(controller.scheduledTime)),
    sendBetaGrantDepletedNotices: (env, controller) => sendBetaGrantDepletedNotices(env, new Date(controller.scheduledTime)),
    requeueSkippedIssues: (env, controller) => requeueRolledOverSkippedIssues(env, new Date(controller.scheduledTime)),
    reconcileSubscriptions: (env, controller) => reconcileSubscriptions(env, new Date(controller.scheduledTime)),
    sendWeeklyDigest: (env, controller) => sendWeeklyDigest(controller, env)
  }
};

const FREQUENT_CRON: CronSchedule = {
  name: 'every5min',
  maxAgeMs: 20 * 60_000,
  parallel: true,
  tasks: {
    expireCodingRuns: (env) => expireCodingRuns(env),
    retryIssueObjectDeletes: (env) => retryIssueObjectDeletes(env.DB, env.SCREENSHOTS),
    reconcileReferralQualifications: (env) => reconcileReferralQualifications(env.DB),
    reconcilePaidReferrals: (env) => reconcilePaidReferrals(env),
    checkFixMerges: (env) => checkFixMerges(env),
    sendReporterFixedNotices: (env, controller) => sendReporterFixedNotices(env, new Date(controller.scheduledTime))
  }
};

const CRON_SCHEDULES = [DAILY_CRON, FREQUENT_CRON];

export function createApp(): Hono<AppContext> {
  const app = new Hono<AppContext>();

  app.use('*', edgePolicy);
  app.on(['POST', 'GET'], '/api/auth/*', handleAuth);
  mountMiddleware(app);

  app.get('/health', healthHandler);
  app.get('/health/cron', cronHealthHandler(CRON_SCHEDULES));

  app.route('/api', submitRoutes());
  app.route('/api', reporterRoutes());
  app.route('/api', dashboardRoutes());
  app.route('/api', accountRoutes());
  app.route('/api', accountAccessRoutes());
  app.route('/api', offerRoutes());
  app.route('/api', projectsRouter());
  app.route('/api', invitesRouter());
  app.route('/api', originsRouter());
  app.route('/api', integrationsRouter());
  app.route('/api', bootstrapRoutes());
  app.route('/api', connectRoutes());
  app.route('/api', managementConfigRoutes());
  app.route('/api', managementKeysRoutes());
  app.route('/mcp', mcpRoutes());
  app.route('/api', assetRoutes());
  app.route('/api', billingRoutes());
  app.route('/api', codingRoutes());
  app.route('/api', codingWorkflowRouter());
  app.route('/api/coding-runner', codingRunnerRoutes());
  app.route('/api', membersRoutes());
  app.route('/api', usageRoutes());
  app.route('/api', consoleStatusRoutes());
  app.route('/api', modelsRoutes());

  app.route('/', reporterStopRoutes());
  app.get('/dashboard', redirectToDashboard);
  app.get('/connect', connectRedirect);
  app.notFound(notFoundHandler);

  return app;
}

const app = createApp();

export default {
  fetch: (req: Request, env: Env, ctx: ExecutionContext) => app.fetch(req, env, ctx),
  queue: queueHandler,
  scheduled: async (controller: ScheduledController, env: Env): Promise<void> => {
    await runCronSchedule(controller.cron === '*/5 * * * *' ? FREQUENT_CRON : DAILY_CRON, env, controller);
  }
} satisfies ExportedHandler<Env, DistillMessage>;
