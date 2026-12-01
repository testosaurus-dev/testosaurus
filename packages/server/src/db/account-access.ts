import type { D1Database } from '@cloudflare/workers-types';
import { resolveAccountAccess } from '../account-access';
import type { AccountAccess, StoredAccountAccessKind } from '../account-access';

const DAY_MS = 86_400_000;
const BETA_GRANT_MICROS = 10_000_000;
const BETA_ACCESS_DAYS = 60;

export type AccountAccessErrorStatus = 400 | 403 | 404 | 409;

export class AccountAccessError extends Error {
  constructor(
    message: string,
    readonly status: AccountAccessErrorStatus = 400
  ) {
    super(message);
  }
}

interface BetaInvitationRow {
  id: string;
  token_hash: string;
  email: string;
  expires_at: string;
  created_at: string;
  created_by: string;
  revoked_at: string | null;
  claimed_by: string | null;
  claimed_at: string | null;
}

export interface BetaInvite {
  id: string;
  email: string;
  expiresAt: string;
  createdAt: string;
  createdBy: string;
  revokedAt: string | null;
  claimedBy: string | null;
  claimedAt: string | null;
  hasAccount: boolean;
  accountVerified: boolean;
}

export interface BetaInvitationInspection {
  available: boolean;
  expiresAt: string | null;
  maskedEmail: string | null;
  hasAccount: boolean;
  accessEndsAt: string | null;
  grantMicros: number | null;
  matchesAccount: boolean | null;
  unavailableReason: 'expired' | 'used' | 'revoked' | null;
}

export interface EmailConfirmation {
  email: string;
  alreadyVerified: boolean;
}

export interface BetaAccessAccount {
  ownerId: string;
  email: string;
  name: string | null;
  kind: StoredAccountAccessKind;
  startsAt: string;
  expiresAt: string | null;
  sponsoredBalanceMicros: number;
  sponsoredGrantedMicros: number;
}

export interface BetaAccessOverview {
  invites: BetaInvite[];
  accounts: BetaAccessAccount[];
}

export interface BetaInvitationClaim {
  access: AccountAccess;
  alreadyClaimed: boolean;
}

export interface OperatorAccessMutation {
  ownerId: string;
  operatorId: string;
  reason: string;
  idempotencyKey: string;
}

interface AccessAuditRow {
  owner_id: string;
  action: string;
  reason: string;
  payload_json: string;
}

interface BetaInvitationListRow extends BetaInvitationRow {
  account_verified: number | null;
}

const PAYING_SQL = `(EXISTS (SELECT 1 FROM user WHERE id = ? AND plan != 'free') OR EXISTS (SELECT 1 FROM billing_state WHERE user_id = ? AND stripe_subscription_id IS NOT NULL))`;

const PAID_BILLING_MESSAGE = 'You already have paid billing; cancel it in Billing first or contact support';

function publicInvite(row: BetaInvitationRow): BetaInvite {
  return { id: row.id, email: row.email, expiresAt: row.expires_at, createdAt: row.created_at, createdBy: row.created_by, revokedAt: row.revoked_at, claimedBy: row.claimed_by, claimedAt: row.claimed_at, hasAccount: false, accountVerified: false };
}

function listedInvite(row: BetaInvitationListRow): BetaInvite {
  return { ...publicInvite(row), hasAccount: row.account_verified !== null, accountVerified: row.account_verified === 1 };
}

function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  return at < 1 ? '***' : `${email.slice(0, 1)}***${email.slice(at)}`;
}

function endOfUtcMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1) - 1);
}

export function betaAccessEnd(now: Date): string {
  return endOfUtcMonth(new Date(now.getTime() + BETA_ACCESS_DAYS * DAY_MS)).toISOString();
}

async function isPayingAccount(db: D1Database, ownerId: string): Promise<boolean> {
  const row = await db.prepare(`SELECT ${PAYING_SQL} AS paying`).bind(ownerId, ownerId).first<{ paying: number }>();
  return row?.paying === 1;
}

async function tokenHash(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function createBetaInvitation(db: D1Database, operatorId: string, email: string, expiresInDays = 7, now = new Date()): Promise<{ invite: BetaInvite; token: string }> {
  const normalized = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) || normalized.length > 254) throw new AccountAccessError('A valid invitation email is required');
  if (!Number.isInteger(expiresInDays) || expiresInDays < 1 || expiresInDays > 30) throw new AccountAccessError('Invitation expiry must be between 1 and 30 days');
  const token = [...crypto.getRandomValues(new Uint8Array(32))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  const invite: BetaInvite = { id: crypto.randomUUID(), email: normalized, expiresAt: new Date(now.getTime() + expiresInDays * DAY_MS).toISOString(), createdAt: now.toISOString(), createdBy: operatorId, revokedAt: null, claimedBy: null, claimedAt: null, hasAccount: false, accountVerified: false };
  await db.prepare('INSERT INTO beta_invitations(id,token_hash,email,expires_at,created_at,created_by) VALUES (?,?,?,?,?,?)').bind(invite.id, await tokenHash(token), invite.email, invite.expiresAt, invite.createdAt, operatorId).run();
  return { invite, token };
}

const UNAVAILABLE_INSPECTION: BetaInvitationInspection = { available: false, expiresAt: null, maskedEmail: null, hasAccount: false, accessEndsAt: null, grantMicros: null, matchesAccount: null, unavailableReason: null };

function unavailableReasonOf(row: Pick<BetaInvitationRow, 'expires_at' | 'revoked_at' | 'claimed_by'>): 'expired' | 'used' | 'revoked' {
  if (row.revoked_at) return 'revoked';
  if (row.claimed_by) return 'used';
  return 'expired';
}

export async function inspectBetaInvitation(db: D1Database, token: string, now = new Date(), viewerEmail: string | null = null): Promise<BetaInvitationInspection> {
  if (!/^[a-f0-9]{64}$/.test(token)) return UNAVAILABLE_INSPECTION;
  const row = await db.prepare('SELECT email,expires_at,revoked_at,claimed_by FROM beta_invitations WHERE token_hash = ?').bind(await tokenHash(token)).first<Pick<BetaInvitationRow, 'email' | 'expires_at' | 'revoked_at' | 'claimed_by'>>();
  if (!row) return UNAVAILABLE_INSPECTION;
  const available = !row.revoked_at && !row.claimed_by && row.expires_at > now.toISOString();
  if (!available) return { ...UNAVAILABLE_INSPECTION, expiresAt: row.expires_at, unavailableReason: unavailableReasonOf(row) };
  const account = await db.prepare('SELECT 1 AS found FROM user WHERE lower(trim(email)) = ? LIMIT 1').bind(row.email).first<{ found: number }>();
  return {
    available: true,
    expiresAt: row.expires_at,
    maskedEmail: maskEmail(row.email),
    hasAccount: account !== null,
    accessEndsAt: betaAccessEnd(now),
    grantMicros: BETA_GRANT_MICROS,
    matchesAccount: viewerEmail === null ? null : viewerEmail.trim().toLowerCase() === row.email,
    unavailableReason: null
  };
}

export async function claimBetaInvitation(db: D1Database, ownerId: string, token: string, now = new Date()): Promise<BetaInvitationClaim> {
  if (!/^[a-f0-9]{64}$/.test(token)) throw new AccountAccessError('Invalid or unavailable beta invitation', 404);
  const user = await db.prepare('SELECT email,emailVerified FROM user WHERE id = ?').bind(ownerId).first<{ email: string; emailVerified: number }>();
  if (!user || user.emailVerified !== 1) throw new AccountAccessError('Verify your email address before claiming beta access', 403);
  const hash = await tokenHash(token);
  const invitation = await db.prepare('SELECT * FROM beta_invitations WHERE token_hash = ?').bind(hash).first<BetaInvitationRow>();
  if (!invitation) throw new AccountAccessError('This invitation is unavailable for your account', 403);
  if (invitation.email !== user.email.trim().toLowerCase()) {
    throw new AccountAccessError(`This invitation is for ${maskEmail(invitation.email)} and you are signed in as ${user.email}. Sign in with that address or ask for a new invitation.`, 403);
  }
  if (invitation.claimed_by === ownerId) return { access: await resolveAccountAccess(db, ownerId, now), alreadyClaimed: true };
  if (invitation.claimed_by || invitation.revoked_at || invitation.expires_at <= now.toISOString()) throw new AccountAccessError('Invalid or unavailable beta invitation', 409);
  if (await isPayingAccount(db, ownerId)) throw new AccountAccessError(PAID_BILLING_MESSAGE, 409);
  const time = now.toISOString();
  const existing = await db.prepare('SELECT kind,expires_at FROM account_access WHERE owner_id = ?').bind(ownerId).first<{ kind: StoredAccountAccessKind; expires_at: string | null }>();
  const rearm = existing?.kind === 'beta' && existing.expires_at !== null && existing.expires_at <= time;
  if (existing && !rearm) {
    const claimed = await db.prepare('SELECT claimed_by FROM beta_invitations WHERE id = ?').bind(invitation.id).first<Pick<BetaInvitationRow, 'claimed_by'>>();
    if (claimed?.claimed_by === ownerId) return { access: await resolveAccountAccess(db, ownerId, now), alreadyClaimed: true };
    throw new AccountAccessError('This account already has sponsored access; ask the operator for an extension', 409);
  }
  const expiry = betaAccessEnd(now);
  const grantKey = `beta-invitation:${invitation.id}`;
  const claimInvitation = (accessCondition: string, ...accessValues: unknown[]) =>
    db
      .prepare(`UPDATE beta_invitations SET claimed_by = ?, claimed_at = ? WHERE id = ? AND claimed_by IS NULL AND revoked_at IS NULL AND expires_at > ? AND EXISTS (SELECT 1 FROM user WHERE id = ? AND emailVerified = 1 AND lower(trim(email)) = beta_invitations.email) AND ${accessCondition} AND NOT ${PAYING_SQL}`)
      .bind(ownerId, time, invitation.id, time, ownerId, ...accessValues, ownerId, ownerId);
  const results = await db.batch(
    rearm
      ? [
          claimInvitation("EXISTS (SELECT 1 FROM account_access WHERE owner_id = ? AND kind = 'beta' AND expires_at <= ?)", ownerId, time),
          db.prepare("UPDATE account_access SET starts_at = ?, expires_at = ?, created_by = ?, updated_at = ? WHERE owner_id = ? AND kind = 'beta' AND expires_at <= ? AND changes() = 1").bind(time, expiry, invitation.created_by, time, ownerId, time),
          db.prepare("INSERT INTO account_access_audit(id,owner_id,operator_id,action,reason,payload_json,idempotency_key,created_at) SELECT ?,?,?,'claim',?,?,?,? WHERE changes() = 1").bind(crypto.randomUUID(), ownerId, invitation.created_by, 'Beta invitation claimed again after the earlier beta ended', JSON.stringify({ invitationId: invitation.id, days: BETA_ACCESS_DAYS, rearmed: true }), grantKey, time)
        ]
      : [
          claimInvitation('NOT EXISTS (SELECT 1 FROM account_access WHERE owner_id = ?)', ownerId),
          db.prepare("INSERT INTO account_access(owner_id,kind,starts_at,expires_at,created_by,updated_at) SELECT ?, 'beta', ?, ?, ?, ? WHERE changes() = 1").bind(ownerId, time, expiry, invitation.created_by, time),
          db.prepare('INSERT INTO sponsored_grants(id,owner_id,operator_id,amount_micros,reason,idempotency_key,invitation_id,created_at) SELECT ?,?,?,?,?,?,?,? WHERE changes() = 1').bind(crypto.randomUUID(), ownerId, invitation.created_by, BETA_GRANT_MICROS, 'Initial beta AI grant', grantKey, invitation.id, time),
          db.prepare('UPDATE account_access SET sponsored_balance_micros = sponsored_balance_micros + ?, sponsored_granted_micros = sponsored_granted_micros + ? WHERE owner_id = ? AND changes() = 1').bind(BETA_GRANT_MICROS, BETA_GRANT_MICROS, ownerId),
          db.prepare("INSERT INTO account_access_audit(id,owner_id,operator_id,action,reason,payload_json,idempotency_key,created_at) SELECT ?,?,?,'claim',?,?,?,? WHERE changes() = 1").bind(crypto.randomUUID(), ownerId, invitation.created_by, 'Beta invitation claimed', JSON.stringify({ invitationId: invitation.id, days: BETA_ACCESS_DAYS, amountMicros: BETA_GRANT_MICROS }), grantKey, time)
        ]
  );
  if (results[0].meta.changes === 0) {
    const claimed = await db.prepare('SELECT claimed_by FROM beta_invitations WHERE id = ?').bind(invitation.id).first<Pick<BetaInvitationRow, 'claimed_by'>>();
    if (claimed?.claimed_by !== ownerId) throw new AccountAccessError('This invitation is no longer available', 409);
  }
  return { access: await resolveAccountAccess(db, ownerId, now), alreadyClaimed: results[0].meta.changes === 0 };
}

export async function listBetaAccess(db: D1Database, now = new Date()): Promise<BetaAccessOverview> {
  const [invites, accounts] = await Promise.all([
    db.prepare('SELECT b.*, CASE WHEN b.claimed_by IS NULL AND b.revoked_at IS NULL AND b.expires_at > ? THEN (SELECT u.emailVerified FROM user u WHERE lower(trim(u.email)) = b.email ORDER BY u.emailVerified DESC LIMIT 1) END AS account_verified FROM beta_invitations b ORDER BY b.created_at DESC LIMIT 200').bind(now.toISOString()).all<BetaInvitationListRow>(),
    db.prepare('SELECT a.owner_id AS ownerId,u.email,u.name,a.kind,a.starts_at AS startsAt,a.expires_at AS expiresAt,a.sponsored_balance_micros AS sponsoredBalanceMicros,a.sponsored_granted_micros AS sponsoredGrantedMicros FROM account_access a JOIN user u ON u.id = a.owner_id ORDER BY a.expires_at IS NULL, a.expires_at ASC, a.updated_at DESC LIMIT 200').all<BetaAccessAccount>()
  ]);
  return { invites: invites.results.map(listedInvite), accounts: accounts.results };
}

export async function revokeBetaInvitation(db: D1Database, id: string, now = new Date()): Promise<void> {
  const result = await db.prepare('UPDATE beta_invitations SET revoked_at = COALESCE(revoked_at, ?) WHERE id = ? AND claimed_by IS NULL').bind(now.toISOString(), id).run();
  if (result.meta.changes === 0) throw new AccountAccessError('Invitation not found or already claimed', 409);
}

function mutationKey(input: Pick<OperatorAccessMutation, 'operatorId' | 'reason' | 'idempotencyKey'>): string {
  if (!input.reason.trim() || input.reason.length > 500) throw new AccountAccessError('A reason between 1 and 500 characters is required');
  if (!/^[a-zA-Z0-9_-]{6,100}$/.test(input.idempotencyKey)) throw new AccountAccessError('A valid idempotencyKey is required');
  return `operator:${input.operatorId}:${input.idempotencyKey}`;
}

export async function grantSponsoredCredit(db: D1Database, input: OperatorAccessMutation & { amountMicros: number }, now = new Date()): Promise<AccountAccess> {
  const key = mutationKey(input);
  if (!Number.isSafeInteger(input.amountMicros) || input.amountMicros <= 0 || input.amountMicros > 1_000_000_000) throw new AccountAccessError('Grant must be between 1 micro and EUR 1,000');
  const time = now.toISOString();
  const results = await db.batch([
    db.prepare("INSERT OR IGNORE INTO sponsored_grants(id,owner_id,operator_id,amount_micros,reason,idempotency_key,created_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM account_access WHERE owner_id = ? AND kind = 'beta' AND expires_at > ?)").bind(crypto.randomUUID(), input.ownerId, input.operatorId, input.amountMicros, input.reason, key, time, input.ownerId, time),
    db.prepare('UPDATE account_access SET sponsored_balance_micros = sponsored_balance_micros + ?, sponsored_granted_micros = sponsored_granted_micros + ?, updated_at = ? WHERE owner_id = ? AND changes() = 1').bind(input.amountMicros, input.amountMicros, time, input.ownerId)
  ]);
  if (results[0].meta.changes === 0) {
    const previous = await db.prepare('SELECT owner_id,amount_micros,reason FROM sponsored_grants WHERE idempotency_key = ?').bind(key).first<{ owner_id: string; amount_micros: number; reason: string }>();
    if (!previous) throw new AccountAccessError('An active beta account is required for a sponsored grant', 409);
    if (previous.owner_id !== input.ownerId || previous.amount_micros !== input.amountMicros || previous.reason !== input.reason) throw new AccountAccessError('This idempotency key was used for a different grant', 409);
  }
  return resolveAccountAccess(db, input.ownerId, now);
}

async function verifyAuditRetry(db: D1Database, key: string, input: OperatorAccessMutation, action: string, payload: string): Promise<void> {
  const previous = await db.prepare('SELECT owner_id,action,reason,payload_json FROM account_access_audit WHERE idempotency_key = ?').bind(key).first<AccessAuditRow>();
  if (!previous) throw new AccountAccessError('Account access could not be updated', 409);
  if (previous.owner_id !== input.ownerId || previous.action !== action || previous.reason !== input.reason || previous.payload_json !== payload) throw new AccountAccessError('This idempotency key was used for a different access change', 409);
}

export async function extendBetaAccess(db: D1Database, input: OperatorAccessMutation & { days: number }, now = new Date()): Promise<AccountAccess> {
  const key = mutationKey(input);
  if (!Number.isInteger(input.days) || input.days < 1 || input.days > 365) throw new AccountAccessError('Extension must be between 1 and 365 days');
  if (await isPayingAccount(db, input.ownerId)) throw new AccountAccessError(PAID_BILLING_MESSAGE, 409);
  const payload = JSON.stringify({ days: input.days });
  const time = now.toISOString();
  const result = await db.batch([
    db.prepare(`INSERT OR IGNORE INTO account_access_audit(id,owner_id,operator_id,action,reason,payload_json,idempotency_key,created_at) SELECT ?,?,?,'extend',?,?,?,? WHERE EXISTS (SELECT 1 FROM account_access WHERE owner_id = ? AND kind = 'beta') AND NOT ${PAYING_SQL}`).bind(crypto.randomUUID(), input.ownerId, input.operatorId, input.reason, payload, key, time, input.ownerId, input.ownerId, input.ownerId),
    db.prepare("UPDATE account_access SET expires_at = strftime('%Y-%m-%dT%H:%M:%fZ', MAX(expires_at, ?), ?, 'start of month', '+1 month', '-0.001 seconds'), updated_at = ? WHERE owner_id = ? AND changes() = 1").bind(time, `+${input.days} days`, time, input.ownerId)
  ]);
  if (result[0].meta.changes === 0) await verifyAuditRetry(db, key, input, 'extend', payload);
  return resolveAccountAccess(db, input.ownerId, now);
}

export async function setInternalAccess(db: D1Database, input: OperatorAccessMutation, now = new Date()): Promise<AccountAccess> {
  const key = mutationKey(input);
  if (await isPayingAccount(db, input.ownerId)) throw new AccountAccessError(PAID_BILLING_MESSAGE, 409);
  const time = now.toISOString();
  const result = await db.batch([
    db.prepare(`INSERT OR IGNORE INTO account_access_audit(id,owner_id,operator_id,action,reason,payload_json,idempotency_key,created_at) SELECT ?,?,?,'internal',?,'{}',?,? WHERE EXISTS (SELECT 1 FROM user WHERE id = ?) AND NOT ${PAYING_SQL}`).bind(crypto.randomUUID(), input.ownerId, input.operatorId, input.reason, key, time, input.ownerId, input.ownerId, input.ownerId),
    db.prepare("INSERT INTO account_access(owner_id,kind,starts_at,expires_at,created_by,updated_at) SELECT ?,'internal',?,NULL,?,? WHERE changes() = 1 ON CONFLICT(owner_id) DO UPDATE SET kind = 'internal', expires_at = NULL, updated_at = excluded.updated_at").bind(input.ownerId, time, input.operatorId, time)
  ]);
  if (result[0].meta.changes === 0) await verifyAuditRetry(db, key, input, 'internal', '{}');
  return resolveAccountAccess(db, input.ownerId, now);
}

async function endRetried(db: D1Database, key: string, input: OperatorAccessMutation): Promise<boolean> {
  const previous = await db.prepare('SELECT owner_id,action,reason FROM account_access_audit WHERE idempotency_key = ?').bind(key).first<Pick<AccessAuditRow, 'owner_id' | 'action' | 'reason'>>();
  if (!previous) return false;
  if (previous.owner_id !== input.ownerId || previous.action !== 'end' || previous.reason !== input.reason) throw new AccountAccessError('This idempotency key was used for a different access change', 409);
  return true;
}

export async function endAccountAccess(db: D1Database, input: OperatorAccessMutation, now = new Date()): Promise<AccountAccess> {
  const key = mutationKey(input);
  const time = now.toISOString();
  const existing = await db.prepare('SELECT kind,expires_at FROM account_access WHERE owner_id = ?').bind(input.ownerId).first<{ kind: StoredAccountAccessKind; expires_at: string | null }>();
  if (!existing || (existing.kind === 'beta' && (existing.expires_at ?? '') <= time)) {
    if (await endRetried(db, key, input)) return resolveAccountAccess(db, input.ownerId, now);
    throw new AccountAccessError(existing ? 'This beta access has already ended' : 'This account has no beta or internal access to end', 409);
  }
  const payload = JSON.stringify({ kind: existing.kind });
  const ending =
    existing.kind === 'beta'
      ? { condition: "owner_id = ? AND kind = 'beta' AND expires_at > ?", values: [input.ownerId, time], mutation: db.prepare("UPDATE account_access SET expires_at = MIN(expires_at, ?), updated_at = ? WHERE owner_id = ? AND kind = 'beta' AND changes() = 1").bind(time, time, input.ownerId) }
      : { condition: "owner_id = ? AND kind = 'internal'", values: [input.ownerId], mutation: db.prepare("DELETE FROM account_access WHERE owner_id = ? AND kind = 'internal' AND changes() = 1").bind(input.ownerId) };
  const result = await db.batch([
    db.prepare(`INSERT OR IGNORE INTO account_access_audit(id,owner_id,operator_id,action,reason,payload_json,idempotency_key,created_at) SELECT ?,?,?,'end',?,?,?,? WHERE EXISTS (SELECT 1 FROM account_access WHERE ${ending.condition})`).bind(crypto.randomUUID(), input.ownerId, input.operatorId, input.reason, payload, key, time, ...ending.values),
    ending.mutation
  ]);
  if (result[0].meta.changes === 0) await verifyAuditRetry(db, key, input, 'end', payload);
  return resolveAccountAccess(db, input.ownerId, now);
}

export async function operatorConfirmEmail(db: D1Database, input: { email: string; operatorId: string; reason: string; idempotencyKey: string }, now = new Date()): Promise<EmailConfirmation> {
  const key = mutationKey(input);
  const normalized = input.email.trim().toLowerCase();
  const matches = await db.prepare('SELECT id,email,emailVerified FROM user WHERE lower(trim(email)) = ? LIMIT 2').bind(normalized).all<{ id: string; email: string; emailVerified: number }>();
  if (matches.results.length === 0) throw new AccountAccessError('No account has that email address', 409);
  if (matches.results.length > 1) throw new AccountAccessError('More than one account matches that email address', 409);
  const [user] = matches.results;
  if (user.emailVerified === 1) return { email: user.email, alreadyVerified: true };
  const payload = JSON.stringify({ email: normalized });
  const time = now.toISOString();
  const result = await db.batch([
    db.prepare("INSERT OR IGNORE INTO account_access_audit(id,owner_id,operator_id,action,reason,payload_json,idempotency_key,created_at) SELECT ?,?,?,'operator_confirm_email',?,?,?,? WHERE EXISTS (SELECT 1 FROM user WHERE id = ? AND emailVerified = 0)").bind(crypto.randomUUID(), user.id, input.operatorId, input.reason, payload, key, time, user.id),
    db.prepare('UPDATE user SET emailVerified = 1, updatedAt = ? WHERE id = ? AND emailVerified = 0 AND changes() = 1').bind(time, user.id)
  ]);
  if (result[0].meta.changes === 0) await verifyAuditRetry(db, key, { ...input, ownerId: user.id }, 'operator_confirm_email', payload);
  return { email: user.email, alreadyVerified: false };
}
