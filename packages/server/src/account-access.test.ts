import { describe, expect, it } from 'vitest';
import type { Hono } from 'hono';
import type { D1Database } from '@cloudflare/workers-types';
import { createApp } from './index';
import type { AppContext } from './index';
import { createTestD1, seedUser } from './test-members';
import { applyPlanSync } from './db/billing';
import {
  AccountAccessError,
  betaAccessEnd,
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
import { createReferralLink, claimReferral, inspectReferralLink, recordReferralSignup } from './db/referrals';
import { claimDiscountInvitation, createDiscountInvitation, readOfferProgram } from './db/offers';
import type { Env } from './types';
import { stepUpThroughRoute, TEST_OPERATOR_TOTP_SECRET } from './operator-test-kit';

const NOW = new Date('2026-10-10T12:00:00.000Z');
const BASE = 'http://localhost:8787';
const SESSION_SECRET = 'account-access-test-secret-0123456789abcdef';

interface AccessRow {
  kind: string;
  starts_at: string;
  expires_at: string | null;
  sponsored_balance_micros: number;
  sponsored_granted_micros: number;
}

interface AuditRow {
  action: string;
  owner_id: string;
  operator_id: string;
  reason: string;
  payload_json: string;
}

function mutation(key: string, reason = 'Because the operator said so') {
  return { operatorId: 'operator-1', reason, idempotencyKey: key };
}

async function accessRow(db: D1Database, ownerId: string): Promise<AccessRow | null> {
  return db.prepare('SELECT kind,starts_at,expires_at,sponsored_balance_micros,sponsored_granted_micros FROM account_access WHERE owner_id = ?').bind(ownerId).first<AccessRow>();
}

async function auditRows(db: D1Database, ownerId: string): Promise<AuditRow[]> {
  const rows = await db.prepare('SELECT action,owner_id,operator_id,reason,payload_json FROM account_access_audit WHERE owner_id = ? ORDER BY created_at, action').bind(ownerId).all<AuditRow>();
  return rows.results;
}

async function grantCount(db: D1Database, ownerId: string): Promise<number> {
  return (await db.prepare('SELECT COUNT(*) AS n FROM sponsored_grants WHERE owner_id = ?').bind(ownerId).first<number>('n')) ?? 0;
}

async function invitedUser(db: D1Database, email: string, options: { verified?: boolean } = {}): Promise<{ ownerId: string; token: string; invitationId: string }> {
  const ownerId = await seedUser(db, email, 'password123', 'Tester', options);
  const { invite, token } = await createBetaInvitation(db, 'operator-1', email, 7, NOW);
  return { ownerId, token, invitationId: invite.id };
}

async function expiredBeta(db: D1Database, ownerId: string, balanceMicros: number): Promise<void> {
  await db
    .prepare("INSERT INTO account_access(owner_id,kind,starts_at,expires_at,sponsored_balance_micros,sponsored_granted_micros,created_by,updated_at) VALUES (?,'beta',?,?,?,?,'operator-1',?)")
    .bind(ownerId, '2026-06-01T00:00:00.000Z', '2026-08-31T23:59:59.999Z', balanceMicros, 10_000_000, '2026-08-31T23:59:59.999Z')
    .run();
  await db
    .prepare("INSERT INTO sponsored_grants(id,owner_id,operator_id,amount_micros,reason,idempotency_key,created_at) VALUES (?,?,'operator-1',10000000,'Initial beta AI grant',?,?)")
    .bind(crypto.randomUUID(), ownerId, `earlier-${ownerId}`, '2026-06-01T00:00:00.000Z')
    .run();
}

async function expectRefusal(promise: Promise<unknown>, status: number, message: RegExp): Promise<void> {
  const error = await promise.then(() => null, (err: unknown) => err);
  expect(error).toBeInstanceOf(AccountAccessError);
  expect((error as AccountAccessError).status).toBe(status);
  expect((error as AccountAccessError).message).toMatch(message);
}

describe('beta invitations', () => {
  it('shows the masked recipient only for an available invitation', async () => {
    const db = await createTestD1();
    const { token, invitationId } = await invitedUser(db, 'jane@example.com');
    expect(await inspectBetaInvitation(db, token, NOW)).toEqual({ available: true, expiresAt: '2026-10-17T12:00:00.000Z', maskedEmail: 'j***@example.com', hasAccount: true, accessEndsAt: '2026-12-31T23:59:59.999Z', grantMicros: 10_000_000, matchesAccount: null, unavailableReason: null });
    const unavailable = { available: false, expiresAt: null, maskedEmail: null, hasAccount: false, accessEndsAt: null, grantMicros: null, matchesAccount: null, unavailableReason: null };
    expect(await inspectBetaInvitation(db, token, new Date('2026-10-18T00:00:00.000Z'))).toMatchObject({ available: false, maskedEmail: null, hasAccount: false, accessEndsAt: null, grantMicros: null });
    expect(await inspectBetaInvitation(db, 'f'.repeat(64), NOW)).toEqual(unavailable);
    expect(await inspectBetaInvitation(db, 'not-a-token', NOW)).toEqual(unavailable);
    await revokeBetaInvitation(db, invitationId, NOW);
    expect(await inspectBetaInvitation(db, token, NOW)).toMatchObject({ available: false, maskedEmail: null, hasAccount: false });
  });

  it('says why an invitation is unavailable and still hides the recipient', async () => {
    const db = await createTestD1();
    const expired = await invitedUser(db, 'late@example.com');
    const revoked = await invitedUser(db, 'gone@example.com');
    const used = await invitedUser(db, 'used@example.com');
    await revokeBetaInvitation(db, revoked.invitationId, NOW);
    await claimBetaInvitation(db, used.ownerId, used.token, NOW);
    const later = new Date('2026-10-18T00:00:00.000Z');

    expect(await inspectBetaInvitation(db, expired.token, later)).toEqual({ available: false, expiresAt: '2026-10-17T12:00:00.000Z', maskedEmail: null, hasAccount: false, accessEndsAt: null, grantMicros: null, matchesAccount: null, unavailableReason: 'expired' });
    expect(await inspectBetaInvitation(db, revoked.token, NOW)).toMatchObject({ available: false, maskedEmail: null, unavailableReason: 'revoked' });
    expect(await inspectBetaInvitation(db, used.token, NOW)).toMatchObject({ available: false, maskedEmail: null, unavailableReason: 'used' });
    expect(await inspectBetaInvitation(db, used.token, later)).toMatchObject({ unavailableReason: 'used' });
  });

  it('reports whether the invited address already has an account', async () => {
    const db = await createTestD1();
    const { token } = await createBetaInvitation(db, 'operator-1', 'newcomer@example.com', 7, NOW);
    expect(await inspectBetaInvitation(db, token, NOW)).toMatchObject({ available: true, hasAccount: false });
    await seedUser(db, 'Newcomer@Example.com', 'password123', 'Newcomer', { verified: false });
    expect(await inspectBetaInvitation(db, token, NOW)).toMatchObject({ available: true, hasAccount: true });
  });

  it('projects the end date with the same function the claim uses', async () => {
    const db = await createTestD1();
    const { token, ownerId } = await invitedUser(db, 'jane@example.com');
    const projected = (await inspectBetaInvitation(db, token, NOW)).accessEndsAt;
    expect(projected).toBe(betaAccessEnd(NOW));
    expect((await claimBetaInvitation(db, ownerId, token, NOW)).access.expiresAt).toBe(projected);
    const boundary = new Date('2026-11-01T08:00:00.000Z');
    const second = await createBetaInvitation(db, 'operator-1', 'later@example.com', 7, boundary);
    expect((await inspectBetaInvitation(db, second.token, boundary)).accessEndsAt).toBe(betaAccessEnd(boundary));
  });

  it('tells a signed-in viewer whether the invitation is for their address', async () => {
    const db = await createTestD1();
    const { token } = await invitedUser(db, 'jane@example.com');
    expect(await inspectBetaInvitation(db, token, NOW, ' Jane@Example.com ')).toMatchObject({ available: true, matchesAccount: true });
    expect(await inspectBetaInvitation(db, token, NOW, 'other@example.com')).toMatchObject({ available: true, matchesAccount: false });
    expect(await inspectBetaInvitation(db, token, NOW, null)).toMatchObject({ available: true, matchesAccount: null });
    expect(await inspectBetaInvitation(db, 'f'.repeat(64), NOW, 'jane@example.com')).toMatchObject({ available: false, matchesAccount: null });
  });

  it('names the masked recipient when another address tries to claim', async () => {
    const db = await createTestD1();
    const { token } = await invitedUser(db, 'jane@example.com');
    const other = await seedUser(db, 'someone.else@example.com', 'password123', 'Other');
    await expectRefusal(claimBetaInvitation(db, other, token, NOW), 403, /for j\*\*\*@example\.com and you are signed in as someone\.else@example\.com\. Sign in with that address or ask for a new invitation\./);
    expect(await accessRow(db, other)).toBeNull();
  });

  it('claims for a free user with a month-end expiry and one initial grant', async () => {
    const db = await createTestD1();
    const { ownerId, token, invitationId } = await invitedUser(db, 'free@x.test');
    const claim = await claimBetaInvitation(db, ownerId, token, NOW);
    expect(claim.alreadyClaimed).toBe(false);
    expect(claim.access).toMatchObject({ kind: 'beta', effectivePlan: 'pro', expiresAt: '2026-12-31T23:59:59.999Z', sponsoredBalanceMicros: 10_000_000 });
    expect(await accessRow(db, ownerId)).toMatchObject({ kind: 'beta', expires_at: '2026-12-31T23:59:59.999Z', sponsored_balance_micros: 10_000_000, sponsored_granted_micros: 10_000_000 });
    expect(await grantCount(db, ownerId)).toBe(1);
    expect(await auditRows(db, ownerId)).toMatchObject([{ action: 'claim' }]);
    const again = await claimBetaInvitation(db, ownerId, token, NOW);
    expect(again.alreadyClaimed).toBe(true);
    expect((await db.prepare('SELECT claimed_by FROM beta_invitations WHERE id = ?').bind(invitationId).first<string>('claimed_by'))).toBe(ownerId);
  });

  it('rounds a claim near a month boundary up to that month end', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'edge@x.test', 'password123', 'Edge');
    const { token } = await createBetaInvitation(db, 'operator-1', 'edge@x.test', 30, NOW);
    const claim = await claimBetaInvitation(db, ownerId, token, new Date('2026-11-02T00:00:00.000Z'));
    expect(claim.access.expiresAt).toBe('2027-01-31T23:59:59.999Z');
  });

  it('refuses a claim from a paying user and creates no access row', async () => {
    const db = await createTestD1();
    const { ownerId, token, invitationId } = await invitedUser(db, 'pro@x.test');
    await applyPlanSync(db, ownerId, 'pro', 'sub_pro');
    await expectRefusal(claimBetaInvitation(db, ownerId, token, NOW), 409, /paid billing/);
    expect(await accessRow(db, ownerId)).toBeNull();
    expect(await grantCount(db, ownerId)).toBe(0);
    expect(await db.prepare('SELECT claimed_by FROM beta_invitations WHERE id = ?').bind(invitationId).first<string>('claimed_by')).toBeNull();
  });

  it.each([
    ['a subscription on a free plan row', "INSERT INTO billing_state(user_id,stripe_subscription_id,updated_at) VALUES (?,'sub_left','2026-10-01T00:00:00.000Z')"]
  ])('refuses a claim while the account has %s', async (_label, sql) => {
    const db = await createTestD1();
    const { ownerId, token } = await invitedUser(db, `charges-${crypto.randomUUID()}@x.test`);
    await db.prepare(sql).bind(ownerId).run();
    await expectRefusal(claimBetaInvitation(db, ownerId, token, NOW), 409, /paid billing/);
    expect(await accessRow(db, ownerId)).toBeNull();
  });

  it('no longer counts a leftover automatic top-up setting as paid billing', async () => {
    const db = await createTestD1();
    const { ownerId, token } = await invitedUser(db, `leftover-${crypto.randomUUID()}@x.test`);
    await db.prepare("INSERT INTO billing_funding_settings(user_id,enabled,monthly_item_id,updated_at) VALUES (?,1,'si_monthly','2026-10-01T00:00:00.000Z')").bind(ownerId).run();
    const claim = await claimBetaInvitation(db, ownerId, token, NOW);
    expect(claim.access.kind).toBe('beta');
  });

  it('re-arms an expired beta without a second grant', async () => {
    const db = await createTestD1();
    const { ownerId, token, invitationId } = await invitedUser(db, 'again@x.test');
    await expiredBeta(db, ownerId, 4_000_000);
    const claim = await claimBetaInvitation(db, ownerId, token, NOW);
    expect(claim.alreadyClaimed).toBe(false);
    expect(claim.access).toMatchObject({ kind: 'beta', active: true, expiresAt: '2026-12-31T23:59:59.999Z', sponsoredBalanceMicros: 4_000_000, sponsoredGrantedMicros: 10_000_000 });
    expect(await accessRow(db, ownerId)).toMatchObject({ starts_at: NOW.toISOString(), sponsored_granted_micros: 10_000_000 });
    expect(await grantCount(db, ownerId)).toBe(1);
    expect(await auditRows(db, ownerId)).toMatchObject([{ action: 'claim' }]);
    expect((await db.prepare('SELECT claimed_by FROM beta_invitations WHERE id = ?').bind(invitationId).first<string>('claimed_by'))).toBe(ownerId);
  });

  it('still refuses a claim while a beta is active or the account is internal', async () => {
    const db = await createTestD1();
    const first = await invitedUser(db, 'active@x.test');
    await claimBetaInvitation(db, first.ownerId, first.token, NOW);
    const second = await createBetaInvitation(db, 'operator-1', 'active@x.test', 7, NOW);
    await expectRefusal(claimBetaInvitation(db, first.ownerId, second.token, NOW), 409, /already has sponsored access/);
    const internal = await invitedUser(db, 'internal@x.test');
    await setInternalAccess(db, { ...mutation('internal-key-1'), ownerId: internal.ownerId }, NOW);
    await expectRefusal(claimBetaInvitation(db, internal.ownerId, internal.token, NOW), 409, /already has sponsored access/);
    expect((await accessRow(db, internal.ownerId))?.kind).toBe('internal');
  });
});

describe('operator access changes', () => {
  it('extends from the later of expiry and now and rounds up to a month end', async () => {
    const db = await createTestD1();
    const { ownerId, token } = await invitedUser(db, 'extend@x.test');
    await claimBetaInvitation(db, ownerId, token, NOW);
    const extended = await extendBetaAccess(db, { ...mutation('extend-key-1'), ownerId, days: 30 }, NOW);
    expect(extended.expiresAt).toBe('2027-01-31T23:59:59.999Z');
    await db.prepare("UPDATE account_access SET expires_at = '2026-10-20T10:00:00.000Z' WHERE owner_id = ?").bind(ownerId).run();
    const shortExtension = await extendBetaAccess(db, { ...mutation('extend-key-2'), ownerId, days: 5 }, NOW);
    expect(shortExtension.expiresAt).toBe('2026-10-31T23:59:59.999Z');
    await db.prepare("UPDATE account_access SET expires_at = '2026-08-01T00:00:00.000Z' WHERE owner_id = ?").bind(ownerId).run();
    const fromExpired = await extendBetaAccess(db, { ...mutation('extend-key-3'), ownerId, days: 30 }, NOW);
    expect(fromExpired.expiresAt).toBe('2026-11-30T23:59:59.999Z');
    expect((await auditRows(db, ownerId)).filter((row) => row.action === 'extend')).toHaveLength(3);
  });

  it('refuses to extend a beta whose owner started paying after it ended, and changes nothing', async () => {
    const db = await createTestD1();
    const subscribed = await seedUser(db, 'extend-pro@x.test', 'password123', 'Pro');
    await expiredBeta(db, subscribed, 4_000_000);
    await applyPlanSync(db, subscribed, 'pro', 'sub_extend_pro');
    await expectRefusal(extendBetaAccess(db, { ...mutation('extend-paid-1'), ownerId: subscribed, days: 30 }, NOW), 409, /paid billing/);
    expect(await accessRow(db, subscribed)).toMatchObject({ expires_at: '2026-08-31T23:59:59.999Z' });
    expect((await auditRows(db, subscribed)).filter((row) => row.action === 'extend')).toHaveLength(0);
    const leftover = await seedUser(db, 'extend-leftover@x.test', 'password123', 'Leftover');
    await expiredBeta(db, leftover, 0);
    await db.prepare("INSERT INTO billing_state(user_id,stripe_subscription_id,updated_at) VALUES (?,'sub_left','2026-10-01T00:00:00.000Z')").bind(leftover).run();
    await expectRefusal(extendBetaAccess(db, { ...mutation('extend-paid-2'), ownerId: leftover, days: 30 }, NOW), 409, /paid billing/);
    expect(await accessRow(db, leftover)).toMatchObject({ expires_at: '2026-08-31T23:59:59.999Z' });
  });

  it('refuses internal access for a paying user and grants it for a free one', async () => {
    const db = await createTestD1();
    const pro = await seedUser(db, 'internal-pro@x.test', 'password123', 'Pro');
    await applyPlanSync(db, pro, 'pro', 'sub_internal_pro');
    await expectRefusal(setInternalAccess(db, { ...mutation('internal-key-2'), ownerId: pro }, NOW), 409, /paid billing/);
    expect(await accessRow(db, pro)).toBeNull();
    const free = await seedUser(db, 'internal-free@x.test', 'password123', 'Free');
    const access = await setInternalAccess(db, { ...mutation('internal-key-3'), ownerId: free }, NOW);
    expect(access.kind).toBe('internal');
    expect(await auditRows(db, free)).toMatchObject([{ action: 'internal' }]);
  });

  it('ends a beta by expiring it now and audits the change', async () => {
    const db = await createTestD1();
    const { ownerId, token } = await invitedUser(db, 'end-beta@x.test');
    await claimBetaInvitation(db, ownerId, token, NOW);
    const ended = await endAccountAccess(db, { ...mutation('end-key-1'), ownerId }, NOW);
    expect(ended).toMatchObject({ kind: 'standard', storedKind: 'beta', active: false, expiresAt: NOW.toISOString(), sponsoredBalanceMicros: 10_000_000 });
    const audit = (await auditRows(db, ownerId)).find((row) => row.action === 'end');
    expect(audit).toMatchObject({ operator_id: 'operator-1', reason: 'Because the operator said so', payload_json: JSON.stringify({ kind: 'beta' }) });
    const retry = await endAccountAccess(db, { ...mutation('end-key-1'), ownerId }, NOW);
    expect(retry.active).toBe(false);
    expect((await auditRows(db, ownerId)).filter((row) => row.action === 'end')).toHaveLength(1);
  });

  it('ends internal access by removing the row and audits the change', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'end-internal@x.test', 'password123', 'Internal');
    await setInternalAccess(db, { ...mutation('internal-key-4'), ownerId }, NOW);
    const ended = await endAccountAccess(db, { ...mutation('end-key-2'), ownerId }, NOW);
    expect(ended).toMatchObject({ kind: 'standard', storedKind: null });
    expect(await accessRow(db, ownerId)).toBeNull();
    expect((await auditRows(db, ownerId)).find((row) => row.action === 'end')).toMatchObject({ payload_json: JSON.stringify({ kind: 'internal' }) });
    const retry = await endAccountAccess(db, { ...mutation('end-key-2'), ownerId }, NOW);
    expect(retry.kind).toBe('standard');
  });

  it('refuses to end access that does not exist or was already ended', async () => {
    const db = await createTestD1();
    const none = await seedUser(db, 'end-none@x.test', 'password123', 'None');
    await expectRefusal(endAccountAccess(db, { ...mutation('end-key-3'), ownerId: none }, NOW), 409, /no beta or internal access/i);
    const { ownerId, token } = await invitedUser(db, 'end-twice@x.test');
    await claimBetaInvitation(db, ownerId, token, NOW);
    await endAccountAccess(db, { ...mutation('end-key-4'), ownerId }, NOW);
    await expectRefusal(endAccountAccess(db, { ...mutation('end-key-5'), ownerId }, new Date(NOW.getTime() + 1000)), 409, /already ended/i);
  });

  it('lets an expired tester claim a fresh invitation after the operator ended the beta', async () => {
    const db = await createTestD1();
    const { ownerId, token } = await invitedUser(db, 'rejoin@x.test');
    await claimBetaInvitation(db, ownerId, token, NOW);
    await endAccountAccess(db, { ...mutation('end-key-6'), ownerId }, NOW);
    const later = new Date(NOW.getTime() + 60_000);
    const fresh = await createBetaInvitation(db, 'operator-1', 'rejoin@x.test', 7, later);
    const claim = await claimBetaInvitation(db, ownerId, fresh.token, later);
    expect(claim.access).toMatchObject({ kind: 'beta', active: true, expiresAt: '2026-12-31T23:59:59.999Z', sponsoredGrantedMicros: 10_000_000 });
    expect(await grantCount(db, ownerId)).toBe(1);
  });

  it('confirms exactly one address, marks it verified and audits it', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'Mixed.Case@X.test', 'password123', 'Tester', { verified: false });
    const result = await operatorConfirmEmail(db, { ...mutation('confirm-key-1'), email: '  mixed.case@x.test ' }, NOW);
    expect(result).toEqual({ email: 'Mixed.Case@X.test', alreadyVerified: false });
    expect(await db.prepare('SELECT emailVerified FROM user WHERE id = ?').bind(ownerId).first<number>('emailVerified')).toBe(1);
    expect((await auditRows(db, ownerId)).find((row) => row.action === 'operator_confirm_email')).toMatchObject({ operator_id: 'operator-1', reason: 'Because the operator said so' });
    const retry = await operatorConfirmEmail(db, { ...mutation('confirm-key-1'), email: 'mixed.case@x.test' }, NOW);
    expect(retry.alreadyVerified).toBe(true);
    expect((await auditRows(db, ownerId)).filter((row) => row.action === 'operator_confirm_email')).toHaveLength(1);
  });

  it('refuses to confirm when no account or more than one account matches', async () => {
    const db = await createTestD1();
    await expectRefusal(operatorConfirmEmail(db, { ...mutation('confirm-key-2'), email: 'nobody@x.test' }, NOW), 409, /no account/i);
    await seedUser(db, 'dup@x.test', 'password123', 'One', { verified: false });
    await seedUser(db, 'DUP@x.test', 'password123', 'Two', { verified: false });
    await expectRefusal(operatorConfirmEmail(db, { ...mutation('confirm-key-3'), email: 'dup@x.test' }, NOW), 409, /more than one/i);
    expect(await db.prepare('SELECT COUNT(*) AS n FROM user WHERE emailVerified = 1').first<number>('n')).toBe(0);
  });

  it('flags claimable invitations whose address already has an account and orders accounts by expiry', async () => {
    const db = await createTestD1();
    const withAccount = await invitedUser(db, 'has-account@x.test', { verified: false });
    await createBetaInvitation(db, 'operator-1', 'no-account@x.test', 7, NOW);
    const claimed = await invitedUser(db, 'claimed@x.test');
    await claimBetaInvitation(db, claimed.ownerId, claimed.token, NOW);
    const later = await invitedUser(db, 'later@x.test');
    await claimBetaInvitation(db, later.ownerId, later.token, NOW);
    await extendBetaAccess(db, { ...mutation('extend-key-4'), ownerId: later.ownerId, days: 60 }, NOW);
    const soon = await seedUser(db, 'soon@x.test', 'password123', 'Soon');
    await db.prepare("INSERT INTO account_access(owner_id,kind,starts_at,expires_at,created_by,updated_at) VALUES (?,'beta',?,?,'operator-1',?)").bind(soon, '2026-09-01T00:00:00.000Z', '2026-10-31T23:59:59.999Z', NOW.toISOString()).run();
    const internal = await seedUser(db, 'staff@x.test', 'password123', 'Staff');
    await setInternalAccess(db, { ...mutation('internal-key-5'), ownerId: internal }, NOW);
    const overview = await listBetaAccess(db, NOW);
    const byEmail = new Map(overview.invites.map((invite) => [invite.email, invite]));
    expect(byEmail.get('has-account@x.test')).toMatchObject({ hasAccount: true, accountVerified: false });
    expect(byEmail.get('no-account@x.test')).toMatchObject({ hasAccount: false });
    expect(byEmail.get('claimed@x.test')).toMatchObject({ hasAccount: false });
    expect(withAccount.invitationId).toBe(byEmail.get('has-account@x.test')?.id);
    expect(overview.accounts.map((account) => account.email)).toEqual(['soon@x.test', 'claimed@x.test', 'later@x.test', 'staff@x.test']);
  });

  it('grants sponsored credit only while the beta is active', async () => {
    const db = await createTestD1();
    const { ownerId, token } = await invitedUser(db, 'grant@x.test');
    await claimBetaInvitation(db, ownerId, token, NOW);
    const granted = await grantSponsoredCredit(db, { ...mutation('grant-key-1'), ownerId, amountMicros: 2_000_000 }, NOW);
    expect(granted.sponsoredBalanceMicros).toBe(12_000_000);
  });
});

describe('offer admissions end at a month end', () => {
  it('rounds a discount invitation admission up to the end of the UTC month, like a beta claim', async () => {
    const db = await createTestD1();
    const ownerId = await seedUser(db, 'discount@x.test', 'password123', 'Discount');
    const { token } = await createDiscountInvitation(db, 'operator-1', 'discount@x.test', 7, NOW);
    const claim = await claimDiscountInvitation(db, ownerId, token, NOW);
    expect(claim.access).toMatchObject({ kind: 'beta', active: true, expiresAt: '2026-12-31T23:59:59.999Z', sponsoredBalanceMicros: 10_000_000 });
    expect(claim.community?.betaEndsAt).toBe('2026-12-31T23:59:59.999Z');
    expect(await accessRow(db, ownerId)).toMatchObject({ expires_at: '2026-12-31T23:59:59.999Z' });
  });
});

describe('referrals are paused by default', () => {
  async function verifiedReferrer(db: D1Database): Promise<{ referrerId: string; code: string }> {
    const referrerId = await seedUser(db, 'referrer@x.test', 'password123', 'Referrer');
    await db.prepare('UPDATE offer_settings SET referrals_enabled = 1 WHERE id = 1').run();
    const link = await createReferralLink(db, referrerId, 'Referrer', NOW);
    await db.prepare('UPDATE offer_settings SET referrals_enabled = 0 WHERE id = 1').run();
    return { referrerId, code: link.code };
  }

  it('exposes the setting on the offer program', async () => {
    const db = await createTestD1();
    expect((await readOfferProgram(db, NOW)).referralsEnabled).toBe(false);
    await db.prepare('UPDATE offer_settings SET referrals_enabled = 1 WHERE id = 1').run();
    expect((await readOfferProgram(db, NOW)).referralsEnabled).toBe(true);
  });

  it('refuses link creation, inspection, signup and claims', async () => {
    const db = await createTestD1();
    const { code } = await verifiedReferrer(db);
    const friend = await seedUser(db, 'friend@x.test', 'password123', 'Friend');
    await expectRefusal(createReferralLink(db, friend, 'Friend', NOW), 409, /Referrals are paused/);
    expect(await inspectReferralLink(db, code, NOW)).toMatchObject({ available: false });
    const termsVersion = (await readOfferProgram(db, NOW)).termsVersion;
    await expectRefusal(recordReferralSignup(db, { ownerId: crypto.randomUUID(), email: 'new-friend@x.test', code, termsVersion }, NOW), 409, /Referrals are paused/);
    await expectRefusal(claimReferral(db, friend, NOW), 409, /Referrals are paused/);
    expect(await db.prepare('SELECT COUNT(*) AS n FROM referral_links').first<number>('n')).toBe(1);
  });

  it('works again once an operator enables referrals', async () => {
    const db = await createTestD1();
    const { code } = await verifiedReferrer(db);
    await db.prepare('UPDATE offer_settings SET referrals_enabled = 1 WHERE id = 1').run();
    expect(await inspectReferralLink(db, code, NOW)).toMatchObject({ available: true, displayName: 'Referrer' });
    const friend = await seedUser(db, 'friend2@x.test', 'password123', 'Friend');
    expect((await createReferralLink(db, friend, 'Friend', NOW)).displayName).toBe('Friend');
  });
});

describe('operator routes', () => {
  async function fixture(): Promise<{ app: Hono<AppContext>; db: D1Database; env: Env; operatorCookie: string; testerCookie: string; operatorId: string; testerId: string }> {
    const db = await createTestD1();
    const operatorId = await seedUser(db, 'operator@x.test', 'password123', 'Operator');
    const testerId = await seedUser(db, 'tester@x.test', 'password123', 'Tester');
    const env = { DB: db, AUTH_SECRET: SESSION_SECRET, APP_BASE_URL: BASE, OPERATOR_USER_IDS: operatorId, OPERATOR_TOTP_SECRET: TEST_OPERATOR_TOTP_SECRET } as unknown as Env;
    const app = createApp();
    const signIn = async (email: string): Promise<string> => {
      const res = await app.request('/api/auth/sign-in/email', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'password123' }) }, env);
      expect(res.status).toBe(200);
      return res.headers.get('set-cookie')!.split(';')[0];
    };
    const operatorCookie = await signIn('operator@x.test');
    expect((await stepUpThroughRoute(app, env, operatorCookie)).status).toBe(200);
    return { app, db, env, operatorCookie, testerCookie: await signIn('tester@x.test'), operatorId, testerId };
  }

  function post(app: Hono<AppContext>, env: Env, cookie: string, path: string, body: unknown): Promise<Response> {
    return Promise.resolve(app.request(`/api${path}`, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) }, env));
  }

  it('lets only a platform operator confirm an email address', async () => {
    const { app, db, env, operatorCookie, testerCookie } = await fixture();
    const target = await seedUser(db, 'stranded@x.test', 'password123', 'Stranded', { verified: false });
    const body = { email: 'stranded@x.test', reason: 'Confirmed with the tester by phone', idempotencyKey: 'confirm-route-1' };
    expect((await post(app, env, testerCookie, '/operator/accounts/confirm-email', body)).status).toBe(403);
    expect(await db.prepare('SELECT emailVerified FROM user WHERE id = ?').bind(target).first<number>('emailVerified')).toBe(0);
    const res = await post(app, env, operatorCookie, '/operator/accounts/confirm-email', body);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ confirmed: true, email: 'stranded@x.test', alreadyVerified: false });
    expect(await db.prepare('SELECT emailVerified FROM user WHERE id = ?').bind(target).first<number>('emailVerified')).toBe(1);
    expect((await auditRows(db, target))[0]).toMatchObject({ action: 'operator_confirm_email' });
  });

  it('answers 409 when the address matches no account and 400 for a malformed request', async () => {
    const { app, env, operatorCookie } = await fixture();
    const missing = await post(app, env, operatorCookie, '/operator/accounts/confirm-email', { email: 'nobody@x.test', reason: 'Checked', idempotencyKey: 'confirm-route-2' });
    expect(missing.status).toBe(409);
    const malformed = await post(app, env, operatorCookie, '/operator/accounts/confirm-email', { email: 'nobody@x.test' });
    expect(malformed.status).toBe(400);
  });

  it('ends a beta account through the operator route', async () => {
    const { app, db, env, operatorCookie, testerCookie, testerId } = await fixture();
    const invite = await createBetaInvitation(db, 'operator-1', 'tester@x.test', 7);
    expect((await post(app, env, testerCookie, '/beta/claim', { token: invite.token })).status).toBe(200);
    const body = { reason: 'Testing is over', idempotencyKey: 'end-route-1' };
    expect((await post(app, env, testerCookie, `/operator/beta/accounts/${testerId}/end`, body)).status).toBe(403);
    const res = await post(app, env, operatorCookie, `/operator/beta/accounts/${testerId}/end`, body);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { access: { active: boolean } }).access.active).toBe(false);
    const overview = await app.request('/api/operator/beta', { headers: { cookie: operatorCookie } }, env);
    expect(((await overview.json()) as { accounts: Array<{ email: string; expiresAt: string }> }).accounts[0]).toMatchObject({ email: 'tester@x.test' });
  });

  it('reports whether referrals are enabled with the account access', async () => {
    const { app, db, env, testerCookie } = await fixture();
    const read = async (): Promise<boolean> => {
      const res = await app.request('/api/account/access', { headers: { cookie: testerCookie } }, env);
      expect(res.status).toBe(200);
      return ((await res.json()) as { referralsEnabled: boolean }).referralsEnabled;
    };
    expect(await read()).toBe(false);
    await db.prepare('UPDATE offer_settings SET referrals_enabled = 1 WHERE id = 1').run();
    expect(await read()).toBe(true);
  });

  it('answers the invitation lookup with the masked recipient for an available token', async () => {
    const { app, db, env } = await fixture();
    const invite = await createBetaInvitation(db, 'operator-1', 'jane@example.com', 7);
    const res = await app.request(`/api/beta/invitations/${invite.token}`, {}, env);
    expect(await res.json()).toMatchObject({ available: true, maskedEmail: 'j***@example.com', hasAccount: false, matchesAccount: null, accessEndsAt: betaAccessEnd(new Date()), grantMicros: 10_000_000 });
  });

  it('tells a signed-in viewer on the lookup whether the invitation is for them', async () => {
    const { app, db, env, testerCookie } = await fixture();
    const own = await createBetaInvitation(db, 'operator-1', 'tester@x.test', 7);
    const other = await createBetaInvitation(db, 'operator-1', 'someone@x.test', 7);
    const lookup = async (token: string, cookie?: string): Promise<Record<string, unknown>> => {
      const res = await app.request(`/api/beta/invitations/${token}`, cookie ? { headers: { cookie } } : {}, env);
      expect(res.status).toBe(200);
      return (await res.json()) as Record<string, unknown>;
    };
    expect(await lookup(own.token, testerCookie)).toMatchObject({ available: true, hasAccount: true, matchesAccount: true });
    expect(await lookup(other.token, testerCookie)).toMatchObject({ available: true, hasAccount: false, matchesAccount: false });
    expect(await lookup(own.token)).toMatchObject({ available: true, matchesAccount: null });
    expect(await lookup(own.token, 'better-auth.session_token=garbage')).toMatchObject({ available: true, matchesAccount: null });
  });

  it('refuses a referral link through the offers route while referrals are paused', async () => {
    const { app, env, testerCookie } = await fixture();
    const res = await post(app, env, testerCookie, '/referrals/link', { displayName: 'Tester' });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'Referrals are paused' });
  });
});
