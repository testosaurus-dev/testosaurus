import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import type { Env, SessionVars } from './types';
import type { Auth } from './auth';
import { sessionGuard } from './dashboard';
import {
  AccountAccessError,
  claimBetaInvitation,
  createBetaInvitation,
  endAccountAccess,
  extendBetaAccess,
  grantSponsoredCredit,
  inspectBetaInvitation,
  listBetaAccess,
  operatorConfirmEmail,
  revokeBetaInvitation,
  setInternalAccess
} from './db/account-access';
import { readOfferProgram } from './db/offers';
import { requeueAfterCredit } from './skipped-requeue';
import { isPlatformOperator, resolveAccountAccess } from './account-access';
import { dashboardFeedbackWidget, siteFeedbackKey } from './dashboard-feedback';
import {
  operatorTotpKey,
  requireOperatorStepUp,
  stepUpOperatorSession,
  STEP_UP_DAY_LIMIT_MESSAGE,
  STEP_UP_INVALID_CODE,
  STEP_UP_INVALID_MESSAGE,
  STEP_UP_LIMITED_CODE,
  STEP_UP_MINUTE_LIMIT_MESSAGE,
  STEP_UP_UNAVAILABLE_CODE,
  STEP_UP_UNAVAILABLE_MESSAGE
} from './operator-step-up';
import { logFailure } from './log';

type AccountAccessApp = { Bindings: Env; Variables: SessionVars };

const mutationSchema = z.object({ reason: z.string().trim().min(1).max(500), idempotencyKey: z.string().regex(/^[a-zA-Z0-9_-]{6,100}$/) });

export function accountAccessRoutes(auth?: Auth): Hono<AccountAccessApp> {
  const r = new Hono<AccountAccessApp>();
  const guard = sessionGuard(auth);

  for (const path of ['/operator/*', '/beta/*', '/account/access']) {
    r.use(path, bodyLimit({ maxSize: 4096 }), async (c, next) => {
      c.header('Cache-Control', 'no-store');
      if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
        const origin = c.req.header('origin');
        const expected = new URL(c.env.APP_BASE_URL ?? c.req.url).origin;
        if ((origin && origin !== expected) || c.req.header('sec-fetch-site') === 'cross-site') return c.json({ error: 'Cross-site account changes are not allowed' }, 403);
        if (!c.req.header('content-type')?.toLowerCase().startsWith('application/json')) return c.json({ error: 'JSON is required' }, 400);
      }
      await next();
    });
  }
  r.use('/operator/*', guard);
  r.use('/operator/*', async (c, next) => {
    if (!(await isPlatformOperator(c.env.DB, c.env.OPERATOR_USER_IDS, c.get('session').user.id))) return c.json({ error: 'Platform operator access required' }, 403);
    await next();
  });
  for (const path of ['/operator/beta/*', '/operator/accounts/*']) r.use(path, requireOperatorStepUp);
  r.use('/account/access', guard);
  r.use('/beta/claim', guard);

  r.onError((error, c) => {
    if (error instanceof AccountAccessError) return c.json({ error: error.message }, error.status);
    if (error instanceof z.ZodError || error instanceof SyntaxError) return c.json({ error: 'Invalid account access request' }, 400);
    console.error(JSON.stringify({ event: 'account_access.failed', name: error.name }));
    return c.json({ error: 'Account access could not be updated' }, 500);
  });

  r.get('/site-feedback-key', async (c) => {
    const apiKey = await siteFeedbackKey(c.env).catch(() => {
      console.error(JSON.stringify({ event: 'dashboard_feedback.lookup_failed' }));
      return null;
    });
    if (apiKey === null) return c.body(null, 204);
    c.header('Cache-Control', 'public, max-age=300');
    return c.json({ apiKey });
  });

  r.get('/account/access', async (c) => {
    const userId = c.get('session').user.id;
    const workspaceId = c.get('workspaceId');
    const workspaceRole = c.get('workspaceRole');
    const [access, operator, user, referralsEnabled, workspaceOwner] = await Promise.all([
      resolveAccountAccess(c.env.DB, workspaceId),
      isPlatformOperator(c.env.DB, c.env.OPERATOR_USER_IDS, userId),
      c.env.DB.prepare('SELECT emailVerified FROM user WHERE id = ?').bind(userId).first<{ emailVerified: number }>(),
      readOfferProgram(c.env.DB).then((program) => program.referralsEnabled, () => false),
      workspaceRole === 'member' ? c.env.DB.prepare('SELECT email FROM user WHERE id = ?').bind(workspaceId).first<{ email: string }>() : null
    ]);
    const feedbackWidget = await dashboardFeedbackWidget(c.env).catch(() => {
      console.error(JSON.stringify({ event: 'dashboard_feedback.lookup_failed' }));
      return null;
    });
    return c.json({ access, operator, emailVerified: user?.emailVerified === 1, referralsEnabled, workspaceRole, ownerEmail: workspaceOwner?.email ?? null, feedbackWidget });
  });

  r.post('/operator/step-up', async (c) => {
    const key = operatorTotpKey(c.env);
    if (key === null) {
      if (c.env.OPERATOR_TOTP_SECRET?.trim()) logFailure('operator_step_up.secret_invalid');
      return c.json({ error: STEP_UP_UNAVAILABLE_MESSAGE, code: STEP_UP_UNAVAILABLE_CODE }, 403);
    }
    const { code } = z.object({ code: z.string().regex(/^\d{6}$/) }).strict().parse(await c.req.json());
    const session = c.get('session');
    const result = await stepUpOperatorSession(c.env.DB, key, { sessionId: session.session.id, userId: session.user.id, code });
    if (result.kind === 'limited') {
      c.header('Retry-After', String(result.retryAfterSeconds));
      return c.json({ error: result.scope === 'day' ? STEP_UP_DAY_LIMIT_MESSAGE : STEP_UP_MINUTE_LIMIT_MESSAGE, code: STEP_UP_LIMITED_CODE }, 429);
    }
    if (result.kind === 'invalid') return c.json({ error: STEP_UP_INVALID_MESSAGE, code: STEP_UP_INVALID_CODE }, 400);
    return c.json({ steppedUp: true, expiresAt: result.expiresAt });
  });

  r.get('/operator/beta', async (c) => c.json(await listBetaAccess(c.env.DB)));

  r.post('/operator/beta/invites', async (c) => {
    const body = z.object({ email: z.string().email().max(254), expiresInDays: z.number().int().min(1).max(30).optional() }).strict().parse(await c.req.json());
    const created = await createBetaInvitation(c.env.DB, c.get('session').user.id, body.email, body.expiresInDays);
    const url = new URL('/dashboard/', c.env.APP_BASE_URL ?? c.req.url);
    url.searchParams.set('betaInvite', created.token);
    return c.json({ invite: created.invite, claimUrl: url.toString() }, 201);
  });

  r.post('/operator/beta/invites/:id/revoke', async (c) => {
    z.object({}).strict().parse(await c.req.json());
    await revokeBetaInvitation(c.env.DB, c.req.param('id'));
    return c.json({ revoked: true });
  });

  r.post('/operator/beta/accounts/:id/extend', async (c) => {
    const body = mutationSchema.extend({ days: z.number().int().min(1).max(365) }).strict().parse(await c.req.json());
    const access = await extendBetaAccess(c.env.DB, { ...body, ownerId: c.req.param('id'), operatorId: c.get('session').user.id });
    await requeueAfterCredit(c.env, c.req.param('id'));
    return c.json({ access });
  });

  r.post('/operator/beta/accounts/:id/grants', async (c) => {
    const body = mutationSchema.extend({ amountMicros: z.number().int().positive().max(1_000_000_000) }).strict().parse(await c.req.json());
    const access = await grantSponsoredCredit(c.env.DB, { ...body, ownerId: c.req.param('id'), operatorId: c.get('session').user.id });
    await requeueAfterCredit(c.env, c.req.param('id'));
    return c.json({ access });
  });

  r.post('/operator/beta/accounts/:id/end', async (c) => {
    const body = mutationSchema.strict().parse(await c.req.json());
    const access = await endAccountAccess(c.env.DB, { ...body, ownerId: c.req.param('id'), operatorId: c.get('session').user.id });
    return c.json({ access });
  });

  r.post('/operator/accounts/confirm-email', async (c) => {
    const body = mutationSchema.extend({ email: z.string().email().max(254) }).strict().parse(await c.req.json());
    const confirmed = await operatorConfirmEmail(c.env.DB, { ...body, operatorId: c.get('session').user.id });
    return c.json({ confirmed: true, ...confirmed });
  });

  r.post('/operator/beta/accounts/:id/internal', async (c) => {
    const body = mutationSchema.strict().parse(await c.req.json());
    const access = await setInternalAccess(c.env.DB, { ...body, ownerId: c.req.param('id'), operatorId: c.get('session').user.id });
    return c.json({ access });
  });

  r.get('/beta/invitations/:token', async (c) => {
    const session = await (auth ?? c.get('auth')).api.getSession({ headers: c.req.raw.headers }).catch(() => null);
    const viewerEmail = session && session.user.emailVerified !== false ? session.user.email : null;
    return c.json(await inspectBetaInvitation(c.env.DB, c.req.param('token'), new Date(), viewerEmail));
  });

  r.post('/beta/claim', async (c) => {
    const body = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/) }).strict().parse(await c.req.json());
    const userId = c.get('session').user.id;
    const claim = await claimBetaInvitation(c.env.DB, userId, body.token);
    if (!claim.alreadyClaimed) await requeueAfterCredit(c.env, userId);
    return c.json(claim);
  });

  return r;
}
