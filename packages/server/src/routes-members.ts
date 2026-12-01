import { Hono } from 'hono';
import type { Context } from 'hono';
import type { Env } from './types';
import type { Auth } from './auth';
import { requireOwner, sessionGuard } from './dashboard';
import type { SessionVars } from './dashboard';
import {
  acceptMemberInvite,
  createMemberInvite,
  findActiveMembership,
  findLiveMemberByEmail,
  findMemberByToken,
  leaveWorkspace,
  listMembers,
  normalizeInviteEmail,
  removeMember
} from './db/members';
import type { MemberListing, WorkspaceMemberRow } from './db/members';
import { countOccupiedSeats, getResourceSettings } from './db/metering';
import { countProjectsByOwner } from './db/projects';
import { allowEmail } from './db/email-sends';
import { dashboardUrlFor, sendMemberInviteEmail } from './notify';
import type { InviteOwner } from './notify';
import { logError } from './log';
import { formatRate, includedFor, planAllowsOverage, rateMicrosFor, resourceDef } from './monetization';
import type { PlanId, ResourceDef } from './monetization';
import { overageAffordable } from './overage-budget';
import { resolveAccountAccess } from './account-access';
import { billingMode } from './billing-mode';

type MembersApp = { Bindings: Env; Variables: SessionVars };
type MembersContext = Context<MembersApp>;

const INVITE_MAILS_PER_RECIPIENT_DAY = 1;
const INVITE_MAILS_PER_WORKSPACE_DAY = 20;

interface SeatPolicy {
  plan: PlanId;
  included: number;
  occupied: number;
  rateMicros: number | null;
  rate: string;
  overageAllowed: boolean;
  overagePermitted: boolean;
  blocked: boolean;
  commercialOverage: boolean;
}

async function userEmail(db: Env['DB'], userId: string): Promise<string> {
  const row = (await db.prepare('SELECT email FROM user WHERE id = ?').bind(userId).first()) as {
    email?: string | null;
  } | null;
  return row?.email ?? '';
}

async function inviteOwner(db: Env['DB'], userId: string): Promise<InviteOwner> {
  const row = (await db.prepare('SELECT email, name FROM user WHERE id = ?').bind(userId).first()) as {
    email?: string | null;
    name?: string | null;
  } | null;
  return { email: row?.email ?? '', name: row?.name ?? null };
}

async function soleAppName(db: Env['DB'], ownerId: string): Promise<string | null> {
  const rows = (await db.prepare('SELECT name FROM projects WHERE owner_id = ? AND COALESCE(archived, 0) = 0 LIMIT 2').bind(ownerId).all()) as { results: Array<{ name?: string | null }> };
  return rows.results.length === 1 ? rows.results[0].name ?? null : null;
}

async function seatPolicy(env: Env, db: Env['DB'], ownerId: string, pendingSeat = false): Promise<SeatPolicy> {
  const secrets = env as unknown as Record<string, string | undefined>;
  const def: ResourceDef = resourceDef(secrets, 'seats');
  const access = await resolveAccountAccess(db, ownerId);
  const plan = access.effectivePlan;
  const included = access.internal ? -1 : includedFor(secrets, def, plan);
  const occupied = (await countOccupiedSeats(db, ownerId)) + 1;
  const commercialOverage = access.purchasesAllowed && billingMode(env) !== 'beta';
  const rateMicros = commercialOverage ? rateMicrosFor(secrets, def) : null;
  const settings = await getResourceSettings(db, ownerId, 'seats');
  const overagePermitted = commercialOverage && planAllowsOverage(secrets, def, plan) && settings.overageAllowed;
  const counted = occupied - (pendingSeat ? 1 : 0);
  const atLimit = included >= 0 && counted >= included;
  const covered = atLimit && overagePermitted ? await overageAffordable(db, secrets, ownerId, plan, 'seats') : false;
  const blocked = atLimit && !covered;
  return {
    plan,
    included,
    occupied,
    rateMicros,
    rate: commercialOverage ? formatRate(def, secrets) : '',
    overageAllowed: commercialOverage && settings.overageAllowed,
    overagePermitted,
    blocked,
    commercialOverage
  };
}

function blockedPayload(policy: SeatPolicy, forInvitee = false): { error: string; rateMicros: number | null; rate: string; included: number; occupied: number } {
  const seats = policy.included === 1 ? 'seat' : 'seats';
  const error = forInvitee
    ? 'This workspace has no free seat; ask the owner to free one.'
    : !policy.commercialOverage
    ? `Your workspace includes ${policy.included} ${seats}. Remove an unused member or ask the operator about additional capacity; no automatic charges apply.`
    : policy.overagePermitted && policy.rate
    ? `Adding a seat beyond your included ${policy.included} ${seats} costs ${policy.rate} from your credit, which does not cover this month's extra usage plus another seat. Add credit to keep accepting new members over your plan.`
    : policy.plan === 'free'
    ? `Your plan includes ${policy.included} ${seats} and stops at the limit. Upgrade to a paid plan or enable seat overage billing to add more members.`
    : `Your plan includes ${policy.included} ${seats} and stops at the limit. Remove a member or enable seat overage billing to add more members.`;
  return { error, rateMicros: policy.rateMicros, rate: policy.rate, included: policy.included, occupied: policy.occupied };
}

function seatCapFor(policy: SeatPolicy): number | null {
  if (policy.overagePermitted || policy.included < 0) return null;
  return policy.included - 1;
}

async function inviteMailAllowed(env: Env, workspaceId: string, recipient: string): Promise<boolean> {
  try {
    if (!(await allowEmail(env.DB, 'member_invite', recipient, INVITE_MAILS_PER_RECIPIENT_DAY, 'day'))) return false;
    return await allowEmail(env.DB, 'member_invite_workspace', workspaceId, INVITE_MAILS_PER_WORKSPACE_DAY, 'day');
  } catch (err) {
    logError('email.cap_unavailable', err, { kind: 'member_invite' });
    return true;
  }
}

async function sendInviteMail(env: Env, workspaceId: string, recipient: string, inviteToken: string): Promise<boolean> {
  try {
    const owner = await inviteOwner(env.DB, workspaceId);
    if (!owner.email) return false;
    if (!(await inviteMailAllowed(env, workspaceId, recipient))) return false;
    return await sendMemberInviteEmail(env, recipient, owner, inviteToken, await soleAppName(env.DB, workspaceId));
  } catch (err) {
    logError('email.failed', err, { kind: 'member_invite' });
    return false;
  }
}

function inviteUrlFor(env: Env, inviteToken: string): string {
  return `${dashboardUrlFor(env)}?invite=${inviteToken}`;
}

async function joinBlockedReason(env: Env, userId: string): Promise<string | null> {
  if (await countProjectsByOwner(env.DB, userId) > 0) {
    return 'You own apps in your own workspace; leave or delete them first, or join with another account';
  }
  if ((await resolveAccountAccess(env.DB, userId)).commercialPlan !== 'free') {
    return 'You have an active paid plan on your own account; cancel it in Billing first, or join with another account';
  }
  return null;
}

function isConstraintError(err: unknown): boolean {
  return err instanceof Error && /constraint/i.test(err.message);
}

async function respondExistingMember(c: MembersContext, existing: MemberListing): Promise<Response> {
  if (existing.status === 'active') return c.json({ error: 'already a member' }, 409);
  const { inviteToken, ...member } = existing;
  if (!inviteToken) return c.json({ error: 'invite link unavailable; remove this invite and send a new one' }, 409);
  const emailSent = await sendInviteMail(c.env, existing.ownerId, existing.email, inviteToken);
  return c.json({ member, inviteToken, inviteUrl: inviteUrlFor(c.env, inviteToken), emailSent, resent: true }, 200);
}

async function verifiedViewerId(c: MembersContext, auth?: Auth): Promise<string | null> {
  const session = await (auth ?? c.get('auth')).api.getSession({ headers: c.req.raw.headers });
  return session && session.user.emailVerified !== false ? session.user.id : null;
}

function mountPublicInvitePreview(r: Hono<MembersApp>, auth?: Auth): void {
  r.get('/members/invite', async (c) => {
    const token = c.req.query('token') ?? '';
    if (!token) return c.json({ error: 'token required' }, 400);
    const member: WorkspaceMemberRow | null = await findMemberByToken(c.env.DB, token);
    if (!member) return c.json({ error: 'invite not found' }, 404);
    const viewerId = await verifiedViewerId(c, auth);
    const joinBlocked = viewerId ? await joinBlockedReason(c.env, viewerId) : null;
    return c.json({ ownerEmail: await userEmail(c.env.DB, member.ownerId), email: member.email, ...(joinBlocked ? { joinBlocked } : {}) });
  });
}

export function membersRoutes(auth?: Auth): Hono<MembersApp> {
  const r = new Hono<MembersApp>();
  const guard = sessionGuard(auth);

  mountPublicInvitePreview(r, auth);
  r.use('/members', guard);
  r.use('/members/*', guard);

  r.get('/members', requireOwner, async (c) => {
    const workspaceId = c.get('workspaceId');
    const [items, policy] = await Promise.all([
      listMembers(c.env.DB, workspaceId),
      seatPolicy(c.env, c.env.DB, workspaceId)
    ]);
    return c.json({
      items: items.map(({ inviteToken, ...member }) =>
        member.status === 'invited' && inviteToken ? { ...member, inviteUrl: inviteUrlFor(c.env, inviteToken) } : member
      ),
      seats: {
        included: policy.included,
        occupied: policy.occupied,
        rateMicros: policy.rateMicros,
        overageAllowed: policy.overageAllowed,
        overagePaused: policy.blocked && policy.overagePermitted,
        plan: policy.plan
      }
    });
  });

  r.post('/members', requireOwner, async (c) => {
    const workspaceId = c.get('workspaceId');
    let body: { email?: unknown } | null = null;
    try { body = (await c.req.json()) as { email?: unknown } | null; } catch { body = null; }
    const email = typeof body?.email === 'string' ? normalizeInviteEmail(body.email) : '';
    if (!email || !email.includes('@')) return c.json({ error: 'valid email required' }, 400);
    const ownerEmail = await userEmail(c.env.DB, workspaceId);
    if (normalizeInviteEmail(ownerEmail) === email) return c.json({ error: 'You cannot invite your own email address.' }, 400);
    const existing = await findLiveMemberByEmail(c.env.DB, workspaceId, email);
    if (existing) return respondExistingMember(c, existing);
    const policy = await seatPolicy(c.env, c.env.DB, workspaceId);
    if (policy.blocked) return c.json(blockedPayload(policy), 402);
    const created = await createMemberInvite(c.env.DB, workspaceId, email, seatCapFor(policy));
    if (!created) {
      const raced = await findLiveMemberByEmail(c.env.DB, workspaceId, email);
      if (raced) return respondExistingMember(c, raced);
      return c.json(blockedPayload(policy), 402);
    }
    const { member, inviteToken } = created;
    const emailSent = await sendInviteMail(c.env, workspaceId, email, inviteToken);
    const overIncluded = policy.included >= 0 && policy.occupied >= policy.included;
    const costWarning = overIncluded && policy.rate
      ? `This seat exceeds your included ${policy.included} seats and bills ${policy.rate} from your prepaid balance.`
      : undefined;
    return c.json({ member, inviteToken, inviteUrl: inviteUrlFor(c.env, inviteToken), emailSent, ...(costWarning ? { costWarning } : {}) }, 201);
  });

  r.post('/members/accept', async (c) => {
    const session = c.get('session');
    const userId = session.user.id;
    let body: { inviteToken?: unknown } | null = null;
    try { body = (await c.req.json()) as { inviteToken?: unknown } | null; } catch { body = null; }
    const inviteToken = typeof body?.inviteToken === 'string' ? body.inviteToken.trim() : '';
    if (!inviteToken) return c.json({ error: 'inviteToken required' }, 400);
    const member: WorkspaceMemberRow | null = await findMemberByToken(c.env.DB, inviteToken);
    if (!member) return c.json({ error: 'invite not found' }, 404);
    if (member.ownerId === userId) return c.json({ error: 'cannot accept an invite to your own workspace' }, 400);
    const sessionEmail = typeof session.user.email === 'string' ? session.user.email.trim().toLowerCase() : '';
    if (sessionEmail && member.email.toLowerCase() !== sessionEmail) {
      return c.json({ error: 'invite was sent to a different email', invitedEmail: member.email }, 403);
    }
    if (await findActiveMembership(c.env.DB, userId)) {
      return c.json({ error: 'already a member of a workspace' }, 409);
    }
    const joinBlocked = await joinBlockedReason(c.env, userId);
    if (joinBlocked) return c.json({ error: joinBlocked }, 409);
    const policy = await seatPolicy(c.env, c.env.DB, member.ownerId, true);
    if (policy.blocked) return c.json(blockedPayload(policy, true), 402);
    let accepted: Awaited<ReturnType<typeof acceptMemberInvite>>;
    try {
      accepted = await acceptMemberInvite(c.env.DB, member.ownerId, inviteToken, userId, seatCapFor(policy));
    } catch (err) {
      if (isConstraintError(err)) return c.json({ error: 'invite no longer valid' }, 409);
      throw err;
    }
    if (accepted === 'seat-capped') return c.json(blockedPayload(policy, true), 402);
    if (accepted === 'invalid') return c.json({ error: 'invite no longer valid' }, 409);
    return c.json({ ok: true, member: { ...member, userId, status: 'active' } });
  });

  r.post('/members/leave', async (c) => {
    if (!(await leaveWorkspace(c.env.DB, c.get('session').user.id))) return c.json({ error: 'not a workspace member' }, 404);
    return c.json({ ok: true });
  });

  r.delete('/members/:id', requireOwner, async (c) => {
    const workspaceId = c.get('workspaceId');
    const removed = await removeMember(c.env.DB, workspaceId, c.req.param('id') ?? '');
    if (!removed) return c.json({ error: 'member not found' }, 404);
    return c.json({ ok: true });
  });

  return r;
}
