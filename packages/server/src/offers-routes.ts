import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import type { Env, SessionVars } from './types';
import type { Auth } from './auth';
import { sessionGuard } from './dashboard';
import { AccountAccessError } from './db/account-access';
import { claimDiscountInvitation, createDiscountInvitation, inspectDiscountInvitation, revokeDiscountInvitation, setOfferAdmissionCap } from './db/offers';
import { claimReferral, createReferralLink, getOperatorOffers, getOwnerOffers, inspectReferralLink, reviewReferral } from './db/referrals';
import { getPromotionalCreditSummary } from './db/promotional-grants';
import { isPlatformOperator } from './account-access';
import { clientIpKey } from './middleware-ratelimit';
import { requireOperatorStepUp } from './operator-step-up';

type OfferApp = { Bindings: Env; Variables: SessionVars };

const tokenSchema = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
const mutation = z.object({ reason: z.string().trim().min(1).max(500), idempotencyKey: z.string().regex(/^[a-zA-Z0-9_-]{6,100}$/) });

export function offerRoutes(auth?: Auth): Hono<OfferApp> {
  const r = new Hono<OfferApp>();
  const guard = sessionGuard(auth);

  for (const path of ['/offers', '/offers/*', '/referrals/*', '/operator/offers', '/operator/offers/*']) {
    r.use(path, bodyLimit({ maxSize: 4096 }), async (c, next) => {
      c.header('Cache-Control', 'no-store');
      if (!['GET', 'HEAD'].includes(c.req.method)) {
        const origin = c.req.header('origin');
        const expected = new URL(c.env.APP_BASE_URL ?? c.req.url).origin;
        if ((origin && origin !== expected) || c.req.header('sec-fetch-site') === 'cross-site') return c.json({ error: 'Cross-site offer changes are not allowed' }, 403);
        if (!c.req.header('content-type')?.toLowerCase().startsWith('application/json')) return c.json({ error: 'JSON is required' }, 400);
        if (c.env.RATE_LIMITER && !(await c.env.RATE_LIMITER.limit({ key: `offers:${clientIpKey(c.req.header('cf-connecting-ip') ?? 'unknown')}` })).success) return c.json({ error: 'Too many offer requests; retry shortly' }, 429);
      }
      await next();
    });
  }
  r.use('/offers', guard);
  r.use('/offers/discount/claim', guard);
  r.use('/referrals/link', guard);
  r.use('/referrals/claim', guard);
  for (const path of ['/operator/offers', '/operator/offers/*']) {
    r.use(path, guard, async (c, next) => {
      if (!(await isPlatformOperator(c.env.DB, c.env.OPERATOR_USER_IDS, c.get('session').user.id))) return c.json({ error: 'Platform operator access required' }, 403);
      await next();
    }, requireOperatorStepUp);
  }

  r.onError((error, c) => {
    if (error instanceof AccountAccessError) return c.json({ error: error.message }, error.status);
    if (error instanceof z.ZodError || error instanceof SyntaxError) return c.json({ error: 'Invalid offer request' }, 400);
    console.error(JSON.stringify({ event: 'offers.failed', name: error.name }));
    return c.json({ error: 'The offer could not be updated' }, 500);
  });

  r.get('/offers', async (c) => {
    const ownerId = c.get('session').user.id;
    const workspaceId = c.get('workspaceId');
    const offers = await getOwnerOffers(c.env.DB, ownerId);
    return c.json({ ownerId, ...offers, workspace: { ownerId: workspaceId, promotionalCredit: workspaceId === ownerId ? offers.promotionalCredit : await getPromotionalCreditSummary(c.env.DB, workspaceId) } });
  });

  r.post('/offers/discount/inspect', async (c) => {
    const { token } = tokenSchema.parse(await c.req.json());
    return c.json(await inspectDiscountInvitation(c.env.DB, token));
  });

  r.post('/offers/discount/claim', async (c) => {
    const { token } = tokenSchema.parse(await c.req.json());
    return c.json(await claimDiscountInvitation(c.env.DB, c.get('session').user.id, token));
  });

  r.post('/referrals/inspect', async (c) => {
    const { code } = z.object({ code: z.string().regex(/^[a-f0-9]{64}$/) }).strict().parse(await c.req.json());
    return c.json(await inspectReferralLink(c.env.DB, code));
  });

  r.post('/referrals/link', async (c) => {
    const { displayName } = z.object({ displayName: z.string().trim().min(1).max(80) }).strict().parse(await c.req.json());
    const link = await createReferralLink(c.env.DB, c.get('session').user.id, displayName);
    const url = new URL('/dashboard/', c.env.APP_BASE_URL ?? c.req.url);
    url.hash = `referral=${link.code}`;
    return c.json({ ...link, url: url.toString() });
  });

  r.post('/referrals/claim', async (c) => {
    z.object({}).strict().parse(await c.req.json());
    return c.json(await claimReferral(c.env.DB, c.get('session').user.id));
  });

  r.get('/operator/offers', async (c) => c.json(await getOperatorOffers(c.env.DB)));

  r.post('/operator/offers/settings', async (c) => {
    const body = mutation.extend({ admissionCap: z.number().int().min(0).max(10_000) }).strict().parse(await c.req.json());
    return c.json({ program: await setOfferAdmissionCap(c.env.DB, c.get('session').user.id, body.admissionCap, body.reason, body.idempotencyKey) });
  });

  r.post('/operator/offers/discount-invites', async (c) => {
    const body = z.object({ email: z.string().email().max(254), expiresInDays: z.number().int().min(1).max(30).optional() }).strict().parse(await c.req.json());
    const created = await createDiscountInvitation(c.env.DB, c.get('session').user.id, body.email, body.expiresInDays);
    const url = new URL('/dashboard/', c.env.APP_BASE_URL ?? c.req.url);
    url.hash = `discountInvite=${created.token}`;
    return c.json({ invite: created.invite, claimUrl: url.toString() }, 201);
  });

  r.post('/operator/offers/discount-invites/:id/revoke', async (c) => {
    z.object({}).strict().parse(await c.req.json());
    await revokeDiscountInvitation(c.env.DB, c.get('session').user.id, c.req.param('id'));
    return c.json({ revoked: true });
  });

  r.post('/operator/offers/referrals/:ownerId/review', async (c) => {
    const body = mutation.extend({ decision: z.enum(['approve', 'deny']) }).strict().parse(await c.req.json());
    await reviewReferral(c.env.DB, { ...body, ownerId: c.req.param('ownerId'), operatorId: c.get('session').user.id });
    return c.json({ reviewed: true });
  });

  return r;
}
