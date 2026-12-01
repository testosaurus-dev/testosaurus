import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import { resolveAccountAccess } from '../account-access';
import type { AccountAccess } from '../account-access';
import type { BillingMode } from '../billing-mode';
import { AccountAccessError } from './account-access';
import {
  OFFER_DAY_MS,
  betaAdmissionStatements,
  getCommunityEligibility,
  listDiscountInvitations,
  offerAdmissionAvailableSql,
  offerMutationKey,
  randomOfferToken,
  readOfferProgram,
  verifiedOfferOwner,
  verifyOfferAudit
} from './offers';
import type { CommunityEligibility, DiscountInvite, OfferProgram, ReferralProgram } from './offers';
import { getPromotionalCreditSummary, promotionalGrantStatement } from './promotional-grants';
import type { PromotionalCreditSummary } from './promotional-grants';

export type ReferralState = 'waiting' | 'review' | 'awarded' | 'denied';

export type ReferralDecision = 'approve' | 'deny';

interface ReferralRow {
  owner_id: string;
  id: string;
  signup_email: string;
  referrer_id: string;
  program: ReferralProgram;
  program_environment: BillingMode;
  terms_version: string;
  state: ReferralState;
  accepted_at: string;
  claimed_at: string | null;
  reward_micros: number;
  friend_reward_micros: number;
  hold_days: number;
  promo_expiry_days: number;
  monthly_limit: number;
  decision_reason: string | null;
  qualified_submission_id: string | null;
  qualified_project_id: string | null;
}

interface OperatorReferralRow extends ReferralRow {
  recipientEmail: string;
  recipientName: string | null;
  referrerName: string | null;
}

export interface PublicReferral {
  id: string;
  program: ReferralProgram;
  termsVersion: string;
  state: ReferralState;
  acceptedAt: string;
  claimedAt: string | null;
  rewardMicros: number;
  decisionReason: string | null;
  qualifiedSubmissionId: string | null;
  qualifiedProjectId: string | null;
}

export interface ReferralLink {
  code: string;
  displayName: string;
}

export interface ReferralLinkInspection {
  available: boolean;
  displayName: string | null;
  program: OfferProgram;
}

export interface ReferralSignup {
  ownerId: string;
  email: string;
  code: string;
  termsVersion: string;
  billingEnvironment?: BillingMode;
}

export interface ReferralClaim {
  access: AccountAccess;
  referral: PublicReferral;
}

export interface WidgetEvidence {
  submissionId: string;
  ownerId: string;
  projectId: string;
  hostname: string;
  testKey: boolean;
  platformHost: string;
}

export interface ReferralReview {
  ownerId: string;
  operatorId: string;
  decision: ReferralDecision;
  reason: string;
  idempotencyKey: string;
}

export interface OwnerOffers {
  personalAccess: AccountAccess;
  program: OfferProgram;
  community: CommunityEligibility | null;
  promotionalCredit: PromotionalCreditSummary;
  referral: PublicReferral | null;
  sharing: {
    eligible: boolean;
    code: string | null;
    displayName: string | null;
    rewardedThisMonth: number;
    referrals: Array<{ id: string; state: ReferralState; acceptedAt: string; decisionReason: string | null }>;
  };
}

export interface OperatorReferral extends PublicReferral {
  ownerId: string;
  referrerId: string;
  recipientEmail: string;
  recipientName: string | null;
  referrerName: string | null;
}

export interface OperatorOffers {
  program: OfferProgram;
  discountInvites: DiscountInvite[];
  referrals: OperatorReferral[];
  metrics: {
    claimedPlaces: number;
    pending: number;
    underReview: number;
    awarded: number;
    creditGrantedMicros: number;
    providerCostMicros: number;
  };
}

const publicReferral = (row: ReferralRow): PublicReferral => ({ id: row.id, program: row.program, termsVersion: row.terms_version, state: row.state, acceptedAt: row.accepted_at, claimedAt: row.claimed_at, rewardMicros: row.reward_micros, decisionReason: row.decision_reason, qualifiedSubmissionId: row.qualified_submission_id, qualifiedProjectId: row.qualified_project_id });

const REFERRALS_PAUSED_MESSAGE = 'Referrals are paused';

async function requireReferralsEnabled(db: D1Database, now: Date): Promise<void> {
  if (!(await readOfferProgram(db, now)).referralsEnabled) throw new AccountAccessError(REFERRALS_PAUSED_MESSAGE, 409);
}

export async function createReferralLink(db: D1Database, ownerId: string, displayName: string, now = new Date()): Promise<ReferralLink> {
  await requireReferralsEnabled(db, now);
  await verifiedOfferOwner(db, ownerId);
  const name = displayName.trim();
  if (!name || name.length > 80 || /[\u0000-\u001f]/.test(name)) throw new AccountAccessError('Choose a display name between 1 and 80 characters');
  await db.prepare('INSERT INTO referral_links(owner_id,code,display_name,created_at) VALUES (?,?,?,?) ON CONFLICT(owner_id) DO UPDATE SET display_name = excluded.display_name').bind(ownerId, randomOfferToken(), name, now.toISOString()).run();
  return (await db.prepare('SELECT code,display_name AS displayName FROM referral_links WHERE owner_id = ?').bind(ownerId).first<ReferralLink>()) as ReferralLink;
}

export async function inspectReferralLink(db: D1Database, code: string, now = new Date()): Promise<ReferralLinkInspection> {
  const row = /^[a-f0-9]{64}$/.test(code) ? await db.prepare("SELECT l.owner_id,l.display_name FROM referral_links l JOIN user u ON u.id = l.owner_id WHERE l.code = ? AND u.emailVerified = 1 AND NOT EXISTS(SELECT 1 FROM account_access WHERE owner_id = u.id AND kind = 'internal')").bind(code).first<{ owner_id: string; display_name: string }>() : null;
  const program = await readOfferProgram(db, now);
  return { available: program.referralsEnabled && Boolean(row) && (program.referralProgram === 'beta' ? program.placesRemaining > 0 : program.paidProgramEnabled), displayName: row?.display_name ?? null, program };
}

export async function recordReferralSignup(db: D1Database, input: ReferralSignup, now = new Date()): Promise<void> {
  await requireReferralsEnabled(db, now);
  const existing = await db.prepare('SELECT id FROM user WHERE id = ? OR lower(trim(email)) = ?').bind(input.ownerId, input.email.trim().toLowerCase()).first();
  if (existing) throw new AccountAccessError('Referrals are available only during new account signup', 409);
  const link = await inspectReferralLink(db, input.code, now);
  if (!link.available || link.program.termsVersion !== input.termsVersion) throw new AccountAccessError('This referral offer is unavailable or its terms changed', 409);
  const referrer = await db.prepare('SELECT owner_id FROM referral_links WHERE code = ?').bind(input.code).first<string>('owner_id');
  if (!referrer || referrer === input.ownerId) throw new AccountAccessError('Self-referrals are not allowed', 403);
  const paid = link.program.referralProgram === 'paid';
  const livePaid = paid && input.billingEnvironment === 'live';
  if (paid && (!input.billingEnvironment || input.billingEnvironment === 'beta')) throw new AccountAccessError('Paid referral offers are not enabled in this billing environment', 409);
  const result = await db.prepare(`INSERT INTO referral_attributions(owner_id,id,signup_email,referrer_id,program,program_environment,terms_version,reward_micros,friend_reward_micros,hold_days,promo_expiry_days,monthly_limit,budget_reserved_micros,accepted_at)
    SELECT ?,?,?,?,?,?,?,?,?, ?,180,5,?,? WHERE NOT EXISTS(SELECT 1 FROM user WHERE id = ? OR lower(trim(email)) = ?)
      AND EXISTS(SELECT 1 FROM user WHERE id = ? AND emailVerified = 1)
      AND NOT EXISTS(SELECT 1 FROM account_access WHERE owner_id = ? AND kind = 'internal')
      AND EXISTS(SELECT 1 FROM offer_settings WHERE id = 1 AND referral_program = ? AND (? = 0 OR paid_enabled = 1) AND (? = 0 OR paid_budget_micros >= 10000000 + COALESCE((SELECT SUM(budget_reserved_micros) FROM referral_attributions a WHERE program_environment = ? AND (claimed_at IS NOT NULL OR EXISTS(SELECT 1 FROM user WHERE id = a.owner_id) OR accepted_at > ?)),0)))`).bind(input.ownerId, crypto.randomUUID(), input.email.trim().toLowerCase(), referrer, link.program.referralProgram, input.billingEnvironment ?? 'beta', input.termsVersion, paid ? 5_000_000 : 3_000_000, paid ? 5_000_000 : 0, paid ? 14 : 0, livePaid ? 10_000_000 : 0, now.toISOString(), input.ownerId, input.email.trim().toLowerCase(), referrer, referrer, link.program.referralProgram, Number(paid), Number(livePaid), input.billingEnvironment ?? 'beta', new Date(now.getTime() - 3_600_000).toISOString()).run();
  if (result.meta.changes !== 1) throw new AccountAccessError('This referral can no longer be accepted', 409);
}

export async function claimReferral(db: D1Database, ownerId: string, now = new Date()): Promise<ReferralClaim> {
  await requireReferralsEnabled(db, now);
  const user = await verifiedOfferOwner(db, ownerId);
  const row = await db.prepare('SELECT * FROM referral_attributions WHERE owner_id = ?').bind(ownerId).first<ReferralRow>();
  if (row?.claimed_at) return { access: await resolveAccountAccess(db, ownerId, now), referral: publicReferral(row) };
  if (!row || row.signup_email !== user.email.trim().toLowerCase()) throw new AccountAccessError('No signup referral belongs to this verified account', 403);
  await verifiedOfferOwner(db, row.referrer_id);
  const operationId = crypto.randomUUID();
  const fence = 'EXISTS(SELECT 1 FROM referral_attributions WHERE owner_id = ? AND claim_id = ?)';
  const values = [ownerId, operationId];
  const result = await db.batch([
    db.prepare(`UPDATE referral_attributions SET claimed_at = ?,claim_id = ?,signup_email = '' WHERE owner_id = ? AND claimed_at IS NULL
      AND EXISTS(SELECT 1 FROM user WHERE id = referral_attributions.owner_id AND emailVerified = 1 AND lower(trim(email)) = signup_email)
      AND EXISTS(SELECT 1 FROM user WHERE id = referral_attributions.referrer_id AND emailVerified = 1)
      AND NOT EXISTS(SELECT 1 FROM account_access WHERE owner_id IN (referral_attributions.owner_id,referral_attributions.referrer_id) AND kind = 'internal')
      AND (program = 'paid' OR ${offerAdmissionAvailableSql})`).bind(now.toISOString(), operationId, ownerId, ownerId, ownerId),
    ...(row.program === 'beta' ? betaAdmissionStatements(db, { ownerId, source: 'referral', reference: row.id, operationId, operatorId: row.referrer_id, fence, values }, now) : [])
  ]);
  if (!result[0].meta.changes && !(await db.prepare('SELECT owner_id FROM referral_attributions WHERE owner_id = ? AND claimed_at IS NOT NULL').bind(ownerId).first())) throw new AccountAccessError('No beta places remain or this referral is unavailable', 409);
  return { access: await resolveAccountAccess(db, ownerId, now), referral: publicReferral((await db.prepare('SELECT * FROM referral_attributions WHERE owner_id = ?').bind(ownerId).first<ReferralRow>()) as ReferralRow) };
}

export function productionWidgetEvidenceStatement(db: D1Database, input: WidgetEvidence, now = new Date()): D1PreparedStatement {
  const hostname = input.hostname.trim().toLowerCase().replace(/\.$/, '');
  const platform = input.platformHost.trim().toLowerCase().replace(/\.$/, '');
  const platformOwned = hostname === platform || hostname.endsWith(`.${platform}`);
  const publicHost = !input.testKey && !platformOwned && hostname.includes('.') && /^[a-z0-9.-]+$/.test(hostname) && !/(^|\.)(localhost|local|test|invalid|example)$/.test(hostname) && !/^\d+(\.\d+){3}$/.test(hostname);
  return db.prepare(`INSERT OR IGNORE INTO referral_widget_evidence(submission_id,owner_id,project_id,hostname,accepted_at)
    SELECT ?,?,?,?,? WHERE ? = 1 AND EXISTS(SELECT 1 FROM submissions s JOIN projects p ON p.id = s.project WHERE s.id = ? AND s.project = ? AND p.owner_id = ?)
      AND EXISTS(SELECT 1 FROM referral_attributions WHERE owner_id = ? AND claimed_at IS NOT NULL)
      AND NOT EXISTS(SELECT 1 FROM account_access WHERE owner_id = ? AND kind = 'internal')`).bind(input.submissionId, input.ownerId, input.projectId, hostname, now.toISOString(), Number(publicHost), input.submissionId, input.projectId, input.ownerId, input.ownerId, input.ownerId);
}

const successfulEvidenceSql = `SELECT e.submission_id,e.project_id FROM referral_widget_evidence e
  JOIN submissions s ON s.id = e.submission_id AND s.project = e.project_id
  JOIN projects p ON p.id = e.project_id AND p.owner_id = e.owner_id
  LEFT JOIN issue_groups g ON g.id = s.issue_id AND g.project_id = e.project_id
  WHERE e.owner_id = referral_attributions.owner_id AND e.accepted_at >= referral_attributions.claimed_at
    AND ((s.issue_id IS NULL AND s.distill_state = 'done' AND s.distilled IS NOT NULL AND json_valid(s.distilled))
      OR (g.distill_state = 'done' AND g.distilled IS NOT NULL AND json_valid(g.distilled) AND g.analyzed_evidence_revision >= g.evidence_revision))`;

export async function reconcileReferralQualifications(db: D1Database, now = new Date()): Promise<void> {
  await db.batch([
    db.prepare("DELETE FROM referral_attributions WHERE owner_id IN (SELECT owner_id FROM referral_attributions WHERE claimed_at IS NULL AND state = 'waiting' AND accepted_at < ? AND NOT EXISTS(SELECT 1 FROM user WHERE id = referral_attributions.owner_id) ORDER BY accepted_at LIMIT 100)").bind(new Date(now.getTime() - 3_600_000).toISOString()),
    db.prepare(`UPDATE referral_attributions SET state = 'review',qualified_at = ?,
      qualified_submission_id = (SELECT submission_id FROM (${successfulEvidenceSql}) ORDER BY submission_id LIMIT 1),
      qualified_project_id = (SELECT project_id FROM (${successfulEvidenceSql}) ORDER BY submission_id LIMIT 1)
      WHERE owner_id IN (SELECT owner_id FROM referral_attributions WHERE state = 'waiting' AND program = 'beta' AND claimed_at IS NOT NULL
        AND EXISTS(SELECT 1 FROM user WHERE id = referral_attributions.owner_id AND emailVerified = 1)
        AND EXISTS(${successfulEvidenceSql}) ORDER BY accepted_at LIMIT 100)`).bind(now.toISOString())
  ]);
}

export async function reviewReferral(db: D1Database, input: ReferralReview, now = new Date()): Promise<void> {
  const key = offerMutationKey(input.operatorId, input.idempotencyKey, input.reason);
  const action = `referral.${input.decision}`;
  const payload = JSON.stringify({ decision: input.decision });
  const previous = await db.prepare('SELECT id FROM offer_audit WHERE idempotency_key = ?').bind(key).first();
  if (previous) {
    await verifyOfferAudit(db, key, action, input.ownerId, input.reason, payload);
    return;
  }
  await reconcileReferralQualifications(db, now);
  const row = await db.prepare('SELECT * FROM referral_attributions WHERE owner_id = ?').bind(input.ownerId).first<ReferralRow>();
  if (!row) throw new AccountAccessError('Referral not found', 404);
  const approve = input.decision === 'approve';
  const operationId = crypto.randomUUID();
  const awardKey = `referral:${row.id}:beta:referrer`;
  const month = now.toISOString().slice(0, 7);
  const fence = { sql: 'EXISTS(SELECT 1 FROM offer_audit WHERE id = ?)', values: [operationId] };
  await db.batch([
    db.prepare(`INSERT OR IGNORE INTO offer_audit(id,operator_id,owner_id,action,reason,payload_json,idempotency_key,created_at)
      SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM referral_attributions a JOIN user friend ON friend.id = a.owner_id JOIN user referrer ON referrer.id = a.referrer_id
        WHERE a.owner_id = ? AND a.program = 'beta' AND a.claimed_at IS NOT NULL AND a.state IN ('waiting','review')
          AND (? = 0 OR (a.state = 'review' AND friend.emailVerified = 1 AND referrer.emailVerified = 1
            AND NOT EXISTS(SELECT 1 FROM account_access WHERE owner_id IN (a.owner_id,a.referrer_id) AND kind = 'internal')
            AND EXISTS(SELECT 1 FROM referral_widget_evidence e JOIN submissions s ON s.id = e.submission_id JOIN projects p ON p.id = e.project_id WHERE e.submission_id = a.qualified_submission_id AND e.owner_id = a.owner_id AND s.project = e.project_id AND p.owner_id = a.owner_id)
            AND (SELECT COUNT(*) FROM referral_attributions rewarded WHERE rewarded.referrer_id = a.referrer_id AND rewarded.state = 'awarded' AND substr(rewarded.decided_at,1,7) = ?) < a.monthly_limit)))`).bind(operationId, input.operatorId, input.ownerId, action, input.reason, payload, key, now.toISOString(), input.ownerId, Number(approve), month),
    ...(approve ? [promotionalGrantStatement(db, { ownerId: row.referrer_id, amountMicros: row.reward_micros, source: 'beta-referral', reference: row.id, reason: input.reason, operatorId: input.operatorId, idempotencyKey: awardKey, expiresAt: new Date(now.getTime() + row.promo_expiry_days * OFFER_DAY_MS).toISOString() }, fence, now)] : []),
    db.prepare(`UPDATE referral_attributions SET state = ?,decision_reason = ?,decided_at = ?,operator_id = ?,award_key = ? WHERE owner_id = ? AND ${fence.sql}`).bind(approve ? 'awarded' : 'denied', input.reason, now.toISOString(), input.operatorId, approve ? awardKey : null, input.ownerId, ...fence.values)
  ]);
  await verifyOfferAudit(db, key, action, input.ownerId, input.reason, payload);
}

export async function getOwnerOffers(db: D1Database, ownerId: string, now = new Date()): Promise<OwnerOffers> {
  const [program, community, own, access, user, link, referred, promotionalCredit] = await Promise.all([
    readOfferProgram(db, now),
    getCommunityEligibility(db, ownerId),
    db.prepare('SELECT * FROM referral_attributions WHERE owner_id = ?').bind(ownerId).first<ReferralRow>(),
    resolveAccountAccess(db, ownerId, now),
    db.prepare('SELECT emailVerified FROM user WHERE id = ?').bind(ownerId).first<{ emailVerified: number }>(),
    db.prepare('SELECT code,display_name AS displayName FROM referral_links WHERE owner_id = ?').bind(ownerId).first<ReferralLink>(),
    db.prepare('SELECT a.* FROM referral_attributions a JOIN user u ON u.id = a.owner_id WHERE referrer_id = ? ORDER BY accepted_at DESC LIMIT 200').bind(ownerId).all<ReferralRow>(),
    getPromotionalCreditSummary(db, ownerId, now)
  ]);
  const month = now.toISOString().slice(0, 7);
  const rewarded = await db.prepare("SELECT COUNT(*) AS n FROM referral_attributions WHERE referrer_id = ? AND state = 'awarded' AND substr(decided_at,1,7) = ?").bind(ownerId, month).first<number>('n');
  return { personalAccess: access, program, community, promotionalCredit, referral: own ? publicReferral(own) : null, sharing: { eligible: user?.emailVerified === 1 && !access.internal, code: link?.code ?? null, displayName: link?.displayName ?? null, rewardedThisMonth: rewarded ?? 0, referrals: referred.results.map((row) => ({ id: row.id, state: row.state, acceptedAt: row.accepted_at, decisionReason: row.decision_reason })) } };
}

export async function getOperatorOffers(db: D1Database, now = new Date()): Promise<OperatorOffers> {
  const [program, discountInvites, rows, counts, grant, cost] = await Promise.all([
    readOfferProgram(db, now),
    listDiscountInvitations(db),
    db.prepare('SELECT a.*,u.email AS recipientEmail,u.name AS recipientName,r.name AS referrerName FROM referral_attributions a JOIN user u ON u.id = a.owner_id JOIN user r ON r.id = a.referrer_id ORDER BY accepted_at DESC LIMIT 200').all<OperatorReferralRow>(),
    db.prepare("SELECT COALESCE(SUM(state = 'waiting'),0) AS pending,COALESCE(SUM(state = 'review'),0) AS underReview,COALESCE(SUM(state = 'awarded'),0) AS awarded FROM referral_attributions a WHERE claimed_at IS NOT NULL OR EXISTS(SELECT 1 FROM user WHERE id = a.owner_id)").first<{ pending: number; underReview: number; awarded: number }>(),
    db.prepare("SELECT COALESCE(SUM(amount_micros),0) AS n FROM promotional_grants WHERE source = 'beta-referral'").first<number>('n'),
    db.prepare("SELECT (SELECT COALESCE(SUM(json_extract(meta_json,'$.providerCostMicros')),0) FROM usage_events WHERE owner_id IN (SELECT owner_id FROM offer_admissions)) + (SELECT COALESCE(SUM(c.provider_cost_micros),0) FROM coding_calls c JOIN coding_runs r ON r.id = c.run_id WHERE r.owner_id IN (SELECT owner_id FROM offer_admissions)) AS n").first<number>('n')
  ]);
  return { program, discountInvites, referrals: rows.results.map((row) => ({ ...publicReferral(row), ownerId: row.owner_id, referrerId: row.referrer_id, recipientEmail: row.recipientEmail, recipientName: row.recipientName, referrerName: row.referrerName })), metrics: { claimedPlaces: program.admitted, pending: counts?.pending ?? 0, underReview: counts?.underReview ?? 0, awarded: counts?.awarded ?? 0, creditGrantedMicros: grant ?? 0, providerCostMicros: cost ?? 0 } };
}
