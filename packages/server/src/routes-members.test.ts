import { describe, expect, it, vi } from 'vitest';
import type { Hono } from 'hono';
import type { D1Database } from '@cloudflare/workers-types';
import { createApp } from './index';
import type { AppContext } from './index';
import { createTestD1, SANDBOX_BILLING_ENV, seedUser } from './test-members';
import { applyPlanSync } from './db/billing';
import { countOccupiedSeats, putSample, setResourceSettings } from './db/metering';
import { currentPeriod } from './db/usage';
import { daysInMonth, previousPeriod } from './monetization';
import type { Env } from './types';

const SESSION_SECRET = 'members-test-secret-0123456789abcdefghijklmnop';
const BASE = 'http://localhost:8787';

interface MemberDoc {
  id: string;
  ownerId: string;
  userId: string | null;
  email: string;
  role: string;
  status: string;
}

interface SeatsSummary {
  included: number;
  occupied: number;
  rateMicros: number | null;
  overageAllowed: boolean;
  overagePaused: boolean;
  plan: string;
}

function sessionEnv(db: D1Database, overrides: Record<string, unknown> = {}): Env {
  return {
    DB: db,
    AUTH_SECRET: SESSION_SECRET,
    APP_BASE_URL: BASE,
    RATE_LIMITER: { limit: async () => ({ success: true }) },
    ...SANDBOX_BILLING_ENV,
    ...overrides
  } as unknown as Env;
}

async function signInUser(db: D1Database, email: string): Promise<{ app: Hono<AppContext>; cookie: string; uid: string }> {
  const uid = await seedUser(db, email, 'password123', 'Member Tester');
  const app = createApp();
  const signIn = await app.request('/api/auth/sign-in/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'password123' })
  }, sessionEnv(db));
  expect(signIn.status).toBe(200);
  const cookie = signIn.headers.get('set-cookie')!.split(';')[0];
  return { app, cookie, uid };
}

async function inviteMember(
  app: Hono<AppContext>,
  cookie: string,
  db: D1Database,
  email: string
): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await app.request('/api/members', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ email })
  }, sessionEnv(db));
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

async function seedInvitedMember(db: D1Database, ownerId: string, email: string): Promise<string> {
  const id = crypto.randomUUID();
  await db.prepare(
    "INSERT INTO workspace_members (id, owner_id, email, role, status, invited_at) VALUES (?, ?, ?, 'member', 'invited', ?)"
  )
    .bind(id, ownerId, email, new Date().toISOString())
    .run();
  return id;
}

async function seedPreviousMonthSeatSamples(db: D1Database, ownerId: string, seatsPerDay: number): Promise<void> {
  const period = previousPeriod(currentPeriod());
  for (let day = 1; day <= daysInMonth(period); day += 1) {
    await putSample(db, ownerId, 'seats', `${period}-${String(day).padStart(2, '0')}`, seatsPerDay);
  }
}

async function seedActiveMember(db: D1Database, ownerId: string, email: string): Promise<void> {
  await db.prepare(
    "INSERT INTO workspace_members (id, owner_id, email, role, status, invited_at, accepted_at) VALUES (?, ?, ?, 'member', 'active', ?, ?)"
  )
    .bind(crypto.randomUUID(), ownerId, email, new Date().toISOString(), new Date().toISOString())
    .run();
}

async function seedBalance(db: D1Database, userId: string, micros: number): Promise<void> {
  await db.prepare('INSERT INTO billing_state (user_id, balance_micros, status, updated_at) VALUES (?, ?, ?, ?)')
    .bind(userId, micros, 'active', new Date().toISOString())
    .run();
}

async function findActiveMembershipCount(db: D1Database, userId: string): Promise<number> {
  const row = (await db.prepare("SELECT COUNT(*) AS c FROM workspace_members WHERE user_id = ? AND status = 'active'").bind(userId).first()) as {
    c: number;
  };
  return Number(row.c);
}

describe('members API', () => {
  it('answers 401 without a session', async () => {
    const db = await createTestD1();
    const res = await createApp().request('/api/members', {}, sessionEnv(db));
    expect(res.status).toBe(401);
  });

  it('lists members with the seats summary for the owner', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'list-owner@x.test');
    await seedInvitedMember(db, uid, 'pending@x.test');
    const res = await app.request('/api/members', { headers: { cookie } }, sessionEnv(db));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: MemberDoc[]; seats: SeatsSummary };
    expect(body.items).toHaveLength(1);
    expect(body.items[0]).toMatchObject({ ownerId: uid, email: 'pending@x.test', role: 'member', status: 'invited' });
    expect(body.seats).toEqual({ included: 1, occupied: 2, rateMicros: 5_000_000, overageAllowed: false, overagePaused: false, plan: 'free' });
  });

  it('blocks a free owner from inviting with a clear stop-at-limit message', async () => {
    const db = await createTestD1();
    const { app, cookie } = await signInUser(db, 'free-owner@x.test');
    const { status, body } = await inviteMember(app, cookie, db, 'anyone@x.test');
    expect(status).toBe(402);
    expect(body).toMatchObject({
      rateMicros: 5_000_000,
      rate: '€5 / seat-month',
      included: 1,
      occupied: 1
    });
    expect(String(body.error)).toContain('includes 1 seat');
    expect(String(body.error)).toContain('stops at the limit');
  });

  it('invites within the pro included seats without a cost warning', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'pro-owner@x.test');
    await applyPlanSync(db, uid, 'pro', 'sub_pro1');
    const { status, body } = await inviteMember(app, cookie, db, 'first@x.test');
    expect(status).toBe(201);
    expect(body.costWarning).toBeUndefined();
    expect(body.inviteToken).toMatch(/^[0-9a-f]{32}$/);
    expect(body.member).toMatchObject({ ownerId: uid, email: 'first@x.test', status: 'invited' });
    expect(await countOccupiedSeats(db, uid)).toBe(1);
  });

  it('allows an over-included pro invite with prepaid balance and returns the cost warning', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'pro-over@x.test');
    await seedBalance(db, uid, 5_000_000);
    await applyPlanSync(db, uid, 'pro', 'sub_over');
    await setResourceSettings(db, uid, 'seats', { overageAllowed: true });
    for (let i = 0; i < 4; i += 1) await seedInvitedMember(db, uid, `filler${i}@x.test`);
    const { status, body } = await inviteMember(app, cookie, db, 'extra@x.test');
    expect(status).toBe(201);
    expect(body.costWarning).toBe('This seat exceeds your included 5 seats and bills €5 / seat-month from your prepaid balance.');
  });

  it('refuses an over-included invite unless credit covers the month so far plus one more seat', async () => {
    const owner = async (email: string, balance: number) => {
      const db = await createTestD1();
      const { app, cookie, uid } = await signInUser(db, email);
      await seedBalance(db, uid, balance);
      await applyPlanSync(db, uid, 'pro', `sub_${email}`);
      await setResourceSettings(db, uid, 'seats', { overageAllowed: true });
      await seedPreviousMonthSeatSamples(db, uid, 8);
      for (let i = 0; i < 4; i += 1) await seedInvitedMember(db, uid, `gate${i}@x.test`);
      return inviteMember(app, cookie, db, 'gated@x.test');
    };
    expect((await owner('gate-ok@x.test', 20_000_000)).status).toBe(201);
    const short = await owner('gate-short@x.test', 19_999_999);
    expect(short.status).toBe(402);
    expect(short.body.error).toBe(
      "Adding a seat beyond your included 5 seats costs €5 / seat-month from your credit, which does not cover this month's extra usage plus another seat. Add credit to keep accepting new members over your plan."
    );
  });

  it('refuses a negative balance for an over-included invite', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'gate-negative@x.test');
    await seedBalance(db, uid, -1_000_000);
    await applyPlanSync(db, uid, 'pro', 'sub_gate_negative');
    await setResourceSettings(db, uid, 'seats', { overageAllowed: true });
    for (let i = 0; i < 4; i += 1) await seedInvitedMember(db, uid, `neg${i}@x.test`);
    expect((await inviteMember(app, cookie, db, 'neg@x.test')).status).toBe(402);
  });

  it('accepts an over-included invite only while credit covers one more seat', async () => {
    const accept = async (email: string, balance: number) => {
      const db = await createTestD1();
      const owner = await signInUser(db, `owner-${email}`);
      await seedBalance(db, owner.uid, balance);
      await applyPlanSync(db, owner.uid, 'pro', `sub_${email}`);
      await setResourceSettings(db, owner.uid, 'seats', { overageAllowed: true });
      for (let i = 0; i < 4; i += 1) await seedActiveMember(db, owner.uid, `active${i}-${email}`);
      const inviteId = await seedInvitedMember(db, owner.uid, email);
      await db.prepare('UPDATE workspace_members SET invite_token = ? WHERE id = ?').bind('c'.repeat(32), inviteId).run();
      const joiner = await signInUser(db, email);
      return joiner.app.request('/api/members/accept', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: joiner.cookie },
        body: JSON.stringify({ inviteToken: 'c'.repeat(32) })
      }, sessionEnv(db));
    };
    expect((await accept('accept-short@x.test', 4_999_999)).status).toBe(402);
    expect((await accept('accept-ok@x.test', 5_000_000)).status).toBe(200);
  });

  it('reports paused seat overage in the seats summary when credit cannot cover another seat', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'paused-seats@x.test');
    await applyPlanSync(db, uid, 'pro', 'sub_paused_seats');
    await setResourceSettings(db, uid, 'seats', { overageAllowed: true });
    for (let i = 0; i < 4; i += 1) await seedInvitedMember(db, uid, `paused${i}@x.test`);
    const res = await app.request('/api/members', { headers: { cookie } }, sessionEnv(db));
    const body = (await res.json()) as { seats: SeatsSummary };
    expect(body.seats.overagePaused).toBe(true);
    await db.prepare('UPDATE billing_state SET balance_micros = 5000000 WHERE user_id = ?').bind(uid).run();
    const covered = await app.request('/api/members', { headers: { cookie } }, sessionEnv(db));
    expect(((await covered.json()) as { seats: SeatsSummary }).seats.overagePaused).toBe(false);
  });

  it('mails the invite with the owner name and the single app, or their team when the workspace holds several apps', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'maya@example.com');
    await applyPlanSync(db, uid, 'pro', 'sub_invite_copy');
    const sent: Array<{ to: string; subject: string; text: string; html: string }> = [];
    const env = sessionEnv(db, { EMAIL: { send: async (message: { to: string; subject: string; text: string; html: string }) => { sent.push(message); return { messageId: 'm' }; } } });
    const invite = async (email: string) => {
      const res = await app.request('/api/members', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ email }) }, env);
      expect(res.status).toBe(201);
    };
    await invite('nobody@x.test');
    expect(sent[0].subject).toBe('Member Tester (maya@example.com) invited you to their team on Testosaurus');
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('p-pocket', uid, 'Pocket Recipes', new Date().toISOString()).run();
    await invite('one-app@x.test');
    expect(sent[1].subject).toBe('Member Tester (maya@example.com) invited you to Pocket Recipes on Testosaurus');
    expect(sent[1].text).toContain('Member Tester (maya@example.com) invited you to join their team.');
    expect(sent[1].text.split('\n')[0]).toBe('Join Pocket Recipes on Testosaurus');
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('p-second', uid, 'Second App', new Date().toISOString()).run();
    await invite('two-apps@x.test');
    expect(sent[2].subject).toBe('Member Tester (maya@example.com) invited you to their team on Testosaurus');
  });

  it('does not count an archived app as the single app named in the invite', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'maya@example.com');
    await applyPlanSync(db, uid, 'pro', 'sub_invite_archived');
    const sent: Array<{ subject: string }> = [];
    const env = sessionEnv(db, { EMAIL: { send: async (message: { subject: string }) => { sent.push(message); return { messageId: 'm' }; } } });
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, archived) VALUES (?, ?, ?, ?, 1)').bind('p-old', uid, 'Old App', new Date().toISOString()).run();
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('p-live', uid, 'Live App', new Date().toISOString()).run();
    const res = await app.request('/api/members', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ email: 'one-live@x.test' }) }, env);
    expect(res.status).toBe(201);
    expect(sent[0].subject).toContain('invited you to Live App on Testosaurus');
  });

  it('blocks an over-included invite when the workspace disables seat overage', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'pro-nolimit@x.test');
    await applyPlanSync(db, uid, 'pro', 'sub_nolimit');
    await setResourceSettings(db, uid, 'seats', { overageAllowed: false });
    for (let i = 0; i < 4; i += 1) await seedInvitedMember(db, uid, `cap${i}@x.test`);
    const { status, body } = await inviteMember(app, cookie, db, 'blocked@x.test');
    expect(status).toBe(402);
    expect(body).toMatchObject({ rateMicros: 5_000_000, rate: '€5 / seat-month', included: 5, occupied: 5 });
    expect(String(body.error)).toContain('stops at the limit');
  });

  it('blocks an over-included invite when the balance cannot cover the seat rate', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'pro-broke@x.test');
    await applyPlanSync(db, uid, 'pro', 'sub_broke');
    await setResourceSettings(db, uid, 'seats', { overageAllowed: true });
    for (let i = 0; i < 4; i += 1) await seedInvitedMember(db, uid, `poor${i}@x.test`);
    const { status, body } = await inviteMember(app, cookie, db, 'poor@x.test');
    expect(status).toBe(402);
    expect(String(body.error)).toContain('€5 / seat-month');
  });

  it('lets an enterprise owner invite and accept members beyond five seats with zero balance', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'ent-owner@x.test');
    await applyPlanSync(db, uid, 'enterprise', 'sub_ent');
    for (let i = 0; i < 6; i += 1) await seedInvitedMember(db, uid, `ent-fill${i}@x.test`);
    const invited = await inviteMember(app, cookie, db, 'ent-joiner@x.test');
    expect(invited.status).toBe(201);
    expect(invited.body.costWarning).toBeUndefined();
    const joiner = await signInUser(db, 'ent-joiner@x.test');
    const accept = await joiner.app.request('/api/members/accept', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: joiner.cookie },
      body: JSON.stringify({ inviteToken: invited.body.inviteToken })
    }, sessionEnv(db));
    expect(accept.status).toBe(200);
    expect(await countOccupiedSeats(db, uid)).toBe(7);
  });

  it('accepts an invite and links the user', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'accept-owner@x.test');
    await applyPlanSync(db, uid, 'pro', 'sub_accept');
    const invited = await inviteMember(app, cookie, db, 'joiner@x.test');
    expect(invited.status).toBe(201);
    const inviteToken = invited.body.inviteToken as string;
    const member = await signInUser(db, 'joiner@x.test');
    const accept = await member.app.request('/api/members/accept', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: member.cookie },
      body: JSON.stringify({ inviteToken })
    }, sessionEnv(db));
    expect(accept.status).toBe(200);
    const doc = (await accept.json()) as { ok: boolean; member: MemberDoc };
    expect(doc.ok).toBe(true);
    expect(doc.member).toMatchObject({ userId: member.uid, status: 'active', ownerId: uid });
    const row = (await db.prepare('SELECT user_id, status FROM workspace_members WHERE invite_token = ?').bind(inviteToken).first()) as {
      user_id: string;
      status: string;
    };
    expect(row).toEqual({ user_id: member.uid, status: 'active' });
    expect(await countOccupiedSeats(db, uid)).toBe(1);
  });

  it('blocks acceptance when the target workspace is at its seat limit', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'capped-owner@x.test');
    await applyPlanSync(db, uid, 'pro', 'sub_capped');
    await setResourceSettings(db, uid, 'seats', { overageAllowed: false });
    const stale = await inviteMember(app, cookie, db, 'late-joiner@x.test');
    expect(stale.status).toBe(201);
    const staleToken = stale.body.inviteToken as string;
    for (let i = 0; i < 4; i += 1) await seedInvitedMember(db, uid, `capper${i}@x.test`);
    const joiner = await signInUser(db, 'late-joiner@x.test');
    const late = await joiner.app.request('/api/members/accept', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: joiner.cookie },
      body: JSON.stringify({ inviteToken: staleToken })
    }, sessionEnv(db));
    expect(late.status).toBe(402);
    const body = (await late.json()) as { error: string; included: number; occupied: number };
    expect(body.included).toBe(5);
    expect(body.occupied).toBe(6);
    expect(body.error).toBe('This workspace has no free seat; ask the owner to free one.');
    expect(await findActiveMembershipCount(db, joiner.uid)).toBe(0);
  });

  it('rejects unknown tokens and users who already belong to a workspace', async () => {
    const db = await createTestD1();
    const first = await signInUser(db, 'ws-a@x.test');
    const second = await signInUser(db, 'ws-b@x.test');
    const joiner = await signInUser(db, 'wanderer@x.test');
    await applyPlanSync(db, first.uid, 'pro', 'sub_ws_a');
    await applyPlanSync(db, second.uid, 'pro', 'sub_ws_b');
    const missing = await joiner.app.request('/api/members/accept', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: joiner.cookie },
      body: JSON.stringify({ inviteToken: 'f'.repeat(32) })
    }, sessionEnv(db));
    expect(missing.status).toBe(404);
    const invitedA = await inviteMember(first.app, first.cookie, db, 'wanderer@x.test');
    expect(invitedA.status).toBe(201);
    const acceptedA = await joiner.app.request('/api/members/accept', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: joiner.cookie },
      body: JSON.stringify({ inviteToken: invitedA.body.inviteToken as string })
    }, sessionEnv(db));
    expect(acceptedA.status).toBe(200);
    const invitedB = await inviteMember(second.app, second.cookie, db, 'wanderer@x.test');
    expect(invitedB.status).toBe(201);
    const acceptedB = await joiner.app.request('/api/members/accept', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: joiner.cookie },
      body: JSON.stringify({ inviteToken: invitedB.body.inviteToken as string })
    }, sessionEnv(db));
    expect(acceptedB.status).toBe(409);
    expect(await acceptedB.json()).toEqual({ error: 'already a member of a workspace' });
  });

  it('removes a member and frees the seat', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'remove-owner@x.test');
    const memberId = await seedInvitedMember(db, uid, 'doomed@x.test');
    const res = await app.request(`/api/members/${memberId}`, { method: 'DELETE', headers: { cookie } }, sessionEnv(db));
    expect(res.status).toBe(200);
    expect(await countOccupiedSeats(db, uid)).toBe(0);
    const again = await app.request(`/api/members/${memberId}`, { method: 'DELETE', headers: { cookie } }, sessionEnv(db));
    expect(again.status).toBe(404);
  });

  it('gives members 403 on billing, invites, and member management', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'team-owner@x.test');
    await applyPlanSync(db, uid, 'pro', 'sub_team');
    const invited = await inviteMember(app, cookie, db, 'member@x.test');
    expect(invited.status).toBe(201);
    const inviteToken = invited.body.inviteToken as string;
    const member = await signInUser(db, 'member@x.test');
    const accept = await member.app.request('/api/members/accept', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: member.cookie },
      body: JSON.stringify({ inviteToken })
    }, sessionEnv(db));
    expect(accept.status).toBe(200);

    const billing = await member.app.request('/api/billing/state', { headers: { cookie: member.cookie } }, sessionEnv(db));
    expect(billing.status).toBe(403);
    expect(await billing.json()).toEqual({ error: 'owner role required' });

    const invites = await member.app.request('/api/invites', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: member.cookie },
      body: JSON.stringify({})
    }, sessionEnv(db));
    expect(invites.status).toBe(403);

    const list = await member.app.request('/api/members', { headers: { cookie: member.cookie } }, sessionEnv(db));
    expect(list.status).toBe(403);
  });

  it('blocks members from minting or listing management keys while the owner succeeds', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'keys-owner@x.test');
    await applyPlanSync(db, uid, 'pro', 'sub_keys');
    const invited = await inviteMember(app, cookie, db, 'keys-member@x.test');
    expect(invited.status).toBe(201);
    const member = await signInUser(db, 'keys-member@x.test');
    const accept = await member.app.request('/api/members/accept', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: member.cookie },
      body: JSON.stringify({ inviteToken: invited.body.inviteToken })
    }, sessionEnv(db));
    expect(accept.status).toBe(200);

    const env = sessionEnv(db, { MINT_LIMITER: { limit: async () => ({ success: true }) } });
    const memberMint = await member.app.request('/api/management/keys', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: member.cookie },
      body: JSON.stringify({ name: 'sneaky' })
    }, env);
    expect(memberMint.status).toBe(403);
    expect(await memberMint.json()).toEqual({ error: 'owner role required' });
    const memberList = await member.app.request('/api/management/keys', { headers: { cookie: member.cookie } }, env);
    expect(memberList.status).toBe(403);
    const keys = (await db.prepare('SELECT COUNT(*) AS c FROM management_keys').bind().first()) as { c: number };
    expect(Number(keys.c)).toBe(0);

    const ownerMint = await app.request('/api/management/keys', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ name: 'ci' })
    }, env);
    expect(ownerMint.status).toBe(201);
    const minted = (await ownerMint.json()) as { id: string };
    const ownerRevoke = await app.request(`/api/management/keys/${minted.id}`, { method: 'DELETE', headers: { cookie } }, env);
    expect(ownerRevoke.status).toBe(200);
  });

  it('blocks an owner from accepting an invite to their own workspace', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'self-invite@x.test');
    await applyPlanSync(db, uid, 'pro', 'sub_self');
    const invited = await inviteMember(app, cookie, db, 'self@x.test');
    expect(invited.status).toBe(201);
    const res = await app.request('/api/members/accept', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ inviteToken: invited.body.inviteToken })
    }, sessionEnv(db));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'cannot accept an invite to your own workspace' });
    const row = (await db.prepare('SELECT status, user_id FROM workspace_members WHERE invite_token = ?')
      .bind(invited.body.inviteToken)
      .first()) as { status: string; user_id: string | null };
    expect(row).toEqual({ status: 'invited', user_id: null });
    expect(await findActiveMembershipCount(db, uid)).toBe(0);
  });

  it('lets a member read their own plan and delete their own account', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'delete-owner@x.test');
    await applyPlanSync(db, uid, 'pro', 'sub_delete');
    const invited = await inviteMember(app, cookie, db, 'doomed-member@x.test');
    expect(invited.status).toBe(201);
    const member = await signInUser(db, 'doomed-member@x.test');
    const accept = await member.app.request('/api/members/accept', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: member.cookie },
      body: JSON.stringify({ inviteToken: invited.body.inviteToken })
    }, sessionEnv(db));
    expect(accept.status).toBe(200);

    const plan = await member.app.request('/api/account/plan', { headers: { cookie: member.cookie } }, sessionEnv(db));
    expect(plan.status).toBe(200);
    const planBody = (await plan.json()) as { plan: string };
    expect(planBody.plan).toBe('free');

    const res = await member.app.request('/api/account/delete', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: member.cookie },
      body: JSON.stringify({ password: 'password123', phrase: 'delete everything' })
    }, sessionEnv(db));
    expect(res.status).toBe(200);
    expect((await res.json()) as { ok: boolean }).toEqual({ ok: true });
    expect(await findActiveMembershipCount(db, member.uid)).toBe(0);
    const membershipRows = (await db.prepare('SELECT COUNT(*) AS c FROM workspace_members WHERE owner_id = ?').bind(uid).first()) as { c: number };
    expect(Number(membershipRows.c)).toBe(0);
    const ownerRow = await db.prepare('SELECT id FROM user WHERE id = ?').bind(uid).first();
    expect(ownerRow).not.toBeNull();
    const memberRow = await db.prepare('SELECT id FROM user WHERE id = ?').bind(member.uid).first();
    expect(memberRow).toBeNull();
  });

  it('scopes submissions to the workspace so members see owner data and outsiders do not', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'scope-owner@x.test');
    await applyPlanSync(db, uid, 'pro', 'sub_scope');
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)')
      .bind('p_scope', uid, 'Scoped', new Date().toISOString())
      .run();
    await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, distill_state, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind('s_scope', 'p_scope', 'tok', 'secret feedback', JSON.stringify({ url: 'https://secret.example' }), 'pending', new Date().toISOString())
      .run();
    const invited = await inviteMember(app, cookie, db, 'scope-member@x.test');
    expect(invited.status).toBe(201);
    const member = await signInUser(db, 'scope-member@x.test');
    const accept = await member.app.request('/api/members/accept', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: member.cookie },
      body: JSON.stringify({ inviteToken: invited.body.inviteToken })
    }, sessionEnv(db));
    expect(accept.status).toBe(200);
    const outsider = await signInUser(db, 'scope-outsider@x.test');

    const memberList = await member.app.request('/api/submissions', { headers: { cookie: member.cookie } }, sessionEnv(db));
    expect(memberList.status).toBe(200);
    const memberBody = (await memberList.json()) as { total: number; items: Array<{ id: string }> };
    expect(memberBody.total).toBe(1);
    expect(memberBody.items[0].id).toBe('s_scope');

    const memberDetail = await member.app.request('/api/submissions/s_scope', { headers: { cookie: member.cookie } }, sessionEnv(db));
    expect(memberDetail.status).toBe(200);
    const detailBody = (await memberDetail.json()) as { raw: string };
    expect(detailBody.raw).toBe('secret feedback');

    const outsiderList = await outsider.app.request('/api/submissions', { headers: { cookie: outsider.cookie } }, sessionEnv(db));
    expect(outsiderList.status).toBe(200);
    const outsiderBody = (await outsiderList.json()) as { total: number; items: unknown[] };
    expect(outsiderBody.total).toBe(0);
    expect(outsiderBody.items).toEqual([]);
    const outsiderDetail = await outsider.app.request('/api/submissions/s_scope', { headers: { cookie: outsider.cookie } }, sessionEnv(db));
    expect(outsiderDetail.status).toBe(404);
  });
});

describe('member invites: email delivery and accept UX', () => {
  it('emails the invitee a join link when an invite is created', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'invite-owner@x.test');
    await applyPlanSync(db, uid, 'pro', 'sub_invite');
    const send = vi.fn(async (_message: { to: string; subject: string; html: string; text: string }) => undefined);
    const res = await app.request('/api/members', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ email: 'newmate@x.test' })
    }, sessionEnv(db, { EMAIL: { send } }));
    expect(res.status).toBe(201);
    const body = (await res.json()) as { inviteToken: string; inviteUrl: string; emailSent: boolean };
    expect(body.emailSent).toBe(true);
    expect(body.inviteUrl).toBe(`http://localhost:8787/dashboard/?invite=${body.inviteToken}`);
    expect(send).toHaveBeenCalledTimes(1);
    const arg = send.mock.calls[0][0];
    expect(arg.to).toBe('newmate@x.test');
    expect(arg.subject).toContain('invited');
    expect(arg.text).toContain(`http://localhost:8787/dashboard/?invite=${body.inviteToken}`);
  });

  it('still creates the invite when the email send fails or EMAIL is unbound', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'invite-fail@x.test');
    await applyPlanSync(db, uid, 'pro', 'sub_invite_fail');
    const failing = await app.request('/api/members', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ email: 'failsend@x.test' })
    }, sessionEnv(db, { EMAIL: { send: vi.fn(async () => { throw new Error('send down'); }) } }));
    expect(failing.status).toBe(201);
    const failed = (await failing.json()) as { inviteToken: string; inviteUrl: string; emailSent: boolean };
    expect(failed.inviteToken).toBeTruthy();
    expect(failed.emailSent).toBe(false);
    expect(failed.inviteUrl).toBe(`http://localhost:8787/dashboard/?invite=${failed.inviteToken}`);
    const unbound = await app.request('/api/members', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ email: 'unbound@x.test' })
    }, sessionEnv(db));
    expect(unbound.status).toBe(201);
    const unboundBody = (await unbound.json()) as { inviteToken: string; inviteUrl: string; emailSent: boolean };
    expect(unboundBody.emailSent).toBe(false);
    expect(unboundBody.inviteUrl).toContain(unboundBody.inviteToken);
  });

  it('rejects acceptance from an account with a different email', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'identity-owner@x.test');
    await applyPlanSync(db, uid, 'pro', 'sub_identity');
    const invited = await inviteMember(app, cookie, db, 'rightmate@x.test');
    const wrong = await signInUser(db, 'wrongmate@x.test');
    const res = await wrong.app.request('/api/members/accept', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: wrong.cookie },
      body: JSON.stringify({ inviteToken: invited.body.inviteToken })
    }, sessionEnv(db));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'invite was sent to a different email', invitedEmail: 'rightmate@x.test' });
    expect(await countOccupiedSeats(db, uid)).toBe(1);
  });

  it('previews an invite for the signed-in invitee', async () => {
    const db = await createTestD1();
    const { app, cookie, uid } = await signInUser(db, 'preview-owner@x.test');
    await applyPlanSync(db, uid, 'pro', 'sub_preview');
    const invited = await inviteMember(app, cookie, db, 'preview-mate@x.test');
    const joiner = await signInUser(db, 'preview-mate@x.test');
    const res = await joiner.app.request(`/api/members/invite?token=${invited.body.inviteToken as string}`, { headers: { cookie: joiner.cookie } }, sessionEnv(db));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ownerEmail: 'preview-owner@x.test', email: 'preview-mate@x.test' });
    const missing = await joiner.app.request('/api/members/invite?token=deadbeefdeadbeefdeadbeefdeadbeef', { headers: { cookie: joiner.cookie } }, sessionEnv(db));
    expect(missing.status).toBe(404);
    const noToken = await joiner.app.request('/api/members/invite', { headers: { cookie: joiner.cookie } }, sessionEnv(db));
    expect(noToken.status).toBe(400);
  });
});

async function acceptAs(user: { app: Hono<AppContext>; cookie: string }, db: D1Database, inviteToken: unknown, env: Env = sessionEnv(db)): Promise<Response> {
  return user.app.request('/api/members/accept', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: user.cookie },
    body: JSON.stringify({ inviteToken })
  }, env);
}

async function seedBetaAccess(db: D1Database, ownerId: string): Promise<void> {
  const now = new Date();
  await db.prepare("INSERT INTO account_access (owner_id, kind, starts_at, expires_at, sponsored_balance_micros, sponsored_granted_micros, created_by, updated_at) VALUES (?, 'beta', ?, ?, 10000000, 10000000, 'test', ?)")
    .bind(ownerId, now.toISOString(), new Date(now.getTime() + 30 * 86_400_000).toISOString(), now.toISOString())
    .run();
}

async function seedAgedInvite(db: D1Database, ownerId: string, email: string, ageDays: number, token: string): Promise<void> {
  await db.prepare("INSERT INTO workspace_members (id, owner_id, email, role, status, invited_at, invite_token) VALUES (?, ?, ?, 'member', 'invited', ?, ?)")
    .bind(crypto.randomUUID(), ownerId, email, new Date(Date.now() - ageDays * 86_400_000).toISOString(), token)
    .run();
}

async function listAsOwner(app: Hono<AppContext>, cookie: string, db: D1Database): Promise<{ items: Array<MemberDoc & { inviteUrl?: string }>; seats: SeatsSummary }> {
  const res = await app.request('/api/members', { headers: { cookie } }, sessionEnv(db));
  expect(res.status).toBe(200);
  return (await res.json()) as { items: Array<MemberDoc & { inviteUrl?: string }>; seats: SeatsSummary };
}

describe('invite preview without a session', () => {
  const NOT_FOUND = { error: 'invite not found' };

  async function previewAnonymously(app: Hono<AppContext>, db: D1Database, token: string): Promise<Response> {
    return app.request(`/api/members/invite?token=${token}`, {}, sessionEnv(db));
  }

  async function ownerWithInvite(db: D1Database, ownerEmail: string, inviteeEmail: string): Promise<{ owner: Awaited<ReturnType<typeof signInUser>>; token: string; memberId: string }> {
    const owner = await signInUser(db, ownerEmail);
    await applyPlanSync(db, owner.uid, 'pro', `sub_${ownerEmail}`);
    const invited = await inviteMember(owner.app, owner.cookie, db, inviteeEmail);
    expect(invited.status).toBe(201);
    return { owner, token: invited.body.inviteToken as string, memberId: (invited.body.member as { id: string }).id };
  }

  it('shows a signed-out invitee exactly what the invite mail shows', async () => {
    const db = await createTestD1();
    const { owner, token } = await ownerWithInvite(db, 'anon-owner@x.test', 'anon-mate@x.test');
    const res = await previewAnonymously(owner.app, db, token);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(await res.json()).toEqual({ ownerEmail: 'anon-owner@x.test', email: 'anon-mate@x.test' });
  });

  it('answers a missing token with 400 and an unknown, revoked, used or expired token with the same not-found answer', async () => {
    const db = await createTestD1();
    const live = await ownerWithInvite(db, 'dead-owner@x.test', 'dead-mate@x.test');
    const revoked = await ownerWithInvite(db, 'dead-owner2@x.test', 'dead-mate2@x.test');
    const revocation = await revoked.owner.app.request(`/api/members/${revoked.memberId}`, { method: 'DELETE', headers: { cookie: revoked.owner.cookie } }, sessionEnv(db));
    expect(revocation.status).toBe(200);
    const used = await ownerWithInvite(db, 'dead-owner3@x.test', 'dead-mate3@x.test');
    expect((await acceptAs(await signInUser(db, 'dead-mate3@x.test'), db, used.token)).status).toBe(200);
    const expiredToken = 'c'.repeat(32);
    await seedAgedInvite(db, live.owner.uid, 'dead-late@x.test', 15, expiredToken);

    const noToken = await live.owner.app.request('/api/members/invite', {}, sessionEnv(db));
    expect(noToken.status).toBe(400);
    expect(await noToken.json()).toEqual({ error: 'token required' });
    expect((await previewAnonymously(live.owner.app, db, live.token)).status).toBe(200);
    for (const dead of ['f'.repeat(32), revoked.token, used.token, expiredToken]) {
      const res = await previewAnonymously(live.owner.app, db, dead);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual(NOT_FOUND);
    }
  });

  it('adds only the join blocker for a signed-in invitee and never the invite date', async () => {
    const db = await createTestD1();
    const { owner, token } = await ownerWithInvite(db, 'blocker-owner@x.test', 'blocker-mate@x.test');
    const joiner = await signInUser(db, 'blocker-mate@x.test');
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('p_blocker', joiner.uid, 'Mine', new Date().toISOString()).run();
    const signedOut = await previewAnonymously(owner.app, db, token);
    expect(await signedOut.json()).toEqual({ ownerEmail: 'blocker-owner@x.test', email: 'blocker-mate@x.test' });
    const signedIn = await joiner.app.request(`/api/members/invite?token=${token}`, { headers: { cookie: joiner.cookie } }, sessionEnv(db));
    expect(await signedIn.json()).toEqual({ ownerEmail: 'blocker-owner@x.test', email: 'blocker-mate@x.test', joinBlocked: expect.stringContaining('You own apps') });
  });

  it('rate-limits the preview per client IP before reading the token', async () => {
    const db = await createTestD1();
    const { owner, token } = await ownerWithInvite(db, 'limit-owner@x.test', 'limit-mate@x.test');
    const limit = vi.fn().mockResolvedValue({ success: false });
    const res = await owner.app.request(`/api/members/invite?token=${token}`, { headers: { 'cf-connecting-ip': '203.0.113.9' } }, sessionEnv(db, { RATE_LIMITER: { limit } }));
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: 'rate limited', code: 'rate_limited' });
    expect(limit).toHaveBeenCalledWith({ key: '203.0.113.9' });
  });

  it('still requires a session for accepting, leaving and every owner-only route', async () => {
    const db = await createTestD1();
    const { owner, token, memberId } = await ownerWithInvite(db, 'guard-owner@x.test', 'guard-mate@x.test');
    const anonymous = async (path: string, method: string, body?: unknown): Promise<Response> =>
      owner.app.request(path, { method, headers: { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, sessionEnv(db));
    expect((await anonymous('/api/members/accept', 'POST', { inviteToken: token })).status).toBe(401);
    expect((await anonymous('/api/members/leave', 'POST', {})).status).toBe(401);
    expect((await anonymous('/api/members', 'GET')).status).toBe(401);
    expect((await anonymous('/api/members', 'POST', { email: 'outsider@x.test' })).status).toBe(401);
    expect((await anonymous(`/api/members/${memberId}`, 'DELETE')).status).toBe(401);
    const row = (await db.prepare('SELECT status, user_id FROM workspace_members WHERE id = ?').bind(memberId).first()) as { status: string; user_id: string | null };
    expect(row).toEqual({ status: 'invited', user_id: null });
  });

  it('keeps the owner-only routes closed to a signed-in member', async () => {
    const db = await createTestD1();
    const { token } = await ownerWithInvite(db, 'closed-owner@x.test', 'closed-mate@x.test');
    const member = await signInUser(db, 'closed-mate@x.test');
    expect((await acceptAs(member, db, token)).status).toBe(200);
    const listing = await member.app.request('/api/members', { headers: { cookie: member.cookie } }, sessionEnv(db));
    expect(listing.status).toBe(403);
    const removal = await member.app.request('/api/members/any-member-id', { method: 'DELETE', headers: { cookie: member.cookie } }, sessionEnv(db));
    expect(removal.status).toBe(403);
  });
});

describe('seats: owner plus four members', () => {
  async function fillAndAccept(db: D1Database, owner: { app: Hono<AppContext>; cookie: string }, prefix: string): Promise<void> {
    const invites: Array<{ email: string; token: string }> = [];
    for (let i = 0; i < 4; i += 1) {
      const email = `${prefix}-mate${i}@x.test`;
      const invited = await inviteMember(owner.app, owner.cookie, db, email);
      expect(invited.status).toBe(201);
      invites.push({ email, token: invited.body.inviteToken as string });
    }
    for (const invite of invites) {
      const mate = await signInUser(db, invite.email);
      expect((await acceptAs(mate, db, invite.token)).status).toBe(200);
    }
    const fifth = await inviteMember(owner.app, owner.cookie, db, `${prefix}-fifth@x.test`);
    expect(fifth.status).toBe(402);
  }

  it('fits four invited members on a pro workspace and refuses a fifth invite', async () => {
    const db = await createTestD1();
    const owner = await signInUser(db, 'five-pro@x.test');
    await applyPlanSync(db, owner.uid, 'pro', 'sub_five_pro');
    await fillAndAccept(db, owner, 'pro');
    expect(await countOccupiedSeats(db, owner.uid)).toBe(4);
  });

  it('fits four invited members on an active beta workspace and refuses a fifth invite', async () => {
    const db = await createTestD1();
    const owner = await signInUser(db, 'five-beta@x.test');
    await seedBetaAccess(db, owner.uid);
    await fillAndAccept(db, owner, 'beta');
    expect(await countOccupiedSeats(db, owner.uid)).toBe(4);
  });

  it('lets a pro workspace with overage on and no balance accept its fourth member', async () => {
    const db = await createTestD1();
    const owner = await signInUser(db, 'five-overage@x.test');
    await applyPlanSync(db, owner.uid, 'pro', 'sub_five_overage');
    await setResourceSettings(db, owner.uid, 'seats', { overageAllowed: true });
    const tokens: Array<{ email: string; token: string }> = [];
    for (let i = 0; i < 4; i += 1) {
      const email = `overage-mate${i}@x.test`;
      const invited = await inviteMember(owner.app, owner.cookie, db, email);
      expect(invited.status).toBe(201);
      tokens.push({ email, token: invited.body.inviteToken as string });
    }
    for (const invite of tokens) {
      const mate = await signInUser(db, invite.email);
      expect((await acceptAs(mate, db, invite.token)).status).toBe(200);
    }
    expect(await countOccupiedSeats(db, owner.uid)).toBe(4);
  });

  it('words the pro stop-at-limit message without telling a pro owner to upgrade', async () => {
    const db = await createTestD1();
    const owner = await signInUser(db, 'copy-pro@x.test');
    await applyPlanSync(db, owner.uid, 'pro', 'sub_copy_pro');
    for (let i = 0; i < 4; i += 1) await seedInvitedMember(db, owner.uid, `copy-fill${i}@x.test`);
    const blocked = await inviteMember(owner.app, owner.cookie, db, 'copy-extra@x.test');
    expect(blocked.status).toBe(402);
    expect(String(blocked.body.error)).toContain('stops at the limit');
    expect(String(blocked.body.error)).not.toContain('Upgrade to a paid plan');
  });
});

describe('seats: removal, rejoining and duplicates', () => {
  it('lets a removed member be invited again and accept', async () => {
    const db = await createTestD1();
    const owner = await signInUser(db, 'rejoin-owner@x.test');
    await applyPlanSync(db, owner.uid, 'pro', 'sub_rejoin');
    const first = await inviteMember(owner.app, owner.cookie, db, 'rejoiner@x.test');
    const mate = await signInUser(db, 'rejoiner@x.test');
    expect((await acceptAs(mate, db, first.body.inviteToken)).status).toBe(200);
    const removed = await owner.app.request(`/api/members/${(first.body.member as MemberDoc).id}`, { method: 'DELETE', headers: { cookie: owner.cookie } }, sessionEnv(db));
    expect(removed.status).toBe(200);
    expect(await countOccupiedSeats(db, owner.uid)).toBe(0);
    const again = await inviteMember(owner.app, owner.cookie, db, 'rejoiner@x.test');
    expect(again.status).toBe(201);
    expect(again.body.resent).toBeUndefined();
    expect((await acceptAs(mate, db, again.body.inviteToken)).status).toBe(200);
    expect(await findActiveMembershipCount(db, mate.uid)).toBe(1);
  });

  it('lets a removed member join a different workspace', async () => {
    const db = await createTestD1();
    const ownerA = await signInUser(db, 'move-a@x.test');
    const ownerB = await signInUser(db, 'move-b@x.test');
    await applyPlanSync(db, ownerA.uid, 'pro', 'sub_move_a');
    await applyPlanSync(db, ownerB.uid, 'pro', 'sub_move_b');
    const fromA = await inviteMember(ownerA.app, ownerA.cookie, db, 'mover@x.test');
    const mover = await signInUser(db, 'mover@x.test');
    expect((await acceptAs(mover, db, fromA.body.inviteToken)).status).toBe(200);
    await ownerA.app.request(`/api/members/${(fromA.body.member as MemberDoc).id}`, { method: 'DELETE', headers: { cookie: ownerA.cookie } }, sessionEnv(db));
    const fromB = await inviteMember(ownerB.app, ownerB.cookie, db, 'mover@x.test');
    expect((await acceptAs(mover, db, fromB.body.inviteToken)).status).toBe(200);
    const row = (await db.prepare("SELECT owner_id FROM workspace_members WHERE user_id = ? AND status = 'active'").bind(mover.uid).first()) as { owner_id: string };
    expect(row.owner_id).toBe(ownerB.uid);
  });

  it('answers a repeated invite in any letter case with the existing invite and holds one seat', async () => {
    const db = await createTestD1();
    const owner = await signInUser(db, 'dup-owner@x.test');
    await applyPlanSync(db, owner.uid, 'pro', 'sub_dup');
    const first = await inviteMember(owner.app, owner.cookie, db, 'Dup.Mate@X.Test');
    expect(first.status).toBe(201);
    const second = await inviteMember(owner.app, owner.cookie, db, '  dup.mate@x.test ');
    expect(second.status).toBe(200);
    expect(second.body).toMatchObject({ resent: true, inviteToken: first.body.inviteToken });
    expect((second.body.member as MemberDoc).id).toBe((first.body.member as MemberDoc).id);
    expect(await countOccupiedSeats(db, owner.uid)).toBe(1);
    const rows = (await db.prepare('SELECT COUNT(*) AS c FROM workspace_members WHERE owner_id = ?').bind(owner.uid).first()) as { c: number };
    expect(Number(rows.c)).toBe(1);
  });

  it('resends an existing invite even when every seat is taken', async () => {
    const db = await createTestD1();
    const owner = await signInUser(db, 'dup-full@x.test');
    await applyPlanSync(db, owner.uid, 'pro', 'sub_dup_full');
    const first = await inviteMember(owner.app, owner.cookie, db, 'held@x.test');
    for (let i = 0; i < 3; i += 1) await seedInvitedMember(db, owner.uid, `held-fill${i}@x.test`);
    const resent = await inviteMember(owner.app, owner.cookie, db, 'HELD@x.test');
    expect(resent.status).toBe(200);
    expect(resent.body.resent).toBe(true);
    expect(resent.body.inviteToken).toBe(first.body.inviteToken);
  });

  it('refuses to invite an address that is already an active member', async () => {
    const db = await createTestD1();
    const owner = await signInUser(db, 'active-dup-owner@x.test');
    await applyPlanSync(db, owner.uid, 'pro', 'sub_active_dup');
    const invited = await inviteMember(owner.app, owner.cookie, db, 'active-dup@x.test');
    const mate = await signInUser(db, 'active-dup@x.test');
    expect((await acceptAs(mate, db, invited.body.inviteToken)).status).toBe(200);
    const again = await inviteMember(owner.app, owner.cookie, db, 'ACTIVE-dup@x.test');
    expect(again.status).toBe(409);
    expect(again.body).toEqual({ error: 'already a member' });
  });

  it('rejects an owner inviting their own address in any case', async () => {
    const db = await createTestD1();
    const owner = await signInUser(db, 'me-myself@x.test');
    await applyPlanSync(db, owner.uid, 'pro', 'sub_self_invite');
    const self = await inviteMember(owner.app, owner.cookie, db, 'Me-Myself@X.test');
    expect(self.status).toBe(400);
    expect(await countOccupiedSeats(db, owner.uid)).toBe(0);
  });
});

describe('seats: invite expiry', () => {
  it('stops counting, previewing and accepting an invite after 14 days', async () => {
    const db = await createTestD1();
    const owner = await signInUser(db, 'ttl-owner@x.test');
    await applyPlanSync(db, owner.uid, 'pro', 'sub_ttl');
    const staleToken = 'a'.repeat(32);
    await seedAgedInvite(db, owner.uid, 'ttl-late@x.test', 15, staleToken);
    expect(await countOccupiedSeats(db, owner.uid)).toBe(0);
    const late = await signInUser(db, 'ttl-late@x.test');
    const preview = await late.app.request(`/api/members/invite?token=${staleToken}`, { headers: { cookie: late.cookie } }, sessionEnv(db));
    expect(preview.status).toBe(404);
    expect((await acceptAs(late, db, staleToken)).status).toBe(404);
    const listed = await listAsOwner(owner.app, owner.cookie, db);
    expect(listed.items).toHaveLength(1);
    expect(listed.items[0]).toMatchObject({ email: 'ttl-late@x.test', status: 'expired' });
    expect(listed.items[0].inviteUrl).toBeUndefined();
    expect(listed.seats.occupied).toBe(1);
  });

  it('lets the owner re-invite an expired address and replaces the stale row', async () => {
    const db = await createTestD1();
    const owner = await signInUser(db, 'ttl-reinvite@x.test');
    await applyPlanSync(db, owner.uid, 'pro', 'sub_ttl_reinvite');
    await seedAgedInvite(db, owner.uid, 'back@x.test', 20, 'b'.repeat(32));
    const again = await inviteMember(owner.app, owner.cookie, db, 'back@x.test');
    expect(again.status).toBe(201);
    expect(again.body.resent).toBeUndefined();
    const listed = await listAsOwner(owner.app, owner.cookie, db);
    expect(listed.items.map((row) => [row.email, row.status])).toEqual([['back@x.test', 'invited']]);
  });
});

describe('invite links without email', () => {
  it('returns the invite url with emailSent false when mail cannot be sent', async () => {
    const db = await createTestD1();
    const owner = await signInUser(db, 'link-owner@x.test');
    await applyPlanSync(db, owner.uid, 'pro', 'sub_link');
    const throwing = await owner.app.request('/api/members', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: owner.cookie },
      body: JSON.stringify({ email: 'linked@x.test' })
    }, sessionEnv(db, { EMAIL: { send: vi.fn(async () => { throw new Error('send down'); }) } }));
    expect(throwing.status).toBe(201);
    const body = (await throwing.json()) as { inviteToken: string; inviteUrl: string; emailSent: boolean };
    expect(body.emailSent).toBe(false);
    expect(body.inviteUrl).toBe(`http://localhost:8787/dashboard/?invite=${body.inviteToken}`);
  });

  it('lists the invite url for invited rows only, and only to the owner', async () => {
    const db = await createTestD1();
    const owner = await signInUser(db, 'list-link-owner@x.test');
    await applyPlanSync(db, owner.uid, 'pro', 'sub_list_link');
    const pending = await inviteMember(owner.app, owner.cookie, db, 'pending-link@x.test');
    const joining = await inviteMember(owner.app, owner.cookie, db, 'joined-link@x.test');
    const member = await signInUser(db, 'joined-link@x.test');
    expect((await acceptAs(member, db, joining.body.inviteToken)).status).toBe(200);
    const listed = await listAsOwner(owner.app, owner.cookie, db);
    const byEmail = new Map(listed.items.map((row) => [row.email, row]));
    expect(byEmail.get('pending-link@x.test')?.inviteUrl).toBe(`http://localhost:8787/dashboard/?invite=${pending.body.inviteToken as string}`);
    expect(byEmail.get('joined-link@x.test')?.status).toBe('active');
    expect(byEmail.get('joined-link@x.test')?.inviteUrl).toBeUndefined();
    expect(JSON.stringify(listed)).not.toContain(joining.body.inviteToken as string);
    const asMember = await member.app.request('/api/members', { headers: { cookie: member.cookie } }, sessionEnv(db));
    expect(asMember.status).toBe(403);
    expect(await asMember.text()).not.toContain(pending.body.inviteToken as string);
  });

  it('sends at most one invite mail per recipient and day', async () => {
    const db = await createTestD1();
    const owner = await signInUser(db, 'cap-recipient@x.test');
    await applyPlanSync(db, owner.uid, 'pro', 'sub_cap_recipient');
    const send = vi.fn(async (_message: { to: string }) => undefined);
    const env = sessionEnv(db, { EMAIL: { send } });
    const post = (email: string) => owner.app.request('/api/members', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: owner.cookie },
      body: JSON.stringify({ email })
    }, env);
    const first = (await (await post('capped@x.test')).json()) as { emailSent: boolean; member: MemberDoc };
    expect(first.emailSent).toBe(true);
    const resent = await post('Capped@x.test');
    expect(resent.status).toBe(200);
    expect(((await resent.json()) as { emailSent: boolean }).emailSent).toBe(false);
    await owner.app.request(`/api/members/${first.member.id}`, { method: 'DELETE', headers: { cookie: owner.cookie } }, env);
    const reinvited = await post('capped@x.test');
    expect(reinvited.status).toBe(201);
    expect(((await reinvited.json()) as { emailSent: boolean }).emailSent).toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('sends at most twenty invite mails per workspace and day', async () => {
    const db = await createTestD1();
    const owner = await signInUser(db, 'cap-workspace@x.test');
    await applyPlanSync(db, owner.uid, 'enterprise', 'sub_cap_workspace');
    const send = vi.fn(async (_message: { to: string }) => undefined);
    const env = sessionEnv(db, { EMAIL: { send } });
    let lastSent = true;
    for (let i = 0; i < 21; i += 1) {
      const res = await owner.app.request('/api/members', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: owner.cookie },
        body: JSON.stringify({ email: `bulk${i}@x.test` })
      }, env);
      expect(res.status).toBe(201);
      lastSent = ((await res.json()) as { emailSent: boolean }).emailSent;
    }
    expect(send).toHaveBeenCalledTimes(20);
    expect(lastSent).toBe(false);
  });
});

describe('leaving a workspace and joining with projects', () => {
  async function joinedMember(db: D1Database, ownerEmail: string, memberEmail: string): Promise<{ owner: Awaited<ReturnType<typeof signInUser>>; member: Awaited<ReturnType<typeof signInUser>> }> {
    const owner = await signInUser(db, ownerEmail);
    await applyPlanSync(db, owner.uid, 'pro', `sub_${ownerEmail}`);
    const invited = await inviteMember(owner.app, owner.cookie, db, memberEmail);
    const member = await signInUser(db, memberEmail);
    expect((await acceptAs(member, db, invited.body.inviteToken)).status).toBe(200);
    return { owner, member };
  }

  it('lets a member leave and sees their own workspace again', async () => {
    const db = await createTestD1();
    const { owner, member } = await joinedMember(db, 'leave-owner@x.test', 'leaver@x.test');
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('p_leave', owner.uid, 'Owners', new Date().toISOString()).run();
    const before = await member.app.request('/api/projects', { headers: { cookie: member.cookie } }, sessionEnv(db));
    expect(((await before.json()) as { items: unknown[] }).items).toHaveLength(1);
    const leave = await member.app.request('/api/members/leave', { method: 'POST', headers: { 'content-type': 'application/json', cookie: member.cookie }, body: '{}' }, sessionEnv(db));
    expect(leave.status).toBe(200);
    expect(await findActiveMembershipCount(db, member.uid)).toBe(0);
    expect(await countOccupiedSeats(db, owner.uid)).toBe(0);
    const after = await member.app.request('/api/projects', { headers: { cookie: member.cookie } }, sessionEnv(db));
    expect(((await after.json()) as { items: unknown[] }).items).toHaveLength(0);
    const access = await member.app.request('/api/account/access', { headers: { cookie: member.cookie } }, sessionEnv(db));
    expect(((await access.json()) as { workspaceRole: string }).workspaceRole).toBe('owner');
  });

  it('refuses leaving when the caller is not a member', async () => {
    const db = await createTestD1();
    const loner = await signInUser(db, 'not-a-member@x.test');
    const leave = await loner.app.request('/api/members/leave', { method: 'POST', headers: { 'content-type': 'application/json', cookie: loner.cookie }, body: '{}' }, sessionEnv(db));
    expect(leave.status).toBe(404);
    const anonymous = await createApp().request('/api/members/leave', { method: 'POST' }, sessionEnv(db));
    expect(anonymous.status).toBe(401);
  });

  it('refuses an invite for someone who owns projects, and leaves the invite usable', async () => {
    const db = await createTestD1();
    const owner = await signInUser(db, 'owns-owner@x.test');
    await applyPlanSync(db, owner.uid, 'pro', 'sub_owns');
    const invited = await inviteMember(owner.app, owner.cookie, db, 'has-projects@x.test');
    const joiner = await signInUser(db, 'has-projects@x.test');
    await db.prepare('INSERT INTO projects (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind('p_own_ws', joiner.uid, 'Mine', new Date().toISOString()).run();
    const res = await acceptAs(joiner, db, invited.body.inviteToken);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'You own apps in your own workspace; leave or delete them first, or join with another account' });
    expect(await findActiveMembershipCount(db, joiner.uid)).toBe(0);
    const preview = await joiner.app.request(`/api/members/invite?token=${invited.body.inviteToken as string}`, { headers: { cookie: joiner.cookie } }, sessionEnv(db));
    expect(((await preview.json()) as { joinBlocked?: string }).joinBlocked).toContain('You own apps');
  });

  it('refuses an invite for someone with an active paid plan', async () => {
    const db = await createTestD1();
    const owner = await signInUser(db, 'paid-owner@x.test');
    await applyPlanSync(db, owner.uid, 'pro', 'sub_paid_owner');
    const invited = await inviteMember(owner.app, owner.cookie, db, 'paying@x.test');
    const joiner = await signInUser(db, 'paying@x.test');
    await applyPlanSync(db, joiner.uid, 'pro', 'sub_paying');
    const res = await acceptAs(joiner, db, invited.body.inviteToken);
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toContain('active paid plan');
    expect(await findActiveMembershipCount(db, joiner.uid)).toBe(0);
  });

  it('returns the workspace role and owner email from account access', async () => {
    const db = await createTestD1();
    const { owner, member } = await joinedMember(db, 'role-owner@x.test', 'role-member@x.test');
    const asMember = await member.app.request('/api/account/access', { headers: { cookie: member.cookie } }, sessionEnv(db));
    expect(asMember.status).toBe(200);
    expect(await asMember.json()).toMatchObject({ workspaceRole: 'member', ownerEmail: 'role-owner@x.test', access: { effectivePlan: 'pro' } });
    const asOwner = await owner.app.request('/api/account/access', { headers: { cookie: owner.cookie } }, sessionEnv(db));
    const ownerBody = (await asOwner.json()) as { workspaceRole: string; ownerEmail: string | null };
    expect(ownerBody.workspaceRole).toBe('owner');
    expect(ownerBody.ownerEmail).toBeNull();
  });

  async function deleteAccountAs(user: Awaited<ReturnType<typeof signInUser>>, db: D1Database): Promise<void> {
    const res = await user.app.request('/api/account/delete', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: user.cookie },
      body: JSON.stringify({ password: 'password123', phrase: 'delete everything' })
    }, sessionEnv(db));
    expect(res.status).toBe(200);
  }

  async function rowsWithEmail(db: D1Database, email: string): Promise<number> {
    const row = (await db.prepare('SELECT COUNT(*) AS c FROM workspace_members WHERE lower(email) = ?').bind(email.toLowerCase()).first()) as { c: number };
    return Number(row.c);
  }

  it('erases the membership row of a member who left when that member deletes their account', async () => {
    const db = await createTestD1();
    const { owner, member } = await joinedMember(db, 'erase-leave-owner@x.test', 'erase-leaver@x.test');
    const leave = await member.app.request('/api/members/leave', { method: 'POST', headers: { 'content-type': 'application/json', cookie: member.cookie }, body: '{}' }, sessionEnv(db));
    expect(leave.status).toBe(200);
    expect(await rowsWithEmail(db, 'erase-leaver@x.test')).toBe(1);
    await deleteAccountAs(member, db);
    expect(await rowsWithEmail(db, 'erase-leaver@x.test')).toBe(0);
    expect(await db.prepare('SELECT id FROM user WHERE id = ?').bind(owner.uid).first()).not.toBeNull();
  });

  it('erases the membership row of a removed member when that member deletes their account', async () => {
    const db = await createTestD1();
    const { owner, member } = await joinedMember(db, 'erase-remove-owner@x.test', 'erase-removed@x.test');
    const row = (await db.prepare("SELECT id FROM workspace_members WHERE owner_id = ? AND status = 'active'").bind(owner.uid).first()) as { id: string };
    await db.prepare('UPDATE workspace_members SET email = ? WHERE id = ?').bind('Erase-Removed@x.test', row.id).run();
    const removed = await owner.app.request(`/api/members/${row.id}`, { method: 'DELETE', headers: { cookie: owner.cookie } }, sessionEnv(db));
    expect(removed.status).toBe(200);
    await deleteAccountAs(member, db);
    expect(await rowsWithEmail(db, 'erase-removed@x.test')).toBe(0);
  });

  it('erases the row of a workspace a member was removed from after they joined another one', async () => {
    const db = await createTestD1();
    const ownerA = await signInUser(db, 'erase-a-owner@x.test');
    const ownerB = await signInUser(db, 'erase-b-owner@x.test');
    await applyPlanSync(db, ownerA.uid, 'pro', 'sub_erase_a');
    await applyPlanSync(db, ownerB.uid, 'pro', 'sub_erase_b');
    const fromA = await inviteMember(ownerA.app, ownerA.cookie, db, 'erase-mover@x.test');
    const mover = await signInUser(db, 'erase-mover@x.test');
    expect((await acceptAs(mover, db, fromA.body.inviteToken)).status).toBe(200);
    await ownerA.app.request(`/api/members/${(fromA.body.member as MemberDoc).id}`, { method: 'DELETE', headers: { cookie: ownerA.cookie } }, sessionEnv(db));
    const fromB = await inviteMember(ownerB.app, ownerB.cookie, db, 'erase-mover@x.test');
    expect((await acceptAs(mover, db, fromB.body.inviteToken)).status).toBe(200);
    await deleteAccountAs(mover, db);
    expect(await rowsWithEmail(db, 'erase-mover@x.test')).toBe(0);
  });

  it('keeps the removed rows of other people when a member deletes their account', async () => {
    const db = await createTestD1();
    const { owner, member } = await joinedMember(db, 'keep-owner@x.test', 'keep-member@x.test');
    const other = await inviteMember(owner.app, owner.cookie, db, 'keep-other@x.test');
    await owner.app.request(`/api/members/${(other.body.member as MemberDoc).id}`, { method: 'DELETE', headers: { cookie: owner.cookie } }, sessionEnv(db));
    await deleteAccountAs(member, db);
    expect(await rowsWithEmail(db, 'keep-other@x.test')).toBe(1);
  });
});
