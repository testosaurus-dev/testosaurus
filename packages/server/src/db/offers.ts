import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import { resolveAccountAccess } from '../account-access';
import type { AccountAccess } from '../account-access';
import { AccountAccessError, betaAccessEnd } from './account-access';

const OFFER_TERMS_VERSION = '2026-09-beta-v1';
const PAID_TERMS_VERSION = '2026-09-paid-v1';
const COMMUNITY_TERMS_VERSION = '2026-09-community-v1';
export const OFFER_DAY_MS = 86_400_000;

export type ReferralProgram = 'beta' | 'paid';

export interface OfferProgram {
  termsVersion: string;
  referralProgram: ReferralProgram;
  admissionCap: number;
  admitted: number;
  placesRemaining: number;
  rewardMicros: number;
  friendRewardMicros: number;
  rewardsPerMonth: number;
  promoExpiryDays: number;
  discountPercent: number;
  discountMonths: number;
  paidProgramEnabled: boolean;
  referralsEnabled: boolean;
  month: string;
}

export interface OfferOwner {
  id: string;
  email: string;
  emailVerified: number;
  plan: string;
}

export interface CommunityEligibility {
  termsVersion: string;
  percentOff: number;
  durationMonths: number;
  claimedAt: string;
  betaEndsAt: string | null;
}

export interface DiscountInvite {
  id: string;
  email: string;
  termsVersion: string;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  claimedBy: string | null;
  claimedAt: string | null;
}

export interface DiscountInvitationClaim {
  access: AccountAccess;
  community: CommunityEligibility | null;
}

export interface BetaAdmissionInput {
  ownerId: string;
  source: 'discount' | 'referral';
  reference: string;
  operationId: string;
  operatorId: string;
  fence: string;
  values: unknown[];
}

interface OfferSettingsRow {
  admission_cap: number;
  referral_program: ReferralProgram;
  paid_enabled: number;
  paid_budget_micros: number;
  referrals_enabled: number;
  admitted: number;
}

interface DiscountInvitationRow {
  id: string;
  email: string;
  terms_version: string;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
  claimed_by: string | null;
  claimed_at: string | null;
  created_by: string;
}

interface OfferAuditRow {
  owner_id: string | null;
  action: string;
  reason: string;
  payload_json: string;
}

export const randomOfferToken = (): string => [...crypto.getRandomValues(new Uint8Array(32))].map((byte) => byte.toString(16).padStart(2, '0')).join('');

async function hashOfferToken(token: string): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function verifiedOfferOwner(db: D1Database, ownerId: string): Promise<OfferOwner> {
  const row = await db.prepare('SELECT id,email,emailVerified,plan FROM user WHERE id = ?').bind(ownerId).first<OfferOwner>();
  if (!row || row.emailVerified !== 1) throw new AccountAccessError('Verify your email address before accepting an offer', 403);
  if ((await resolveAccountAccess(db, ownerId)).internal) throw new AccountAccessError('Internal accounts do not receive promotional offers', 403);
  return row;
}

export async function readOfferProgram(db: D1Database, now = new Date()): Promise<OfferProgram> {
  const row = await db.prepare('SELECT admission_cap,referral_program,paid_enabled,paid_budget_micros,referrals_enabled,(SELECT COUNT(*) FROM offer_admissions) AS admitted FROM offer_settings WHERE id = 1').first<OfferSettingsRow>();
  if (!row) throw new AccountAccessError('Offer settings are unavailable', 409);
  const paid = row.referral_program === 'paid';
  return { termsVersion: paid ? PAID_TERMS_VERSION : OFFER_TERMS_VERSION, referralProgram: row.referral_program, admissionCap: row.admission_cap, admitted: row.admitted, placesRemaining: Math.max(0, row.admission_cap - row.admitted), rewardMicros: paid ? 5_000_000 : 3_000_000, friendRewardMicros: paid ? 5_000_000 : 0, rewardsPerMonth: 5, promoExpiryDays: 180, discountPercent: 30, discountMonths: 12, paidProgramEnabled: Boolean(row.paid_enabled), referralsEnabled: row.referrals_enabled === 1, month: now.toISOString().slice(0, 7) };
}

const publicDiscountInvite = (row: DiscountInvitationRow): DiscountInvite => ({ id: row.id, email: row.email, termsVersion: row.terms_version, createdAt: row.created_at, expiresAt: row.expires_at, revokedAt: row.revoked_at, claimedBy: row.claimed_by, claimedAt: row.claimed_at });

export async function createDiscountInvitation(db: D1Database, operatorId: string, email: string, expiresInDays = 7, now = new Date()): Promise<{ invite: DiscountInvite; token: string }> {
  const normalized = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) || normalized.length > 254 || !Number.isInteger(expiresInDays) || expiresInDays < 1 || expiresInDays > 30) throw new AccountAccessError('Use a valid email and invitation expiry between 1 and 30 days');
  const token = randomOfferToken();
  const row: DiscountInvitationRow = { id: crypto.randomUUID(), email: normalized, terms_version: COMMUNITY_TERMS_VERSION, created_at: now.toISOString(), expires_at: new Date(now.getTime() + expiresInDays * OFFER_DAY_MS).toISOString(), revoked_at: null, claimed_by: null, claimed_at: null, created_by: operatorId };
  await db.batch([
    db.prepare('INSERT INTO discount_invitations(id,token_hash,email,terms_version,created_at,expires_at,created_by) VALUES (?,?,?,?,?,?,?)').bind(row.id, await hashOfferToken(token), row.email, row.terms_version, row.created_at, row.expires_at, operatorId),
    db.prepare('INSERT INTO offer_audit(id,operator_id,action,reason,payload_json,idempotency_key,created_at) VALUES (?,?,?,?,?,?,?)').bind(crypto.randomUUID(), operatorId, 'discount.create', 'Created named discount invitation', JSON.stringify({ invitationId: row.id, email: row.email }), `discount.create:${row.id}`, row.created_at)
  ]);
  return { invite: publicDiscountInvite(row), token };
}

export async function inspectDiscountInvitation(db: D1Database, token: string, now = new Date()): Promise<{ available: boolean; expiresAt: string | null; program: OfferProgram }> {
  const row = /^[a-f0-9]{64}$/.test(token) ? await db.prepare('SELECT * FROM discount_invitations WHERE token_hash = ?').bind(await hashOfferToken(token)).first<DiscountInvitationRow>() : null;
  return { available: !!row && !row.revoked_at && !row.claimed_by && row.expires_at > now.toISOString(), expiresAt: row?.expires_at ?? null, program: await readOfferProgram(db, now) };
}

export async function getCommunityEligibility(db: D1Database, ownerId: string): Promise<CommunityEligibility | null> {
  return db.prepare('SELECT terms_version AS termsVersion,percent_off AS percentOff,duration_months AS durationMonths,claimed_at AS claimedAt,beta_ends_at AS betaEndsAt FROM community_discount_eligibility WHERE owner_id = ?').bind(ownerId).first<CommunityEligibility>();
}

export function betaAdmissionStatements(db: D1Database, input: BetaAdmissionInput, now: Date): D1PreparedStatement[] {
  const time = now.toISOString();
  const expiry = betaAccessEnd(now);
  const key = `offer-welcome:${input.ownerId}`;
  return [
    db.prepare(`INSERT INTO offer_admissions(owner_id,id,source,reference,created_at) SELECT ?,?,?,?,? WHERE (${input.fence}) AND NOT EXISTS(SELECT 1 FROM account_access WHERE owner_id = ?) AND EXISTS(SELECT 1 FROM user WHERE id = ? AND plan = 'free')`).bind(input.ownerId, input.operationId, input.source, input.reference, time, ...input.values, input.ownerId, input.ownerId),
    db.prepare("INSERT INTO account_access(owner_id,kind,starts_at,expires_at,created_by,updated_at) SELECT ?,'beta',?,?,?,? WHERE EXISTS(SELECT 1 FROM offer_admissions WHERE id = ?)").bind(input.ownerId, time, expiry, input.operatorId, time, input.operationId),
    db.prepare("INSERT INTO sponsored_grants(id,owner_id,operator_id,amount_micros,reason,idempotency_key,invitation_id,created_at) SELECT ?,?,?,10000000,'Initial offer beta AI grant',?,?,? WHERE EXISTS(SELECT 1 FROM offer_admissions WHERE id = ?)").bind(input.operationId, input.ownerId, input.operatorId, key, input.reference, time, input.operationId),
    db.prepare('UPDATE account_access SET sponsored_balance_micros = sponsored_balance_micros + 10000000,sponsored_granted_micros = sponsored_granted_micros + 10000000 WHERE owner_id = ? AND EXISTS(SELECT 1 FROM sponsored_grants WHERE id = ?)').bind(input.ownerId, input.operationId),
    db.prepare("INSERT INTO account_access_audit(id,owner_id,operator_id,action,reason,payload_json,idempotency_key,created_at) SELECT ?,?,?,'claim','Offer beta access claimed',?,?,? WHERE EXISTS(SELECT 1 FROM offer_admissions WHERE id = ?)").bind(input.operationId, input.ownerId, input.operatorId, JSON.stringify({ source: input.source, reference: input.reference, days: 60, amountMicros: 10_000_000 }), key, time, input.operationId)
  ];
}

export const offerAdmissionAvailableSql = `(EXISTS(SELECT 1 FROM account_access WHERE owner_id = ?) OR EXISTS(SELECT 1 FROM user WHERE id = ? AND plan != 'free') OR (SELECT COUNT(*) FROM offer_admissions) < (SELECT admission_cap FROM offer_settings WHERE id = 1))`;

export async function claimDiscountInvitation(db: D1Database, ownerId: string, token: string, now = new Date()): Promise<DiscountInvitationClaim> {
  const user = await verifiedOfferOwner(db, ownerId);
  const invite = /^[a-f0-9]{64}$/.test(token) ? await db.prepare('SELECT * FROM discount_invitations WHERE token_hash = ?').bind(await hashOfferToken(token)).first<DiscountInvitationRow>() : null;
  if (!invite || invite.email !== user.email.trim().toLowerCase()) throw new AccountAccessError('This discount invitation is unavailable for your account', 403);
  if (invite.claimed_by === ownerId) return { access: await resolveAccountAccess(db, ownerId, now), community: await getCommunityEligibility(db, ownerId) };
  if (invite.claimed_by || invite.revoked_at || invite.expires_at <= now.toISOString()) throw new AccountAccessError('This discount invitation is unavailable', 409);
  const operationId = crypto.randomUUID();
  const fence = 'EXISTS(SELECT 1 FROM discount_invitations WHERE id = ? AND claim_id = ?)';
  const values = [invite.id, operationId];
  const results = await db.batch([
    db.prepare(`UPDATE discount_invitations SET claimed_by = ?,claimed_at = ?,claim_id = ? WHERE id = ? AND claimed_by IS NULL AND revoked_at IS NULL AND expires_at > ? AND EXISTS(SELECT 1 FROM user WHERE id = ? AND emailVerified = 1 AND lower(trim(email)) = discount_invitations.email) AND NOT EXISTS(SELECT 1 FROM account_access WHERE owner_id = ? AND kind = 'internal') AND ${offerAdmissionAvailableSql}`).bind(ownerId, now.toISOString(), operationId, invite.id, now.toISOString(), ownerId, ownerId, ownerId, ownerId),
    ...betaAdmissionStatements(db, { ownerId, source: 'discount', reference: invite.id, operationId, operatorId: invite.created_by, fence, values }, now),
    db.prepare(`INSERT OR IGNORE INTO community_discount_eligibility(owner_id,invitation_id,terms_version,percent_off,duration_months,claimed_at,beta_ends_at) SELECT ?,?,?,30,12,?,(SELECT expires_at FROM account_access WHERE owner_id = ?) WHERE ${fence}`).bind(ownerId, invite.id, invite.terms_version, now.toISOString(), ownerId, ...values),
    db.prepare(`INSERT INTO offer_audit(id,operator_id,owner_id,action,reason,payload_json,idempotency_key,created_at) SELECT ?,?,?,'discount.claim','Verified discount invitation claimed',?,?,? WHERE ${fence}`).bind(operationId, ownerId, ownerId, JSON.stringify({ invitationId: invite.id }), `discount.claim:${invite.id}`, now.toISOString(), ...values)
  ]);
  if (results[0].meta.changes === 0) {
    const claimed = await db.prepare('SELECT claimed_by FROM discount_invitations WHERE id = ?').bind(invite.id).first<string>('claimed_by');
    if (claimed !== ownerId) throw new AccountAccessError('No beta places remain or this invitation is unavailable', 409);
  }
  return { access: await resolveAccountAccess(db, ownerId, now), community: await getCommunityEligibility(db, ownerId) };
}

export async function revokeDiscountInvitation(db: D1Database, operatorId: string, invitationId: string, now = new Date()): Promise<void> {
  const id = crypto.randomUUID();
  const result = await db.batch([
    db.prepare('UPDATE discount_invitations SET revoked_at = ? WHERE id = ? AND claimed_by IS NULL AND revoked_at IS NULL').bind(now.toISOString(), invitationId),
    db.prepare("INSERT INTO offer_audit(id,operator_id,action,reason,payload_json,idempotency_key,created_at) SELECT ?,?,'discount.revoke','Discount invitation revoked',?,?,? WHERE changes() = 1").bind(id, operatorId, JSON.stringify({ invitationId }), `discount.revoke:${invitationId}`, now.toISOString())
  ]);
  if (!result[0].meta.changes && !(await db.prepare('SELECT id FROM discount_invitations WHERE id = ? AND revoked_at IS NOT NULL').bind(invitationId).first())) throw new AccountAccessError('Invitation is claimed or unavailable', 409);
}

export function offerMutationKey(operatorId: string, key: string, reason: string): string {
  if (!/^[a-zA-Z0-9_-]{6,100}$/.test(key) || !reason.trim() || reason.length > 500) throw new AccountAccessError('A valid idempotency key and reason are required');
  return `operator:${operatorId}:${key}`;
}

export async function verifyOfferAudit(db: D1Database, key: string, action: string, ownerId: string | null, reason: string, payload: string): Promise<void> {
  const row = await db.prepare('SELECT owner_id,action,reason,payload_json FROM offer_audit WHERE idempotency_key = ?').bind(key).first<OfferAuditRow>();
  if (!row) throw new AccountAccessError('The offer change is not currently eligible', 409);
  if (row.owner_id !== ownerId || row.action !== action || row.reason !== reason || row.payload_json !== payload) throw new AccountAccessError('This idempotency key belongs to a different offer change', 409);
}

export async function setOfferAdmissionCap(db: D1Database, operatorId: string, cap: number, reason: string, idempotencyKey: string, now = new Date()): Promise<OfferProgram> {
  if (!Number.isInteger(cap) || cap < 0 || cap > 10_000) throw new AccountAccessError('Admission cap must be between zero and 10,000');
  const key = offerMutationKey(operatorId, idempotencyKey, reason);
  const id = crypto.randomUUID();
  const payload = JSON.stringify({ admissionCap: cap });
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO offer_audit(id,operator_id,action,reason,payload_json,idempotency_key,created_at) VALUES (?,?,'settings.cap',?,?,?,?)").bind(id, operatorId, reason, payload, key, now.toISOString()),
    db.prepare('UPDATE offer_settings SET admission_cap = ? WHERE id = 1 AND EXISTS(SELECT 1 FROM offer_audit WHERE id = ?)').bind(cap, id)
  ]);
  await verifyOfferAudit(db, key, 'settings.cap', null, reason, payload);
  return readOfferProgram(db, now);
}

export async function listDiscountInvitations(db: D1Database): Promise<DiscountInvite[]> {
  const rows = await db.prepare('SELECT * FROM discount_invitations ORDER BY created_at DESC LIMIT 200').all<DiscountInvitationRow>();
  return rows.results.map(publicDiscountInvite);
}
